'use strict';

const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const sync = require('../sync-core.js');

const STORE_KEY = 'food-committee-v2-demo-data';
const html = fs.readFileSync('index.html', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const syncCore = fs.readFileSync('sync-core.js', 'utf8');

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function makeCommittee() {
  const officers = Array.from({ length: 8 }, (_, index) => ({
    id: 'scenario-officer-' + (index + 1),
    name: 'ضابط اختبار ' + String(index + 1).padStart(2, '0'),
    rank: index < 4 ? 'نقيب' : 'ملازم أول',
    active: true
  }));
  const officerIds = officers.slice(0, 4).map(x => x.id);
  const items = [
    { id: 'scenario-rice', name: 'أرز', unit: 'كيلو', price: 40, active: true },
    { id: 'scenario-chicken', name: 'فراخ', unit: 'كيلو', price: 180, active: true },
    { id: 'scenario-eggs', name: 'بيض', unit: 'قطعة', price: 7, active: true },
    { id: 'scenario-tea', name: 'شاي', unit: 'كوب', price: 6, active: true },
    { id: 'scenario-sandwich', name: 'سندوتش', unit: 'سندوتش', price: 35, active: true }
  ];
  const c = {
    id: 'scenario-committee-001',
    name: 'لجنة اختبار التشغيل الكامل',
    status: 'active',
    startDate: '2026-12-01',
    endDate: '',
    officers,
    shiftOfficerIds: officers.map(x => x.id),
    closingOfficerIds: officers.slice(0, 6).map(x => x.id),
    units: ['كيلو', 'جرام', 'قطعة', 'كوب', 'سندوتش', 'عبوة', 'رغيف', 'لتر'],
    items,
    purchases: [
      {
        id: 'scenario-purchase-001',
        date: '2026-12-01',
        supplier: 'مورد المواد الغذائية',
        invoiceNo: 'A-101',
        lines: [
          { id: 'scenario-line-001', name: 'فراخ', qty: 8, unit: 'كيلو', total: 1440 },
          { id: 'scenario-line-002', name: 'أرز', qty: 14, unit: 'كيلو', total: 560 }
        ],
        total: 2000,
        cashPaid: 800,
        credit: 800,
        payments: [{ id: 'scenario-payment-001', date: '2026-12-03', amount: 400 }]
      },
      {
        id: 'scenario-purchase-002',
        date: '2026-12-02',
        supplier: 'مخبز الاختبار',
        invoiceNo: 'B-202',
        lines: [{ id: 'scenario-line-003', name: 'عيش', qty: 10, unit: 'ربطة', total: 150 }],
        total: 150,
        cashPaid: 150,
        credit: 0,
        payments: []
      },
      {
        id: 'scenario-purchase-003',
        date: '2026-12-04',
        supplier: 'مورد المشروبات',
        invoiceNo: 'C-303',
        lines: [{ id: 'scenario-line-004', name: 'شاي', qty: 100, unit: 'كوب', total: 1000 }],
        total: 1000,
        cashPaid: 0,
        credit: 750,
        payments: [{ id: 'scenario-payment-002', date: '2026-12-05', amount: 250 }]
      }
    ],
    cashMovements: [
      { id: 'scenario-cash-001', date: '2026-12-01', type: 'in', description: 'رصيد افتتاحي', amount: 7000 },
      { id: 'scenario-cash-002', date: '2026-12-01', type: 'in', description: 'توريد نقدية', amount: 1200 },
      { id: 'scenario-cash-003', date: '2026-12-01', type: 'in', description: 'تصديق ضابط 01', amount: 50, officerId: officers[0].id, officerName: officers[0].name },
      { id: 'scenario-cash-004', date: '2026-12-01', type: 'in', description: 'تصديق ضابط 02', amount: 10, officerId: officers[1].id, officerName: officers[1].name },
      { id: 'scenario-cash-005', date: '2026-12-01', type: 'in', description: 'تصديق ضابط 03', amount: 46, officerId: officers[2].id, officerName: officers[2].name },
      { id: 'scenario-cash-006', date: '2026-12-02', type: 'in', description: 'تصديق ضابط 05', amount: 20, officerId: officers[4].id, officerName: officers[4].name },
      { id: 'scenario-cash-007', date: '2026-12-03', type: 'out', description: 'نقل مشتريات', amount: 250 }
    ],
    days: {},
    positionCash: 2500,
    positionStock: 4000,
    positionUpdatedAt: '2026-12-05T10:00:00.000Z'
  };
  function day(date) {
    if (!c.days[date]) c.days[date] = {
      date,
      meals: { breakfast: { entries: [] }, lunch: { entries: [] }, dinner: { entries: [] } }
    };
    return c.days[date];
  }
  function sharedLine({ date, meal, groupId, batchId, name, itemId, unit, totalQty, lineTotal, officers: members }) {
    const rows = members.map(id => {
      const officer = officers.find(x => x.id === id);
      const row = {
        id: batchId + '-' + id,
        batchId,
        officerId: id,
        officerName: officer.name,
        itemId,
        name,
        qty: totalQty / members.length,
        totalQty,
        unit,
        unitPrice: lineTotal / totalQty,
        lineTotal
      };
      if (meal === 'lunch') row.mealId = groupId;
      else row.orderId = groupId;
      return row;
    });
    day(date).meals[meal].entries.push(...rows);
  }

  // Breakfast and lunch each contain two lines. The individual share is 22.33 EGP,
  // so the committee must round the whole meal once to 23 EGP.
  sharedLine({
    date: '2026-12-01', meal: 'breakfast', groupId: 'scenario-breakfast-order',
    batchId: 'scenario-breakfast-line-1', name: 'أرز', itemId: 'scenario-rice',
    unit: 'كيلو', totalQty: 1, lineTotal: 60.04, officers: officerIds
  });
  sharedLine({
    date: '2026-12-01', meal: 'breakfast', groupId: 'scenario-breakfast-order',
    batchId: 'scenario-breakfast-line-2', name: 'بيض', itemId: 'scenario-eggs',
    unit: 'قطعة', totalQty: 4, lineTotal: 29.28, officers: officerIds
  });
  sharedLine({
    date: '2026-12-01', meal: 'lunch', groupId: 'scenario-lunch-meal',
    batchId: 'scenario-lunch-line-1', name: 'فراخ', itemId: 'scenario-chicken',
    unit: 'كيلو', totalQty: 1, lineTotal: 40.02, officers: officerIds
  });
  sharedLine({
    date: '2026-12-01', meal: 'lunch', groupId: 'scenario-lunch-meal',
    batchId: 'scenario-lunch-line-2', name: 'أرز', itemId: 'scenario-rice',
    unit: 'كيلو', totalQty: 1, lineTotal: 49.30, officers: officerIds
  });

  day('2026-12-01').meals.dinner.entries.push({
    id: 'scenario-dinner-o2',
    batchId: 'scenario-dinner-o2-batch',
    orderId: 'scenario-dinner-order-o2',
    officerId: officers[1].id,
    officerName: officers[1].name,
    itemId: 'scenario-sandwich',
    name: 'سندوتش',
    qty: 1,
    totalQty: 1,
    unit: 'سندوتش',
    unitPrice: 27.1,
    lineTotal: 27.1
  });

  // Legacy-style single-officer row, priced from qty × unitPrice.
  day('2026-12-02').meals.breakfast.entries.push({
    id: 'scenario-legacy-o5',
    officerId: officers[4].id,
    officerName: officers[4].name,
    itemId: 'scenario-eggs',
    name: 'بيض',
    qty: 1,
    unit: 'قطعة',
    unitPrice: 10.2
  });

  return {
    version: '2.7.2-vault-passwords',
    activeCommitteeId: c.id,
    committees: [c],
    settings: { demoMode: false, revision: 1, lastSavedAt: '2026-12-05T10:00:00.000Z' }
  };
}

let runtime;
let w;
let d;
let seed;

async function waitFor(fn, label) {
  for (let i = 0; i < 80; i++) {
    if (fn()) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error('Timed out waiting for ' + label);
}

before(async () => {
  seed = makeCommittee();
  runtime = new JSDOM(html, {
    url: 'https://committee-food-operational-test.local/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  w = runtime.window;
  d = w.document;
  w.confirm = () => true;
  w.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
  w.localStorage.setItem(STORE_KEY, JSON.stringify(seed));
  w.eval(syncCore);
  w.eval(app);
  await waitFor(() => d.querySelector('.meal-tabs-simple'), 'operational scenario application startup');
});

after(() => {
  if (runtime) runtime.window.close();
});

function committee() {
  return w.activeCommittee();
}

function stateCopy() {
  return clone(seed);
}

test('operational fixture loads without losing committee, officers, purchases or meal records', () => {
  const c = committee();
  assert.equal(c.id, seed.activeCommitteeId);
  assert.equal(c.officers.length, 8);
  assert.equal(c.items.length, 5);
  assert.equal(c.purchases.length, 3);
  assert.equal(w.validateAppData(seed), true);
  assert.equal(w.allEntries().length, 18);
  assert.equal(w.allEntryStats(), 18);
  assert.ok(c.days['2026-12-01']);
  assert.ok(c.days['2026-12-02']);
});

test('shared breakfast and lunch split across participants, then round the whole officer meal upward once', () => {
  const c = committee();
  const charges = w.officerMealChargeGroups(w.allEntries(), c.items);
  const charge = (officerId, meal) => charges.find(x =>
    x.officerId === officerId && x.meal === meal
  )?.amount;
  const o1 = c.officers[0].id;
  const o2 = c.officers[1].id;
  const o3 = c.officers[2].id;
  const o4 = c.officers[3].id;
  const o5 = c.officers[4].id;
  assert.equal(charge(o1, 'breakfast'), 23);
  assert.equal(charge(o1, 'lunch'), 23);
  assert.equal(charge(o2, 'breakfast'), 23);
  assert.equal(charge(o2, 'lunch'), 23);
  assert.equal(charge(o2, 'dinner'), 28);
  assert.equal(charge(o3, 'lunch'), 23);
  assert.equal(charge(o4, 'breakfast'), 23);
  assert.equal(charge(o5, 'breakfast'), 11);
  const spend = w.officerMealSpend(w.allEntries(), c.officers, c.items);
  assert.equal(spend.find(x => x.officer === c.officers[0].name).total, 46);
  assert.equal(spend.find(x => x.officer === c.officers[1].name).total, 74);
  assert.equal(spend.find(x => x.officer === c.officers[4].name).total, 11);
  assert.equal(w.ceilWhole(22.33), 23);
  assert.equal(w.ceilWhole(23), 23);
  assert.equal(w.ceilWhole(0), 0);
});

test('meal pricing fallback order supports explicit share, batch split, unit price and catalog price', () => {
  const c = committee();
  const batchSizes = new Map([['batch-4', 4]]);
  assert.equal(w.officerEntryAmount({
    officerShare: 7.25, batchId: 'batch-4', lineTotal: 100, qty: 1, unitPrice: 90
  }, batchSizes, c.items), 7.25);
  assert.equal(w.officerEntryAmount({
    batchId: 'batch-4', lineTotal: 100
  }, batchSizes, c.items), 25);
  assert.equal(w.officerEntryAmount({
    qty: 2, unitPrice: 10
  }, batchSizes, c.items), 20);
  assert.equal(w.officerEntryAmount({
    qty: 3, itemId: 'scenario-eggs'
  }, batchSizes, c.items), 21);
});

test('closing statement includes automatic participants, manual officers, deposits, dues and credits', () => {
  const c = committee();
  const closing = w.committeeClosingRows(c, '', '');
  const byId = id => closing.rows.find(x => x.id === id);
  assert.equal(closing.rows.length, 6);
  assert.equal(closing.totalBreakfastDinner, 131);
  assert.equal(closing.totalLunch, 92);
  assert.equal(closing.totalConsumption, 223);
  assert.equal(closing.totalEndorsement, 126);
  assert.equal(closing.totalDue, 110);
  assert.equal(closing.totalCredit, 13);
  assert.equal(byId(c.officers[0].id).credit, 4);
  assert.equal(byId(c.officers[1].id).due, 64);
  assert.equal(byId(c.officers[2].id).due, 0);
  assert.equal(byId(c.officers[3].id).due, 46);
  assert.equal(byId(c.officers[4].id).credit, 9);
  assert.equal(byId(c.officers[5].id).consumption, 0);
  assert.equal(byId(c.officers[5].id).manual, true);
});

test('closing defaults to the whole committee period and includes all officer deposits', () => {
  w.eval("closingPeriod={from:'',to:''}");
  const c = committee();
  const screen = w.renderClosingCommittee(c);
  assert.ok(screen.includes('name="from" value="2026-12-01"'), 'Default closing range must start from the committee start date, not the current month.');
  assert.ok(screen.includes('126 ج'), 'Default closing table must include all December officer deposits across the committee period.');
  const statement = w.renderClosingOfficerDetails(c, c.officers[1].id);
  assert.ok(statement.includes('كشف حساب ضابط اختبار 02'));
  assert.ok(statement.includes('74 ج'), 'Officer statement must include meal consumption from the committee start date.');
  assert.ok(statement.includes('10 ج'), 'Officer statement must include the officer deposit from the committee start date.');
});

test('legacy officer deposits without an officer ID are matched by a unique normalized officer name', () => {
  const c = committee(), officer = c.officers[1];
  c.cashMovements.push({
    id: 'scenario-legacy-attestation',
    date: '2026-12-03',
    type: 'in',
    description: 'تصديق قديم بدون رقم ضابط',
    amount: 9,
    officerName: officer.name.replace(/\\s+/g, '')
  });
  const closing = w.committeeClosingRows(c, '2026-12-01', '2027-01-01');
  const row = closing.rows.find(x => x.id === officer.id);
  assert.equal(row.endorsement, 19, 'The old name-only deposit must be added to the already linked deposit.');
  assert.equal(row.automatic, true, 'A name-resolved deposit must add the officer to closing automatically.');
  const statement = w.renderClosingOfficerDetails(c, officer.id);
  assert.ok(statement.includes('19 ج'), 'The individual statement must show the name-resolved deposit total.');
  c.cashMovements = c.cashMovements.filter(x => x.id !== 'scenario-legacy-attestation');
});

test('date filters include only matching meal records and keep chronological ordering', () => {
  const all = w.allEntries('', '');
  const firstDay = w.allEntries('2026-12-01', '2026-12-01');
  const secondDay = w.allEntries('2026-12-02', '2026-12-02');
  assert.equal(all.length, 18);
  assert.equal(firstDay.length, 17);
  assert.equal(secondDay.length, 1);
  assert.ok(all.every((row, index) => index === 0 || all[index - 1].date <= row.date));
  assert.ok(firstDay.every(row => row.date === '2026-12-01'));
});

test('purchase balances include opening cash, partial payments, fully paid invoices and outstanding debt', () => {
  const c = committee();
  assert.equal(w.outstandingInvoiceDebt(), 1550);
  const invoiceRows = w.cashRows().filter(x => x.source === 'invoice' || x.source === 'invoice-payment');
  assert.equal(invoiceRows.length, 4);
  assert.equal(invoiceRows.filter(x => x.source === 'invoice-payment').length, 2);
  const totals = w.cashTotals();
  assert.equal(totals.incoming, 8326);
  assert.equal(totals.outgoing, 1850);
  assert.equal(totals.balance, 6476);
  assert.equal(c.purchases[0].total - c.purchases[0].cashPaid - c.purchases[0].payments[0].amount, 800);
  assert.equal(c.purchases[1].total - c.purchases[1].cashPaid, 0);
  assert.equal(c.purchases[2].total - c.purchases[2].payments[0].amount, 750);
});

test('committee position uses cashflow balance, inventory, petty cash and liabilities', () => {
  const c = committee();
  const balances = w.committeePositionOfficerBalances(c);
  assert.equal(balances.totalDue, 110);
  assert.equal(balances.totalCredit, 13);
  assert.equal(w.cashTotals().balance, 6476);
  w.setPage('position');
  const screen = d.querySelector('#page-content').textContent;
  assert.ok(screen.includes('9,023 ج'), 'Net position must equal 6,476 ledger cash + 4,000 inventory + 110 receivable - 13 officer credit - 1,550 supplier debt.');
  assert.ok(screen.includes('1,563 ج'), 'Total liabilities must equal 13 officer credit + 1,550 supplier debt.');
  assert.ok(screen.includes('6,476 ج'), 'Cash must come from the cashflow ledger.');
  assert.ok(screen.includes('1,550 ج'), 'Supplier debt must be visible.');
});

test('committee position needs inventory but never asks for manual cash', () => {
  const c = committee();
  c.positionStock = null;
  w.setPage('position');
  const root = d.querySelector('#page-content');
  assert.ok(root.textContent.includes('6,476 ج'), 'Ledger cash should remain visible without a saved inventory value.');
  assert.ok(root.textContent.includes('أدخل قيمة الجرد'), 'The net position should ask only for the inventory value.');
  assert.equal(root.querySelector('#position-save [name="positionCash"]'), null);
  assert.ok(root.querySelector('.position-page-scroll'), 'The long position page should scroll inside its own container.');
});

test('committee auto-lock is five minutes and recognizes scroll activity', () => {
  assert.match(app, /setTimeout\(\(\)=>lockCurrentSyncSession\(false\),300000\)/);
  assert.match(app, /\['pointerdown','keydown','input','touchstart','change','wheel','scroll'\]/);
});

test('all operational screens render against the same live committee dataset', () => {
  const pages = [
    ['purchases', 'المشتريات'],
    ['cash', 'الصادر والوارد'],
    ['reports', 'تقرير الاستهلاك'],
    ['closing', 'تقفيل اللجنة'],
    ['debt', 'الدين القائم'],
    ['position', 'موقف اللجنة'],
    ['settings', 'الإعدادات']
  ];
  for (const [page, title] of pages) {
    w.setPage(page);
    assert.equal(d.querySelector('#page-title').textContent, title);
    assert.ok(d.querySelector('#page-content').textContent.trim().length > 30, page + ' screen should show operational content.');
  }
  const officerStatement = w.renderClosingOfficerDetails(committee(), committee().officers[1].id);
  assert.ok(officerStatement.includes('كشف حساب ضابط اختبار 02'));
  assert.ok(officerStatement.includes('74 ج'));
  w.setPage('meals');
});

test('application validation rejects malformed operational records and impossible balances', () => {
  const cases = [
    ['duplicate officer id', x => { x.committees[0].officers[1].id = x.committees[0].officers[0].id; }],
    ['duplicate normalized officer name', x => { x.committees[0].officers[1].name = x.committees[0].officers[0].name; }],
    ['duplicate unit', x => { x.committees[0].units.push('كيلو'); }],
    ['duplicate item id', x => { x.committees[0].items[1].id = x.committees[0].items[0].id; }],
    ['duplicate normalized item name', x => { x.committees[0].items[1].name = x.committees[0].items[0].name; }],
    ['duplicate meal row id', x => { x.committees[0].days['2026-12-01'].meals.breakfast.entries[1].id = x.committees[0].days['2026-12-01'].meals.breakfast.entries[0].id; }],
    ['unknown meal officer', x => { x.committees[0].days['2026-12-01'].meals.breakfast.entries[0].officerId = 'missing-officer'; }],
    ['zero meal quantity', x => { x.committees[0].days['2026-12-01'].meals.breakfast.entries[0].qty = 0; }],
    ['invalid calendar date', x => { const c=x.committees[0]; c.days['2026-02-30']=c.days['2026-12-01']; delete c.days['2026-12-01']; }],
    ['purchase line total mismatch', x => { x.committees[0].purchases[0].total += 1; }],
    ['overpaid invoice', x => { x.committees[0].purchases[0].payments[0].amount = 1201; }],
    ['invalid cash movement type', x => { x.committees[0].cashMovements[0].type = 'sideways'; }],
    ['zero cash movement', x => { x.committees[0].cashMovements[0].amount = 0; }],
    ['missing active committee', x => { x.activeCommitteeId = 'not-a-committee'; }]
  ];
  for (const [label, mutate] of cases) {
    const invalid = stateCopy();
    mutate(invalid);
    assert.equal(w.validateAppData(invalid), false, 'Must reject ' + label);
  }
});

test('legacy meal orders migrate into the current entry structure without losing the officer or item', () => {
  const legacy = stateCopy();
  const c = legacy.committees[0];
  const officer = c.officers[4];
  c.days['2026-12-02'].meals.breakfast.orders = {
    [officer.id]: [{ itemId: 'scenario-eggs', name: 'بيض', qty: 2, unit: 'قطعة', price: 7 }]
  };
  delete c.days['2026-12-02'].meals.breakfast.entries;
  const migrated = w.migrateAppData(legacy);
  assert.ok(migrated);
  const rows = migrated.committees[0].days['2026-12-02'].meals.breakfast.entries;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].officerId, officer.id);
  assert.equal(rows[0].itemId, 'scenario-eggs');
  assert.equal(rows[0].lineTotal, 14);
  assert.equal(w.validateAppData(migrated), true);
});

test('a month of three-shift activity for eight officers stays valid and calculates every officer meal', () => {
  const monthly = stateCopy();
  const c = monthly.committees[0];
  c.startDate = '2026-11-01';
  c.days = {};
  const memberIds = c.officers.map(x => x.id);
  const meals = ['breakfast', 'lunch', 'dinner'];
  for (let dayNumber = 1; dayNumber <= 30; dayNumber++) {
    const date = '2026-11-' + String(dayNumber).padStart(2, '0');
    c.days[date] = { date, meals: { breakfast: { entries: [] }, lunch: { entries: [] }, dinner: { entries: [] } } };
    for (const meal of meals) {
      const batchId = 'volume-' + date + '-' + meal;
      for (const officerId of memberIds) {
        const row = {
          id: batchId + '-' + officerId,
          batchId,
          officerId,
          officerName: c.officers.find(x => x.id === officerId).name,
          itemId: 'scenario-rice',
          name: 'أرز',
          qty: 1 / memberIds.length,
          totalQty: 1,
          unit: 'كيلو',
          unitPrice: 80,
          lineTotal: 80
        };
        if (meal === 'lunch') row.mealId = batchId;
        else row.orderId = batchId;
        c.days[date].meals[meal].entries.push(row);
      }
    }
  }
  const migrated = w.migrateAppData(monthly);
  assert.ok(migrated);
  const rows = Object.entries(migrated.committees[0].days).flatMap(([date, day]) =>
    Object.entries(day.meals).flatMap(([meal, data]) =>
      data.entries.map(entry => ({ ...entry, date, meal }))
    )
  );
  assert.equal(rows.length, 720);
  assert.equal(w.officerMealChargeGroups(rows, c.items).length, 720);
  const oneOfficer = w.officerMealChargeGroups(rows, c.items).filter(x => x.officerId === memberIds[0]);
  assert.equal(oneOfficer.length, 90);
  assert.ok(oneOfficer.every(x => x.amount === 10));
  assert.equal(w.validateAppData(migrated), true);
});

test('two devices merge separate live changes but flag same-record edits and delete-versus-edit', () => {
  const base = clone(committee());
  const local = clone(base);
  const remote = clone(base);
  local.cashMovements.push({
    id: 'device-a-cash', date: '2026-12-06', type: 'out',
    description: 'مصروف تشغيل من الجهاز الأول', amount: 75
  });
  remote.purchases.push({
    id: 'device-b-purchase', date: '2026-12-06', supplier: 'مورد من الجهاز الثاني',
    invoiceNo: 'D-404', lines: [{ id: 'device-b-line', name: 'أرز', qty: 2, unit: 'كيلو', total: 80 }],
    total: 80, cashPaid: 80, credit: 0, payments: []
  });
  const merged = sync.mergeThreeWay(base, local, remote);
  assert.deepEqual(merged.conflicts, []);
  assert.ok(merged.merged.cashMovements.some(x => x.id === 'device-a-cash'));
  assert.ok(merged.merged.purchases.some(x => x.id === 'device-b-purchase'));
  const combined = stateCopy();
  combined.committees[0] = merged.merged;
  assert.equal(w.validateAppData(combined), true);

  const editA = clone(base);
  const editB = clone(base);
  editA.purchases[0].supplier = 'تعديل الجهاز الأول';
  editB.purchases[0].supplier = 'تعديل الجهاز الثاني';
  const editConflict = sync.mergeThreeWay(base, editA, editB);
  assert.ok(editConflict.conflicts.some(path => path.includes('scenario-purchase-001')));

  const deleteA = clone(base);
  const editOther = clone(base);
  deleteA.purchases = deleteA.purchases.filter(x => x.id !== 'scenario-purchase-001');
  editOther.purchases.find(x => x.id === 'scenario-purchase-001').supplier = 'فاتورة معدلة';
  const deleteConflict = sync.mergeThreeWay(base, deleteA, editOther);
  assert.ok(deleteConflict.conflicts.some(path => path.includes('scenario-purchase-001')));
});


test('manual committee period spans a month boundary without auto-closing or resetting records', () => {
  const crossing = stateCopy();
  const c = crossing.committees[0];
  c.status = 'active';
  c.startDate = '2026-12-20';
  c.endDate = '2027-01-15';
  c.days['2027-01-01'] = {
    date: '2027-01-01',
    meals: {
      breakfast: { entries: [{
        id: 'jan-boundary-meal', officerId: c.officers[0].id,
        officerName: c.officers[0].name, itemId: 'scenario-eggs',
        name: 'بيض', qty: 1, unit: 'قطعة', unitPrice: 7, lineTotal: 7
      }] },
      lunch: { entries: [] },
      dinner: { entries: [] }
    }
  };
  c.cashMovements.push({
    id: 'jan-boundary-cash', date: '2027-01-01', type: 'in',
    description: 'إيداع بعد بداية الشهر الجديد', amount: 25
  });
  c.purchases.push({
    id: 'jan-boundary-purchase', date: '2027-01-01', supplier: 'مورد يناير',
    invoiceNo: 'JAN-01',
    lines: [{ id: 'jan-boundary-line', name: 'بيض', qty: 2, unit: 'قطعة', total: 14 }],
    total: 14, cashPaid: 14, credit: 0, payments: []
  });
  const expectedIds = {
    days: Object.keys(c.days).sort(),
    purchases: c.purchases.map(x => x.id),
    cash: c.cashMovements.map(x => x.id)
  };
  const migrated = w.migrateAppData(crossing);
  assert.ok(migrated);
  const kept = migrated.committees[0];
  assert.equal(kept.status, 'active');
  assert.equal(kept.startDate, '2026-12-20');
  assert.equal(kept.endDate, '2027-01-15');
  assert.equal(Object.keys(kept.days).sort().join('|'), expectedIds.days.join('|'));
  assert.equal(Array.from(kept.purchases, x => x.id).join('|'), expectedIds.purchases.join('|'));
  assert.equal(Array.from(kept.cashMovements, x => x.id).join('|'), expectedIds.cash.join('|'));
  assert.ok(kept.days['2027-01-01'].meals.breakfast.entries.some(x => x.id === 'jan-boundary-meal'));
  assert.ok(kept.purchases.some(x => x.id === 'jan-boundary-purchase'));
  assert.ok(kept.cashMovements.some(x => x.id === 'jan-boundary-cash'));
  w.eval("closingPeriod={from:'',to:''}");
  const period = w.committeeClosingDateRange(kept);
  assert.equal(period.from, '2026-12-20');
  assert.equal(period.to, '2027-01-15');
});
