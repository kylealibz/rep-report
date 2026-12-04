import { lifts, key, demo, currentRound, queue, advance, standings, divisionOf, record } from './engine.mjs';

const app = document.querySelector('#app');
const params = new URLSearchParams(location.search);
const overlay = params.get('overlay');
const links = [['desk','Meet desk'], ['live','Live board'], ['roster','Roster'], ['studio','Broadcast']];
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const kg = n => n == null ? '—' : Number(n).toLocaleString('en', {maximumFractionDigits:2});
const page = () => location.hash.slice(1) || 'desk';
let meet = read();
let group = '';
let status = '';

function read() {
  try { return JSON.parse(localStorage.getItem(key)) || demo(); }
  catch { return demo(); }
}
function save() {
  try { localStorage.setItem(key, JSON.stringify(meet)); }
  catch { status = 'Browser storage is unavailable. Changes will last until reload.'; }
  render();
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
  return '<section class="panel section"><div class="head"><h2>Attempt history</h2></div><div class="table-wrap"><table><thead><tr><th>Athlete</th><th>Squat</th><th>Bench</th><th>Deadlift</th></tr></thead><tbody>' +
    meet.athletes.filter(a => !group || divisionOf(a) === group).map(a => '<tr><td>'+escape(a.name)+'</td>'+a.attempts.map(series => '<td>'+series.map(x => x.result ? '<span class="attempt-'+x.result+'">'+(x.result === 'good' ? '✓ ' : '× ')+kg(x.weight)+'</span>' : '—').join(' / ')+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div></section>';
}
function roster() {
  return '<section class="panel"><div class="head"><h2>Meet setup</h2></div><form id="meet" class="pad fields"><label>Meet name<input name="name" required maxlength="90" placeholder="New meet"></label><label>Venue<input name="venue" maxlength="90" placeholder="Venue or city"></label><button class="primary">Create meet</button><button type="button" data-action="demo">Load demo</button></form></section>'+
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
  if (mode === 'vertical') return '<div class="broadcast"><span class="eyebrow">REP REPORT · STANDINGS</span><h2>'+escape(filter || 'All divisions')+'</h2>'+board({small:true,filter,details})+'</div>';
  const shown = meet.last && params.get('decision') === 'last' ? meet.last : null;
  return '<div class="broadcast"><span class="eyebrow">REP REPORT · '+escape(meet.name)+'</span><div class="controls" style="justify-content:space-between">'+
    '<div><h2>'+escape(shown?.name || active?.name || 'Platform idle')+'</h2><small>'+
    (shown ? lifts[shown.lift]+' · Attempt '+(shown.round+1)+' · '+(shown.result === 'good' ? 'Good lift' : 'No lift') :
       active ? escape(divisionOf(active))+' · '+lifts[lift]+' · Attempt '+(round+1) : 'Flight '+escape(meet.flight))+'</small></div>'+
    (shown || active ? '<div class="big">'+kg(shown?.weight ?? active?.attempts[lift][round].weight)+' <small>kg</small></div>' : '')+
    '<div>'+clock()+'<br>'+refLights(meet.last?.lights)+'</div></div></div>';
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
  return '<div class="head"><p class="muted">Preview both layouts. Browser sources use the meet state saved in their browser profile.</p>'+filters()+'</div>'+
    '<div class="studio section">'+[['standard','Standard lower third'],['vertical','Vertical scoreboard']].map(([mode,title])=>'<section class="panel"><div class="head"><h2>'+title+'</h2></div><div class="stage '+mode+'">'+broadcast(mode, group, true)+'</div><div class="pad controls"><a class="button primary" href="'+overlayLink(mode)+'" target="_blank" rel="noopener">Open browser source</a><button data-copy="'+overlayLink(mode)+'">Copy URL</button>'+
    (mode === 'vertical' ? '<a class="button" href="'+overlayLink(mode,false)+'" target="_blank" rel="noopener">Placings only</a>' : '')+'</div></section>').join('')+'</div>';
}
function flightControl() {
  const flights = [...new Set(meet.athletes.map(a => a.flight))];
  return '<select id="flight" aria-label="Active flight">' + (flights.length ? flights : [meet.flight]).map(f => '<option '+(meet.flight === f ? 'selected' : '')+'>'+escape(f)+'</option>').join('')+'</select>';
}
function render() {
  if (overlay === 'vertical' || overlay === 'standard') {
    document.documentElement.classList.add('source');
    app.innerHTML = '<main class="standalone '+overlay+'">'+broadcast(overlay, params.get('division'), params.get('details') !== '0')+'</main>';
    countdown();
    return;
  }
  const view = page();
  const ranks = '<section class="panel"><div class="head"><h2>Standings</h2>'+filters()+'</div>'+board()+'</section>';
  const content = view === 'roster' ? roster() : view === 'studio' ? studio() :
    '<div class="layout">'+platform(view !== 'live')+ranks+'</div>'+history();
  app.innerHTML = '<header><div class="shell top"><a class="brand" href="#desk"><span class="mark" aria-hidden="true">R</span><b>REP</b>Report</a><nav class="nav" aria-label="Main navigation">'+
    links.map(([href,name])=>'<a href="#'+href+'" '+(view === href ? 'aria-current="page"' : '')+'>'+name+'</a>').join('')+
    '</nav><span class="badge">'+(meet.demo ? 'Demo meet' : 'Local meet')+'</span></div></header><main class="shell"><div class="hero"><div><span class="eyebrow">'+
    (links.find(([id])=>id === view)?.[1] ?? 'Meet desk')+'</span><h1>'+escape(meet.name)+'</h1><p class="muted">'+escape(meet.venue)+'</p></div>'+
    (view === 'desk' ? flightControl() : '')+'</div>'+content+'<p class="foot" role="status">'+escape(status || 'REP Report · Development preview · Browser-local scoring')+'</p></main>';
  countdown();
}

app.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(event.target);
  const get = name => String(data.get(name) || '').trim();
  if (event.target.id === 'judge') {
    if (record(meet, get('athlete'), Number(get('weight')), [1,2,3].map(i=>get('ref'+i)))) {
      status = meet.last.name + ' · ' + (meet.last.result === 'good' ? 'Good lift' : 'No lift');
      save();
    }
  }
  if (event.target.id === 'meet' && get('name')) {
    if (!confirm('Replace the current browser-local meet with a new meet?')) return;
    meet = { ...demo(), name:get('name'), venue:get('venue'), athletes:[], demo:false, position:0 };
    group = '';
    status = 'Meet created.';
    save();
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
  const button = event.target.closest('button');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'timer' || action === 'reset-clock') {
    meet.deadline = action === 'timer' ? Date.now()+60000 : null;
    save();
    document.querySelector('[data-action="'+action+'"]')?.focus();
  }
  if (action === 'demo' && confirm('Replace the current browser-local meet with the sample meet?')) {
    meet = demo();
    group = '';
    status = 'Demo loaded.';
    save();
  }
  if (button.dataset.copy) {
    try { await navigator.clipboard.writeText(button.dataset.copy); button.textContent = 'URL copied'; }
    catch { status = 'Open the browser source to copy its address.'; render(); }
  }
});
window.addEventListener('hashchange', () => { status = ''; render(); });
window.addEventListener('storage', event => { if (event.key === key || event.key === null) { meet = read(); render(); } });
setInterval(countdown, 250);
render();

