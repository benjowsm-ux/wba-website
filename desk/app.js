// WBA Desk. Phone for planning and thinking, desktop for doing.
// Design rules, on purpose:
//  - Count what's done, never what's left. No "overdue", no red, no streaks
//    that can break. Unfinished jobs go back to the backlog without a word.
//  - Every change can be undone.

const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const API = LOCAL ? location.origin : 'https://lynzhiyvggqyplssrapi.supabase.co';
const PUB = 'sb_publishable_j_RkzVTMyM-QtmFnLsf_Vw_ulanlx9K';
const SITE = 'https://westonbusinessauthority.co.uk/desk/';

const GROUPS = {
  fb: 'Facebook', google: 'Google', site: 'Site', list: 'Listings',
  money: 'Money', tidal: 'Tidal Tails', other: 'Other',
};
const MINUTES = [5, 10, 15, 30, 45, 60, 90, 120, 180];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const MORNING = [
  'If only one thing got done today, which would make tomorrow easier?',
  'Which business owner could you message today?',
  "What's the smallest first step of the biggest job here?",
  'Which job have you been putting off? What are its first five minutes?',
  'What would make a client recommend you this week?',
  'Where did your last client actually come from? Can you do more of that?',
  'What can you drop today without anyone noticing?',
  'Which conversation could turn into a client this week?',
  "What's taking longer than it should?",
  "What's one photo you could take today for the Feed?",
  "Which client hasn't heard from you in a while?",
  'What does "done" look like today, in one sentence?',
  'Name one thing that went right yesterday.',
  'What question do clients keep asking? Could it be a post?',
  'Which of these jobs could Claude do for you?',
  "What's one thing a stranger wouldn't understand on your site?",
  'What would a two-hour build look like for the next client?',
  'Who could send you a client, if you asked?',
  'Which job, once done, makes three others easier?',
  'What would you do today if the phone stayed quiet?',
];
const EVENING = [
  'What moved today?',
  "What's one small win worth remembering?",
  'What went better than expected?',
  'What did you learn about a client or customer today?',
  "What's the first thing tomorrow?",
  'Who did you help today?',
  "What's one thing you can let go of tonight?",
  'What made today easier than it could have been?',
  'What would you tell a friend about today?',
  "What's one idea worth keeping from today?",
];
const FRIDAY = [
  'Best thing this week?',
  'One focus for next week?',
];
const FB_LADDER = 'Facebook check: a site went live, post it. Photographed a business, post it. A happy client who hasn\'t been asked, ask for a recommendation. Otherwise, nothing.';

// ------------------------------------------------------------------ state

const S = {
  key: null, today: null, settings: {}, items: [], days: [], totals: { days: 0, jobs: 0 },
  view: 'today', sheet: null, flow: null, ready: false, busy: 0, grp: 'all', serverNow: null,
};

// ------------------------------------------------------------------ utils

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const fmt = m => (m < 60 ? m + 'm' : m % 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m / 60 + 'h');
const parse = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd)); };
const iso = dt => dt.toISOString().slice(0, 10);
const addDays = (d, n) => { const x = parse(d); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const isoDow = d => ((parse(d).getUTCDay() + 6) % 7) + 1;
const dayLabel = d => parse(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const longLabel = d => parse(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const hhmm = t => (t ? t.slice(0, 5) : '');
const localDate = ts => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const pick = (arr, d) => arr[Math.floor(parse(d).getTime() / 864e5) % arr.length];
const nextWorkday = d => { let x = addDays(d, 1); for (let i = 0; i < 7 && !workdays().includes(isoDow(x)); i++) x = addDays(x, 1); return x; };
const workdays = () => S.settings.workdays || [1, 2, 3, 4, 5];

let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Undo</button>' : ''}`;
  t.classList.add('show');
  if (undo) t.querySelector('button').onclick = () => { t.classList.remove('show'); undo(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), undo ? 6000 : 2500);
}

// ------------------------------------------------------------------ api

async function rpc(fn, args = {}) {
  S.busy++;
  try {
    const r = await fetch(`${API}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: PUB, Authorization: 'Bearer ' + PUB },
      body: JSON.stringify({ k: S.key, ...args }),
    });
    if (r.status === 401 || r.status === 403) { forget(); throw new Error('key'); }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || r.statusText);
    return r.status === 204 ? null : r.json();
  } finally { S.busy--; }
}

async function load(quiet) {
  try {
    const st = await rpc('desk_state');
    S.today = st.today; S.settings = st.settings || {}; S.items = st.items || [];
    S.days = st.days || []; S.totals = st.totals || S.totals; S.serverNow = st.now;
    S.ready = true;
    render();
  } catch (e) {
    if (e.message === 'key') return;
    if (!quiet) toast("Can't reach Desk. Check your signal.");
    if (!S.ready) { S.ready = true; render(); }
  }
}

function fail(e) { console.error(e); toast("That didn't save. Pulling the latest."); load(true); }

// Optimistic writes: change local state, draw, then tell the server.
function save(id, patch) {
  const it = S.items.find(i => i.id === id);
  const before = it ? { ...it } : null;
  if (it) Object.assign(it, patch);
  render();
  rpc('desk_save', { item: { id, ...patch } }).then(r => { if (r) { const i = S.items.find(x => x.id === id); if (i) Object.assign(i, r); } }).catch(fail);
  return before;
}
function create(item) {
  const full = {
    id: uid(), kind: 'task', title: '', note: null, grp: null, minutes: 30, day: null, at: null,
    due: null, sort: 0, must: false, started_at: null, done_at: null, repeat: null,
    repeat_from: null, repeat_until: null, src: null, created_at: new Date().toISOString(), ...item,
  };
  S.items.push(full);
  render();
  rpc('desk_save', { item: full }).catch(fail);
  return full;
}
function remove(id, label = 'Deleted') {
  const idx = S.items.findIndex(i => i.id === id);
  if (idx < 0) return;
  const [gone] = S.items.splice(idx, 1);
  render();
  let undone = false;
  const timer = setTimeout(() => { if (!undone) rpc('desk_delete', { id }).catch(fail); }, 6000);
  toast(label, () => { undone = true; clearTimeout(timer); S.items.splice(idx, 0, gone); render(); });
}
function order(ids, day) {
  ids.forEach((id, n) => { const i = S.items.find(x => x.id === id); if (i) { i.sort = n + 1; i.day = day; } });
  render();
  rpc('desk_order', { ids, d: day }).catch(fail);
}

// ------------------------------------------------------------------ selectors

const tasks = () => S.items.filter(i => i.kind === 'task');
const bySort = (a, b) => a.sort - b.sort || (a.created_at < b.created_at ? -1 : 1);
const todayOpen = () => tasks().filter(i => i.day === S.today && !i.done_at).sort(bySort);
const todayDone = () => tasks().filter(i => i.done_at && localDate(i.done_at) === S.today).sort((a, b) => (a.done_at < b.done_at ? -1 : 1));
const backlog = () => tasks().filter(i => !i.day && !i.done_at).sort(bySort);
const scheduled = () => tasks().filter(i => i.day && i.day > S.today && !i.done_at).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : bySort(a, b)));
const dumps = () => S.items.filter(i => i.kind === 'dump').sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
const notes = () => S.items.filter(i => i.kind === 'note').sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
const repeats = () => S.items.filter(i => i.kind === 'repeat').sort((a, b) => (a.at || '99') < (b.at || '99') ? -1 : 1);
const dayRow = d => S.days.find(x => x.day === d) || {};
const current = () => { const o = todayOpen(); return o.find(i => i.started_at) || o.find(i => i.must) || o[0]; };
const topSort = () => Math.min(0, ...backlog().map(i => i.sort)) - 1;
const endSort = d => Math.max(0, ...tasks().filter(i => i.day === d).map(i => i.sort)) + 1;

function lastActive() {
  const seen = S.days.filter(x => x.day < S.today && (x.planned_at || x.closed_at)).map(x => x.day);
  tasks().forEach(i => { if (i.done_at) { const d = localDate(i.done_at); if (d < S.today) seen.push(d); } });
  return seen.sort().pop() || null;
}

// ------------------------------------------------------------------ icons

const I = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  backlog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  dump: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c-4 0-7 2.7-7 6.2 0 2 1 3.7 2.6 4.8L7 18l3.6-2.2c.5.1.9.1 1.4.1 4 0 7-2.7 7-6.2S16 3 12 3z"/></svg>',
  review: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  grip: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
};

// ------------------------------------------------------------------ render

function render() {
  const app = $('#app');
  if (!S.key) { app.innerHTML = gateView(); bindGate(); return; }
  if (!S.ready) { app.innerHTML = '<div class="spin" aria-label="Loading"></div>'; return; }
  const wide = matchMedia('(min-width: 900px)').matches;
  const focus = wide && S.view === 'today';
  const scrollY = window.scrollY;
  app.innerHTML = `
    <div class="shell ${focus ? 'has-focus' : ''}">
      <aside class="side">${sideNav()}</aside>
      <main class="main">${({ today: todayView, backlog: backlogView, dump: dumpView, review: reviewView })[S.view]()}</main>
      ${focus ? `<aside class="focus">${focusView()}</aside>` : ''}
    </div>
    <nav class="nav">${navButtons()}</nav>
    ${S.view !== 'dump' ? `<button class="fab ${focus ? 'beside' : ''}" type="button" data-act="add" aria-label="Add a job">${I.plus}</button>` : ''}
    ${S.sheet ? sheetView() : ''}
    ${S.flow ? flowView() : ''}`;
  window.scrollTo(0, scrollY);
  bind();
}

const VIEWS = [['today', 'Today'], ['backlog', 'Backlog'], ['dump', 'Dump'], ['review', 'Review']];
function navButtons() {
  return VIEWS.map(([v, l]) => `<button type="button" data-view="${v}" ${S.view === v ? 'aria-current="page"' : ''}>${I[v]}<span>${l}${v === 'dump' && dumps().length ? ` <span class="count">${dumps().length}</span>` : ''}</span></button>`).join('');
}
function sideNav() {
  return `<div class="brand">Desk</div>${VIEWS.map(([v, l]) => `<button type="button" data-view="${v}" ${S.view === v ? 'aria-current="page"' : ''}>${I[v]}${l}${v === 'dump' && dumps().length ? ` · ${dumps().length}` : ''}</button>`).join('')}
    <div class="grow"></div><button type="button" class="close-btn" data-act="close-day">${I.moon}Close the day</button>`;
}

function itemRow(i, opts = {}) {
  const g = i.grp && GROUPS[i.grp];
  const meta = [
    i.at ? `<span>${hhmm(i.at)}</span>` : '',
    `<span>${fmt(i.minutes)}</span>`,
    g ? `<span class="grp" style="--c:var(--g-${i.grp})">${g}</span>` : '',
    opts.showDay && i.day ? `<span>${dayLabel(i.day)}</span>` : '',
    i.due && !i.done_at ? `<span>by ${dayLabel(i.due)}</span>` : '',
    i.must && i.day === S.today && !i.done_at ? '<span>Must-do</span>' : '',
    i.started_at && !i.done_at ? `<span data-since="${i.started_at}">On it</span>` : '',
  ].join('');
  return `<li class="item ${i.done_at ? 'done' : ''} ${i.must && i.day === S.today ? 'must' : ''} ${i.started_at && !i.done_at ? 'on' : ''}" data-id="${i.id}">
    <button type="button" class="check" data-act="toggle" aria-label="${i.done_at ? 'Mark not done' : 'Mark done'}">${I.check}</button>
    <div class="body" data-act="open"><div class="t">${esc(i.title) || '<span class="muted">Untitled</span>'}</div><div class="meta">${meta}</div></div>
    ${opts.toToday ? '<button type="button" class="mini" data-act="to-today">Today</button>' : opts.drag ? `<span class="grip" data-grip aria-hidden="true">${I.grip}</span>` : '<span></span>'}
  </li>`;
}

function header(title, sub) {
  return `<header class="head"><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</header>`;
}

function todayView() {
  const open = todayOpen(), done = todayDone();
  const day = dayRow(S.today);
  const doneMin = done.reduce((s, i) => s + i.minutes, 0);
  const all = doneMin + open.reduce((s, i) => s + i.minutes, 0);
  const pct = all ? Math.round((doneMin / all) * 100) : 0;
  const gap = lastActive();
  const away = gap && (parse(S.today) - parse(gap)) / 864e5 >= 3;
  const workday = workdays().includes(isoDow(S.today));

  let plan = '';
  if (!day.planned_at && !day.closed_at) {
    if (away) {
      plan = `<section class="card ink"><h2>Welcome back</h2><p>Pick one thing. That's the whole plan.</p>
        <div class="row-btns"><button class="btn go" data-act="light">Just one thing</button><button class="btn" data-act="plan-ok">Keep this list</button></div></section>`;
    } else if (open.length) {
      plan = `<section class="card ink"><h2>${workday ? "Here's today" : 'Day off'}</h2>
        <p class="q">${esc(pick(MORNING, S.today))}</p>
        <p style="opacity:.75;margin-top:10px">Move anything around, then go. Whatever's left tonight goes back to the backlog.</p>
        <div class="row-btns"><button class="btn go" data-act="plan-ok">Looks good</button><button class="btn" data-act="light">Light day</button></div></section>`;
    }
  }

  const list = open.length
    ? `<ul class="list" data-list="today">${open.map(i => itemRow(i, { drag: true })).join('')}</ul>`
    : `<div class="empty">${done.length ? '<b>All clear</b>Everything on today is done.' : '<b>Nothing on today</b>Add something, or pull one from the backlog.'}</div>`;

  return `${header(longLabel(S.today), esc(S.settings.headline || ''))}
    <div class="tally"><b>${done.length} done</b><span>${doneMin ? fmt(doneMin) : ''}</span></div>
    <div class="bar"><i style="width:${pct}%"></i></div>
    <div style="height:18px"></div>
    ${plan}
    ${list}
    <form class="add-inline" data-form="quick" data-day="${S.today}"><input name="t" placeholder="Add to today…" autocomplete="off" enterkeyhint="done"></form>
    ${done.length ? `<details class="done-list" ${open.length ? '' : 'open'}><summary class="section-title"><span>Done today · ${done.length}</span></summary><ul class="list">${done.map(i => itemRow(i)).join('')}</ul></details>` : ''}
    <div style="margin-top:28px" class="row-btns">
      <button class="btn quiet" data-act="light" ${open.length > 1 ? '' : 'hidden'}>Light day</button>
      <button class="btn dark" data-act="close-day" style="margin-left:auto">${I.moon} Close the day</button>
    </div>`;
}

function focusView() {
  const c = current();
  const open = todayOpen();
  const q = pick(MORNING, S.today || '2026-01-01');
  if (!c) {
    return `<div class="lbl">Now</div><h2>${todayDone().length ? 'Done for today' : 'Nothing on'}</h2>
      <p class="note">${todayDone().length ? 'Close the day when you\'re ready.' : 'Pull a job from the backlog, or add one.'}</p>
      <div class="acts"><button class="btn go" data-act="close-day">Close the day</button></div>
      <div class="qbox"><div class="lbl">Today's question</div><p>${esc(q)}</p></div>`;
  }
  const next = open.filter(i => i.id !== c.id).slice(0, 3);
  return `<div class="lbl">${c.started_at ? 'On it' : 'Up next'}</div>
    <h2>${esc(c.title)}</h2>
    ${c.note ? `<div class="note">${esc(c.note)}</div>` : ''}
    ${c.started_at ? `<div class="timer" data-since="${c.started_at}">0:00</div><div class="of">of about ${fmt(c.minutes)}</div>`
      : `<div class="timer">${fmt(c.minutes)}</div><div class="of">${c.at ? 'at ' + hhmm(c.at) : 'estimated'}</div>`}
    <div class="acts" data-id="${c.id}">
      ${c.started_at ? '<button class="btn go" data-act="toggle">Done</button><button class="btn" data-act="pause">Pause</button>'
        : '<button class="btn go" data-act="start">Start</button><button class="btn" data-act="toggle">Already done</button>'}
      <button class="btn" data-act="not-today">Not today</button>
    </div>
    ${next.length ? `<div class="next"><div class="lbl">Then</div><ul>${next.map(i => `<li>${esc(i.title)} <span style="opacity:.55">· ${fmt(i.minutes)}</span></li>`).join('')}</ul></div>` : ''}
    <div class="qbox"><div class="lbl">Today's question</div><p>${esc(q)}</p></div>`;
}

function backlogView() {
  const f = i => S.grp === 'all' || i.grp === S.grp || (S.grp === 'other' && !i.grp);
  const b = backlog().filter(f), sc = scheduled().filter(f), rp = repeats().filter(f);
  const chips = [['all', 'All'], ...Object.entries(GROUPS)].map(([k, l]) =>
    `<button type="button" class="chip" data-grp="${k}" aria-pressed="${S.grp === k}">${k !== 'all' ? `<span class="dot" style="--c:var(--g-${k})"></span>` : ''}${l}</button>`).join('');
  let sched = '';
  if (sc.length) {
    let last = '';
    sched = `<div class="section-title"><span>Coming up</span></div><ul class="list">${sc.map(i => {
      const h = i.day !== last ? `<li class="muted" style="list-style:none;margin:6px 6px 0;font-weight:600">${dayLabel(i.day)}</li>` : '';
      last = i.day; return h + itemRow(i, { toToday: true });
    }).join('')}</ul>`;
  }
  return `${header('Backlog', 'Everything not on today. Drag to set the order — the top gets picked first.')}
    <div class="chips" style="margin-bottom:6px">${chips}</div>
    ${sched}
    <div class="section-title"><span>Next up</span></div>
    ${b.length ? `<ul class="list" data-list="backlog">${b.map(i => itemRow(i, { drag: S.grp === 'all', toToday: S.grp !== 'all' })).join('')}</ul>` : '<div class="empty"><b>Empty</b>Nothing waiting.</div>'}
    <form class="add-inline" data-form="quick" data-day=""><input name="t" placeholder="Add to backlog…" autocomplete="off" enterkeyhint="done"></form>
    ${rp.length ? `<div class="section-title"><span>Repeats</span></div><ul class="list">${rp.map(repeatRow).join('')}</ul>` : ''}`;
}

function repeatRow(r) {
  const when = r.repeat === 'weekly' ? 'Every ' + DOW[isoDow(r.repeat_from || S.today) - 1] : r.repeat === 'weekdays' ? 'Weekdays' : 'Daily';
  const meta = [when, r.at ? hhmm(r.at) : '', fmt(r.minutes), r.repeat_until ? 'until ' + dayLabel(r.repeat_until) : '',
    r.repeat_from && r.repeat_from > S.today ? 'from ' + dayLabel(r.repeat_from) : ''].filter(Boolean).join(' · ');
  return `<li class="item" data-id="${r.id}" style="grid-template-columns:minmax(0,1fr) auto;padding-left:14px">
    <div class="body" data-act="open"><div class="t">${esc(r.title)}</div><div class="meta"><span>${meta}</span></div></div><span></span></li>`;
}

function dumpView() {
  const d = dumps(), n = notes();
  return `${header('Dump', 'Get it out of your head. Sort it when you close the day.')}
    <form class="dump-box" data-form="dump"><textarea class="input" name="t" placeholder="What's on your mind?"></textarea>
      <div class="row-btns" style="margin-top:10px"><button class="btn go" type="submit">Save</button><span class="muted" style="align-self:center;font-size:13px">Ctrl + Enter</span></div></form>
    ${d.length ? `<div class="section-title"><span>To sort · ${d.length}</span></div><div class="list">${d.map(dumpCard).join('')}</div>` : ''}
    ${n.length ? `<div class="section-title"><span>Notes</span></div><div class="list">${n.map(x => `<div class="dump-card" data-id="${x.id}"><div class="txt">${esc(x.title)}</div><div class="chips"><button class="chip" data-act="note-task">Make it a job</button><button class="chip" data-act="del">Bin</button></div></div>`).join('')}</div>` : ''}`;
}
function dumpCard(x) {
  return `<div class="dump-card" data-id="${x.id}"><div class="txt">${esc(x.title)}</div><div class="when">${new Date(x.created_at).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</div>
    <div class="chips"><button class="chip" data-act="dump-today">Today</button><button class="chip" data-act="dump-backlog">Backlog</button><button class="chip" data-act="dump-note">Keep as note</button><button class="chip" data-act="del">Bin</button></div></div>`;
}

function reviewView() {
  const s = S.settings;
  const closed = S.days.filter(d => d.closed_at || d.answer).slice(0, 30);
  const doneOn = d => tasks().filter(i => i.done_at && localDate(i.done_at) === d);
  const quotas = [60, 90, 120, 180, 240];
  return `${header('Review', 'These numbers only go up.')}
    <div class="stats"><div class="stat"><b>${S.totals.days}</b><span>days you showed up</span></div><div class="stat"><b>${S.totals.jobs}</b><span>jobs done</span></div></div>
    ${closed.length ? `<div class="list">${closed.map(d => {
      const dn = doneOn(d.day);
      return `<div class="day-row"><div class="d">${dayLabel(d.day)}</div><div class="muted" style="font-size:14px;margin-top:4px">${dn.length} done${dn.length ? ' · ' + fmt(dn.reduce((a, i) => a + i.minutes, 0)) : ''}</div>${d.answer ? `<div class="a"><span class="muted">${esc(d.prompt || '')}</span>\n${esc(d.answer)}</div>` : ''}</div>`;
    }).join('')}</div>` : '<div class="empty"><b>Nothing yet</b>Close your first day and it shows up here.</div>'}

    <div class="section-title"><span>Settings</span></div>
    <form class="card" data-form="settings">
      <div class="field"><span>Work per day</span><div class="chips">${quotas.map(q => `<button type="button" class="chip" data-quota="${q}" aria-pressed="${s.quota === q}">${fmt(q)}</button>`).join('')}</div></div>
      <div class="two"><label class="field"><span>Day starts</span><input class="input" type="time" name="day_start" value="${hhmm(s.day_start)}"></label>
        <label class="field"><span>Day ends</span><input class="input" type="time" name="day_end" value="${hhmm(s.day_end)}"></label></div>
      <div class="two"><label class="field"><span>Morning brief</span><input class="input" type="time" name="brief_at" value="${hhmm(s.brief_at)}"></label>
        <label class="field"><span>Close-the-day nudge</span><input class="input" type="time" name="close_at" value="${hhmm(s.close_at)}"></label></div>
      <div class="field"><span>Work days</span><div class="chips">${DOW.map((d, n) => `<button type="button" class="chip" data-wd="${n + 1}" aria-pressed="${workdays().includes(n + 1)}">${d}</button>`).join('')}</div></div>
      <label class="field"><span>Your line (shows under the date)</span><input class="input" name="headline" value="${esc(s.headline || '')}"></label>
      <button class="btn dark" type="submit">Save settings</button>
    </form>

    <section class="card">
      <h2>Phone notifications</h2>
      <p>Install <b>ntfy</b> from the Play Store, tap +, and subscribe to this topic:</p>
      <p><code style="font-size:15px;user-select:all">${esc(s.ntfy_topic || '')}</code></p>
      <div class="row-btns"><button class="btn" data-act="copy-topic">Copy topic</button><button class="btn" data-act="test-push">Send a test</button></div>
    </section>
    <section class="card">
      <h2>Add another device</h2>
      <p>Scan this on your phone, or copy the link. Anyone with it can see your list, so keep it to yourself.</p>
      <div class="qr" id="qr"></div>
      <div class="row-btns"><button class="btn" data-act="copy-link">Copy link</button><button class="btn quiet" data-act="forget">Sign this device out</button></div>
    </section>`;
}

// ------------------------------------------------------------------ sheet (edit / add)

function sheetView() {
  const x = S.sheet;
  const isRepeat = x.kind === 'repeat';
  const when = x.day === S.today ? 'today' : x.day === addDays(S.today, 1) ? 'tomorrow' : x.day ? 'date' : 'backlog';
  return `<div class="scrim" data-act="sheet-close"></div>
  <form class="sheet" data-form="sheet" role="dialog" aria-label="${x.isNew ? 'New job' : 'Edit job'}">
    <div class="handle"></div>
    <textarea class="input title-input" name="title" rows="1" placeholder="What needs doing?">${esc(x.title)}</textarea>
    <div class="field"><span>Roughly how long</span><div class="chips">${MINUTES.map(m => `<button type="button" class="chip" data-min="${m}" aria-pressed="${x.minutes === m}">${fmt(m)}</button>`).join('')}</div></div>
    <div class="field"><span>Group</span><div class="chips">${Object.entries(GROUPS).map(([k, l]) => `<button type="button" class="chip" data-g="${k}" aria-pressed="${x.grp === k}"><span class="dot" style="--c:var(--g-${k})"></span>${l}</button>`).join('')}</div></div>
    <div class="field"><span>Repeat</span><div class="chips">${[['', 'No'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly']].map(([k, l]) => `<button type="button" class="chip" data-rep="${k}" aria-pressed="${(x.repeat || '') === k}">${l}</button>`).join('')}</div></div>
    ${isRepeat ? `
      <div class="two"><label class="field"><span>Starts</span><input class="input" type="date" name="repeat_from" value="${x.repeat_from || S.today}"></label>
      <label class="field"><span>Until (optional)</span><input class="input" type="date" name="repeat_until" value="${x.repeat_until || ''}"></label></div>`
    : `<div class="field"><span>When</span><div class="chips">${[['today', 'Today'], ['tomorrow', 'Tomorrow'], ['backlog', 'Backlog']].map(([k, l]) => `<button type="button" class="chip" data-when="${k}" aria-pressed="${when === k}">${l}</button>`).join('')}
        <input class="input" type="date" name="day" value="${x.day || ''}" style="width:auto;padding:8px 10px" aria-label="Pick a date"></div></div>`}
    <div class="two"><label class="field"><span>At a set time (optional)</span><input class="input" type="time" name="at" value="${hhmm(x.at)}"></label>
      ${isRepeat ? '<span></span>' : `<label class="field"><span>Real deadline (optional)</span><input class="input" type="date" name="due" value="${x.due || ''}"></label>`}</div>
    <label class="field"><span>Notes</span><textarea class="input" name="note" placeholder="Links, details, anything">${esc(x.note || '')}</textarea></label>
    ${!isRepeat && x.day === S.today ? `<label style="display:flex;gap:10px;align-items:center;margin-bottom:16px"><input type="checkbox" name="must" ${x.must ? 'checked' : ''} style="width:20px;height:20px"> Today's must-do (the one that counts)</label>` : ''}
    <div class="acts">
      <button class="btn go" type="submit">${x.isNew ? 'Add' : 'Save'}</button>
      ${!x.isNew && !isRepeat && x.day === S.today && !x.done_at ? `<button class="btn" type="button" data-act="sheet-start">${x.started_at ? 'Pause' : 'Start'}</button>` : ''}
      <span class="spacer"></span>
      ${!x.isNew ? '<button class="btn quiet" type="button" data-act="sheet-del">Delete</button>' : ''}
      <button class="btn quiet" type="button" data-act="sheet-close">Cancel</button>
    </div>
  </form>`;
}

function openSheet(item) {
  S.sheet = item ? { ...item } : { isNew: true, kind: 'task', title: '', minutes: 30, grp: null, day: S.view === 'today' ? S.today : null, at: null, due: null, note: null, repeat: null };
  render();
  const t = $('.sheet textarea[name=title]');
  if (t) { autoGrow(t); if (!item) t.focus(); }
}
function autoGrow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }

function readSheet(form) {
  const x = S.sheet, fd = new FormData(form);
  x.title = (fd.get('title') || '').trim();
  x.note = (fd.get('note') || '').trim() || null;
  x.at = fd.get('at') || null;
  if (x.kind === 'repeat') {
    x.repeat_from = fd.get('repeat_from') || S.today;
    x.repeat_until = fd.get('repeat_until') || null;
  } else {
    x.due = fd.get('due') || null;
    const d = fd.get('day');
    if (d && d !== x.day && !x._whenTouched) x.day = d;
    x.must = fd.get('must') === 'on';
  }
  return x;
}

function submitSheet(form) {
  const x = readSheet(form);
  if (!x.title) { $('.sheet textarea[name=title]').focus(); return; }
  const wasRepeat = x.id && S.items.find(i => i.id === x.id)?.kind === 'repeat';
  const fields = ['kind', 'title', 'note', 'grp', 'minutes', 'day', 'at', 'due', 'must', 'repeat', 'repeat_from', 'repeat_until'];
  const patch = Object.fromEntries(fields.map(f => [f, x[f] ?? null]));
  patch.must = !!x.must;
  if (patch.kind === 'repeat') { patch.day = null; patch.due = null; patch.must = false; }
  if (patch.must) tasks().filter(i => i.day === S.today && i.must && i.id !== x.id).forEach(i => save(i.id, { must: false }));
  S.sheet = null;
  if (x.isNew) {
    const it = create({ ...patch, sort: patch.day ? endSort(patch.day) : topSort() });
    if (it.kind === 'repeat' && it.repeat_from <= S.today) toast('Repeat added. It starts showing up from tomorrow.');
  } else {
    if (patch.day && patch.day !== S.items.find(i => i.id === x.id)?.day) patch.sort = endSort(patch.day);
    save(x.id, patch);
    if (wasRepeat !== (patch.kind === 'repeat') && patch.kind === 'repeat') toast('Now repeats. Shows up from tomorrow.');
  }
}

// ------------------------------------------------------------------ close the day

function flowView() {
  const f = S.flow;
  if (f.step === 'done') {
    return `<div class="flow"><div class="in" style="text-align:center;padding-top:16vh">
      <div class="big-num">${f.count}</div><h1>${f.count === 1 ? 'job done' : 'jobs done'}</h1>
      <p class="lead">Day closed. ${f.count ? 'Good work.' : 'Tomorrow starts clean.'} See you tomorrow.</p>
      <button class="btn go" data-act="flow-exit">Done</button></div></div>`;
  }
  const d = todayDone(), open = todayOpen(), du = dumps();
  const steps = f.steps;
  const at = steps.indexOf(f.step);
  const bar = `<div class="steps">${steps.map((s, n) => `<i class="${n <= at ? 'on' : ''}"></i>`).join('')}</div>`;
  const back = at > 0 ? `<button class="btn" data-act="flow-back" data-to="${steps[at - 1]}">Back</button>` : '<button class="btn" data-act="flow-exit">Not yet</button>';
  const next = steps[at + 1];
  let body = '';
  if (f.step === 'wins') {
    body = `<h1>${d.length ? d.length + ' done' : 'Today'}</h1>
      <p class="lead">${d.length ? 'That\'s what moved today.' : 'Nothing ticked today. That\'s fine. Tomorrow starts clean.'}</p>
      ${d.length ? `<ul class="list">${d.map(i => itemRow(i)).join('')}</ul>` : ''}
      ${open.length ? '<p class="muted" style="margin-top:18px">Anything still open goes quietly back to the backlog.</p>' : ''}`;
  } else if (f.step === 'sort') {
    body = `<h1>Sort the dump</h1><p class="lead">Quick decisions. Nothing has to be perfect.</p><div class="list">${du.map(dumpCard).join('')}</div>`;
  } else {
    const friday = isoDow(S.today) === 5;
    body = `<h1>One question</h1><p class="lead">${esc(f.prompt)}</p>
      <textarea class="input" id="answer" placeholder="A line is plenty" style="min-height:120px">${esc(f.answer || '')}</textarea>
      ${friday ? `<div class="section-title" style="margin-left:0"><span>Week review</span></div>
        ${FRIDAY.map((q, n) => `<label class="field"><span>${esc(q)}</span><input class="input" id="wk${n}" value="${esc(f.week?.[n] || '')}"></label>`).join('')}
        <p class="muted">${esc(FB_LADDER)}</p>` : ''}`;
  }
  return `<div class="flow"><div class="in">${bar}${body}
    <div class="foot">${back}${next ? `<button class="btn go" data-act="flow-next" data-to="${next}">Next</button>` : '<button class="btn go" data-act="flow-finish">Close the day</button>'}</div></div></div>`;
}

function openClose() {
  S.flow = { step: 'wins', prompt: pick(EVENING, S.today), steps: ['wins', ...(dumps().length ? ['sort'] : []), 'think'] };
  render();
}

function captureFlow() {
  const a = $('#answer');
  if (a) S.flow.answer = a.value;
  if ($('#wk0')) S.flow.week = FRIDAY.map((_, n) => $('#wk' + n).value);
}

async function finishDay() {
  captureFlow();
  const f = S.flow;
  const done = todayDone();
  // Unfinished one-offs back to the top of the backlog; unfinished repeats lapse.
  let top = topSort();
  for (const i of todayOpen()) {
    if (i.src) { S.items = S.items.filter(x => x.id !== i.id); rpc('desk_delete', { id: i.id }).catch(fail); }
    else save(i.id, { day: null, sort: top--, started_at: null, must: false });
  }
  const answer = [f.answer, ...(f.week || []).map((w, n) => (w ? FRIDAY[n] + ' ' + w : ''))].filter(Boolean).join('\n');
  const review = { done: done.length, minutes: done.reduce((s, i) => s + i.minutes, 0), week: f.week || null };
  const row = { day: S.today, closed_at: new Date().toISOString(), prompt: f.prompt, answer: answer || null, review };
  const ix = S.days.findIndex(x => x.day === S.today);
  if (ix >= 0) Object.assign(S.days[ix], row); else S.days.unshift(row);
  S.flow = { step: 'done', count: done.length };
  render();
  try { await rpc('desk_day', { day: row }); load(true); } catch (e) { fail(e); }
}

// ------------------------------------------------------------------ actions

function lightDay() {
  const open = todayOpen();
  const keep = open.find(i => i.must) || open.find(i => i.started_at) || open[0];
  if (!keep) return;
  const moved = [];
  let top = topSort();
  for (const i of open) {
    if (i.id === keep.id) continue;
    moved.push({ ...i });
    if (i.src) { S.items = S.items.filter(x => x.id !== i.id); }
    else Object.assign(i, { day: null, sort: top-- });
  }
  render();
  const writes = moved.map(i => (i.src ? rpc('desk_delete', { id: i.id }) : rpc('desk_save', { item: { id: i.id, day: null, sort: S.items.find(x => x.id === i.id).sort } })));
  Promise.all(writes).catch(fail);
  markPlanned();
  toast('Light day. Just one thing.', () => {
    for (const m of moved) {
      const ex = S.items.find(x => x.id === m.id);
      if (ex) Object.assign(ex, { day: m.day, sort: m.sort }); else S.items.push(m);
      rpc('desk_save', { item: m }).catch(fail);
    }
    render();
  });
}

function markPlanned() {
  const row = dayRow(S.today);
  if (row.planned_at) return;
  const now = new Date().toISOString();
  const ix = S.days.findIndex(x => x.day === S.today);
  if (ix >= 0) S.days[ix].planned_at = now; else S.days.unshift({ day: S.today, planned_at: now });
  render();
  rpc('desk_day', { day: { day: S.today, planned_at: now } }).catch(fail);
}

function toggleDone(id) {
  const i = S.items.find(x => x.id === id);
  if (!i) return;
  if (i.done_at) { save(id, { done_at: null }); return; }
  const before = { done_at: i.done_at, started_at: i.started_at, day: i.day };
  const patch = { done_at: new Date().toISOString(), started_at: null };
  if (i.day !== S.today) { patch.day = S.today; patch.sort = endSort(S.today); }
  save(id, patch);
  markPlanned();
  const n = todayDone().length;
  toast(n === 1 ? 'First one done.' : n + ' done today.', () => save(id, before));
}

function start(id) {
  const now = new Date().toISOString();
  todayOpen().filter(i => i.started_at && i.id !== id).forEach(i => save(i.id, { started_at: null }));
  save(id, { started_at: now });
  markPlanned();
}

function notToday(id) {
  const i = S.items.find(x => x.id === id);
  if (!i) return;
  const before = { day: i.day, sort: i.sort, started_at: i.started_at };
  if (i.src) { remove(id, 'Skipped for today'); return; }
  save(id, { day: null, sort: topSort(), started_at: null, must: false });
  toast('Back in the backlog, at the top.', () => save(id, before));
}

function fromDump(id, kind, day) {
  const i = S.items.find(x => x.id === id);
  if (!i) return;
  const before = { kind: i.kind, day: i.day, sort: i.sort };
  const patch = kind === 'note' ? { kind: 'note' } : { kind: 'task', day, sort: day ? endSort(day) : topSort(), minutes: 15 };
  save(id, patch);
  toast(kind === 'note' ? 'Kept as a note.' : day ? 'Added to today.' : 'Added to the backlog.', () => save(id, before));
}

async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); } catch { prompt('Copy this:', text); }
}

function forget() {
  try { localStorage.removeItem('desk.key'); } catch {}
  S.key = null; S.ready = false; render();
}

// ------------------------------------------------------------------ events

function bind() {
  const app = $('#app');
  app.onclick = onClick;
  app.onsubmit = onSubmit;
  app.onkeydown = e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.closest('[data-form="dump"]')) { e.preventDefault(); onSubmit({ target: e.target.form, preventDefault() {} }); }
    if (e.key === 'Enter' && !e.shiftKey && e.target.name === 'title' && e.target.closest('.sheet')) { e.preventDefault(); submitSheet(e.target.form); }
  };
  app.oninput = e => { if (e.target.classList.contains('title-input')) autoGrow(e.target); };
  app.querySelectorAll('[data-grip]').forEach(g => g.addEventListener('pointerdown', startDrag));
  const qr = $('#qr');
  if (qr && window.QRCode) new window.QRCode(qr, { text: SITE + '#k=' + S.key, width: 168, height: 168, colorDark: '#172923', colorLight: '#ffffff' });
  ticks();
}

function onClick(e) {
  const t = e.target.closest('[data-view],[data-act],[data-grp],[data-quota],[data-wd],[data-min],[data-g],[data-rep],[data-when]');
  if (!t) return;
  const id = t.closest('[data-id]')?.dataset.id;
  if (t.dataset.view) { S.view = t.dataset.view; window.scrollTo(0, 0); render(); return; }
  if (t.dataset.grp) { S.grp = t.dataset.grp; render(); return; }
  if (t.dataset.quota) { S.settings.quota = +t.dataset.quota; render(); return; }
  if (t.dataset.wd) { const n = +t.dataset.wd, w = workdays(); S.settings.workdays = w.includes(n) ? w.filter(x => x !== n) : [...w, n].sort(); render(); return; }
  if (S.sheet && (t.dataset.min || t.dataset.g || t.dataset.rep !== undefined || t.dataset.when)) {
    readSheet($('.sheet'));
    if (t.dataset.min) S.sheet.minutes = +t.dataset.min;
    if (t.dataset.g) S.sheet.grp = S.sheet.grp === t.dataset.g ? null : t.dataset.g;
    if (t.dataset.rep !== undefined) {
      S.sheet.repeat = t.dataset.rep || null;
      S.sheet.kind = S.sheet.repeat ? 'repeat' : 'task';
      if (S.sheet.repeat && !S.sheet.repeat_from) S.sheet.repeat_from = addDays(S.today, 1);
      if (!S.sheet.repeat && !S.sheet.day) S.sheet.day = S.today;
    }
    if (t.dataset.when) { S.sheet.day = { today: S.today, tomorrow: addDays(S.today, 1), backlog: null }[t.dataset.when]; S.sheet._whenTouched = true; }
    const y = $('.sheet').scrollTop; render(); $('.sheet').scrollTop = y; S.sheet._whenTouched = false;
    return;
  }
  const act = t.dataset.act;
  const item = id && S.items.find(i => i.id === id);
  switch (act) {
    case 'add': openSheet(); break;
    case 'open': if (item) openSheet(item); break;
    case 'toggle': toggleDone(id); break;
    case 'start': start(id); break;
    case 'pause': save(id, { started_at: null }); break;
    case 'not-today': notToday(id); break;
    case 'to-today': save(id, { day: S.today, sort: endSort(S.today) }); toast('On today.', () => save(id, { day: item.day, sort: item.sort })); break;
    case 'plan-ok': markPlanned(); break;
    case 'light': lightDay(); break;
    case 'sheet-close': S.sheet = null; render(); break;
    case 'sheet-del': { const sid = S.sheet.id; S.sheet = null; remove(sid); break; }
    case 'sheet-start': { const x = S.sheet; S.sheet = null; x.started_at ? save(x.id, { started_at: null }) : start(x.id); break; }
    case 'dump-today': fromDump(id, 'task', S.today); break;
    case 'dump-backlog': fromDump(id, 'task', null); break;
    case 'dump-note': fromDump(id, 'note'); break;
    case 'note-task': fromDump(id, 'task', null); break;
    case 'del': remove(id, 'Binned'); break;
    case 'close-day': openClose(); break;
    case 'flow-next': case 'flow-back': captureFlow(); S.flow.step = t.dataset.to; render(); window.scrollTo(0, 0); break;
    case 'flow-finish': finishDay(); break;
    case 'flow-exit': S.flow = null; render(); break;
    case 'copy-topic': copy(S.settings.ntfy_topic || '', 'Topic copied.'); break;
    case 'copy-link': copy(SITE + '#k=' + S.key, 'Link copied. Keep it private.'); break;
    case 'test-push': rpc('desk_test_push').then(() => toast('Sent. Check your phone.')).catch(fail); break;
    case 'forget': if (confirm('Sign this device out? You can link it again any time.')) forget(); break;
  }
}

function onSubmit(e) {
  const form = e.target.closest ? e.target.closest('form') : e.target;
  if (!form) return;
  e.preventDefault();
  const kind = form.dataset.form;
  if (kind === 'quick') {
    const v = form.t.value.trim();
    if (!v) return;
    const day = form.dataset.day || null;
    create({ title: v, minutes: 30, day, sort: day ? endSort(day) : topSort() });
    const sel = `form[data-form="quick"] input`;
    setTimeout(() => $(sel)?.focus(), 0);
  } else if (kind === 'dump') {
    const v = form.t.value.trim();
    if (!v) return;
    create({ kind: 'dump', title: v, minutes: 15 });
    toast('Saved. Sort it later.');
    setTimeout(() => $('[data-form="dump"] textarea')?.focus(), 0);
  } else if (kind === 'sheet') {
    submitSheet(form);
  } else if (kind === 'settings') {
    const fd = new FormData(form);
    const s = { ...S.settings };
    ['day_start', 'day_end', 'brief_at', 'close_at'].forEach(k => { if (fd.get(k)) s[k] = fd.get(k); });
    s.headline = fd.get('headline') || null;
    s.workdays = workdays();
    rpc('desk_settings_save', { s }).then(r => { S.settings = r; render(); toast('Settings saved.'); }).catch(fail);
  }
}

// Drag to reorder, by the grip. Works with mouse and touch.
let drag = null;
function startDrag(e) {
  const li = e.target.closest('.item'), list = li.closest('[data-list]');
  if (!li || !list) return;
  e.preventDefault();
  const r = li.getBoundingClientRect();
  const ph = document.createElement('li');
  ph.className = 'ph'; ph.style.height = r.height + 'px';
  li.after(ph);
  Object.assign(li.style, { width: r.width + 'px', left: r.left + 'px', top: r.top + 'px' });
  li.classList.add('dragging');
  drag = { li, list, ph, dy: e.clientY - r.top };
  window.addEventListener('pointermove', moveDrag);
  window.addEventListener('pointerup', endDrag, { once: true });
  window.addEventListener('pointercancel', endDrag, { once: true });
}
function moveDrag(e) {
  if (!drag) return;
  drag.li.style.top = (e.clientY - drag.dy) + 'px';
  const sibs = [...drag.list.querySelectorAll('.item:not(.dragging)')];
  const after = sibs.find(s => { const b = s.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; });
  if (after) after.before(drag.ph); else drag.list.append(drag.ph);
  const edge = 70;
  if (e.clientY < edge) window.scrollBy(0, -10); else if (e.clientY > innerHeight - edge) window.scrollBy(0, 10);
}
function endDrag() {
  if (!drag) return;
  window.removeEventListener('pointermove', moveDrag);
  const { li, list, ph } = drag;
  ph.replaceWith(li);
  li.classList.remove('dragging'); li.removeAttribute('style');
  drag = null;
  const ids = [...list.querySelectorAll('.item')].map(x => x.dataset.id);
  const day = list.dataset.list === 'today' ? S.today : null;
  const before = ids.map(id => S.items.find(i => i.id === id)).sort(bySort).map(i => i.id);
  if (ids.join() !== before.join()) order(ids, day);
}

// Live "on it" timers.
function ticks() {
  document.querySelectorAll('[data-since]').forEach(el => {
    const m = Math.max(0, Math.floor((Date.now() - new Date(el.dataset.since)) / 60000));
    el.textContent = el.classList.contains('timer') ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : `On it · ${fmt(m)}`;
  });
}
setInterval(ticks, 20000);

// ------------------------------------------------------------------ gate

function gateView() {
  return `<div class="gate"><h1>Desk</h1><p>This device isn't linked yet. Open your Desk link on it, or paste the link here.</p>
    <form data-form="gate" class="field"><input class="input" name="k" placeholder="Paste your Desk link" autocomplete="off"><button class="btn go" type="submit">Link this device</button></form></div>`;
}
function bindGate() {
  const f = $('[data-form="gate"]');
  f.onsubmit = e => {
    e.preventDefault();
    const v = f.k.value.trim();
    const m = v.match(/[#&]k=([0-9a-f]{32,})/i) || v.match(/^([0-9a-f]{32,})$/i);
    if (!m) { toast("That doesn't look like a Desk link."); return; }
    setKey(m[1]);
  };
}
function setKey(k) {
  S.key = k;
  try { localStorage.setItem('desk.key', k); } catch {}
  render(); load();
}

// ------------------------------------------------------------------ boot

(function boot() {
  const m = location.hash.match(/k=([0-9a-f]{32,})/i);
  if (m) { try { localStorage.setItem('desk.key', m[1]); } catch {} history.replaceState(null, '', location.pathname + location.search); }
  try { S.key = m ? m[1] : localStorage.getItem('desk.key'); } catch { S.key = m && m[1]; }
  const go = new URLSearchParams(location.search).get('go');
  if (go && VIEWS.some(([v]) => v === go)) S.view = go;
  render();
  if (S.key) load().then(() => { if (go === 'close') openClose(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.key && !S.sheet && !S.flow && !drag) load(true); });
  setInterval(() => { if (!document.hidden && S.key && !S.sheet && !S.flow && !drag && !S.busy && !document.activeElement?.matches('input,textarea')) load(true); }, 60000);
  matchMedia('(min-width: 900px)').addEventListener('change', render);
  if ('serviceWorker' in navigator && !LOCAL) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
