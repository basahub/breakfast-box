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

function weekView() {
  const names = lists.breakfast.map(i => i.name);
  if (names.length < 7) {
    const n = names.length;
    return tooFew('Weekly Planner', `A weekly plan needs at least 7 different breakfasts. Your Breakfast List has ${n}, so add ${7 - n} more.`);
  }
  let plan = shuffle(names).slice(0, 7);
  const refused = new Set();

  const table = changed => el('ol', { className: 'plan' }, ...DAYS.map((day, i) =>
    el('li', { className: changed.includes(i) ? 'new' : '' },
      el('span', { className: 'day' }, day), el('span', { className: 'meal' }, plan[i]),
      changed.includes(i) ? el('span', { className: 'tag' }, 'New') : null)));

  function review(changed = []) {
    const ask = el('p', { className: 'ask', tabIndex: -1 }, changed.length ? 'Here’s the updated plan. Happy with it now?' : 'Happy with this plan?');
    show(title('Weekly Planner'), el('section', { className: 'panel' }, table(changed), ask,
      el('div', { className: 'row' }, btn('No', 'plain', choose), btn('Yes', 'main', accept))));
    if (changed.length) focusOn(ask);
  }

  function accept() {
    const message = el('p', { className: 'ask done', tabIndex: -1 }, 'Plan confirmed! Your breakfasts are set, Monday to Sunday.');
    show(title('Weekly Planner'), el('section', { className: 'panel' }, message, table([]),
      el('div', { className: 'row' }, el('a', { className: 'btn main', href: '#/' }, 'Back to home'))));
    focusOn(message);
    scrollTo(0, 0);
  }

  function choose() {
    const error = el('p', { className: 'error', role: 'alert' });
    const legend = el('legend', { tabIndex: -1 }, 'Which days would you like to change?');
    const boxes = DAYS.map((day, i) => el('input', { type: 'checkbox', value: String(i) }));
    const form = el('form', { onsubmit: e => { e.preventDefault(); replace(boxes.flatMap((b, i) => b.checked ? [i] : []), error); } },
      el('fieldset', {}, legend, el('div', { className: 'plan choose' }, ...DAYS.map((day, i) =>
        el('label', {}, boxes[i], el('span', { className: 'day' }, day), el('span', { className: 'meal' }, plan[i]))))),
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

  review();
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
    const url = URL.createObjectURL(new Blob([serialize(lists)], { type: 'application/json' }));
    const a = el('a', { href: url, download: 'breakfast-box-lists.json' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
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

/* ---------- Pages ---------- */

const pages = {
  '#/random': ['Random Breakfast', () => pickView('breakfast')],
  '#/week': ['Weekly Planner', weekView],
  '#/special': ['Special Breakfast', () => pickView('special')],
  '#/lists': ['Manage Breakfast Lists', listsView],
  '#/data': ['Export / Import Data', dataView]
};

function route(first) {
  const page = pages[location.hash];
  settle(false);
  $('back').hidden = !page;
  document.title = page ? `${page[0]} – Breakfast Box` : 'Breakfast Box';
  if (page) page[1](); else show($('t-home').content.cloneNode(true));
  scrollTo(0, 0);
  if (first !== true) focusOn(main.querySelector('h1'));
}

window.addEventListener('hashchange', route);
// Another tab changed the lists: pick the change up so neither tab overwrites the other.
window.addEventListener('storage', e => { if (e.key === KEY) { lists = load(); route(); } });
route(true);
