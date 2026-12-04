// Browser single-page entry. Node 24 strips the types to produce cloud.mjs.
import React, {useEffect,useState} from 'https://esm.sh/react@19.1.1';
import {createRoot} from 'https://esm.sh/react-dom@19.1.1/client?deps=react@19.1.1';
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {projectUrl,publishableKey} from './cloud-config.mjs?v=connected';

                                                                                                                                       
                                                                                                                            
                                                                                                                                                    
                                                                            
                                                                                    
                                                      

const h=React.createElement;
const params=new URLSearchParams(location.search);
const meetId=params.get('meet');
const spectator=params.get('view')==='scoreboard';
const skills=['Squat','Bench','Deadlift'];
const roleNames={director:'Meet director',desk:'Attempt desk',ref_left:'Left referee',ref_center:'Center referee',ref_right:'Right referee'};
const configKey='rr-cloud-config-v1';
const local=JSON.parse(localStorage.getItem(configKey)||'{}');
const url=projectUrl||local.url;
const key=publishableKey||local.key;
const client=url&&key ? createClient(url,key) : null;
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
const text=(data         , field       )=>String(data.get(field)||'').trim();
const panel=(title       ,...children                  )=>h('section',{className:'panel pad cloud-panel'},h('h2',null,title),...children);
const form=(action           ,...children                  )=>h('form',{className:'fields',onSubmit:(event                                 )=>{
  event.preventDefault();
  void action(new FormData(event.currentTarget,(event.nativeEvent               ).submitter));
}},...children);
const input=(name       ,label       ,props                       ={})=>h('label',null,label,h('input',{name,required:true,...props}));
const button=(label       , props                       ={})=>h('button',{className:'primary',...props},label);
function link(id       ,view        ) {
  const target=new URL('./cloud.html',location.href);
  target.searchParams.set('meet',id);
  if(view) target.searchParams.set('view',view);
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
function standings(data         ) {
  return data.athletes.map(athlete=>{
    const recorded=data.attempts.filter(a=>a.athlete_id===athlete.id && a.result===true);
    const best=skills.map((_,i)=>Math.max(0,...recorded.filter(a=>Math.floor(a.stage/3)===i).map(a=>a.weight||0)));
    return {...athlete,best,total:best.every(Boolean)?best.reduce((a,b)=>a+b,0):0};
  }).sort((a,b)=>b.total-a.total||a.bodyweight-b.bodyweight||a.lot-b.lot);
}
function results(data         ,active         ) {
  const ranks=new Map               ();
  return h('section',{className:'panel cloud-score'},h('div',{className:'head'},h('h2',null,'Live scoreboard')),
    h('div',{className:'table-wrap'},h('table',null,h('thead',null,h('tr',null,...['Place','Athlete','Division','SQ','BP','DL','Total (kg)'].map(v=>h('th',{key:v,scope:'col'},v)))),
    h('tbody',null,...standings(data).map(a=>{
      const group=a.division+' / '+a.weight_class;
      const rank=(ranks.get(group)||0)+1;
      if(a.total) ranks.set(group,rank);
      return h('tr',{key:a.id,className:a.id===active?.athlete_id?'active':''},h('td',null,a.total?rank:'—'),h('th',{scope:'row'},a.name),
        h('td',null,group),...a.best.map((v,i)=>h('td',{key:i},v?number.format(v):'—')),h('td',{className:'total'},a.total?number.format(a.total):'—'));
    })))));
}
function App() {
  const [user,setUser]=useState             (null);
  const [data,setData]=useState               (null);
  const [directory,setDirectory]=useState        ([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [refresh,reload]=useState(0);
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{
    if(!client||spectator) return;
    const {data:auth}=client.auth.onAuthStateChange((_,session)=>setUser(session?.user.email||null));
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
        if(mounted&&version===generation) setData({meet:meet.data,athletes:athletes.data,attempts:all,role:role.data});
      } catch(error){if(mounted&&version===generation)setMessage(error.message);}
    }
    void load();
    const channel=meetId ? client.channel('rr-meet-'+meetId)
      .on('postgres_changes',{event:'*',schema:'public',table:'rr_meets',filter:'id=eq.'+meetId},load)
      .on('postgres_changes',{event:'*',schema:'public',table:'rr_attempts',filter:'meet_id=eq.'+meetId},load)
      .subscribe(state=>{if(state==='SUBSCRIBED')void load();}) : null;
    const poll=setInterval(load,meetId?8000:30000);
    return ()=>{mounted=false;clearInterval(poll);if(channel)void client.removeChannel(channel);};
  },[user,refresh]);
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),250);
    return ()=>clearInterval(timer);
  },[]);
  async function run(operation                                            ,done       ) {
    if(busy) return;
    setBusy(true);setMessage('');
    try{
      const {error}=await operation();
      if(error) throw error;
      setMessage(done);reload(v=>v+1);
    }catch(error){setMessage(error.message);}
    finally{setBusy(false);}
  }
  const rpc=(name       ,args                       ,done       )=>run(()=>client.rpc(name,args),done);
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
      const created=await client.rpc('rr_create',{p_name:text(d,'name'),p_roster:localRoster()});
      if(!created.error) location.assign(link(created.data));
      return created;
    },'Meet created.'),input('name','Meet name',{maxLength:90}),button('Create meet',{disabled:busy||!localRoster().length})),
    localRoster().length
      ? h('p',{className:'muted cloud-note'},'Imports '+localRoster().length+' athletes and their opening weights. Scoring starts at attempt one.')
      : h('p',{className:'muted cloud-note'},'Open a ',h('a',{href:'./#your'},'local meet with a roster'),' to import its athletes.'))) : null;
  const active=data?.attempts.find(a=>a.id===data.meet.active_attempt);
  const athleteById=new Map(data?.athletes.map(a=>[a.id,a]));
  const queue=data?.attempts.filter(a=>a.stage===data.meet.stage&&a.result===null&&athleteById.get(a.athlete_id)?.flight===data.meet.flight)
    .sort((a,b)=>(a.weight??Infinity)-(b.weight??Infinity)||(athleteById.get(a.athlete_id)?.lot||0)-(athleteById.get(b.athlete_id)?.lot||0))||[];
  const next=active||queue[0];
  const athlete=athleteById.get(next?.athlete_id);
  const seconds=active&&data.meet.deadline?Math.max(0,Math.ceil((Date.parse(data.meet.deadline)-now)/1000)):null;
  const last=data?.attempts.filter(a=>a.decided_at&&athleteById.get(a.athlete_id)?.flight===data.meet.flight)
    .sort((a,b)=>Date.parse(b.decided_at)-Date.parse(a.decided_at))[0];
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
  const refPanel=isRef?panel(roleNames[data.role],active?h('div',{className:'controls'},
    ...[true,false].map(passed=>button(passed?'White · Good lift':'Red · No lift',{key:String(passed),disabled:busy,
      onClick:()=>rpc('rr_vote',{p_meet:meetId,p_attempt:active.id,p_passed:passed},'Vote submitted. The first vote from each referee counts.')}))):h('p',null,'Waiting for the attempt desk.')):null;
  const director=data&&!spectator&&data.role==='director'?panel('Meet director',
    h('div',{className:'cloud-stack'},h('p',null,data.meet.is_public?'Spectator access is public.':'This meet is private.'),
      button(data.meet.is_public?'Make private':'Publish scoreboard',{disabled:busy,onClick:()=>rpc('rr_manage',{p_meet:meetId,p_public:!data.meet.is_public},'Visibility updated.')}),
      data.meet.is_public&&h('a',{className:'cloud-url',href:link(meetId,'scoreboard')},link(meetId,'scoreboard')),
      form(d=>rpc('rr_manage',{p_meet:meetId,p_public:data.meet.is_public,p_email:text(d,'email'),p_role:text(d,'role')},'Staff role assigned.'),
        input('email','Confirmed staff email',{type:'email'}),h('label',null,'Staff role',h('select',{name:'role'},...Object.entries(roleNames).filter(([r])=>r!=='director').map(([r,label])=>h('option',{key:r,value:r},label)))),
        button('Assign role',{disabled:busy})))):null;
  return h(React.Fragment,null,
    h('header',{className:'top cloud-header'},
      h('div',{className:'brand-lockup'},h('a',{className:'brand',href:'./#your','aria-label':'REP Report'},wordmark()),association),
      h('nav',{className:'nav','aria-label':'Shared meet navigation'},h('a',{href:'./cloud.html','aria-current':'page'},'Shared meets'),h('a',{href:'./#desk'},'Local meet desk')),
      user&&!spectator&&h('details',{className:'site-menu cloud-account'},h('summary',null,'Staff account'),
        h('div',{className:'cloud-account-menu'},h('p',{className:'muted'},user),
          h('button',{disabled:busy,onClick:()=>run(()=>client.auth.signOut(),'Signed out.')},'Sign out')))),
    h('div',{className:'hero'},h('h1',null,data?.meet.name||'Shared meets')),
    !spectator&&configuration(),
    !client&&h('p',{className:'pad muted'},'Connect a Supabase project to use shared scoring.'),
    h('p',{className:message?'cloud-status':'sr',role:'status'},message),
    h('div',{className:'cloud-stack'},directoryView,h('div',{className:'cloud-layout'},current,director,deskPanel,refPanel),data&&results(data,next),auth));
}
createRoot(document.getElementById('cloud')).render(h(App));
