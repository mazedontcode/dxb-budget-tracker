const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const monthName = (ym, style = 'short') => new Date(`${ym}-01T00:00`).toLocaleString('en', { month: style });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const num = (v) => Math.round((Number(v) || 0) * 100) / 100;
const label = (c) => esc(c);

const CURRENCIES = ['AED', 'USD', 'EUR', 'GBP', 'INR', 'SAR', 'QAR', 'KWD', 'OMR', 'BHD', 'PKR', 'PHP', 'EGP'];
const DEFAULT_CATEGORIES = 'Salary, Other income, Rent, Groceries, Transport, Dining, Utilities, Shopping, Health, Education, Entertainment, Other';

let store, data, view = 'dashboard', editing = null, busy = false;

const setting = (id, fallback) => data.Settings.find((s) => s.id === id)?.value || fallback;
const money = (v) => new Intl.NumberFormat('en', { style: 'currency', currency: setting('currency', 'AED') }).format(v);
const categories = () => String(setting('categories', DEFAULT_CATEGORIES)).split(',').map((c) => c.trim()).filter(Boolean);
const inMonth = (ym) => data.Transactions.filter((t) => t.date.startsWith(ym));
const total = (rows, type) => num(rows.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0));

function banner(text, isError) {
  const b = $('#banner');
  b.textContent = text || (store.demo ? 'Demo mode: sample data saved only in this browser. Connect your Google Sheet in Settings.' : 'Connected to your Google Sheet.');
  b.className = isError ? 'error' : '';
}

// Tidy rows, including ones typed directly into the sheet.
function clean(d) {
  d.Transactions.forEach((t) => { t.type = String(t.type).trim().toLowerCase(); t.amount = num(t.amount); t.date = String(t.date); });
  d.Budgets.forEach((b) => { b.amount = num(b.amount); });
  d.Recurring.forEach((r) => { r.type = String(r.type).toLowerCase(); r.amount = num(r.amount); r.day = Number(r.day) || 1; });
  d.Goals.forEach((g) => { g.target = num(g.target); g.saved = num(g.saved); });
  return d;
}

// Add any recurring entries that have fallen due. Fixed ids prevent duplicates.
async function postRecurring() {
  const now = today(), thisMonth = now.slice(0, 7), added = [], changed = [];
  for (const rule of data.Recurring) {
    let ym = rule.lastPosted ? addMonths(rule.lastPosted, 1) : rule.start;
    let last = rule.lastPosted;
    for (; ym && ym <= thisMonth; ym = addMonths(ym, 1)) {
      const [y, m] = ym.split('-').map(Number);
      const date = `${ym}-${pad(Math.min(rule.day, new Date(y, m, 0).getDate()))}`;
      if (date > now) break;
      const id = `rec_${rule.id}_${ym}`;
      if (!data.Transactions.some((t) => t.id === id)) added.push({ id, date, type: rule.type, category: rule.category, amount: rule.amount, note: rule.note });
      last = ym;
    }
    if (last !== rule.lastPosted) changed.push({ ...rule, lastPosted: last });
  }
  if (added.length) await store.upsert('Transactions', added);
  if (changed.length) await store.upsert('Recurring', changed);
  data.Transactions.push(...added);
  changed.forEach((c) => { data.Recurring[data.Recurring.findIndex((r) => r.id === c.id)] = c; });
}

async function reload() {
  const url = localStorage.getItem('budget-url'), key = localStorage.getItem('budget-key');
  store = url ? SheetStore(url, key) : DemoStore();
  data = Object.fromEntries(TAB_NAMES.map((t) => [t, []]));
  banner('Loading…');
  try {
    data = clean(await store.load());
    await postRecurring();
    banner();
  } catch (e) {
    banner(e.message, true);
    view = 'settings';
  }
  render();
}

// Save to the store first, then update the screen. Returns true on success.
async function change(work) {
  if (busy) return false;
  busy = true;
  banner('Saving…');
  try {
    await work();
    data = clean(await store.load());
    await postRecurring();
    editing = null;
    banner();
    render();
    return true;
  } catch (e) {
    banner(e.message, true);
    return false;
  } finally {
    busy = false;
  }
}

const options = (list, selected) => list.map((o) => `<option ${o === selected ? 'selected' : ''}>${esc(o)}</option>`).join('');
const typeSelect = (v) => `<label>Type<select name="type"><option value="expense">Expense</option><option value="income" ${v === 'income' ? 'selected' : ''}>Income</option></select></label>`;
const categorySelect = (v) => `<label>Category<select name="category">${options(v && !categories().includes(v) ? [v, ...categories()] : categories(), v)}</select></label>`;
const field = (label, name, type, value = '', extra = '') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const amountField = (label, name, value, min = '0.01') => field(label, name, 'number', value, `step="0.01" min="${min}" required`);
const actions = (tab, id, edit = true) => `${edit ? `<button class="small" data-edit="${esc(id)}">Edit</button> ` : ''}<button class="small" data-del="${tab}" data-id="${esc(id)}">Delete</button>`;
const submit = (label) => `<button class="primary">${editing ? 'Save' : label}</button>${editing ? '<button type="button" data-cancel>Cancel</button>' : ''}`;
const meter = (title, right, ratio, cls = '') => `<div class="item"><div class="head"><span>${title}</span><span class="note">${right}</span></div><div class="track"><div class="fill ${cls}" style="width:${Math.max(0, Math.min(100, ratio * 100))}%"></div></div></div>`;
const table = (heads, rows, empty) => rows.length
  ? `<table><thead><tr>${heads.map((h) => `<th class="${h === 'Amount' ? 'num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`
  : `<p class="empty">${empty}</p>`;

function budgetMeters(month, withActions) {
  const spent = inMonth(month).filter((t) => t.type === 'expense');
  return data.Budgets.map((b) => {
    const used = num(spent.filter((t) => t.category === b.category).reduce((s, t) => s + t.amount, 0));
    const ratio = b.amount ? used / b.amount : 0;
    const state = ratio > 1 ? ['over', `⛔ Over by ${money(used - b.amount)}`] : ratio === 1 ? ['warn', '⚠️ Limit reached'] : ratio >= 0.8 ? ['warn', '⚠️ Near limit'] : ['', `${money(b.amount - used)} left`];
    return meter(label(b.category), `${money(used)} of ${money(b.amount)} · ${state[1]} ${withActions ? actions('Budgets', b.id) : ''}`, ratio, state[0]);
  }).join('') || '<p class="empty">No budgets yet. Add a monthly limit on the Budgets tab.</p>';
}

function trendChart(month) {
  const months = [-5, -4, -3, -2, -1, 0].map((n) => addMonths(month, n));
  const values = months.map((m) => ({ m, income: total(inMonth(m), 'income'), expense: total(inMonth(m), 'expense') }));
  const max = Math.max(1, ...values.flatMap((v) => [v.income, v.expense]));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * 10 ** Math.floor(Math.log10(max / 4))).find((s) => s * 4 >= max);
  const top = step * 4, y = (v) => 190 - (v / top) * 175;
  const short = new Intl.NumberFormat('en', { notation: 'compact' });
  const grid = [0, 1, 2, 3, 4].map((i) => `<line x1="40" x2="520" y1="${y(i * step)}" y2="${y(i * step)}" stroke="var(${i ? '--grid' : '--axis'})"/><text x="34" y="${y(i * step) + 4}" text-anchor="end">${short.format(i * step)}</text>`).join('');
  const bar = (x, v, color) => {
    const h = 190 - y(v), r = Math.min(4, h);
    return h > 0 ? `<path fill="var(${color})" d="M${x} 190v${r - h}q0 ${-r} ${r} ${-r}h${22 - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>` : '';
  };
  const bars = values.map((v, i) => {
    const x = 40 + i * 80;
    return `<g tabindex="0" data-tip="${monthName(v.m, 'long')} ${v.m.slice(0, 4)}\nIncome ${esc(money(v.income))}\nSpending ${esc(money(v.expense))}"><rect x="${x}" y="10" width="80" height="180" fill="transparent"/>${bar(x + 17, v.income, '--income')}${bar(x + 41, v.expense, '--expense')}<text x="${x + 40}" y="208" text-anchor="middle">${monthName(v.m)}</text></g>`;
  }).join('');
  return `<div class="legend"><span><i style="background:var(--income)"></i>Income</span><span><i style="background:var(--expense)"></i>Spending</span></div>
    <svg viewBox="0 0 520 214" role="img" aria-label="Income and spending for the last six months">${grid}${bars}</svg>
    <details><summary class="note">Show as table</summary><table><tr><th>Month</th><th class="num">Income</th><th class="num">Spending</th></tr>${values.map((v) => `<tr><td>${monthName(v.m)} ${v.m.slice(0, 4)}</td><td class="num">${money(v.income)}</td><td class="num">${money(v.expense)}</td></tr>`).join('')}</table></details>`;
}

const goalMeter = (g, controls) => meter(esc(g.name), `${money(g.saved)} of ${money(g.target)} (${g.target ? Math.round((g.saved / g.target) * 100) : 0}%)${g.deadline ? ` · by ${esc(g.deadline)}` : ''} ${controls}`, g.target ? g.saved / g.target : 0);

const views = {
  dashboard(month) {
    const rows = inMonth(month), income = total(rows, 'income'), expense = total(rows, 'expense');
    const byCategory = {};
    rows.filter((t) => t.type === 'expense').forEach((t) => { byCategory[t.category] = num((byCategory[t.category] || 0) + t.amount); });
    const sorted = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
    const saved = num(data.Goals.reduce((sum, g) => sum + g.saved, 0));
    const recent = [...rows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    const stats = [['Balance', num(income - expense), 'balance'], ['Income', income, 'income'], ['Spending', expense, 'expense'], ['Saved to goals', saved, 'saved']];
    return `<div class="tiles">${stats.map(([l, v, cls]) => `<div class="card tile ${cls}"><span>${l}</span><b>${money(v)}</b></div>`).join('')}</div>
      <div class="grid"><section class="card"><h2>Cash flow, six months</h2>${trendChart(month)}</section>
      <section class="card"><h2>By category</h2>${sorted.map(([c, v]) => meter(label(c), `${money(v)} · ${Math.round((v / expense) * 100)}%`, v / sorted[0][1], 'expense')).join('') || '<p class="empty">No spending this month.</p>'}</section>
      <section class="card"><h2>Recent entries</h2>${recent.map((t) => `<div class="entry"><span class="note">${Number(t.date.slice(8))} ${monthName(t.date.slice(0, 7))}</span><span>${label(t.category)}</span><span class="num">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</span></div>`).join('') || '<p class="empty">Nothing recorded this month.</p>'}<button class="small" data-view="transactions">View all</button></section>
      <section class="card"><h2>Budgets</h2>${budgetMeters(month)}</section></div>`;
  },
  transactions(month) {
    const t = data.Transactions.find((x) => x.id === editing) || {};
    const rows = inMonth(month).sort((a, b) => b.date.localeCompare(a.date));
    return `<section class="card"><h2>${editing ? 'Edit' : 'Add'} transaction</h2><form class="row" data-form="Transactions">
      ${field('Date', 'date', 'date', t.date || today(), 'required')}${typeSelect(t.type)}${categorySelect(t.category)}${amountField('Amount', 'amount', t.amount)}${field('Note', 'note', 'text', t.note)}${submit('Add')}</form></section>
      <section class="card"><h2>${monthName(month, 'long')} ${month.slice(0, 4)}</h2>${table(['Date', 'Category', 'Note', 'Amount', ''], rows.map((x) => `<tr><td>${esc(x.date)}</td><td>${label(x.category)}</td><td>${esc(x.note)}</td><td class="num">${x.type === 'income' ? '+' : '−'}${money(x.amount)}</td><td class="num">${actions('Transactions', x.id)}</td></tr>`), 'Nothing recorded this month.')}</section>`;
  },
  budgets(month) {
    const b = data.Budgets.find((x) => x.id === editing) || {};
    return `<section class="card"><h2>${editing ? 'Edit' : 'Set'} monthly limit</h2><form class="row" data-form="Budgets">${categorySelect(b.category)}${amountField('Limit per month', 'amount', b.amount)}${submit('Save limit')}</form></section>
      <section class="card"><h2>Used in ${monthName(month, 'long')}</h2>${budgetMeters(month, true)}</section>`;
  },
  recurring() {
    const r = data.Recurring.find((x) => x.id === editing) || {};
    return `<section class="card"><h2>${editing ? 'Edit' : 'Add'} monthly entry</h2><form class="row" data-form="Recurring">
      ${typeSelect(r.type)}${categorySelect(r.category)}${amountField('Amount', 'amount', r.amount)}${field('Day of month', 'day', 'number', r.day || 1, 'min="1" max="31" required')}${field('Starting', 'start', 'month', r.start || today().slice(0, 7), 'required')}${field('Note', 'note', 'text', r.note)}${submit('Add')}</form>
      <p class="note">Entries are added when you open the tracker on or after their day. Changes apply to future entries only.</p></section>
      <section class="card">${table(['Day', 'Category', 'Note', 'Amount', ''], data.Recurring.map((x) => `<tr><td>${x.day}</td><td>${label(x.category)}</td><td>${esc(x.note)}</td><td class="num">${x.type === 'income' ? '+' : '−'}${money(x.amount)}</td><td class="num">${actions('Recurring', x.id)}</td></tr>`), 'No recurring entries yet.')}</section>`;
  },
  goals() {
    const g = data.Goals.find((x) => x.id === editing) || {};
    return `<section class="card"><h2>${editing ? 'Edit' : 'New'} goal</h2><form class="row" data-form="Goals">${field('Name', 'name', 'text', g.name, 'required')}${amountField('Target', 'target', g.target)}${amountField('Saved so far', 'saved', g.saved ?? 0, '0')}${field('Deadline (optional)', 'deadline', 'date', g.deadline)}${submit('Add goal')}</form></section>
      <section class="card">${data.Goals.map((x) => goalMeter(x, actions('Goals', x.id)) + `<form class="row item" data-add="${esc(x.id)}">${field('Add money (negative to take out)', 'more', 'number', '', 'step="0.01" required')}<button>Update</button></form>`).join('') || '<p class="empty">No goals yet.</p>'}</section>`;
  },
  settings() {
    return `<section class="card"><h2>Google Sheet connection</h2><form class="row" data-connect>
      ${field('Web app URL', 'url', 'url', localStorage.getItem('budget-url') || '', 'placeholder="https://script.google.com/macros/s/…/exec"')}${field('Secret key', 'key', 'password', localStorage.getItem('budget-key') || '')}<button class="primary">Connect</button></form>
      <p class="note">Leave the URL empty and press Connect to go back to demo mode. See README.md for setup steps.</p></section>
      <section class="card"><h2>Preferences</h2><form class="row" data-prefs><label>Currency<select name="currency">${options(CURRENCIES, setting('currency', 'AED'))}</select></label>${field('Categories (comma separated)', 'categories', 'text', categories().join(', '), 'required')}<button class="primary">Save</button></form>
      <p class="note">Changing currency changes the label only. Amounts are not converted.</p></section>`;
  },
};

function render() {
  $('#tip').hidden = true;
  document.querySelectorAll('[data-view]:not(#add)').forEach((b) => b.toggleAttribute('aria-current', b.dataset.view === view));
  $('#main').innerHTML = views[view]($('#month').value);
}

$('#month').value = today().slice(0, 7);
$('#month').addEventListener('change', (e) => { if (!e.target.value) e.target.value = today().slice(0, 7); editing = null; render(); });
document.addEventListener('click', (e) => {
  const next = e.target.closest('[data-view]')?.dataset.view;
  if (next) { view = next; editing = null; render(); scrollTo(0, 0); }
});

$('#main').addEventListener('click', (e) => {
  const el = e.target.closest('button');
  if (!el) return;
  if (el.dataset.edit) { editing = el.dataset.edit; render(); scrollTo(0, 0); }
  if (el.hasAttribute('data-cancel')) { editing = null; render(); }
  if (el.dataset.del && confirm('Delete this item?')) change(() => store.remove(el.dataset.del, el.dataset.id));
});

$('#main').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target, values = Object.fromEntries(new FormData(form));
  if ('connect' in form.dataset) {
    localStorage.setItem('budget-url', values.url.trim());
    localStorage.setItem('budget-key', values.key.trim());
    view = values.url.trim() ? 'dashboard' : 'settings';
    return reload();
  }
  if ('prefs' in form.dataset) return change(() => store.upsert('Settings', Object.entries(values).map(([id, value]) => ({ id, value }))));
  if (form.dataset.add) {
    const goal = data.Goals.find((g) => g.id === form.dataset.add);
    return change(() => store.upsert('Goals', [{ ...goal, saved: Math.max(0, num(goal.saved + Number(values.more))) }]));
  }
  const tab = form.dataset.form;
  // One budget per category, so the category is its id.
  const old = data[tab].find((x) => x.id === (tab === 'Budgets' ? values.category : editing));
  const row = { ...old, ...values, id: tab === 'Budgets' ? values.category : editing || uid() };
  ['amount', 'target', 'saved', 'day'].forEach((k) => { if (k in row) row[k] = num(row[k]); });
  const renamed = tab === 'Budgets' && editing && editing !== row.id ? editing : null;
  change(async () => { await store.upsert(tab, [row]); if (renamed) await store.remove(tab, renamed); });
});

function showTip(target, x, y) {
  const tip = $('#tip');
  tip.hidden = !target;
  if (!target) return;
  tip.textContent = target.dataset.tip;
  tip.style.left = `${Math.min(x + 12, innerWidth - tip.offsetWidth - 8)}px`;
  tip.style.top = `${y + 12}px`;
}
document.addEventListener('pointermove', (e) => showTip(e.target.closest?.('[data-tip]'), e.clientX, e.clientY));
document.addEventListener('focusin', (e) => { const t = e.target.closest('[data-tip]'); const r = t?.getBoundingClientRect(); showTip(t, r?.left, r?.top); });

reload();
