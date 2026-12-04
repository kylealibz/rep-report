begin;

alter table public.rr_meets
  add column registration_open boolean not null default false,
  add column virtual_enabled boolean not null default false,
  add column aggregate_into uuid references public.rr_meets on delete set null;

create table public.rr_entries (
  id uuid primary key default gen_random_uuid(),
  meet_id uuid not null references public.rr_meets on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  athlete_id uuid references public.rr_athletes on delete set null,
  name text not null check(length(btrim(name)) between 1 and 70),
  division text not null check(length(btrim(division)) between 1 and 40),
  weight_class text not null check(length(btrim(weight_class)) between 1 and 24),
  bodyweight numeric(6,2) not null check(bodyweight>0 and bodyweight<700),
  squat numeric(6,2) not null check(squat>0 and squat<1000),
  bench numeric(6,2) not null check(bench>0 and bench<1000),
  deadlift numeric(6,2) not null check(deadlift>0 and deadlift<1000),
  squat_rack text not null default '' check(length(squat_rack)<=24),
  bench_rack text not null default '' check(length(bench_rack)<=24),
  bench_safety text not null default '' check(length(bench_safety)<=24),
  state text not null default 'pending' check(state in ('pending','accepted','declined')),
  unique(meet_id,user_id)
);
create table public.rr_evidence (
  attempt_id uuid primary key references public.rr_attempts on delete cascade,
  meet_id uuid not null references public.rr_meets on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  video_url text not null check(length(video_url)<=1500 and video_url ~ '^https://[^[:space:]]+$')
);
create table public.rr_backups (
  id uuid primary key default gen_random_uuid(),
  meet_id uuid not null references public.rr_meets on delete cascade,
  created_at timestamptz not null default now(),
  snapshot jsonb not null
);
alter table public.rr_entries enable row level security;
alter table public.rr_evidence enable row level security;
alter table public.rr_backups enable row level security;
revoke all on public.rr_entries, public.rr_evidence, public.rr_backups from public,anon,authenticated;
grant select on public.rr_entries, public.rr_evidence, public.rr_backups to authenticated;
create policy rr_entries_read on public.rr_entries for select to authenticated
  using (user_id=auth.uid() or public.rr_role(meet_id) in ('director','desk'));
create policy rr_evidence_read on public.rr_evidence for select to authenticated
  using (user_id=auth.uid() or public.rr_role(meet_id) is not null);
create policy rr_backups_read on public.rr_backups for select to authenticated
  using (public.rr_role(meet_id)='director');

create function public.rr_options(p_meet uuid,p_registration boolean,p_virtual boolean,p_parent uuid default null) returns void
language plpgsql security definer set search_path='' as $$
begin
  if public.rr_role(p_meet) is distinct from 'director' then raise exception 'Director access required'; end if;
  perform 1 from public.rr_meets where owner_id=auth.uid() order by id for update;
  if p_parent is not null and (
    p_parent=p_meet or
    not exists(select 1 from public.rr_meets where id=p_parent and owner_id=auth.uid() and aggregate_into is null) or
    exists(select 1 from public.rr_meets where aggregate_into=p_meet)
  ) then raise exception 'Choose a standalone meet you direct as the main platform'; end if;
  update public.rr_meets set registration_open=p_registration,virtual_enabled=p_virtual,aggregate_into=p_parent where id=p_meet;
end $$;

create function public.rr_register(p_meet uuid,p_entry jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform 1 from public.rr_meets where id=p_meet and is_public and registration_open for update;
  if not found then raise exception 'Registration is closed'; end if;
  insert into public.rr_entries(meet_id,user_id,name,division,weight_class,bodyweight,squat,bench,deadlift)
  values (p_meet,auth.uid(),btrim(p_entry->>'name'),btrim(p_entry->>'division'),btrim(p_entry->>'weightClass'),
    (p_entry->>'bodyweight')::numeric,(p_entry->>'squat')::numeric,(p_entry->>'bench')::numeric,(p_entry->>'deadlift')::numeric)
  on conflict (meet_id,user_id) do update set
    name=excluded.name,division=excluded.division,weight_class=excluded.weight_class,bodyweight=excluded.bodyweight,
    squat=excluded.squat,bench=excluded.bench,deadlift=excluded.deadlift,state='pending'
  where rr_entries.state<>'accepted';
  if not found then raise exception 'Your entry has already been accepted'; end if;
end $$;

create function public.rr_review_entry(p_meet uuid,p_entry uuid,p_accept boolean,p_flight text default null) returns void
language plpgsql security definer set search_path='' as $$
declare e public.rr_entries; a uuid; lot_number integer; m public.rr_meets;
begin
  if public.rr_role(p_meet) is distinct from 'director' then raise exception 'Director access required'; end if;
  select * into strict m from public.rr_meets where id=p_meet for update;
  select * into strict e from public.rr_entries where id=p_entry and meet_id=p_meet for update;
  if e.state<>'pending' then raise exception 'This entry has already been reviewed'; end if;
  if not p_accept then
    update public.rr_entries set state='declined' where id=e.id;
    return;
  end if;
  if nullif(btrim(p_flight),'') is null or length(p_flight)>12 then raise exception 'Choose a flight'; end if;
  if m.active_attempt is not null or exists(select 1 from public.rr_attempts where meet_id=p_meet and result is not null)
  then raise exception 'Approve entries before scoring begins'; end if;
  select coalesce(max(lot),0)+1 into lot_number from public.rr_athletes where meet_id=p_meet;
  insert into public.rr_athletes(meet_id,name,division,weight_class,bodyweight,flight,lot)
    values(p_meet,e.name,e.division,e.weight_class,e.bodyweight,btrim(p_flight),lot_number) returning id into a;
  insert into public.rr_attempts(meet_id,athlete_id,stage,weight)
    select p_meet,a,s,case when s%3=0 then (array[e.squat,e.bench,e.deadlift])[s/3+1] end from generate_series(0,8) s;
  if lot_number=1 then update public.rr_meets set flight=btrim(p_flight) where id=p_meet; end if;
  update public.rr_entries set state='accepted',athlete_id=a where id=e.id;
end $$;

create function public.rr_rack(p_meet uuid,p_squat text,p_bench text,p_safety text) returns void
language plpgsql security definer set search_path='' as $$
begin
  update public.rr_entries set squat_rack=btrim(p_squat),bench_rack=btrim(p_bench),bench_safety=btrim(p_safety)
    where meet_id=p_meet and user_id=auth.uid() and state<>'declined';
  if not found then raise exception 'Submit your meet entry first'; end if;
end $$;

create function public.rr_video(p_meet uuid,p_stage integer,p_url text) returns void
language plpgsql security definer set search_path='' as $$
declare a uuid;
begin
  perform 1 from public.rr_meets where id=p_meet and virtual_enabled for update;
  if not found then raise exception 'Virtual submissions are closed'; end if;
  select r.id into a from public.rr_attempts r join public.rr_entries e on e.athlete_id=r.athlete_id
    where r.meet_id=p_meet and e.user_id=auth.uid() and e.state='accepted' and r.stage=p_stage and r.result is null;
  if a is null then raise exception 'Choose an unscored attempt from your accepted entry'; end if;
  if exists(select 1 from public.rr_meets where id=p_meet and active_attempt=a) then
    raise exception 'This attempt is already open for judging';
  end if;
  insert into public.rr_evidence values(a,p_meet,auth.uid(),btrim(p_url))
    on conflict(attempt_id) do update set video_url=excluded.video_url;
end $$;

create function public.rr_backup(p_meet uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare saved uuid; payload jsonb;
begin
  if public.rr_role(p_meet) is distinct from 'director' then raise exception 'Director access required'; end if;
  perform 1 from public.rr_meets where id=p_meet for update;
  if (select count(*) from public.rr_backups where meet_id=p_meet)>=20 then raise exception 'This meet already has 20 saved snapshots'; end if;
  select jsonb_build_object('format','rep-report-meet-v1','meet',to_jsonb(m)-'owner_id',
    'athletes',coalesce((select jsonb_agg(to_jsonb(a) order by a.lot) from public.rr_athletes a where a.meet_id=p_meet),'[]'),
    'attempts',coalesce((select jsonb_agg(to_jsonb(a) order by a.athlete_id,a.stage) from public.rr_attempts a where a.meet_id=p_meet),'[]'),
    'entries',coalesce((select jsonb_agg(to_jsonb(e)-'user_id') from public.rr_entries e where e.meet_id=p_meet),'[]'),
    'videos',coalesce((select jsonb_agg(to_jsonb(v)-'user_id') from public.rr_evidence v where v.meet_id=p_meet),'[]'))
    into payload from public.rr_meets m where m.id=p_meet;
  insert into public.rr_backups(meet_id,snapshot) values(p_meet,payload) returning id into saved;
  return saved;
end $$;

revoke execute on function public.rr_options(uuid,boolean,boolean,uuid),public.rr_register(uuid,jsonb),
  public.rr_review_entry(uuid,uuid,boolean,text),public.rr_rack(uuid,text,text,text),public.rr_video(uuid,integer,text),
  public.rr_backup(uuid) from public,anon;
grant execute on function public.rr_options(uuid,boolean,boolean,uuid),public.rr_register(uuid,jsonb),
  public.rr_review_entry(uuid,uuid,boolean,text),public.rr_rack(uuid,text,text,text),public.rr_video(uuid,integer,text),
  public.rr_backup(uuid) to authenticated;
commit;
