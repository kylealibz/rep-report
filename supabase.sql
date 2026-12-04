begin;
create table public.rr_meets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users,
  name text not null check (length(btrim(name)) between 1 and 90),
  is_public boolean not null default false,
  flight text not null default 'A',
  stage integer not null default 0 check (stage between 0 and 9),
  active_attempt uuid,
  deadline timestamptz,
  created_at timestamptz not null default now()
);
create table public.rr_staff (
  meet_id uuid references public.rr_meets on delete cascade,
  user_id uuid references auth.users on delete cascade,
  role text not null check (role in ('desk','ref_left','ref_center','ref_right')),
  primary key(meet_id,user_id),
  unique(meet_id,role)
);
create table public.rr_athletes (
  id uuid primary key default gen_random_uuid(),
  meet_id uuid not null references public.rr_meets on delete cascade,
  name text not null check(length(btrim(name)) between 1 and 70),
  division text not null,
  weight_class text not null,
  bodyweight numeric(6,2) not null check(bodyweight > 0 and bodyweight <> 'NaN'::numeric),
  flight text not null,
  lot integer not null check(lot > 0),
  unique(meet_id,lot),
  unique(meet_id,id)
);
create table public.rr_attempts (
  id uuid primary key default gen_random_uuid(),
  meet_id uuid not null references public.rr_meets on delete cascade,
  athlete_id uuid not null,
  stage integer not null check(stage between 0 and 8),
  weight numeric(6,2) check(weight > 0 and weight <> 'NaN'::numeric),
  result boolean,
  lights boolean[],
  decided_at timestamptz,
  foreign key (meet_id,athlete_id) references public.rr_athletes(meet_id,id) on delete cascade,
  unique(athlete_id,stage)
);
alter table public.rr_meets add foreign key(active_attempt) references public.rr_attempts on delete set null;
create table public.rr_votes (
  attempt_id uuid references public.rr_attempts on delete cascade,
  role text check(role in ('ref_left','ref_center','ref_right')),
  passed boolean not null,
  primary key(attempt_id,role)
);
create index rr_athletes_meet_idx on public.rr_athletes(meet_id,flight);
create index rr_attempts_queue_idx on public.rr_attempts(meet_id,stage,weight) where result is null;

create function public.rr_role(p_meet uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when m.owner_id = auth.uid() then 'director' else s.role end
  from public.rr_meets m left join public.rr_staff s on s.meet_id=m.id and s.user_id=auth.uid()
  where m.id=p_meet
$$;
create function public.rr_visible(p_meet uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.rr_meets m where m.id=p_meet and (m.is_public or public.rr_role(m.id) is not null))
$$;
alter table public.rr_meets enable row level security;
alter table public.rr_staff enable row level security;
alter table public.rr_athletes enable row level security;
alter table public.rr_attempts enable row level security;
alter table public.rr_votes enable row level security;
revoke all on public.rr_meets, public.rr_staff, public.rr_athletes, public.rr_attempts, public.rr_votes from anon,authenticated,public;
grant select on public.rr_meets, public.rr_athletes, public.rr_attempts to anon,authenticated;
create policy rr_read_meets on public.rr_meets for select using (is_public or public.rr_role(id) is not null);
create policy rr_read_athletes on public.rr_athletes for select using (public.rr_visible(meet_id));
create policy rr_read_attempts on public.rr_attempts for select using (public.rr_visible(meet_id));

create function public.rr_create(p_name text, p_roster jsonb default '[]') returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_meet uuid; a jsonb; v_athlete uuid; i integer;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if jsonb_typeof(p_roster) is distinct from 'array' or jsonb_array_length(p_roster)>300 then
    raise exception 'Provide up to 300 roster entries';
  end if;
  insert into public.rr_meets(name,flight) values (btrim(p_name),coalesce(p_roster->0->>'flight','A')) returning id into v_meet;
  for a in select value from jsonb_array_elements(p_roster) loop
    insert into public.rr_athletes(meet_id,name,division,weight_class,bodyweight,flight,lot)
    values(v_meet,a->>'name',a->>'division',a->>'weightClass',(a->>'body')::numeric,a->>'flight',(a->>'lot')::integer)
    returning id into v_athlete;
    for i in 0..8 loop
      insert into public.rr_attempts(meet_id,athlete_id,stage,weight)
      values(v_meet,v_athlete,i,case when i%3=0 then (a->'attempts'->(i/3)->0->>'weight')::numeric end);
    end loop;
  end loop;
  return v_meet;
end $$;

create function public.rr_manage(p_meet uuid,p_public boolean,p_email text default null,p_role text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if public.rr_role(p_meet) is distinct from 'director' then raise exception 'Director access required'; end if;
  if p_email is null then
    update public.rr_meets set is_public=p_public where id=p_meet;
  elsif p_role is not null then
    select id into v_user from auth.users where lower(email)=lower(btrim(p_email)) and email_confirmed_at is not null;
    if v_user is null then raise exception 'Staff must confirm their REP Report sign-in first'; end if;
    if v_user=auth.uid() then raise exception 'The director already has access'; end if;
    delete from public.rr_staff where meet_id=p_meet and (role=p_role or user_id=v_user);
    insert into public.rr_staff values(p_meet,v_user,p_role);
  end if;
end $$;

create function public.rr_prepare(p_meet uuid,p_flight text,p_attempt uuid default null,p_weight numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.rr_meets; a public.rr_attempts; v_stage integer; v_first uuid;
begin
  if coalesce(public.rr_role(p_meet),'') not in ('director','desk') then raise exception 'Desk access required'; end if;
  select * into m from public.rr_meets where id=p_meet for update;
  if m.active_attempt is not null then raise exception 'Waiting for referee decisions'; end if;
  if not exists(select 1 from public.rr_athletes where meet_id=p_meet and flight=p_flight) then raise exception 'Unknown flight'; end if;
  select coalesce(min(r.stage),9) into v_stage from public.rr_attempts r join public.rr_athletes x on x.id=r.athlete_id
    where r.meet_id=p_meet and x.flight=p_flight and r.result is null;
  if p_attempt is null then
    update public.rr_meets set flight=p_flight,stage=v_stage where id=p_meet;
    return;
  end if;
  if m.flight<>p_flight or m.stage<>v_stage then raise exception 'Flight changed. Reload and try again'; end if;
  select r.id into v_first from public.rr_attempts r join public.rr_athletes x on x.id=r.athlete_id
    where r.meet_id=p_meet and x.flight=p_flight and r.stage=v_stage and r.result is null
    order by r.weight asc nulls last,x.lot limit 1;
  if v_first is distinct from p_attempt then raise exception 'Lifting order changed'; end if;
  if p_weight is null or p_weight<=0 then raise exception 'Enter a positive bar weight'; end if;
  update public.rr_attempts set weight=p_weight where id=p_attempt and meet_id=p_meet returning * into a;
  update public.rr_meets set active_attempt=a.id,deadline=now()+interval '60 seconds' where id=p_meet;
end $$;

create function public.rr_vote(p_meet uuid,p_attempt uuid,p_passed boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.rr_meets; v_role text; v_lights boolean[]; v_stage integer;
begin
  v_role := public.rr_role(p_meet);
  if coalesce(v_role,'') not in ('ref_left','ref_center','ref_right') then raise exception 'Referee access required'; end if;
  select * into m from public.rr_meets where id=p_meet for update;
  if m.active_attempt is null or m.active_attempt is distinct from p_attempt then raise exception 'This attempt is no longer open'; end if;
  insert into public.rr_votes values(p_attempt,v_role,p_passed) on conflict(attempt_id,role) do nothing;
  select array_agg(passed order by array_position(array['ref_left','ref_center','ref_right'],role))
    into v_lights from public.rr_votes where attempt_id=p_attempt;
  if cardinality(v_lights)=3 then
    update public.rr_attempts set lights=v_lights,decided_at=now(),
      result=(select count(*)>=2 from unnest(v_lights) as votes(passed) where passed)
      where id=p_attempt;
    select coalesce(min(r.stage),9) into v_stage from public.rr_attempts r join public.rr_athletes x on x.id=r.athlete_id
      where r.meet_id=p_meet and x.flight=m.flight and r.result is null;
    update public.rr_meets set active_attempt=null, deadline=null,stage=v_stage where id=p_meet;
  end if;
end $$;

create function public.rr_reset_attempt(p_meet uuid,p_attempt uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_attempt uuid;
begin
  if coalesce(public.rr_role(p_meet),'') not in ('director','desk') then raise exception 'Desk access required'; end if;
  select active_attempt into v_attempt from public.rr_meets where id=p_meet for update;
  if v_attempt is null or v_attempt is distinct from p_attempt then raise exception 'This attempt is no longer open'; end if;
  delete from public.rr_votes where attempt_id=v_attempt;
  update public.rr_meets set active_attempt=null, deadline=null where id=p_meet;
end $$;

revoke execute on function public.rr_role(uuid),public.rr_visible(uuid) from public;
grant execute on function public.rr_role(uuid),public.rr_visible(uuid) to authenticated,anon;
revoke execute on function public.rr_create(text,jsonb), public.rr_manage(uuid,boolean,text,text),
  public.rr_prepare(uuid,text,uuid,numeric),public.rr_vote(uuid,uuid,boolean),public.rr_reset_attempt(uuid,uuid) from public,anon;
grant execute on function public.rr_create(text,jsonb), public.rr_manage(uuid,boolean,text,text),
  public.rr_prepare(uuid,text,uuid,numeric),public.rr_vote(uuid,uuid,boolean),public.rr_reset_attempt(uuid,uuid) to authenticated;
alter publication supabase_realtime add table public.rr_meets,public.rr_attempts;
commit;
