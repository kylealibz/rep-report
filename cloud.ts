// Browser single-page entry. Node 24 strips the types to produce cloud.mjs.
import React, {useEffect,useState} from 'https://esm.sh/react@19.1.1';
import {createRoot} from 'https://esm.sh/react-dom@19.1.1/client?deps=react@19.1.1';
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {projectUrl,publishableKey} from './cloud-config.mjs?v=connected';

type Meet = {id:string; name:string; flight:string; stage:number; is_public:boolean; active_attempt:string|null; deadline:string|null};
type Athlete = {id:string; name:string; division:string; weight_class:string; bodyweight:number; flight:string; lot:number};
type Attempt = {id:string; athlete_id:string; stage:number; weight:number|null; result:boolean|null; lights:boolean[]|null; decided_at:string|null};
type StaffRole = 'director'|'desk'|'ref_left'|'ref_center'|'ref_right'|null;
type Snapshot = {meet:Meet; athletes:Athlete[]; attempts:Attempt[]; role:StaffRole};
type Entry = {id:string;user_id:string;name:string;division:string;weight_class:string;bodyweight:number;squat:number;bench:number;deadlift:number;squat_rack:string;bench_rack:string;bench_safety:string;state:string;athlete_id:string|null};
type Addons = {options:{registration_open:boolean;virtual_enabled:boolean;aggregate_into:string|null}; entries:Entry[]; evidence:{attempt_id:string;video_url:string}[]; backups:{id:string;created_at:string}[]; platforms:Meet[]};
type FormAction = (data:FormData)=>void|Promise<void>;

const h=React.createElement;
const params=new URLSearchParams(location.search);
const meetId=params.get('meet');
const overlayMode=params.get('overlay');
const overlay=overlayMode==='standard'||overlayMode==='vertical'?overlayMode:null;
const combined=params.get('view')==='combined';
const participant=params.get('view')==='registration';
const spectator=params.get('view')==='scoreboard'||overlay!==null||combined;
const skills=['Squat','Bench','Deadlift'];
const roleNames={director:'Meet director',desk:'Attempt desk',ref_left:'Left referee',ref_center:'Center referee',ref_right:'Right referee'};
const configKey='rr-cloud-config-v1';
const local=JSON.parse(localStorage.getItem(configKey)||'{}');
const url=projectUrl||local.url;
const key=publishableKey||local.key;
const client=url&&key ? createClient(url,key,spectator ? {
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
} : undefined) : null;
function localBranding() {
  try { return JSON.parse(localStorage.getItem('rep-report-branding-v1')||'{}'); }
  catch { return {}; }
}
const branding=localBranding();
document.documentElement.dataset.theme=['graphite','midnight','light'].includes(branding.theme)?branding.theme:'graphite';
for(const color of ['accent','good','bad']) {
  if(/^#[a-f0-9]{6}$/i.test(branding[color])) document.documentElement.style.setProperty('--brand-'+color,branding[color]);
}
const association=typeof branding.logo==='string'&&/^data:image\/(png|jpeg);base64,/i.test(branding.logo)
  ? h('img',{className:'association',src:branding.logo,alt:'Association logo'}) : null;
function wordmark() {
  return h('span',{className:'rep-seal','aria-hidden':true},
    h('span',{className:'rep-bar'},h('i'),h('b',null,'REP'),h('i')),
    h('span',{className:'rep-report'},'REPORT'));
}
const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:2});
const text=(data:FormData, field:string)=>String(data.get(field)||'').trim();
const panel=(title:string,...children:React.ReactNode[])=>h('section',{className:'panel pad cloud-panel'},h('h2',null,title),...children);
const form=(action:FormAction,...children:React.ReactNode[])=>h('form',{className:'fields',onSubmit:(event:React.FormEvent<HTMLFormElement>)=>{
  event.preventDefault();
  void action(new FormData(event.currentTarget,(event.nativeEvent as SubmitEvent).submitter));
}},...children);
const input=(name:string,label:string,props:Record<string,unknown>={})=>h('label',null,label,h('input',{name,required:true,...props}));
const button=(label:string, props:Record<string,unknown>={})=>h('button',{className:'primary',...props},label);
function link(id:string,view?:string) {
  const target=new URL('./cloud.html',location.href);
  target.searchParams.set('meet',id);
  if(view) target.searchParams.set('view',view);
  return target.href;
}
function overlayLink(id:string,mode:string) {
  const target=new URL(link(id));
  target.searchParams.set('overlay',mode);
  return target.href;
}
function localRoster() {
  try {
    const library=JSON.parse(localStorage.getItem('rep-report-library-v1')||'null');
    return (library?.meets.find(m=>m.id===library.active) || JSON.parse(localStorage.getItem('rep-report-meet-v1')||'null'))?.athletes || [];
  } catch { return []; }
}
function configuration() {
  if (projectUrl&&publishableKey) return null;
  return h('details',{className:'panel cloud-settings',open:!client},h('summary',null,'Supabase connection'),
    form(data=>{
      const endpoint=new URL(text(data,'url'));
      const publicKey=text(data,'key');
      if (endpoint.protocol!=='https:' || !/^([a-z0-9]+)\.supabase\.co$/.test(endpoint.hostname) || !publicKey.startsWith('sb_publishable_')) {
        window.alert('Use a Supabase project URL and an sb_publishable_ key.'); return;
      }
      localStorage.setItem(configKey,JSON.stringify({url:endpoint.origin,key:publicKey}));
      location.reload();
    },input('url','Project URL',{type:'url',defaultValue:url}),input('key','Publishable key',{defaultValue:key}),button('Connect')));
}
function standings(data:Snapshot) {
  return data.athletes.map(athlete=>{
    const recorded=data.attempts.filter(a=>a.athlete_id===athlete.id && a.result===true);
    const best=skills.map((_,i)=>Math.max(0,...recorded.filter(a=>Math.floor(a.stage/3)===i).map(a=>a.weight||0)));
    return {...athlete,best,total:best.every(Boolean)?best.reduce((a,b)=>a+b,0):0};
  }).sort((a,b)=>b.total-a.total||a.bodyweight-b.bodyweight||a.lot-b.lot);
}
function results(data:Snapshot,active?:Attempt) {
  const ranks=new Map<string,number>();
  return h('section',{className:'panel cloud-score'},h('div',{className:'head'},h('h2',null,'Live scoreboard')),
    h('div',{className:'table-wrap'},h('table',null,h('thead',null,h('tr',null,...['Place','Athlete','Division',...(combined?['Platform / flight']:[]),'SQ','BP','DL','Total (kg)'].map(v=>h('th',{key:v,scope:'col'},v)))),
    h('tbody',null,...standings(data).map(a=>{
      const group=a.division+' / '+a.weight_class;
      const rank=(ranks.get(group)||0)+1;
      if(a.total) ranks.set(group,rank);
      return h('tr',{key:a.id,className:a.id===active?.athlete_id?'active':''},h('td',null,a.total?rank:'—'),h('th',{scope:'row'},a.name),
        h('td',null,group),combined&&h('td',null,a.flight),...a.best.map((v,i)=>h('td',{key:i},v?number.format(v):'—')),h('td',{className:'total'},a.total?number.format(a.total):'—'));
    })))));
}
function downloadSnapshot(snapshot:unknown) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}));
  const anchor=document.createElement('a');
  anchor.href=url;anchor.download='rep-report-meet-backup.json';anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function refereeLights(lights:boolean[]|null|undefined) {
  return h('span',{className:'lights','aria-label':lights?lights.map(v=>v?'White':'Red').join(', '):'Awaiting decisions'},
    ...[0,1,2].map(i=>h('i',{key:i,className:'light '+(lights?(lights[i]?'good':'bad'):'')})));
}
function broadcast(data:Snapshot,next:Attempt|undefined,athlete:Athlete|undefined,last:Attempt|undefined,seconds:number|null) {
  const division=(a:Athlete)=>a.division+' / '+a.weight_class;
  const ranked=standings(data);
  const lastAthlete=data.athletes.find(a=>a.id===last?.athlete_id);
  const previous=last?(seconds===null?last.lights:null):null;
  const verdict=last?(last.result?'Good lift':'No lift'):'';
  const series=(a:Athlete,stage:number)=>[0,1,2].map(i=>{
    const attempt=data.attempts.find(x=>x.athlete_id===a.id&&x.stage===Math.floor(stage/3)*3+i);
    const state=attempt?.result===true?'good':attempt?.result===false?'bad':attempt?.id===next?.id?'waiting':'';
    return h('span',{key:i,className:'lift-cell '+state},attempt?.weight==null?'—':number.format(attempt.weight));
  });
  if(overlay==='vertical'){
    const group=athlete?division(athlete):lastAthlete?division(lastAthlete):ranked[0]?division(ranked[0]):'Standings';
    return h('section',{className:'tower','aria-label':'Shared vertical standings'},
      h('div',{className:'tower-brand'},association||wordmark()),
      h('h2',{className:'tower-class'},group),
      previous&&lastAthlete&&division(lastAthlete)===group&&h('div',{className:'tower-verdict '+(last.result?'good':'bad')},
        refereeLights(previous),h('span',null,verdict+' · '+lastAthlete.name)),
      h('ol',{className:'tower-list'},...ranked.filter(a=>division(a)===group).map((a,i)=>{
        const onPlatform=a.id===athlete?.id;
        return h('li',{key:a.id,className:'tower-entry '+(onPlatform?'on-platform':'')},
          h('div',{className:'tower-row'},h('span',{className:'tower-rank'},a.total?i+1:'—'),h('strong',null,a.name),
            h('span',{className:'tower-total'},a.total?number.format(a.total):'—')),
          onPlatform&&next&&h('div',{className:'tower-attempts'},h('span',null,skills[Math.floor(next.stage/3)]),...series(a,next.stage)));
      })));
  }
  const best=ranked.find(a=>a.id===athlete?.id)?.best||[0,0,0];
  const time=seconds===null?'1:00':Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  return h('section',{className:'lower-third','aria-label':'Shared current lifter broadcast graphic'},
    association&&h('div',{className:'lower-logo'},association),
    h('div',{className:'lower-lights'},refereeLights(previous),
      h('small',null,previous&&lastAthlete?lastAthlete.name+' · '+verdict:'REFEREES')),
    h('div',{className:'lower-ribbon'},
      h('div',{className:'lower-athlete'},h('small',null,data.meet.name),h('h2',null,athlete?.name||'Platform idle'),
        h('small',null,(athlete?division(athlete)+' · ':'')+'Flight '+data.meet.flight)),
      h('div',{className:'lower-attempt'},h('span',{className:'lower-lift'},next?skills[Math.floor(next.stage/3)]+' '+(next.stage%3+1):'—'),
        ...(athlete&&next?series(athlete,next.stage):[])),
      h('div',{className:'lower-best'},...['SQ','BP','DL'].map((name,i)=>h('span',{key:name},name,h('b',null,best[i]?number.format(best[i]):'—')))),
      h('div',{className:'lower-clock'},h('small',null,'ATTEMPT CLOCK'),h('span',{className:'clock'},time))));
}
function App() {
  const [user,setUser]=useState<string|null>(null);
  const [userId,setUserId]=useState<string|null>(null);
  const [data,setData]=useState<Snapshot|null>(null);
  const [addons,setAddons]=useState<Addons|null>(null);
  const [directory,setDirectory]=useState<Meet[]>([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [refresh,reload]=useState(0);
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{
    if(!client||spectator) return;
    const {data:auth}=client.auth.onAuthStateChange((_,session)=>{
      setUser(session?.user.email||null);setUserId(session?.user.id||null);
    });
    return ()=>auth.subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    if(!client) return;
    let mounted=true;
    let generation=0;
    async function load() {
      const version=++generation;
      try {
        if(!meetId){
          const response=await client.from('rr_meets').select('id,name,flight,stage,is_public,active_attempt,deadline').order('created_at',{ascending:false});
          if(response.error) throw response.error;
          if(mounted&&version===generation) setDirectory(response.data);
          return;
        }
        const [meet,athletes,attempts,role]=await Promise.all([
          client.from('rr_meets').select('id,name,flight,stage,is_public,active_attempt,deadline').eq('id',meetId).maybeSingle(),
          client.from('rr_athletes').select('id,name,division,weight_class,bodyweight,flight,lot').eq('meet_id',meetId),
          client.from('rr_attempts').select('id,athlete_id,stage,weight,result,lights,decided_at').eq('meet_id',meetId).limit(1000),
          client.rpc('rr_role',{p_meet:meetId}),
        ]);
        if(!mounted||version!==generation) return;
        if(!meet.data){setData(null);setMessage(meet.error?.message||'This meet is private or unavailable.');return;}
        for(const response of [athletes,attempts,role]) if(response.error) throw response.error;
        // Above the API page limit, request the remaining attempts in stable order.
        let all=attempts.data;
        if(all.length>=1000){
          all=[];
          for(let start=0;start<2700;start+=500){
            const page=await client.from('rr_attempts').select('id,athlete_id,stage,weight,result,lights,decided_at')
              .eq('meet_id',meetId).order('id').range(start,start+499);
            if(page.error) throw page.error;
            all.push(...page.data);
            if(page.data.length<500) break;
          }
        }
        if(combined){
          const platforms=await client.from('rr_meets').select('id,name').eq('aggregate_into',meetId).order('name');
          if(platforms.error) throw platforms.error;
          const boardAthletes=athletes.data.map(a=>({...a,flight:meet.data.name+' · '+a.flight}));
          for(const platform of platforms.data){
            const roster=await client.from('rr_athletes').select('id,name,division,weight_class,bodyweight,flight,lot').eq('meet_id',platform.id);
            if(roster.error) throw roster.error;
            boardAthletes.push(...roster.data.map(a=>({...a,flight:platform.name+' · '+a.flight})));
            for(let from=0;from<2700;from+=500){
              const batch=await client.from('rr_attempts').select('id,athlete_id,stage,weight,result,lights,decided_at')
                .eq('meet_id',platform.id).order('id').range(from,from+499);
              if(batch.error) throw batch.error;
              all.push(...batch.data);
              if(batch.data.length<500) break;
            }
          }
          if(mounted&&version===generation) setData({meet:meet.data,athletes:boardAthletes,attempts:all,role:null});
          return;
        }
        if(mounted&&version===generation) setData({meet:meet.data,athletes:athletes.data,attempts:all,role:role.data});
        if(spectator) return;
        const [options,entries,evidence,backups,platforms]=await Promise.all([
          client.from('rr_meets').select('registration_open,virtual_enabled,aggregate_into').eq('id',meetId).single(),
          user?client.from('rr_entries').select('*').eq('meet_id',meetId).order('name'):{data:[]},
          user?client.from('rr_evidence').select('attempt_id,video_url').eq('meet_id',meetId):{data:[]},
          role.data==='director'?client.from('rr_backups').select('id,created_at').eq('meet_id',meetId).order('created_at',{ascending:false}):{data:[]},
          role.data==='director'?client.from('rr_meets').select('id,name').eq('owner_id',userId).is('aggregate_into',null).neq('id',meetId).order('name'):{data:[]},
        ]);
        if(mounted&&version===generation&&options.data) setAddons({options:options.data,entries:entries.data||[],evidence:evidence.data||[],backups:backups.data||[],platforms:platforms.data||[]});
      } catch(error){if(mounted&&version===generation)setMessage(error.message);}
    }
    void load();
    const channel=meetId ? client.channel('rr-meet-'+meetId)
      .on('postgres_changes',{event:'*',schema:'public',table:'rr_meets',filter:'id=eq.'+meetId},load)
      .on('postgres_changes',{event:'*',schema:'public',table:'rr_attempts',filter:'meet_id=eq.'+meetId},load)
      .subscribe(state=>{if(state==='SUBSCRIBED')void load();}) : null;
    const poll=setInterval(load,meetId?8000:30000);
    return ()=>{mounted=false;clearInterval(poll);if(channel)void client.removeChannel(channel);};
  },[user,userId,refresh]);
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),250);
    return ()=>clearInterval(timer);
  },[]);
  async function run(operation:()=>Promise<{error?:{message:string}|null}>,done:string) {
    if(busy) return;
    setBusy(true);setMessage('');
    try{
      const {error}=await operation();
      if(error) throw error;
      setMessage(done);reload(v=>v+1);
    }catch(error){setMessage(error.message);}
    finally{setBusy(false);}
  }
  const rpc=(name:string,args:Record<string,unknown>,done:string)=>run(()=>client.rpc(name,args),done);
  const auth = client&&!spectator&&!user ?
    panel('Staff sign-in',form(d=>run(async()=>{
      const email=text(d,'email');
      const password=String(d.get('password'));
      const redirect=new URL(location.href);redirect.hash='';
      return d.get('mode')==='register'
        ? client.auth.signUp({email,password,options:{emailRedirectTo:redirect.href}})
        : client.auth.signInWithPassword({email,password});
    },d.get('mode')==='register'?'Account created. Confirm your email if required.':'Signed in.'),
    input('email','Email',{type:'email',autoComplete:'email'}),input('password','Password',{type:'password',minLength:8,autoComplete:'current-password'}),
    button('Sign in',{name:'mode',value:'login',disabled:busy}),button('Create account',{name:'mode',value:'register',disabled:busy,className:''}))) : null;
  const directoryView=!meetId&&client ? h('div',{className:'cloud-layout'},
    panel('Available meets',directory.length?h('ul',{className:'cloud-list'},...directory.map(m=>h('li',{key:m.id},h('a',{href:link(m.id)},m.name)))):h('p',{className:'muted'},'No shared meets yet.')),
    user&&panel('Create shared meet',form(d=>run(async()=>{
      const created=await client.rpc('rr_create',{p_name:text(d,'name'),p_roster:d.get('import')?localRoster():[]});
      if(!created.error) location.assign(link(created.data));
      return created;
    },'Meet created.'),input('name','Meet name',{maxLength:90}),
    localRoster().length>0&&h('label',null,'Import local roster',h('input',{name:'import',type:'checkbox',defaultChecked:true})),
    button('Create meet',{disabled:busy})),
    localRoster().length
      ? h('p',{className:'muted cloud-note'},'Imports '+localRoster().length+' athletes and their opening weights. Scoring starts at attempt one.')
      : h('p',{className:'muted cloud-note'},'Create an empty meet for online registration, or open a ',h('a',{href:'./#your'},'local meet with a roster'),' first.'))) : null;
  const active=data?.attempts.find(a=>a.id===data.meet.active_attempt);
  const athleteById=new Map(data?.athletes.map(a=>[a.id,a]));
  const queue=data?.attempts.filter(a=>a.stage===data.meet.stage&&a.result===null&&athleteById.get(a.athlete_id)?.flight===data.meet.flight)
    .sort((a,b)=>(a.weight??Infinity)-(b.weight??Infinity)||(athleteById.get(a.athlete_id)?.lot||0)-(athleteById.get(b.athlete_id)?.lot||0))||[];
  const next=active||queue[0];
  const athlete=athleteById.get(next?.athlete_id);
  const seconds=active&&data.meet.deadline?Math.max(0,Math.ceil((Date.parse(data.meet.deadline)-now)/1000)):null;
  const last=data?.attempts.filter(a=>a.decided_at&&athleteById.get(a.athlete_id)?.flight===data.meet.flight)
    .sort((a,b)=>Date.parse(b.decided_at)-Date.parse(a.decided_at))[0];
  if(overlay) {
    return h('div',{className:'standalone '+overlay,role:'region','aria-label':'REP Report OBS browser source'},
      data ? broadcast(data,next,athlete,last,seconds) : h('span',{className:'sr',role:'status'},message||'Waiting for the shared meet.'));
  }
  const entry=addons?.entries.find(e=>e.user_id===userId);
  const registration=participant&&data&&addons ? h('div',{className:'cloud-layout'},
    panel('Lifter registration',
      entry&&h('p',{className:'badge'},'Entry '+entry.state),
      !user?h('p',{className:'muted'},'Sign in to submit or manage your entry.'):
      addons.options.registration_open&&entry?.state!=='accepted'?form(d=>rpc('rr_register',{p_meet:meetId,p_entry:{
        name:text(d,'name'),division:text(d,'division'),weightClass:text(d,'class'),bodyweight:Number(d.get('bodyweight')),
        squat:Number(d.get('squat')),bench:Number(d.get('bench')),deadlift:Number(d.get('deadlift')),
      }},'Entry submitted for review.'),
      input('name','Lifter name',{maxLength:70,defaultValue:entry?.name}),input('division','Division',{maxLength:40,defaultValue:entry?.division}),
      input('class','Weight class',{maxLength:24,defaultValue:entry?.weight_class}),
      ...[['bodyweight','Bodyweight'],['squat','Squat opener'],['bench','Bench opener'],['deadlift','Deadlift opener']].map(([name,label])=>
        input(name,label+' (kg)',{type:'number',min:.01,step:.01,defaultValue:entry?.[name]})),button('Submit entry',{disabled:busy})):
      h('p',{className:'muted'},entry?.state==='accepted'?'You are on the meet roster.':'Entries are closed.')),
    entry&&entry.state!=='declined'&&panel('Rack heights',form(d=>rpc('rr_rack',{p_meet:meetId,p_squat:text(d,'squat'),p_bench:text(d,'bench'),p_safety:text(d,'safety')},'Rack heights saved.'),
      input('squat','Squat rack',{required:false,maxLength:24,defaultValue:entry.squat_rack}),input('bench','Bench rack',{required:false,maxLength:24,defaultValue:entry.bench_rack}),
      input('safety','Bench safety',{required:false,maxLength:24,defaultValue:entry.bench_safety}),button('Save rack heights',{disabled:busy}))),
    entry?.state==='accepted'&&addons.options.virtual_enabled&&panel('Virtual attempt',
      form(d=>rpc('rr_video',{p_meet:meetId,p_stage:Number(d.get('stage')),p_url:text(d,'video')},'Video submitted for referee review.'),
        h('label',null,'Attempt',h('select',{name:'stage',required:true},...data.attempts.filter(a=>a.athlete_id===entry.athlete_id&&a.result===null)
          .sort((a,b)=>a.stage-b.stage).map(a=>h('option',{key:a.id,value:a.stage},skills[Math.floor(a.stage/3)]+' '+(a.stage%3+1))))),
        input('video','Video link (HTTPS)',{type:'url',maxLength:1500}),button('Submit video',{disabled:busy})))):null;
  const desk=data&&!spectator&&['director','desk'].includes(data.role);
  const isRef=data&&!spectator&&data.role?.startsWith('ref_');
  const current=data?panel('Platform',
    h('p',{className:'eyebrow'},'Flight '+data.meet.flight+(next?' · '+skills[Math.floor(next.stage/3)]+' · Attempt '+(next.stage%3+1):'')),
    h('h3',null,athlete?.name||'No attempts queued'),
    next&&h('p',null,(next.weight?number.format(next.weight)+' kg':'Weight pending')+(seconds===null?'':' · '+seconds+' s')),
    last&&h('p',{className:'muted'},'Last decision: '+(last.result?'Good lift':'No lift')+' · '+last.lights.map(v=>v?'White':'Red').join(' / '))):null;
  const deskPanel=desk?panel('Attempt desk',active ?
    h('div',{className:'cloud-stack'},h('p',null,'Waiting for all three referees.'),
      button('Reopen attempt',{disabled:busy,onClick:()=>rpc('rr_reset_attempt',{p_meet:meetId,p_attempt:active.id},'Attempt reopened. Previous votes cleared.')})) :
    h('div',{className:'cloud-stack'},
      form(d=>rpc('rr_prepare',{p_meet:meetId,p_flight:text(d,'flight')},'Flight selected.'),
        h('label',null,'Flight',h('select',{name:'flight',defaultValue:data.meet.flight,key:data.meet.flight},...[...new Set(data.athletes.map(a=>a.flight))].sort().map(f=>h('option',{key:f},f)))),
        button('Select flight',{disabled:busy})),
      next&&h('div',{key:next.id},form(d=>rpc('rr_prepare',{p_meet:meetId,p_flight:data.meet.flight,p_attempt:next.id,p_weight:Number(d.get('weight'))},'Attempt opened.'),
        input('weight','Bar weight (kg)',{type:'number',min:.01,step:.01,defaultValue:next.weight??''}),button('Open attempt and start clock',{disabled:busy}))))):null;
  const selectedVideo=addons?.evidence.find(e=>e.attempt_id===(active||next)?.id)?.video_url;
  const videoLink=selectedVideo?h('a',{href:selectedVideo,target:'_blank',rel:'noopener noreferrer'},'Watch submitted attempt video'):null;
  const refPanel=isRef?panel(roleNames[data.role],videoLink,active?h('div',{className:'controls'},
    ...[true,false].map(passed=>button(passed?'White · Good lift':'Red · No lift',{key:String(passed),disabled:busy,
      onClick:()=>rpc('rr_vote',{p_meet:meetId,p_attempt:active.id,p_passed:passed},'Vote submitted. The first vote from each referee counts.')}))):h('p',null,'Waiting for the attempt desk.')):null;
  const director=data&&!spectator&&data.role==='director'?panel('Meet director',
    h('div',{className:'cloud-stack'},h('p',null,data.meet.is_public?'Spectator access is public.':'This meet is private.'),
      button(data.meet.is_public?'Make private':'Publish scoreboard',{disabled:busy,onClick:()=>rpc('rr_manage',{p_meet:meetId,p_public:!data.meet.is_public},'Visibility updated.')}),
      data.meet.is_public&&h('a',{className:'cloud-url',href:link(meetId,'scoreboard')},link(meetId,'scoreboard')),
      data.meet.is_public&&h('section',{className:'cloud-stack','aria-label':'OBS browser sources'},
        h('h3',null,'OBS browser sources'),
        h('div',{className:'controls'},...['standard','vertical'].map(mode=>
          h('a',{key:mode,className:'button',href:overlayLink(meetId,mode),target:'_blank',rel:'noopener'},
            mode==='standard'?'Open lower third':'Open vertical scoreboard'))),
        h('p',{className:'muted'},'Use each link as a Browser Source in OBS. The graphics track this meet’s live score.')),
      form(d=>rpc('rr_manage',{p_meet:meetId,p_public:data.meet.is_public,p_email:text(d,'email'),p_role:text(d,'role')},'Staff role assigned.'),
        input('email','Confirmed staff email',{type:'email'}),h('label',null,'Staff role',h('select',{name:'role'},...Object.entries(roleNames).filter(([r])=>r!=='director').map(([r,label])=>h('option',{key:r,value:r},label)))),
        button('Assign role',{disabled:busy})))):null;
  const meetTools=director&&addons?panel('Meet tools',
    h('div',{className:'cloud-stack'},
      form(d=>rpc('rr_options',{p_meet:meetId,p_registration:!!d.get('registration'),p_virtual:!!d.get('virtual'),p_parent:text(d,'parent')||null},'Meet tools updated.'),
        h('label',null,'Online registration',h('input',{type:'checkbox',name:'registration',defaultChecked:addons.options.registration_open})),
        h('label',null,'Virtual attempts',h('input',{type:'checkbox',name:'virtual',defaultChecked:addons.options.virtual_enabled})),
        h('label',null,'Combine under main platform',h('select',{name:'parent',defaultValue:addons.options.aggregate_into||''},
          h('option',{value:''},'Standalone platform'),...addons.platforms.map(p=>h('option',{key:p.id,value:p.id},p.name)))),
        button('Save settings',{disabled:busy})),
      data.meet.is_public&&h('div',{className:'controls'},h('a',{className:'button',href:link(meetId,'registration')},'Lifter registration and rack heights'),
        h('a',{className:'button',href:link(addons.options.aggregate_into||meetId,'combined')},'Combined platform standings')),
      ...addons.entries.filter(e=>e.state==='pending').map(e=>h('section',{key:e.id,className:'cloud-note'},
        h('h3',null,e.name+' · '+e.division+' / '+e.weight_class),
        h('p',{className:'muted'},e.bodyweight+' kg · Openers '+[e.squat,e.bench,e.deadlift].join(' / ')+' kg'),
        form(d=>rpc('rr_review_entry',{p_meet:meetId,p_entry:e.id,p_accept:d.get('review')==='accept',p_flight:text(d,'flight')},'Entry reviewed.'),
          input('flight','Flight',{defaultValue:data.meet.flight,maxLength:12}),button('Approve',{name:'review',value:'accept',disabled:busy}),
          h('button',{name:'review',value:'decline',disabled:busy},'Decline')))),
      h('div',{className:'controls'},button('Save cloud backup',{disabled:busy,onClick:()=>rpc('rr_backup',{p_meet:meetId},'Backup saved.')})),
      ...addons.backups.map(b=>h('div',{key:b.id,className:'controls'},
        h('span',null,new Date(b.created_at).toLocaleString()),
        h('button',{disabled:busy,onClick:()=>run(async()=>{
          const r=await client.from('rr_backups').select('snapshot').eq('id',b.id).single();
          if(!r.error)downloadSnapshot(r.data.snapshot);
          return r;
        },'Backup downloaded.')},'Download JSON'))))):null;
  const rackSheet=desk&&addons?.entries.some(e=>e.state==='accepted')?panel('Rack heights',
    h('ul',{className:'cloud-list'},...addons.entries.filter(e=>e.state==='accepted').map(e=>h('li',{key:e.id},
      e.name+' · Squat '+(e.squat_rack||'—')+' · Bench '+(e.bench_rack||'—')+' · Safety '+(e.bench_safety||'—'))))):null;
  return h(React.Fragment,null,
    h('header',{className:'top cloud-header'},
      h('div',{className:'brand-lockup'},h('a',{className:'brand',href:'./#your','aria-label':'REP Report'},wordmark()),association),
      h('nav',{className:'nav','aria-label':'Shared meet navigation'},h('a',{href:'./cloud.html','aria-current':'page'},'Shared meets'),h('a',{href:'./#desk'},'Local meet desk')),
      user&&!spectator&&h('details',{className:'site-menu cloud-account'},h('summary',null,'Staff account'),
        h('div',{className:'cloud-account-menu'},h('p',{className:'muted'},user),
          h('button',{disabled:busy,onClick:()=>run(()=>client.auth.signOut(),'Signed out.')},'Sign out')))),
    h('div',{className:'hero'},h('h1',null,combined?'Combined platform standings':data?.meet.name||'Shared meets')),
    !spectator&&configuration(),
    !client&&h('p',{className:'pad muted'},'Connect a Supabase project to use shared scoring.'),
    h('p',{className:message?'cloud-status':'sr',role:'status'},message),
    h('div',{className:'cloud-stack'},directoryView,
      participant?registration:combined?(data&&results(data)):
      h(React.Fragment,null,h('div',{className:'cloud-layout'},current,director,deskPanel,refPanel,meetTools,rackSheet),
        desk&&videoLink&&panel('Current video',videoLink),data&&results(data,next)),auth));
}
if(overlay) document.documentElement.classList.add('source');
createRoot(document.getElementById('cloud')).render(h(App));
