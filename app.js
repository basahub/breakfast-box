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
      if (Array.isArray(p) && p.length === 7 && p.every(n => typeof n === 'string') && p.some(Boolean)) out[key] = p;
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
    const when = lastHad(current, 'breakfast');
    draw(el('div', {}, when ? el('p', { className: 'last' }, `Last had ${when}`) : null, el('p', { className: 'ask' }, 'Shall we go with this one?')), actions, true);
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

/* ---------- Dish picker: a text box with a dropdown that shows when each dish was last had ---------- */

const uniqueNames = names => { const seen = new Set(); return names.filter(n => !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase())); };
const listNames = () => [...lists.breakfast, ...lists.special].map(i => i.name);
const dishNames = meal => uniqueNames(meal === 'dinner'
  ? [...diaries.dinner.map(e => e.name), ...listNames()]
  : [...listNames(), ...diaries.breakfast.map(e => e.name)]);

// "4 days ago", from both diaries. Names the meal when it was the other one. '' when never recorded.
function lastHad(name, meal) {
  const today = dayKey(new Date());
  let last = null;
  for (const m of [meal, meal === 'dinner' ? 'breakfast' : 'dinner']) {
    const e = diaries[m].find(x => x.date <= today && same(x.name, name));
    if (e && (!last || e.date > last.date)) last = { date: e.date, meal: m };
  }
  if (!last) return '';
  const days = Math.round((toDate(today) - toDate(last.date)) / 864e5);
  const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  return last.meal === meal ? when : `${when}, for ${last.meal}`;
}
const capital = text => text.charAt(0).toUpperCase() + text.slice(1);

let closePicker = null, pickerCount = 0;
document.addEventListener('pointerdown', e => { if (closePicker && !e.target.closest('.picker')) closePicker(); });

function picker(meal, { value = '', label, id, hint = true, onpick = () => {} }) {
  const listId = `options${++pickerCount}`;
  const input = el('input', { type: 'text', value, maxLength: MAX_NAME, autocomplete: 'off', role: 'combobox', placeholder: 'Choose or type',
    'aria-expanded': 'false', 'aria-controls': listId, 'aria-autocomplete': 'list' });
  if (id) input.id = id;
  if (label) input.setAttribute('aria-label', label);
  const options = el('ul', { id: listId, className: 'options', role: 'listbox', 'aria-label': 'Dishes', hidden: true });
  const clear = el('button', { type: 'button', className: 'clear', 'aria-label': 'Clear' }, '×');
  const note = el('p', { className: 'last' });
  const box = el('div', { className: 'picker' }, input, clear, options, hint ? note : null);
  let active = -1;

  function update() {
    clear.hidden = !input.value;
    const when = input.value.trim() && lastHad(input.value, meal);
    note.textContent = when ? `Last had ${when}` : '';
    onpick(input.value.trim());
  }
  function close() {
    options.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
    if (closePicker === close) closePicker = null;
  }
  function open(filter) {
    if (closePicker && closePicker !== close) closePicker();
    const plain = text => text.trim().toLowerCase().replace(/y/g, 'i');   // "idly" finds "Idli"
    const q = filter ? plain(input.value) : '';
    const rank = n => plain(n) === q ? 0 : plain(n).startsWith(q) ? 1 : 2;
    const found = dishNames(meal).filter(n => plain(n).includes(q)).sort((a, b) => rank(a) - rank(b));
    options.replaceChildren(...found.map((name, i) => {
      const when = lastHad(name, meal);
      return el('li', { id: `${listId}-${i}`, role: 'option', 'aria-selected': String(same(name, input.value)), onclick: () => choose(name) },
        el('span', {}, name), when ? el('small', {}, capital(when)) : null);
    }));
    if (!found.length) options.append(el('li', { className: 'hint', role: 'presentation' }, 'Not in your list. You can still save it.'));
    active = -1;
    input.removeAttribute('aria-activedescendant');
    options.scrollTop = 0;
    if (options.hidden && matchMedia('(max-width: 620px)').matches) {   // keep the dropdown above the phone's keyboard
      setTimeout(() => { if (!options.hidden) box.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 300);
    }
    options.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    closePicker = close;
  }
  function choose(name) {
    input.value = name;
    update();
    close();
    if (matchMedia('(pointer: coarse)').matches) input.blur();          // puts the phone's keyboard away
  }
  function move(step) {
    const items = options.querySelectorAll('[role=option]');
    if (!items.length) return;
    if (items[active]) items[active].classList.remove('active');
    active = (active + step + items.length + (active < 0 && step < 0 ? 1 : 0)) % items.length;
    items[active].classList.add('active');
    items[active].scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', items[active].id);
  }

  input.addEventListener('focus', () => open(false));
  input.addEventListener('click', () => { if (options.hidden) open(false); });
  input.addEventListener('input', () => { update(); open(true); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (options.hidden) open(false);
      move(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter' && !options.hidden && active >= 0) {
      e.preventDefault();
      options.querySelectorAll('[role=option]')[active].click();
    } else if (e.key === 'Escape' && !options.hidden) {
      e.stopPropagation();
      close();
    }
  });
  box.addEventListener('focusout', e => { if (!box.contains(e.relatedTarget)) close(); });
  options.addEventListener('mousedown', e => e.preventDefault());       // keeps focus in the text box
  clear.addEventListener('mousedown', e => e.preventDefault());
  clear.onclick = () => { input.value = ''; update(); input.focus(); open(false); };
  const set = text => { input.value = text; update(); close(); };
  update();
  return { box, input, set };
}

/* ---------- Weekly planner: you choose every day yourself ---------- */

let homeMessage = '', editWeek = null;

function weekView() {
  // On a Sunday this week is nearly over, so start with next week.
  let week = editWeek !== null ? editWeek : new Date().getDay() === 0 ? 1 : 0;
  editWeek = null;
  const mondays = [mondayOf(0), mondayOf(1)], saved = loadPlans();
  const drafts = mondays.map(m => [...(saved[dayKey(m)] || Array(7).fill(''))]);   // kept while switching weeks

  function draw() {
    const monday = mondays[week], error = el('p', { className: 'error', role: 'alert' });
    show(title('Weekly Planner'), el('section', { className: 'panel' },
      el('div', { className: 'tabs', role: 'group', 'aria-label': 'Choose a week' }, ...['This week', 'Next week'].map((text, i) => el('button', {
        type: 'button', className: 'tab', 'aria-pressed': String(i === week),
        onclick: () => { week = i; draw(); focusOn(main.querySelectorAll('.tab')[i]); }
      }, text))),
      el('p', { className: 'dates' }, weekText(monday)),
      el('p', {}, 'Choose a breakfast for each day. You can leave days empty.'),
      el('ol', { className: 'plan own' }, ...DAYS.map((day, i) => el('li', {}, dayCell(monday, i),
        picker('breakfast', { value: drafts[week][i], label: `Breakfast for ${day}`, onpick: name => { drafts[week][i] = name; } }).box))),
      error,
      el('div', { className: 'row' }, btn('Save plan', 'main', () => save(error)))));
  }

  function save(error) {
    if (!drafts.some(d => d.some(Boolean)) && !Object.keys(saved).length) { error.textContent = 'Choose a breakfast for at least one day.'; return; }
    const ok = drafts.every((d, i) => savePlan(dayKey(mondays[i]), d.some(Boolean) ? d : null));
    if (!ok) { error.textContent = 'Could not save the plan. Your browser’s storage is full or blocked.'; return; }
    homeMessage = drafts.some(d => d.some(Boolean)) ? 'Your weekly plan is saved.' : 'Your weekly plan is cleared.';
    location.hash = '#/';
  }

  draw();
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

/* ---------- Breakfast and dinner diaries: [{ date: 'YYYY-MM-DD', name }], newest first ---------- */

const DIARY = {
  breakfast: { key: 'breakfast-box-diary-v1', app: 'breakfast-box-diary', page: '#/diary', title: 'Breakfast Diary' },
  dinner: { key: 'breakfast-box-dinner-v1', app: 'breakfast-box-dinner-diary', page: '#/dinner', title: 'Dinner Diary' }
};
const toDate = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const isDay = key => typeof key === 'string' && /^\d{4}-\d\d-\d\d$/.test(key) && dayKey(toDate(key)) === key;
const newestFirst = list => [...list].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
const hasEntry = (list, date, name, ignore) => list.some(e => e !== ignore && e.date === date && same(e.name, name));

function parseDiary(text, meal) {
  const raw = JSON.parse(text);
  if (!raw || raw.app !== DIARY[meal].app || raw.version !== 1 || !Array.isArray(raw.entries)) throw new Error('not a diary file');
  const out = [];
  for (const item of raw.entries) {
    const name = item && typeof item.name === 'string' ? item.name.trim() : '';
    if (!name || name.length > MAX_NAME || !isDay(item.date)) throw new Error('bad entry');
    if (!hasEntry(out, item.date, name)) out.push({ date: item.date, name });
  }
  return newestFirst(out);
}
const diaryText = (list, meal) => JSON.stringify({ app: DIARY[meal].app, version: 1, entries: list }, null, 2);

function loadDiary(meal) {
  try {
    const text = localStorage.getItem(DIARY[meal].key);
    if (text) return parseDiary(text, meal);
  } catch { /* unreadable: start an empty diary */ }
  return [];
}
const diaries = { breakfast: loadDiary('breakfast'), dinner: loadDiary('dinner') };
let newDay = null;                            // moves the date field on when the page is left open overnight

function diaryView(meal) {
  const fullDate = key => toDate(key).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const count = n => `${n} ${n === 1 ? 'entry' : 'entries'}`;
  let today = dayKey(new Date()), editing = null;

  const status = el('p', { className: 'status', role: 'status' });
  const error = el('p', { className: 'error', role: 'alert' });
  const fileStatus = el('p', { className: 'status', role: 'status' });
  const fileError = el('p', { className: 'error', role: 'alert' });
  const results = el('div', { className: 'entries' });
  const total = el('h2', {});
  const date = el('input', { id: 'entryDate', type: 'date', max: today, value: today });
  const dish = picker(meal, { id: 'entryName' }), name = dish.input;
  const search = el('input', { type: 'search', placeholder: 'Search by dish, day or date', 'aria-label': 'Search your diary', oninput: draw });

  const problem = (day, value, ignore) => !isDay(day) ? 'Choose a date.'
    : day > dayKey(new Date()) ? 'Choose today or an earlier date.'
    : !value ? `Enter what you had for ${meal}.`
    : hasEntry(diaries[meal], day, value, ignore) ? `“${value}” is already in your diary for that day.` : '';

  function commit(next, message) {
    next = newestFirst(next);
    try { localStorage.setItem(DIARY[meal].key, diaryText(next, meal)); } catch { return false; }
    diaries[meal] = next;
    status.textContent = message;
    draw();
    return true;
  }
  const NO_SPACE = 'Could not save. Your browser’s storage is full or blocked.';
  const clear = () => { for (const p of [status, error, fileStatus, fileError]) p.textContent = ''; };

  const form = el('form', { className: 'add log', noValidate: true, onsubmit: e => {
    e.preventDefault();
    clear();
    const value = name.value.trim(), day = date.value;
    error.textContent = problem(day, value);
    if (error.textContent) return (isDay(day) && day <= dayKey(new Date()) ? name : date).focus();
    search.value = '';
    if (!commit([{ date: day, name: value }, ...diaries[meal]], `Saved ${value} for ${fullDate(day)}.`)) { error.textContent = NO_SPACE; return; }
    dish.set('');
    date.value = today;
  } }, el('div', { className: 'field' }, el('label', { htmlFor: 'entryDate' }, 'Date'), date),
    el('div', { className: 'field' }, el('label', { htmlFor: 'entryName' }, `What did you have for ${meal}?`), dish.box),
    el('button', { className: 'btn main' }, 'Save entry'));

  function row(entry) {
    if (editing === entry) {
      const day = el('input', { type: 'date', max: today, value: entry.date, 'aria-label': 'Date' });
      const edited = picker(meal, { value: entry.name, label: 'Dish', hint: false }), input = edited.input;
      const wrong = el('p', { className: 'error', role: 'alert' });
      const stop = () => { editing = null; draw(); };
      return el('li', { className: 'editing' }, el('form', { className: 'edit', noValidate: true, onsubmit: e => {
        e.preventDefault();
        clear();
        const value = input.value.trim();
        wrong.textContent = problem(day.value, value, entry);
        if (wrong.textContent) return;
        editing = null;
        if (!commit(diaries[meal].map(x => x === entry ? { date: day.value, name: value } : x), `Saved ${value} for ${fullDate(day.value)}.`)) {
          editing = entry;
          wrong.textContent = NO_SPACE;
        }
      }, onkeydown: e => { if (e.key === 'Escape') stop(); } },
        day, edited.box, el('button', { className: 'btn main small' }, 'Save'), btn('Cancel', 'plain small', stop), wrong));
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
          if (!commit(diaries[meal].filter(x => x !== entry), `Deleted ${entry.name}.`)) error.textContent = NO_SPACE;
        } }, 'Delete')));
  }

  function draw() {
    const diary = diaries[meal];
    const words = search.value.toLowerCase().split(/[\s,]+/).filter(Boolean);
    const found = diary.filter(e => {
      const text = `${e.name} ${fullDate(e.date)} ${e.date}`.toLowerCase();
      return e === editing || words.every(w => text.includes(w));
    });
    total.textContent = words.length ? `${count(found.length)} found` : `Your entries (${diary.length})`;
    search.hidden = !diary.length;
    exportButton.disabled = !diary.length;
    if (!found.length) {
      return results.replaceChildren(el('p', { className: 'none' }, diary.length ? 'No entries match your search.' : `Nothing here yet. Save today’s ${meal} above to start your diary.`));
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
    try { incoming = parseDiary(await chosen.text(), meal); } catch {
      fileError.textContent = `This file isn’t valid. Choose a file that was exported from your ${DIARY[meal].title}. Your diary hasn’t changed.`;
      return;
    } finally { file.value = ''; }
    const fresh = incoming.filter(e => !hasEntry(diaries[meal], e.date, e.name)), skipped = incoming.length - fresh.length;
    search.value = '';
    if (!commit([...diaries[meal], ...fresh], '')) { fileError.textContent = NO_SPACE; return; }
    fileStatus.textContent = `Imported ${count(fresh.length)}.` + (skipped ? ` ${count(skipped)} already in your diary.` : '');
  };
  const exportButton = btn('Export diary', 'main', () => {
    clear();
    download(diaryText(diaries[meal], meal), `${meal}-diary-${dayKey(new Date())}.json`);
    fileStatus.textContent = `Exported ${count(diaries[meal].length)}.`;
  });

  newDay = () => {
    const now = dayKey(new Date());
    if (now === today) return;
    if (date.value === today) date.value = now;
    date.max = today = now;
    if (!editing) draw();
  };

  show(title(DIARY[meal].title),
    el('section', { className: 'panel' }, form, error, status),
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
        return el('li', { className: now ? 'today' : '' }, dayCell(monday, i), el('span', { className: meal ? 'meal' : 'unplanned' }, meal || 'Not planned'),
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
  if (!document.hidden && ['#/diary', '#/dinner'].includes(location.hash) && newDay) newDay();
  if (!document.hidden && !pages[location.hash] && !$('ask').open && shownDay !== dayKey(new Date())) homeView();
});

/* ---------- Pages ---------- */

const pages = {
  '#/random': ['Random Breakfast', () => pickView('breakfast')],
  '#/week': ['Weekly Planner', weekView],
  '#/special': ['Special Breakfast', () => pickView('special')],
  '#/diary': [DIARY.breakfast.title, () => diaryView('breakfast')],
  '#/dinner': [DIARY.dinner.title, () => diaryView('dinner')],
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
  for (const meal of ['breakfast', 'dinner']) {
    if (e.key === DIARY[meal].key) { diaries[meal] = loadDiary(meal); if (location.hash === DIARY[meal].page) route(); }
  }
  if (e.key === PLAN_KEY && !pages[location.hash]) route();
});
// Opening or reloading the site always starts on the home page, whatever page the address points to.
if (location.hash) history.replaceState(null, '', location.pathname);
route(true);
