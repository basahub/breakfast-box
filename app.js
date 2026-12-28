'use strict';

const KEY = 'breakfast-box-v1';
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const GROUPS = Object.keys(DEFAULT_BREAKFAST);
const MAX_NAME = 80;
const $ = id => document.getElementById(id);
const main = $('main');

/* ---------- Lists: { breakfast: [{ name, group }], special: [{ name }] } ---------- */

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function defaults() {
  return {
    breakfast: GROUPS.flatMap(group => DEFAULT_BREAKFAST[group].map(name => ({ name, group }))),
    special: DEFAULT_SPECIAL.map(name => ({ name }))
  };
}

// Accepts only our own format and throws on anything else.
function parseLists(text) {
  const raw = JSON.parse(text);
  if (!raw || raw.app !== 'breakfast-box' || raw.version !== 1) throw new Error('not a Breakfast Box file');
  const read = (list, grouped) => {
    if (!Array.isArray(list)) throw new Error('missing list');
    const seen = new Set(), out = [];
    for (const item of list) {
      const name = item && typeof item.name === 'string' ? item.name.trim() : '';
      if (!name || name.length > MAX_NAME) throw new Error('bad item');
      if (seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push(grouped ? { name, group: GROUPS.includes(item.group) ? item.group : 'Other' } : { name });
    }
    return out;
  };
  return { breakfast: read(raw.breakfast, true), special: read(raw.special, false) };
}

const serialize = l => JSON.stringify({ app: 'breakfast-box', version: 1, breakfast: l.breakfast, special: l.special }, null, 2);

function load() {
  try {
    const text = localStorage.getItem(KEY);
    if (text) return parseLists(text);
  } catch { /* unreadable: fall back to the default lists */ }
  return defaults();
}

function save() {
  try { localStorage.setItem(KEY, serialize(lists)); return true; } catch { return false; }
}

let lists = load();
save();

/* ---------- Confirmed plans: { 'YYYY-MM-DD' of the Monday: [7 names] } ---------- */

const PLAN_KEY = 'breakfast-box-plans-v1';
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function mondayOf(weeksAhead) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - (d.getDay() + 6) % 7 + weeksAhead * 7);
  return d;
}
const dayOf = (monday, i) => { const d = new Date(monday); d.setDate(d.getDate() + i); return d; };
const dateText = d => d.toLocaleDateString([], { day: 'numeric', month: 'short' });
const weekText = monday => new Intl.DateTimeFormat([], { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(monday, dayOf(monday, 6));

// Only this week and next week are kept, so past plans never build up as a history.
function loadPlans() {
  const out = {};
  try {
    const raw = JSON.parse(localStorage.getItem(PLAN_KEY)) || {};
    for (const key of [dayKey(mondayOf(0)), dayKey(mondayOf(1))]) {
      const p = raw[key];
      if (Array.isArray(p) && p.length === 7 && p.every(n => typeof n === 'string' && n)) out[key] = p;
    }
  } catch { /* unreadable: no saved plans */ }
  return out;
}

function savePlan(key, plan) {
  const plans = loadPlans();
  if (plan) plans[key] = plan; else delete plans[key];
  try { localStorage.setItem(PLAN_KEY, JSON.stringify(plans)); return true; } catch { return false; }
}

const dayCell = (monday, i) => el('span', { className: 'day' }, DAYS[i], ' ', el('small', {}, dateText(dayOf(monday, i))));

/* ---------- Helpers ---------- */

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in n) n[k] = v; else n.setAttribute(k, v);
  }
  n.append(...kids.filter(k => k !== null && k !== undefined));
  return n;
}
const btn = (text, cls, onclick) => el('button', { type: 'button', className: 'btn ' + cls, onclick }, text);
const title = text => el('h1', { tabIndex: -1 }, text);
const show = (...nodes) => main.replaceChildren(...nodes);
const focusOn = node => node && node.focus({ preventScroll: true });

function randomInt(n) { return Math.floor(Math.random() * n); }
function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function download(text, fileName) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = el('a', { href: url, download: fileName });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function confirmAction(heading, text, yes) {
  $('askTitle').textContent = heading;
  $('askText').textContent = text;
  $('askYes').textContent = yes;
  $('ask').showModal();
  $('askNo').focus();
  return new Promise(done => { answer = done; });
}
// Answers directly: the dialog's own "close" event can arrive late, after another dialog has opened.
let answer = null;
function settle(yes) {
  const done = answer;
  answer = null;
  if ($('ask').open) $('ask').close();
  if (done) done(yes);
}
$('askNo').onclick = () => settle(false);
$('askYes').onclick = () => settle(true);
$('ask').addEventListener('cancel', e => { e.preventDefault(); settle(false); });   // Escape key

function tooFew(heading, text) {
  show(title(heading), el('section', { className: 'panel' },
    el('p', { className: 'lead' }, text),
    el('div', { className: 'row' }, el('a', { className: 'btn main', href: '#/lists' }, 'Manage Breakfast Lists'))));
}

/* ---------- Random and Special ---------- */

function pickView(kind) {
  const special = kind === 'special';
  const heading = special ? 'Special Breakfast' : 'Random Breakfast';
  const listName = special ? 'Special Breakfast List' : 'Breakfast List';
  const names = lists[kind].map(i => i.name);
  const refused = new Set();
  let current = null;

  if (!names.length) return tooFew(heading, `Your ${listName} is empty. Add at least one breakfast to get a suggestion.`);

  function suggest() {
    let pool = names.filter(n => !refused.has(n));
    if (!pool.length) {                       // everything was refused: start again, but never repeat the last one
      refused.clear();
      pool = names.filter(n => n !== current);
    }
    current = pool[randomInt(pool.length)];
    const actions = el('div', { className: 'row' }, btn('No', 'plain', refuse), btn('Yes', 'main', accept));
    draw(el('p', { className: 'ask' }, 'Shall we go with this one?'), actions, true);
  }

  function draw(message, actions, reveal) {
    const dish = el('h2', { className: 'dish', tabIndex: -1 }, current);
    show(title(heading), el('section', { className: 'panel pick' + (special ? ' special' : '') },
      el('div', { className: 'leaf' }, dish, reveal ? el('div', { className: 'lid', 'aria-hidden': 'true' }) : null),
      message, actions));
    return dish;
  }

  function accept() {
    const message = el('p', { className: 'ask done', tabIndex: -1 }, `Confirmed! It’s ${current} for breakfast. Enjoy.`);
    draw(message, el('div', { className: 'row' }, el('a', { className: 'btn main', href: '#/' }, 'Back to home')));
    focusOn(message);
  }

  function refuse() {
    refused.add(current);
    if (names.length < 2) {
      const message = el('p', { className: 'ask', tabIndex: -1 }, `This is the only breakfast in your ${listName}. Add more to get a different suggestion.`);
      draw(message, el('div', { className: 'row' }, el('a', { className: 'btn main', href: '#/lists' }, 'Manage Breakfast Lists')));
      return focusOn(message);
    }
    const again = btn('Pick Again', 'main', () => { suggest(); focusOn(main.querySelector('.dish')); });
    draw(el('p', { className: 'ask' }, 'No problem. Want to see another?'), el('div', { className: 'row' }, again));
    focusOn(again);
  }

  suggest();
}

/* ---------- Weekly planner ---------- */

let homeMessage = '', editWeek = null;

// Opens a saved plan when "Change" was used on the home page; otherwise makes a new one.
function weekView() {
  const names = lists.breakfast.map(i => i.name);
  const saved = editWeek !== null && loadPlans()[dayKey(mondayOf(editWeek))];
  // On a Sunday this week is nearly over, so start with next week.
  let week = saved ? editWeek : new Date().getDay() === 0 ? 1 : 0;
  editWeek = null;
  if (!saved && names.length < 7) {
    const n = names.length;
    return tooFew('Weekly Planner', `A weekly plan needs at least 7 different breakfasts. Your Breakfast List has ${n}, so add ${7 - n} more.`);
  }
  let plan = saved || shuffle(names).slice(0, 7);
  const refused = new Set();

  const table = changed => el('ol', { className: 'plan' }, ...DAYS.map((_, i) =>
    el('li', { className: changed.includes(i) ? 'new' : '' },
      dayCell(mondayOf(week), i), el('span', { className: 'meal' }, plan[i]),
      changed.includes(i) ? el('span', { className: 'tag' }, 'New') : null)));

  const weekPicker = () => el('div', { className: 'tabs', role: 'group', 'aria-label': 'Choose a week' },
    ...['This week', 'Next week'].map((text, i) => el('button', {
      type: 'button', className: 'tab', 'aria-pressed': String(i === week),
      onclick: () => { week = i; review(); focusOn(main.querySelectorAll('.tab')[i]); }
    }, text)));

  function review(changed = []) {
    const ask = el('p', { className: 'ask', tabIndex: -1 }, changed.length ? 'Here’s the updated plan. Happy with it now?' : 'Happy with this plan?');
    show(title('Weekly Planner'), el('section', { className: 'panel' }, saved ? null : weekPicker(),
      el('p', { className: 'dates' }, weekText(mondayOf(week))), table(changed), ask,
      el('div', { className: 'row' }, btn('No', 'plain', choose), btn('Yes', 'main', accept))));
    if (changed.length) focusOn(ask);
  }

  function accept() {
    homeMessage = savePlan(dayKey(mondayOf(week)), plan)
      ? `Plan confirmed! Your breakfasts for ${week ? 'next' : 'this'} week are set.`
      : 'Could not save the plan. Your browser’s storage is full or blocked.';
    location.hash = '#/';
  }

  function choose() {
    const error = el('p', { className: 'error', role: 'alert' });
    const legend = el('legend', { tabIndex: -1 }, 'Which days would you like to change?');
    const boxes = DAYS.map((_, i) => el('input', { type: 'checkbox', value: String(i) }));
    const form = el('form', { onsubmit: e => { e.preventDefault(); replace(boxes.flatMap((b, i) => b.checked ? [i] : []), error); } },
      el('fieldset', {}, legend, el('div', { className: 'plan choose' }, ...DAYS.map((_, i) =>
        el('label', {}, boxes[i], dayCell(mondayOf(week), i), el('span', { className: 'meal' }, plan[i]))))),
      error,
      el('div', { className: 'row' }, btn('Go back', 'plain', () => review()), el('button', { className: 'btn main' }, 'Replace selected days')));
    show(title('Weekly Planner'), el('section', { className: 'panel' }, form));
    focusOn(legend);
    scrollTo(0, 0);
  }

  function replace(days, error) {
    if (!days.length) { error.textContent = 'Select at least one day to change.'; return; }
    const unused = names.filter(n => !plan.includes(n));
    if (unused.length < days.length) {
      error.textContent = unused.length
        ? `Only ${unused.length} unused ${unused.length === 1 ? 'breakfast is' : 'breakfasts are'} left in your Breakfast List. Select fewer days or add more breakfasts.`
        : 'Every breakfast in your list is already in this plan. Add more breakfasts to change it.';
      return;
    }
    days.forEach(i => refused.add(plan[i]));
    // Breakfasts not refused earlier come first; refused ones return only when nothing else is left.
    const pool = [...shuffle(unused.filter(n => !refused.has(n))), ...shuffle(unused.filter(n => refused.has(n)))];
    plan = plan.map((meal, i) => days.includes(i) ? pool[days.indexOf(i)] : meal);
    review(days);
    scrollTo(0, 0);
  }

  if (saved) choose(); else review();
}

/* ---------- Manage lists ---------- */

let tab = 'breakfast';

function listsView() {
  const status = el('p', { className: 'status', role: 'status' });
  const error = el('p', { className: 'error', role: 'alert' });
  const results = el('div', { className: 'items' });
  const name = el('input', { id: 'newName', type: 'text', maxLength: MAX_NAME, autocomplete: 'off' });
  const group = el('select', { id: 'newGroup' }, ...GROUPS.map(g => el('option', { value: g }, g)));
  const groupField = el('label', { htmlFor: 'newGroup' }, 'Type', group);
  const search = el('input', { type: 'search', placeholder: 'Search this list', 'aria-label': 'Search this list', oninput: draw });
  const tabs = ['breakfast', 'special'].map(k => el('button', {
    type: 'button', className: 'tab', onclick: () => { tab = k; search.value = ''; status.textContent = error.textContent = ''; draw(); }
  }));
  let editing = null;

  // Returns a problem to show, or '' when the name is fine.
  const problem = (value, ignore) => !value ? 'Enter a breakfast name.'
    : lists[tab].some(i => i !== ignore && same(i.name, value)) ? `“${value}” is already in this list.` : '';

  function commit(message) {
    status.textContent = save() ? message : 'Could not save. Your browser’s storage is full or blocked.';
    draw();
  }

  const form = el('form', { className: 'add', onsubmit: e => {
    e.preventDefault();
    const value = name.value.trim();
    error.textContent = problem(value);
    if (error.textContent) return name.focus();
    lists[tab].push(tab === 'breakfast' ? { name: value, group: group.value } : { name: value });
    name.value = search.value = '';
    commit(`Added ${value}.`);
    name.focus();
  } }, el('label', { htmlFor: 'newName' }, 'Add a breakfast', name), groupField, el('button', { className: 'btn main' }, 'Add'));

  function row(item) {
    if (editing === item) {
      const input = el('input', { type: 'text', value: item.name, maxLength: MAX_NAME, 'aria-label': `New name for ${item.name}` });
      const wrong = el('p', { className: 'error', role: 'alert' });
      const stop = () => { editing = null; draw(); };
      const f = el('form', { className: 'edit', onsubmit: e => {
        e.preventDefault();
        const value = input.value.trim();
        wrong.textContent = problem(value, item);
        if (wrong.textContent) return input.focus();
        item.name = value;
        editing = null;
        commit(`Saved ${value}.`);
      }, onkeydown: e => { if (e.key === 'Escape') stop(); } },
        input, el('button', { className: 'btn main small' }, 'Save'), btn('Cancel', 'plain small', stop), wrong);
      return el('li', {}, f);
    }
    return el('li', {}, el('span', {}, item.name),
      el('button', { type: 'button', className: 'text', 'aria-label': `Edit ${item.name}`, onclick: () => {
        editing = item; draw();
        const input = results.querySelector('.edit input');
        input.focus(); input.select();
      } }, 'Edit'),
      el('button', { type: 'button', className: 'text red', 'aria-label': `Delete ${item.name}`, onclick: async () => {
        const list = lists[tab];
        if (!await confirmAction('Delete this breakfast?', `“${item.name}” will be removed from your list.`, 'Delete')) return;
        const at = list.indexOf(item);
        if (at >= 0) list.splice(at, 1);
        commit(`Deleted ${item.name}.`);
      } }, 'Delete'));
  }

  function draw() {
    const all = lists[tab], q = search.value.trim().toLowerCase();
    const found = all.filter(i => i === editing || i.name.toLowerCase().includes(q));
    tabs.forEach((t, i) => {
      const k = ['breakfast', 'special'][i];
      t.textContent = `${i ? 'Special Breakfast List' : 'Breakfast List'} (${lists[k].length})`;
      t.setAttribute('aria-pressed', k === tab);
    });
    groupField.hidden = tab !== 'breakfast';
    const section = (heading, items) => items.length
      ? [el('h2', {}, heading), el('ul', {}, ...items.map(row))] : [];
    results.replaceChildren(...(!found.length
      ? [el('p', { className: 'none' }, all.length ? 'No breakfasts match your search.' : 'This list is empty. Add a breakfast above.')]
      : tab === 'special' ? [el('ul', {}, ...found.map(row))]
      : GROUPS.flatMap(g => section(g, found.filter(i => i.group === g)))));
  }

  show(title('Manage Breakfast Lists'), el('section', { className: 'panel' },
    el('div', { className: 'tabs', role: 'group', 'aria-label': 'Choose a list' }, ...tabs), form, error, status, search, results));
  draw();
}

/* ---------- Export and import ---------- */

function dataView() {
  const status = el('p', { className: 'status', role: 'status' });
  const error = el('p', { className: 'error', role: 'alert' });
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Import file' });
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function exportLists() {
    error.textContent = '';
    download(serialize(lists), 'breakfast-box-lists.json');
    status.textContent = `Exported ${count(lists.breakfast.length, 'breakfast')} and ${count(lists.special.length, 'special breakfast')}.`;
  }

  file.onchange = async () => {
    const chosen = file.files[0];
    if (!chosen) return;
    status.textContent = error.textContent = '';
    let incoming;
    try { incoming = parseLists(await chosen.text()); } catch {
      error.textContent = 'This file isn’t valid. Choose a file that was exported from Breakfast Box. Your lists haven’t changed.';
      file.value = '';
      return;
    }
    file.value = '';
    const what = `${count(incoming.breakfast.length, 'breakfast')} and ${count(incoming.special.length, 'special breakfast')}`;
    if (!await confirmAction('Replace your lists?', `The file has ${what}. Both of your current lists will be replaced.`, 'Replace')) return;
    lists = incoming;
    if (save()) status.textContent = `Imported ${what}.`;
    else error.textContent = 'Could not save. Your browser’s storage is full or blocked.';
  };

  show(title('Export / Import Data'), el('section', { className: 'panel' },
    el('h2', {}, 'Export'),
    el('p', {}, 'Download both lists as one file, to keep as a backup or move to another device.'),
    el('div', { className: 'row start' }, btn('Export lists', 'main', exportLists)),
    el('h2', {}, 'Import'),
    el('p', {}, 'Restore both lists from a file you exported earlier. This replaces the lists you have now.'),
    el('div', { className: 'row start' }, btn('Choose a file', 'plain', () => file.click()), file),
    status, error));
}

/* ---------- Breakfast diary: [{ date: 'YYYY-MM-DD', name }], newest first ---------- */

const DIARY_KEY = 'breakfast-box-diary-v1';
const toDate = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const isDay = key => typeof key === 'string' && /^\d{4}-\d\d-\d\d$/.test(key) && dayKey(toDate(key)) === key;
const newestFirst = list => [...list].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
const hasEntry = (list, date, name, ignore) => list.some(e => e !== ignore && e.date === date && same(e.name, name));

function parseDiary(text) {
  const raw = JSON.parse(text);
  if (!raw || raw.app !== 'breakfast-box-diary' || raw.version !== 1 || !Array.isArray(raw.entries)) throw new Error('not a diary file');
  const out = [];
  for (const item of raw.entries) {
    const name = item && typeof item.name === 'string' ? item.name.trim() : '';
    if (!name || name.length > MAX_NAME || !isDay(item.date)) throw new Error('bad entry');
    if (!hasEntry(out, item.date, name)) out.push({ date: item.date, name });
  }
  return newestFirst(out);
}
const diaryText = list => JSON.stringify({ app: 'breakfast-box-diary', version: 1, entries: list }, null, 2);

function loadDiary() {
  try {
    const text = localStorage.getItem(DIARY_KEY);
    if (text) return parseDiary(text);
  } catch { /* unreadable: start an empty diary */ }
  return [];
}
let diary = loadDiary();
let newDay = null;                            // moves the date field on when the page is left open overnight

function diaryView() {
  const fullDate = key => toDate(key).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const count = n => `${n} ${n === 1 ? 'entry' : 'entries'}`;
  let today = dayKey(new Date()), editing = null;

  const status = el('p', { className: 'status', role: 'status' });
  const error = el('p', { className: 'error', role: 'alert' });
  const fileStatus = el('p', { className: 'status', role: 'status' });
  const fileError = el('p', { className: 'error', role: 'alert' });
  const results = el('div', { className: 'entries' });
  const total = el('h2', {});
  const names = [...new Set([...lists.breakfast, ...lists.special].map(i => i.name))];
  const options = el('datalist', { id: 'dishes' }, ...names.map(value => el('option', { value })));
  const nameInput = props => {
    const input = el('input', { type: 'text', maxLength: MAX_NAME, autocomplete: 'off', ...props });
    input.setAttribute('list', 'dishes');
    return input;
  };
  const date = el('input', { id: 'entryDate', type: 'date', max: today, value: today });
  const name = nameInput({ id: 'entryName' });
  const search = el('input', { type: 'search', placeholder: 'Search by breakfast, day or date', 'aria-label': 'Search your diary', oninput: draw });

  const problem = (day, value, ignore) => !isDay(day) ? 'Choose a date.'
    : day > dayKey(new Date()) ? 'Choose today or an earlier date.'
    : !value ? 'Enter what you had for breakfast.'
    : hasEntry(diary, day, value, ignore) ? `“${value}” is already in your diary for that day.` : '';

  function commit(next, message) {
    next = newestFirst(next);
    try { localStorage.setItem(DIARY_KEY, diaryText(next)); } catch { return false; }
    diary = next;
    status.textContent = message;
    draw();
    return true;
  }
  const NO_SPACE = 'Could not save. Your browser’s storage is full or blocked.';
  const clear = () => { for (const p of [status, error, fileStatus, fileError]) p.textContent = ''; };

  const form = el('form', { className: 'add', noValidate: true, onsubmit: e => {
    e.preventDefault();
    clear();
    const value = name.value.trim(), day = date.value;
    error.textContent = problem(day, value);
    if (error.textContent) return (isDay(day) && day <= dayKey(new Date()) ? name : date).focus();
    search.value = '';
    if (!commit([{ date: day, name: value }, ...diary], `Saved ${value} for ${fullDate(day)}.`)) { error.textContent = NO_SPACE; return; }
    name.value = '';
    date.value = today;
  } }, el('label', { htmlFor: 'entryDate' }, 'Date', date), el('label', { htmlFor: 'entryName' }, 'What did you have?', name),
    el('button', { className: 'btn main' }, 'Save entry'));

  function row(entry) {
    if (editing === entry) {
      const day = el('input', { type: 'date', max: today, value: entry.date, 'aria-label': 'Date' });
      const input = nameInput({ value: entry.name, 'aria-label': 'Breakfast' });
      const wrong = el('p', { className: 'error', role: 'alert' });
      const stop = () => { editing = null; draw(); };
      return el('li', { className: 'editing' }, el('form', { className: 'edit', noValidate: true, onsubmit: e => {
        e.preventDefault();
        clear();
        const value = input.value.trim();
        wrong.textContent = problem(day.value, value, entry);
        if (wrong.textContent) return;
        editing = null;
        if (!commit(diary.map(x => x === entry ? { date: day.value, name: value } : x), `Saved ${value} for ${fullDate(day.value)}.`)) {
          editing = entry;
          wrong.textContent = NO_SPACE;
        }
      }, onkeydown: e => { if (e.key === 'Escape') stop(); } },
        day, input, el('button', { className: 'btn main small' }, 'Save'), btn('Cancel', 'plain small', stop), wrong));
    }
    const d = toDate(entry.date), label = `${entry.name}, ${fullDate(entry.date)}`;
    return el('li', { className: entry.date === today ? 'today' : '' },
      el('span', { className: 'day' }, d.toLocaleDateString([], { weekday: 'long' }), ' ', el('small', {}, dateText(d))),
      el('span', { className: 'meal' }, entry.name),
      el('span', { className: 'acts' },
        el('button', { type: 'button', className: 'text', 'aria-label': `Edit ${label}`, onclick: () => {
          clear();
          editing = entry;
          draw();
          focusOn(results.querySelector('.edit input[type=text]'));
        } }, 'Edit'),
        el('button', { type: 'button', className: 'text red', 'aria-label': `Delete ${label}`, onclick: async () => {
          clear();
          if (!await confirmAction('Delete this entry?', `“${entry.name}” on ${fullDate(entry.date)} will be removed from your diary.`, 'Delete')) return;
          if (!commit(diary.filter(x => x !== entry), `Deleted ${entry.name}.`)) error.textContent = NO_SPACE;
        } }, 'Delete')));
  }

  function draw() {
    const words = search.value.toLowerCase().split(/[\s,]+/).filter(Boolean);
    const found = diary.filter(e => {
      const text = `${e.name} ${fullDate(e.date)} ${e.date}`.toLowerCase();
      return e === editing || words.every(w => text.includes(w));
    });
    total.textContent = words.length ? `${count(found.length)} found` : `Your entries (${diary.length})`;
    search.hidden = !diary.length;
    exportButton.disabled = !diary.length;
    if (!found.length) {
      return results.replaceChildren(el('p', { className: 'none' }, diary.length ? 'No entries match your search.' : 'Nothing here yet. Save today’s breakfast above to start your diary.'));
    }
    const months = new Map();
    for (const e of found) {
      const month = toDate(e.date).toLocaleDateString([], { month: 'long', year: 'numeric' });
      months.set(month, [...(months.get(month) || []), e]);
    }
    results.replaceChildren(...[...months].flatMap(([month, items]) => [el('h3', {}, month), el('ul', {}, ...items.map(row))]));
  }

  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Import diary file' });
  file.onchange = async () => {
    const chosen = file.files[0];
    if (!chosen) return;
    clear();
    let incoming;
    try { incoming = parseDiary(await chosen.text()); } catch {
      fileError.textContent = 'This file isn’t valid. Choose a diary file that was exported from Breakfast Box. Your diary hasn’t changed.';
      return;
    } finally { file.value = ''; }
    const fresh = incoming.filter(e => !hasEntry(diary, e.date, e.name)), skipped = incoming.length - fresh.length;
    search.value = '';
    if (!commit([...diary, ...fresh], '')) { fileError.textContent = NO_SPACE; return; }
    fileStatus.textContent = `Imported ${count(fresh.length)}.` + (skipped ? ` ${count(skipped)} already in your diary.` : '');
  };
  const exportButton = btn('Export diary', 'main', () => {
    clear();
    download(diaryText(diary), `breakfast-diary-${dayKey(new Date())}.json`);
    fileStatus.textContent = `Exported ${count(diary.length)}.`;
  });

  newDay = () => {
    const now = dayKey(new Date());
    if (now === today) return;
    if (date.value === today) date.value = now;
    date.max = today = now;
    if (!editing) draw();
  };

  show(title('Breakfast Diary'),
    el('section', { className: 'panel' }, form, options, error, status),
    el('section', { className: 'panel' }, total, search, results),
    el('section', { className: 'panel' }, el('h2', {}, 'Export and import'),
      el('p', {}, 'Your diary is saved only in this browser. Export it to keep a backup or move it to another device. Importing adds the file’s entries and keeps the ones you have.'),
      el('div', { className: 'row start' }, exportButton, btn('Import diary', 'plain', () => file.click()), file), fileStatus, fileError));
  draw();
}

/* ---------- Home ---------- */

function homeView() {
  const page = $('t-home').content.cloneNode(true), plans = loadPlans(), today = dayKey(new Date());
  const cards = [0, 1].flatMap(week => {
    const monday = mondayOf(week), key = dayKey(monday), plan = plans[key];
    if (!plan) return [];
    const heading = week ? 'Next week’s breakfasts' : 'This week’s breakfasts';
    return [el('section', { className: 'panel week-card' },
      el('h2', {}, heading), el('p', { className: 'dates' }, weekText(monday)),
      el('ol', { className: 'plan' }, ...plan.map((meal, i) => {
        const now = dayKey(dayOf(monday, i)) === today;
        return el('li', { className: now ? 'today' : '' }, dayCell(monday, i), el('span', { className: 'meal' }, meal),
          now ? el('span', { className: 'tag' }, 'Today') : null);
      })),
      el('div', { className: 'links' },
        el('button', { type: 'button', className: 'text', 'aria-label': `Change ${heading}`, onclick: () => { editWeek = week; location.hash = '#/week'; } }, 'Change'),
        el('button', { type: 'button', className: 'text red', 'aria-label': `Remove ${heading}`, onclick: async () => {
          if (!await confirmAction('Remove this plan?', `${heading} (${weekText(monday)}) will be removed from the home page.`, 'Remove')) return;
          savePlan(key, null);
          homeView();
          focusOn(main.querySelector('h1'));
        } }, 'Remove')))];
  });
  const message = homeMessage ? el('p', { className: 'notice', role: 'status' }, homeMessage) : null;
  homeMessage = '';
  if (cards.length) page.querySelector('h1').after(el('div', { className: 'weeks' }, ...cards));
  if (message) page.querySelector('h1').after(message);
  show(page);
  shownDay = today;
}
let shownDay = '';
// Left open overnight: move the "Today" marker on.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && location.hash === '#/diary' && newDay) newDay();
  if (!document.hidden && !pages[location.hash] && !$('ask').open && shownDay !== dayKey(new Date())) homeView();
});

/* ---------- Pages ---------- */

const pages = {
  '#/random': ['Random Breakfast', () => pickView('breakfast')],
  '#/week': ['Weekly Planner', weekView],
  '#/special': ['Special Breakfast', () => pickView('special')],
  '#/diary': ['Breakfast Diary', diaryView],
  '#/lists': ['Manage Breakfast Lists', listsView],
  '#/data': ['Export / Import Data', dataView]
};

function route(first) {
  const page = pages[location.hash];
  settle(false);
  $('back').hidden = !page;
  document.title = page ? `${page[0]} – Breakfast Box` : 'Breakfast Box';
  if (page) page[1](); else homeView();
  scrollTo(0, 0);
  if (first !== true) focusOn(main.querySelector('h1'));
}

window.addEventListener('hashchange', route);
// Another tab changed the lists: pick the change up so neither tab overwrites the other.
window.addEventListener('storage', e => {
  if (e.key === KEY) { lists = load(); route(); }
  if (e.key === DIARY_KEY) { diary = loadDiary(); if (location.hash === '#/diary') route(); }
  if (e.key === PLAN_KEY && !pages[location.hash]) route();
});
// Opening or reloading the site always starts on the home page, whatever page the address points to.
if (location.hash) history.replaceState(null, '', location.pathname);
route(true);
