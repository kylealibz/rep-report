import { lifts, key, demo, currentRound, queue, advance, standings, divisionOf, record } from './engine.mjs';

const app = document.querySelector('#app');
const params = new URLSearchParams(location.search);
const overlay = params.get('overlay');
const links = [['your','Meets'], ['desk','Meet desk'], ['live','Live board'], ['roster','Roster'], ['studio','Broadcast']];
const directories = [['upcoming','Upcoming Meets'], ['recent','Recent Meets'], ['your','Your Meets'], ['archived','Archived Meets']];
const guides = {
  features: ['Features', [
    ['Meet directory', 'Schedule multiple meets, search by name or venue, and reopen previous results. Your Meets lists current and completed meets. Archived Meets keeps older results available.'],
    ['Scoring and results', 'Register athletes, assign flights, manage attempt order, record referee votes, and follow standings by division.'],
    ['Broadcast', 'Use a standard lower third or a vertical scoreboard. Both support a custom theme and association logo.'],
  ]],
  faq: ['FAQ', [
    ['Where are my meets saved?', 'Meet data is saved in this browser profile. If you clear this site’s storage, the locally saved meets and branding are removed.'],
    ['Can spectators see my scoring from another device?', 'The development preview uses browser-local data. Live Board and browser sources reflect changes across tabs in the same profile.'],
    ['How are totals calculated?', 'The best successful squat, bench and deadlift are added together. A competition total requires a successful attempt in all three disciplines. In this preview, tied totals are ordered by bodyweight and then lot number.'],
  ]],
  director: ['Meet Director Instructions', [
    ['Create the meet', 'Open Your Meets, create a meet, then set its date and status in Roster. A scheduled meet appears in Upcoming Meets.'],
    ['Set up the roster', 'Add each athlete’s division, class, bodyweight, flight, lot number and three opening weights. Choose the active flight in Meet Desk.'],
    ['Score and close', 'Start the clock, enter the bar weight and three referee decisions, and record the attempt. After all flights finish, mark the meet completed in Roster. Archive it from the meet directory when you want it out of your working list.'],
    ['Set up broadcast', 'In Broadcast, edit the theme and logo, then open the lower third or vertical browser source. A separate OBS profile has independent storage.'],
  ]],
  coach: ['Coach / Lifter Instructions', [
    ['Find a meet', 'Search the meet directory by name or venue. Open Live Board for the active lifter, lifting order, standings and attempt history.'],
    ['Check your entry', 'Ask the meet director to verify your class, bodyweight, flight and opening weights. Submit changes and subsequent attempt weights to the scoring desk.'],
    ['Read the score', 'The Live Board shows recorded attempts for each discipline. A filled dot marks a good lift, an outlined dot marks a no lift, and a dash marks a pending attempt. Use the division filter to see your class.'],
  ]],
  changelog: ['Changelog', [
    ['Meet directory release', 'Added scheduling, separate saved meets, status filters, archiving and restoration, plus guides and theme shortcuts.'],
    ['Broadcast update', 'Added editable branding, association logo uploads, a compact standings tower and a traditional lower third.'],
    ['Initial preview', 'Released the scoring desk, roster, spectator scoreboard and both browser sources.'],
  ]],
  contact: ['Contact', [['Report a problem or request a feature', 'Use the project’s GitHub Issues page. Include the affected screen, what you expected, and what happened.']]],
};
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const kg = n => n == null ? '—' : Number(n).toLocaleString('en', {maximumFractionDigits:2});
const page = () => location.hash.slice(1) || 'your';
const libraryKey = 'rep-report-library-v1';
let library = readLibrary();
let meet = library.meets.find(item=>item.id === library.active);
let group = '';
let status = '';
let query = '';
const brandingKey = 'rep-report-branding-v1';
const defaults = { theme: 'graphite', accent: '#d3ff5f', good: '#26734d', bad: '#a62c40', logo: '' };
const themes = ['graphite', 'midnight', 'light'];
let branding = readBranding();

function readBranding() {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(brandingKey)) }; }
  catch { return { ...defaults }; }
}
function saveBranding(next) {
  try {
    localStorage.setItem(brandingKey, JSON.stringify(next));
    branding = next;
    status = 'Branding saved.';
  } catch { status = 'Branding could not be saved. Try a smaller logo.'; }
  render();
}
function wordmark() {
  return '<span class="rep-seal" aria-hidden="true"><span class="rep-bar"><i></i><b>REP</b><i></i></span><span class="rep-report">REPORT</span></span>';
}
function association() {
  return branding.logo ? '<img class="association" src="'+escape(branding.logo)+'" alt="Association logo">' : '';
}
function brandingForm() {
  return '<section class="panel section"><div class="head"><h2>Branding</h2></div><form id="branding" class="pad fields">'+
    '<label>Theme<select name="theme">'+themes.map(theme=>'<option value="'+theme+'" '+(branding.theme === theme ? 'selected' : '')+'>'+theme[0].toUpperCase()+theme.slice(1)+'</option>').join('')+'</select></label>'+
    [['accent','Accent'],['good','Good lift'],['bad','No lift']].map(([name,label])=>'<label>'+label+'<input type="color" name="'+name+'" value="'+escape(branding[name])+'"></label>').join('')+
    '<label>Association logo (PNG or JPG)<input name="logo" type="file" accept="image/png,image/jpeg"></label>'+
    '<button class="primary">Save branding</button>'+(branding.logo ? '<button type="button" data-action="remove-logo">Remove logo</button>' : '')+
    '<button type="button" data-action="default-branding">Restore defaults</button><small>Saved in this browser profile.</small></form><p id="brand-status" class="pad" role="status" hidden></p></section>';
}
async function readLogo(file) {
  if (!['image/png','image/jpeg'].includes(file.type)) throw new Error('Choose a PNG or JPG image.');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(file.type, 0.9);
  } finally { bitmap.close(); }
}

function readLibrary() {
  try {
    const saved = JSON.parse(localStorage.getItem(libraryKey));
    if (saved?.meets?.some(item=>item.id === saved.active)) return saved;
    const prior = JSON.parse(localStorage.getItem(key));
    if (prior) return {active:'first', meets:[{ ...prior, id:'first', state:'active', date:'' }]};
  } catch {}
  return {active:'demo', meets:[sample()]};
}
function sample() {
  return { ...demo(), id:'demo', state:'active', date:'' };
}
function save() {
  const index = library.meets.findIndex(item=>item.id === meet.id);
  if (index < 0) library.meets.push(meet);
  else library.meets[index] = meet;
  library.active = meet.id;
  persistLibrary();
}
function persistLibrary() {
  try { localStorage.setItem(libraryKey, JSON.stringify(library)); }
  catch { status = 'Meet changes could not be saved. They will last until reload.'; }
  render();
}
const states = [['scheduled','Scheduled'], ['active','In progress'], ['completed','Completed']];
const labelFor = state => states.find(([id])=>id === state)?.[1] || 'In progress';
const dateFor = date => date ? new Date(date+'T12:00:00').toLocaleDateString(undefined,{dateStyle:'medium'}) : 'Date TBD';
function stateOptions(selected) {
  return states.map(([id,label])=>'<option value="'+id+'" '+(selected === id ? 'selected' : '')+'>'+label+'</option>').join('');
}
function createForm() {
  return '<form id="meet" class="pad fields"><label>Meet name<input name="name" required maxlength="90"></label><label>Venue<input name="venue" maxlength="90"></label>'+
    '<label>Meet date<input name="date" type="date"></label><label>Status<select name="state">'+stateOptions('scheduled')+'</select></label><button class="primary">Create meet</button></form>';
}
function directoryPage(view) {
  return '<nav class="directory-tabs" aria-label="Meet categories">'+directories.map(([id,label])=>
    '<a href="#'+id+'" '+(id === view ? 'aria-current="page"' : '')+'>'+label+'</a>').join('')+'</nav>'+
    '<section class="panel"><div class="head"><label>Search meets<input id="meet-search" type="search" placeholder="Name or venue" value="'+escape(query)+'"></label><p id="meet-count" class="muted" aria-live="polite"></p></div>'+
    '<div id="meet-list" class="meet-grid pad"></div></section>'+
    (view === 'your' ? '<section class="panel section"><div class="head"><h2>Create a meet</h2><button data-action="demo">Open demo</button></div>'+createForm()+'</section>' : '');
}
function renderMeetList(view) {
  const list = document.querySelector('#meet-list');
  if (!list) return;
  const visible = library.meets.filter(item=>{
    if (view === 'archived' ? !item.archived : item.archived) return false;
    if (view === 'upcoming' && item.state !== 'scheduled') return false;
    if (view === 'recent' && item.state !== 'completed') return false;
    return (item.name+' '+item.venue).toLowerCase().includes(query.trim().toLowerCase());
  }).sort((a,b)=>view === 'upcoming' ? (a.date || '9999').localeCompare(b.date || '9999') : (b.date || '').localeCompare(a.date || ''));
  document.querySelector('#meet-count').textContent = visible.length+' '+(visible.length === 1 ? 'meet' : 'meets');
  list.innerHTML = visible.map(item=>'<article class="meet-card"><span class="badge">'+(item.archived ? 'Archived' : item.demo ? 'Demo' : labelFor(item.state))+'</span>'+
    '<h2>'+escape(item.name)+'</h2><p class="muted">'+escape(dateFor(item.date))+' · '+escape(item.venue || 'Venue TBD')+'</p><p class="muted">'+item.athletes.length+' athletes</p>'+
    '<div class="controls"><button class="primary" data-open="'+escape(item.id)+'" data-view="'+(item.archived || item.state === 'completed' ? 'live' : 'desk')+'">'+(item.archived || item.state === 'completed' ? 'View results' : 'Open meet')+'</button>'+
    '<button data-archive="'+escape(item.id)+'">'+(item.archived ? 'Restore' : 'Archive')+'</button></div></article>').join('') ||
    '<p class="muted">'+(query.trim() ? 'No meets match your search.' : 'No '+(view === 'your' ? 'saved' : view === 'recent' ? 'completed' : view) +' meets yet.')+'</p>';
}
function helpPage(view) {
  const [, entries] = guides[view];
  return '<div class="guide-grid">'+entries.map(([title,copy])=>view === 'faq' ?
    '<details class="panel pad"><summary>'+title+'</summary><p>'+copy+'</p></details>' :
    '<section class="panel pad"><h2>'+title+'</h2><p>'+copy+'</p>'+
    (view === 'contact' ? '<a class="button primary" href="https://github.com/kylealibz/rep-report/issues">Open GitHub Issues</a>' : '')+'</section>').join('')+'</div>';
}
function refLights(decisions = []) {
  return '<span class="lights" aria-label="' + (decisions.join(', ') || 'Awaiting decisions') + '">' +
    [0,1,2].map(i => '<i class="light ' + (decisions[i] || '') + '"></i>').join('') + '</span>';
}
function clock() { return '<span class="clock" data-clock>1:00</span>'; }
function countdown() {
  const seconds = meet.deadline ? Math.max(0, Math.ceil((meet.deadline - Date.now()) / 1000)) : 60;
  document.querySelectorAll('[data-clock]').forEach(node => {
    node.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0');
  });
}
function board({ small = false, details = true, filter = group } = {}) {
  const athletes = standings(meet, filter);
  const active = queue(meet)[0];
  if (!athletes.length) return '<p class="pad muted">No athletes in this view.</p>';
  return '<div class="table-wrap"><table><thead><tr><th scope="col">Place</th><th scope="col">Athlete</th>' +
    (details ? ['SQ','BP','DL'].map(l => '<th scope="col">'+l+'</th>').join('') : '') +
    '<th scope="col">Total</th></tr></thead><tbody>' + athletes.map(a => {
      const change = meet.movement[a.id];
      return '<tr class="' + (a.id === active?.id ? 'active' : '') + '"><td>' + (a.rank ?? '—') +
        (change ? ' <span class="movement" aria-label="'+ (change > 0 ? 'Up ' : 'Down ') + Math.abs(change)+' places">' + (change > 0 ? '▲' : '▼') + Math.abs(change) + '</span>' : '') +
        '</td><td><strong>' + escape(a.name) + '</strong>' + (small ? '' : '<br><small>' + escape(divisionOf(a)) + ' · Flight '+escape(a.flight)+'</small>') +
        '</td>' + (details ? a.best.map(n => '<td>'+kg(n || null)+'</td>').join('') : '') +
        '<td class="total">'+kg(a.total)+'</td></tr>';
    }).join('') + '</tbody></table></div>';
}
function filters() {
  const groups = [...new Set(meet.athletes.map(divisionOf))];
  return '<select id="division" aria-label="Filter by division"><option value="">All divisions</option>' + groups.map(g =>
    '<option value="'+escape(g)+'" '+(group === g ? 'selected' : '')+'>'+escape(g)+'</option>').join('')+'</select>';
}
function platform(operator) {
  const [active, ...next] = queue(meet);
  const { lift, round } = currentRound(meet);
  const attempt = active?.attempts[lift][round];
  return '<section class="panel hero-panel"><div class="head"><span class="eyebrow">On the platform</span><span class="badge">Flight '+escape(meet.flight)+'</span></div>'+
    '<div class="pad platform">'+(active ? '<div><small>'+lifts[lift]+' · Attempt '+(round+1)+' of 3</small><h2>'+escape(active.name)+'</h2><p class="muted">'+escape(divisionOf(active))+'</p></div><div class="big">'+kg(attempt.weight)+' <small>kg</small></div>' :
    '<h2>'+(meet.position >= 9 ? 'Flight complete' : 'Add athletes to start')+'</h2>')+'</div>'+
    (active && operator ? '<form id="judge" class="pad fields"><input type="hidden" name="athlete" value="'+escape(active.id)+'"><label>Bar weight (kg)<input name="weight" type="number" min="0.01" step="0.01" required value="'+(attempt.weight ?? '')+'"></label>'+
    [1,2,3].map(i=>'<label>Referee '+i+'<select name="ref'+i+'"><option value="good">White</option><option value="bad">Red</option></select></label>').join('')+
    '<button class="primary">Record attempt</button></form>' : '') +
    '<div class="head"><div class="controls">'+clock()+(active && operator ? '<button data-action="timer">Start 60s</button><button data-action="reset-clock">Reset</button>' : '')+'</div><small>Last decision '+refLights(meet.last?.lights)+'</small></div>'+
    '<div class="pad"><small>UP NEXT</small><p>'+ (next.length ? next.slice(0,3).map(a=>escape(a.name)+' · '+kg(a.attempts[lift][round].weight)+' kg').join(' / ') : '—')+'</p></div></section>';
}
function history() {
  const athletes = meet.athletes.filter(a => !group || divisionOf(a) === group);
  const heading = '<div class="head"><h2 id="attempt-history-title">Attempt history</h2>'+
    (athletes.length ? '<div class="history-meta"><span>Weights in kg</span><span><i class="history-mark history-good" aria-hidden="true"></i>Good lift</span><span><i class="history-mark history-bad" aria-hidden="true"></i>No lift</span><span><i class="history-mark history-pending" aria-hidden="true"></i>Pending</span></div>' : '')+'</div>';
  const content = athletes.length ? '<div class="table-wrap history-scroll" role="region" aria-label="Attempt history table" tabindex="0">'+
    '<table class="history-table"><caption class="sr">Attempt weights in kilograms</caption><colgroup span="1"></colgroup>'+
    lifts.map(()=>'<colgroup span="3"></colgroup>').join('')+
    '<thead><tr><th scope="col" rowspan="2" class="history-athlete">Athlete</th>'+
    lifts.map(lift=>'<th scope="colgroup" colspan="3" class="history-lift">'+lift+'</th>').join('')+
    '</tr><tr>'+lifts.map(()=>[1,2,3].map(round=>'<th scope="col"><span class="sr">Attempt </span>'+round+'</th>').join('')).join('')+'</tr></thead><tbody>'+
    athletes.map(a=>'<tr><th scope="row" class="history-athlete">'+escape(a.name)+'</th>'+
      a.attempts.flat().map(attempt=>{
        const result = attempt.result === 'good' ? 'good' : attempt.result === 'bad' ? 'bad' : 'pending';
        const label = {good:'Good lift', bad:'No lift', pending:'Pending'}[result];
        return '<td><span class="history-value history-'+result+'"><i class="history-mark history-'+result+'" aria-hidden="true"></i><span class="sr">'+label+(attempt.weight == null ? '' : ', ')+'</span>'+
          (attempt.weight == null ? '' : '<span>'+kg(attempt.weight)+'</span>')+'</span></td>';
      }).join('')+'</tr>').join('')+
    '</tbody></table></div>' : '<p class="pad muted">No athletes to show for this division.</p>';
  return '<section class="panel section history-panel" aria-labelledby="attempt-history-title">'+heading+content+'</section>';
}
function roster() {
  return '<section class="panel"><div class="head"><h2>Meet setup</h2></div><form id="meet-details" class="pad fields"><label>Meet name<input name="name" required maxlength="90" value="'+escape(meet.name)+'"></label><label>Venue<input name="venue" maxlength="90" value="'+escape(meet.venue)+'"></label><label>Meet date<input name="date" type="date" value="'+escape(meet.date)+'"></label><label>Status<select name="state">'+stateOptions(meet.state)+'</select></label><button class="primary">Save meet details</button></form></section>'+
    '<section class="panel section"><div class="head"><h2>Athlete roster</h2><span class="muted">'+meet.athletes.length+' athletes</span></div>'+
    '<form id="athlete" class="pad fields"><label>Athlete name<input name="name" required maxlength="70"></label><label>Division<input name="division" required value="Open" maxlength="30"></label>'+
    '<label>Class<input name="class" required placeholder="76 kg" maxlength="20"></label><label>Weigh-in (kg)<input name="body" type="number" min="1" step="0.01" required></label>'+
    '<label>Flight<input name="flight" required value="'+escape(meet.flight)+'" maxlength="12"></label><label>Lot<input name="lot" type="number" min="1" required></label>'+
    lifts.map(l=>'<label>'+l+' opener<input name="'+l+'" type="number" required min="0.01" step="0.01"></label>').join('')+
    '<button class="primary">Add athlete</button></form><div class="table-wrap"><table><thead><tr><th>Lot</th><th>Athlete</th><th>Division / class</th><th>Body weight</th><th>Flight</th></tr></thead><tbody>'+
    meet.athletes.map(a=>'<tr><td>'+a.lot+'</td><td>'+escape(a.name)+'</td><td>'+escape(divisionOf(a))+'</td><td>'+kg(a.body)+' kg</td><td>'+escape(a.flight)+'</td></tr>').join('')+'</tbody></table></div></section>';
}
function broadcast(mode, filter, details) {
  const active = queue(meet)[0];
  const { lift, round } = currentRound(meet);
  const last = meet.last;
  const resultLabel = last && (last.result === 'good' ? 'Good lift' : 'No lift');
  const attemptCells = (attempts, current = -1) => (attempts || [null,null,null]).map((attempt, i) => {
    const state = attempt?.result || (i === current ? 'waiting' : '');
    const label = attempt?.result === 'good' ? 'good lift' : attempt?.result === 'bad' ? 'no lift' : i === current ? 'current attempt' : 'pending';
    return '<span class="lift-cell '+state+'" aria-label="Attempt '+(i+1)+', '+kg(attempt?.weight)+' kg, '+label+'">'+kg(attempt?.weight)+'</span>';
  }).join('');
  if (mode === 'vertical') {
    const division = filter || (active ? divisionOf(active) : divisionOf(standings(meet)[0] ?? {division:'',weightClass:''}));
    const rows = standings(meet, division);
    return '<section class="tower" aria-label="Vertical standings"><div class="tower-brand">'+(association() || wordmark())+'</div>'+
      '<h2 class="tower-class">'+escape(rows.length ? division : 'Standings')+'</h2>'+
      (last && rows.some(a=>a.id === last.athleteId || (!last.athleteId && a.name === last.name)) ? '<div class="tower-verdict '+last.result+'">'+refLights(last.lights)+'<span>'+resultLabel+' · '+escape(last.name)+'</span></div>' : '')+
      '<ol class="tower-list">'+rows.map(a=>{
        const onDeck = a.id === active?.id;
        const movement = meet.movement[a.id];
        return '<li class="tower-entry '+(onDeck ? 'on-platform' : '')+(movement ? ' moved' : '')+'"><div class="tower-row">'+
          '<span class="tower-rank">'+(a.rank ?? '—')+'</span><strong>'+escape(a.name)+'</strong>'+
          (movement ? '<span class="rank-change '+(movement > 0 ? 'up' : 'down')+'" aria-label="'+(movement > 0 ? 'Up ' : 'Down ')+Math.abs(movement)+'">'+(movement > 0 ? '▲' : '▼')+Math.abs(movement)+'</span>' : '')+
          '<span class="tower-total">'+kg(a.total)+'</span></div>'+
          (onDeck && details ? '<div class="tower-attempts"><span>'+lifts[lift]+'</span>'+attemptCells(a.attempts[lift], round)+'</div>' : '')+'</li>';
      }).join('')+'</ol>'+(rows.length ? '' : '<p class="pad">No athletes in this division.</p>')+'</section>';
  }
  const activeScore = active && standings(meet).find(a=>a.id === active.id);
  return '<section class="lower-third" aria-label="Current lifter broadcast graphic">'+
    (branding.logo ? '<div class="lower-logo">'+association()+'</div>' : '')+
    '<div class="lower-lights">'+refLights(last?.lights)+'<small>'+ (last ? escape(last.name)+' · '+resultLabel : 'REFEREES')+'</small></div>'+
    '<div class="lower-ribbon"><div class="lower-athlete"><small>'+escape(meet.name)+'</small><h2>'+escape(active?.name || 'Platform idle')+'</h2><small>'+
    (active ? escape(divisionOf(active))+' · Flight '+escape(active.flight) : 'Flight '+escape(meet.flight))+'</small></div>'+
    '<div class="lower-attempt"><span class="lower-lift">'+(active ? lifts[lift]+' '+(round+1) : '—')+'</span>'+
    attemptCells(active?.attempts[lift], active ? round : -1)+'</div>'+
    '<div class="lower-best">'+['SQ','BP','DL'].map((name,i)=>'<span>'+name+' <b>'+kg(activeScore?.best[i] || null)+'</b></span>').join('')+'</div>'+
    '<div class="lower-clock"><small>ATTEMPT CLOCK</small>'+clock()+'</div></div></section>';
}
function overlayLink(mode, details = true) {
  const url = new URL(location.href);
  url.hash = '';
  url.search = '';
  url.searchParams.set('overlay', mode);
  if (mode === 'vertical' && group) url.searchParams.set('division', group);
  if (!details) url.searchParams.set('details', '0');
  return escape(url.href);
}
function studio() {
  return brandingForm()+'<div class="head"><p class="muted">Preview both layouts. Browser sources use the meet state saved in their browser profile.</p>'+filters()+'</div>'+
    '<div class="studio section">'+[['standard','Standard lower third'],['vertical','Vertical scoreboard']].map(([mode,title])=>'<section class="panel"><div class="head"><h2>'+title+'</h2></div><div class="stage '+mode+'">'+broadcast(mode, group, true)+'</div><div class="pad controls"><a class="button primary" href="'+overlayLink(mode)+'" target="_blank" rel="noopener">Open browser source</a><button data-copy="'+overlayLink(mode)+'">Copy URL</button>'+
    (mode === 'vertical' ? '<a class="button" href="'+overlayLink(mode,false)+'" target="_blank" rel="noopener">Placings only</a>' : '')+'</div></section>').join('')+'</div>';
}
function flightControl() {
  const flights = [...new Set(meet.athletes.map(a => a.flight))];
  return '<select id="flight" aria-label="Active flight">' + (flights.length ? flights : [meet.flight]).map(f => '<option '+(meet.flight === f ? 'selected' : '')+'>'+escape(f)+'</option>').join('')+'</select>';
}
function render() {
  const root = document.documentElement;
  root.dataset.theme = branding.theme;
  for (const color of ['accent','good','bad']) root.style.setProperty('--brand-'+color, branding[color]);
  if (overlay === 'vertical' || overlay === 'standard') {
    document.documentElement.classList.add('source');
    app.innerHTML = '<main class="standalone '+overlay+'">'+broadcast(overlay, params.get('division'), params.get('details') !== '0')+'</main>';
    countdown();
    return;
  }
  const view = page();
  const directory = directories.find(([id])=>id === view);
  const help = Object.hasOwn(guides, view) ? guides[view] : null;
  const title = directory?.[1] || help?.[0] || meet.name;
  const ranks = '<section class="panel"><div class="head"><h2>Standings</h2>'+filters()+'</div>'+board()+'</section>';
  const readonly = meet.archived || meet.state === 'completed';
  const content = directory ? directoryPage(view) : help ? helpPage(view) : view === 'roster' && !meet.archived ? roster() : view === 'studio' ? studio() :
    '<div class="layout">'+platform(view !== 'live' && !readonly)+ranks+'</div>'+history();
  const more = [...directories, ...Object.entries(guides).map(([id,[name]])=>[id,name]), ['studio','Theme']];
  app.innerHTML = '<header><div class="shell top"><div class="brand-lockup"><a class="brand" href="#your" aria-label="REP Report">'+wordmark()+'</a>'+association()+'</div><nav class="nav" aria-label="Main navigation">'+
    links.map(([href,name])=>'<a href="#'+href+'" '+(view === href || (href === 'your' && directory) ? 'aria-current="page"' : '')+'>'+name+'</a>').join('')+
    '<a href="./cloud.html">Shared meets</a></nav><details class="site-menu"><summary>Explore</summary><nav aria-label="Site pages">'+more.map(([id,name])=>'<a href="#'+id+'" '+(name === 'Theme' ? 'data-theme-link' : '')+'>'+name+'</a>').join('')+'</nav></details></div></header><main class="shell"><div class="hero"><div>'+
    (!directory && !help ? '<span class="eyebrow">'+(links.find(([id])=>id === view)?.[1] ?? 'Meet desk')+' · '+(meet.archived ? 'Archived' : meet.demo ? 'Demo meet' : labelFor(meet.state))+'</span>' : '')+
    '<h1>'+escape(title)+'</h1>'+(!directory && !help ? '<p class="muted">'+escape(meet.venue)+'</p>' : '')+'</div>'+
    (view === 'desk' && !readonly ? flightControl() : '')+'</div>'+content+'<p class="foot" role="status">'+escape(status || 'REP Report · Development preview · Browser-local scoring')+'</p></main>';
  if (directory) renderMeetList(view);
  countdown();
}

app.addEventListener('submit', async event => {
  event.preventDefault();
  const data = new FormData(event.target);
  const get = name => String(data.get(name) || '').trim();
  if (event.target.id === 'branding') {
    const form = event.target;
    const submit = form.querySelector('button[type="submit"], button:not([type])');
    submit.disabled = true;
    try {
      const file = data.get('logo');
      const logo = file.size ? await readLogo(file) : branding.logo;
      saveBranding({ theme:get('theme'), accent:get('accent'), good:get('good'), bad:get('bad'), logo });
    } catch (error) {
      const message = document.querySelector('#brand-status');
      if (message) {
        message.hidden = false;
        message.textContent = error.message || 'The logo could not be loaded.';
      }
    } finally { submit.disabled = false; }
    return;
  }
  if (event.target.id === 'judge') {
    if (record(meet, get('athlete'), Number(get('weight')), [1,2,3].map(i=>get('ref'+i)))) {
      status = meet.last.name + ' · ' + (meet.last.result === 'good' ? 'Good lift' : 'No lift');
      save();
    }
  }
  if (event.target.id === 'meet' && get('name')) {
    meet = { ...demo(), id:crypto.randomUUID(), name:get('name'), venue:get('venue'), date:get('date'), state:get('state'), athletes:[], demo:false, position:0 };
    group = '';
    save();
    location.hash = 'roster';
    return;
  }
  if (event.target.id === 'meet-details' && get('name') && !meet.archived) {
    Object.assign(meet, {name:get('name'), venue:get('venue'), date:get('date'), state:get('state')});
    if (meet.state === 'completed') meet.deadline = null;
    status = 'Meet details saved.';
    save();
    return;
  }
  if (event.target.id === 'athlete') {
    const lot = Number(get('lot'));
    if (!get('name') || !get('division') || !get('class') || !get('flight')) return;
    if (meet.athletes.some(a=>a.lot === lot)) {
      const field = event.target.elements.lot;
      field.setCustomValidity('This lot number is already in use.');
      field.reportValidity();
      field.addEventListener('input', () => field.setCustomValidity(''), {once:true});
      return;
    }
    if (!meet.athletes.length) meet.flight = get('flight');
    meet.athletes.push({
      id: String(lot), lot, name:get('name'), division:get('division'), weightClass:get('class'),
      body:Number(get('body')), flight:get('flight'),
      attempts:lifts.map(l=>[get(l),null,null].map(w=>({weight:w === null ? null : Number(w), result:null}))),
    });
    status = 'Athlete added.';
    save();
  }
});
app.addEventListener('change', event => {
  if (event.target.id === 'division') { group = event.target.value; render(); document.querySelector('#division')?.focus(); }
  if (event.target.id === 'flight') {
    meet.flight = event.target.value;
    meet.position = 0;
    meet.deadline = null;
    meet.last = null;
    meet.movement = {};
    advance(meet);
    save();
    document.querySelector('#flight')?.focus();
  }
});
app.addEventListener('click', async event => {
  const anchor = event.target.closest('.site-menu a');
  if (anchor) {
    anchor.closest('details').open = false;
    if (anchor.hasAttribute('data-theme-link')) {
      if (page() === 'studio') document.querySelector('#branding select')?.focus();
      else window.addEventListener('hashchange', () => document.querySelector('#branding select')?.focus(), {once:true});
    }
  }
  const button = event.target.closest('button');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'remove-logo') saveBranding({ ...branding, logo:'' });
  if (action === 'default-branding') saveBranding({ ...defaults });
  if (action === 'timer' || action === 'reset-clock') {
    meet.deadline = action === 'timer' ? Date.now()+60000 : null;
    save();
    document.querySelector('[data-action="'+action+'"]')?.focus();
  }
  if (action === 'demo' || button.dataset.open) {
    const selected = action === 'demo' ? library.meets.find(item=>item.demo) || sample() : library.meets.find(item=>item.id === button.dataset.open);
    if (!selected) return;
    meet = selected;
    group = '';
    save();
    location.hash = meet.archived ? 'live' : button.dataset.view || 'desk';
  }
  if (button.dataset.archive) {
    const item = library.meets.find(item=>item.id === button.dataset.archive);
    if (!item) return;
    item.archived = !item.archived;
    if (item.archived) item.deadline = null;
    status = item.archived ? 'Meet archived.' : 'Meet restored.';
    persistLibrary();
  }
  if (button.dataset.copy) {
    try { await navigator.clipboard.writeText(button.dataset.copy); button.textContent = 'URL copied'; }
    catch { status = 'Open the browser source to copy its address.'; render(); }
  }
});
app.addEventListener('input', event=>{
  if (event.target.id !== 'meet-search') return;
  query = event.target.value;
  renderMeetList(page());
});
window.addEventListener('hashchange', () => { status = ''; query = ''; render(); });
window.addEventListener('storage', event => {
  if (event.key === libraryKey || event.key === key || event.key === null) {
    const oldId = meet.id;
    library = readLibrary();
    meet = library.meets.find(item=>item.id === library.active);
    if (oldId !== meet.id) group = '';
  }
  if (event.key === brandingKey || event.key === null) branding = readBranding();
  if ([libraryKey,key,brandingKey,null].includes(event.key)) render();
});
setInterval(countdown, 250);
render();

