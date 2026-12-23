// Data layer. Both stores share load / upsert / remove, so a multi-user
// backend can later replace SheetStore without touching the screens.
const TAB_NAMES = ['Transactions', 'Budgets', 'Recurring', 'Goals', 'Settings'];

function DemoStore() {
  const KEY = 'budget-demo';
  const read = () => JSON.parse(localStorage.getItem(KEY) || 'null') || sampleData();
  const write = (d) => localStorage.setItem(KEY, JSON.stringify(d));
  return {
    demo: true,
    async load() { const d = read(); write(d); return d; },
    async upsert(tab, rows) {
      const d = read();
      rows.forEach((row) => {
        const i = d[tab].findIndex((x) => x.id === row.id);
        if (i < 0) d[tab].push(row); else d[tab][i] = row;
      });
      write(d);
    },
    async remove(tab, id) {
      const d = read();
      d[tab] = d[tab].filter((x) => x.id !== id);
      write(d);
    },
  };
}

function SheetStore(url, key) {
  async function call(body) {
    let json;
    try {
      // text/plain avoids a CORS preflight, which Apps Script cannot answer.
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ key, ...body }),
      });
      json = await res.json();
    } catch (e) {
      throw new Error('Could not reach your sheet. Check the web app URL, that access is "Anyone", and your internet.');
    }
    if (!json.ok) throw new Error(json.error);
    return json.data;
  }
  return {
    demo: false,
    load: () => call({ action: 'load' }),
    upsert: (tab, rows) => call({ action: 'upsert', tab, rows }),
    remove: (tab, id) => call({ action: 'remove', tab, id }),
  };
}

function sampleData() {
  const d = Object.fromEntries(TAB_NAMES.map((t) => [t, []]));
  const now = new Date();
  for (let back = 5; back >= 0; back--) {
    const m = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const ym = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
    [['income', 'Salary', 15000, 1], ['expense', 'Rent', 4500, 2], ['expense', 'Groceries', 1100 + back * 70, 6],
     ['expense', 'Transport', 450 + back * 25, 9], ['expense', 'Dining', 700 - back * 40, 14],
     ['expense', 'Utilities', 520 + (back % 3) * 60, 18]].forEach(([type, category, amount, day], i) => {
      if (back === 0 && day > now.getDate()) return;
      d.Transactions.push({ id: `s${back}-${i}`, date: `${ym}-${String(day).padStart(2, '0')}`, type, category, amount, note: 'Sample' });
    });
  }
  d.Budgets = [['Rent', 4500], ['Groceries', 1200], ['Transport', 500], ['Dining', 600]]
    .map(([category, amount]) => ({ id: category, category, amount }));
  d.Goals = [{ id: 'g1', name: 'Emergency fund', target: 30000, saved: 12000, deadline: '' }];
  return d;
}
