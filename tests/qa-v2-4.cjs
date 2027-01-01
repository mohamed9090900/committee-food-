'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');

const appSource = fs.readFileSync('app.js', 'utf8');
const htmlSource = fs.readFileSync('index.html', 'utf8');
const cssSource = fs.readFileSync('styles.css', 'utf8');
const seedBase = JSON.parse(fs.readFileSync('assets/demo-data-v2.json', 'utf8'));
const STORE_KEY = 'food-committee-v2-demo-data';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const checks = [];
function check(name, fn) { checks.push({ name, fn }); }
function expect(condition, message) { assert.ok(condition, message); }
function createRuntime() {
  const seed = JSON.parse(JSON.stringify(seedBase));
  const c = seed.committees.find(x => x.id === seed.activeCommitteeId);
  expect(c && c.officers.length >= 2, 'The demo fixture must contain a committee and at least two officers.');
  c.shiftOfficerIds = c.officers.slice(0, 2).map(x => x.id);
  if (!c.units.includes('كيلو')) c.units.push('كيلو');
  c.items = c.items.filter(x => x.id !== 'qa-item-kilo');
  c.items.push({ id: 'qa-item-kilo', name: 'دقيق اختبار QA', unit: 'كيلو', price: 100, active: true });
  const originalIds = Object.values(c.days).flatMap(d => Object.values(d.meals || {}).flatMap(m => (m.entries || []).map(e => e.id)));
  const dom = new JSDOM(htmlSource, { url: 'https://committee-food.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.confirm = () => true;
  w.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
  w.localStorage.setItem(STORE_KEY, JSON.stringify(seed));
  w.eval(appSource);
  return { dom, w, originalIds, cId: c.id };
}
function get(el, message) { expect(el, message || 'Expected control was not found.'); return el; }
function click(w, selector) { const el = get(w.document.querySelector(selector), 'Missing clickable element: ' + selector); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); }
function selectAllShiftOfficers(w) {
  let guard = 0;
  while (guard++ < 40) {
    const next = [...w.document.querySelectorAll('.meal-people-list .officer-chip')].find(el => !el.classList.contains('selected'));
    if (!next) return;
    next.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  }
  throw new Error('Could not select all visible shift officers.');
}
function fill(w, selector, value) { const el = get(w.document.querySelector(selector), 'Missing input: ' + selector); el.value = String(value); el.dispatchEvent(new w.Event('input', { bubbles: true })); return el; }
async function submit(w, selector) { const form = get(w.document.querySelector(selector), 'Missing form: ' + selector); form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await sleep(80); }
async function waitFor(fn, label) { for (let i = 0; i < 40; i++) { if (fn()) return; await sleep(25); } throw new Error('Timed out waiting for ' + label); }
function state(w) { return JSON.parse(w.localStorage.getItem(STORE_KEY)); }
function active(state, id) { return state.committees.find(c => c.id === id); }
function day(c, date) { return c.days[date] || { meals: { breakfast: { entries: [] }, lunch: { entries: [] }, dinner: { entries: [] } } }; }
function entries(c, date, meal) { return day(c, date).meals[meal].entries; }

(async () => {
  const rt = createRuntime(), w = rt.w, d = w.document;
  try {
    await waitFor(() => d.querySelector('.meal-tabs-simple'), 'first app render');
    check('The 2.5.1 interface loads without replacing existing data', () => {
      const current = active(state(w), rt.cId);
      expect(current, 'Active committee must remain present.');
      expect(rt.originalIds.every(id => Object.values(current.days).flatMap(x => Object.values(x.meals || {}).flatMap(m => (m.entries || []).map(e => e.id))).includes(id)), 'Existing meal records must remain untouched.');
      expect(current.items.some(x => x.id === 'qa-item-kilo'), 'Existing catalog records plus QA fixture should remain.');
      expect(d.querySelector('.brand img')?.getAttribute('src') === 'assets/committee-logo.webp', 'Sidebar must use the square logo asset.');
      expect(d.querySelector('.top-center-brand .top-logo')?.getAttribute('src') === 'assets/committee-logo.webp', 'Header must use the square logo asset in the center.');
      expect(!d.querySelector('.topbar .eyebrow'), 'The redundant system name must not appear in the header.');
      expect(d.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') === 'assets/committee-logo.webp', 'Home screen icon must use the square logo asset.');
    });
    check('All agreed food and drink units are added without removing existing units', () => {
      const c = active(state(w), rt.cId);
      const expected = ['ملليلتر','رغيف','فنجان','وجبة','باكو','برطمان','جركن','كرتونة','دستة','شريحة','قالب'];
      expect(expected.every(unit => c.units.includes(unit)), 'All eleven agreed new units must be available.');
      expect(['كيلو','جرام','سندوتش','طبق','قطعة','عبوة','كيس','لتر','زجاجة','ربطة','علبة','كوب','صينية','مرة','حبة','ثمرة'].every(unit => c.units.includes(unit)), 'All existing units must remain available.');
      const fresh = w.newCommittee('لجنة اختبار الوحدات', []);
      expect(expected.every(unit => fresh.units.includes(unit)), 'New committees must start with the same food units.');
    });
    check('Fixed quantity shortcuts have the agreed order and unit conversion', () => {
      const kg = w.fixedQuantityButtons('كيلو');
      expect(kg.map(x => x.label).join('|') === '100 جم|200 جم|¼|½|¾|1', 'Kilogram shortcuts must show 100 g, 200 g, quarter, half, three-quarter and one.');
      expect(kg.map(x => x.value).join('|') === '0.1|0.2|0.25|0.5|0.75|1', 'Kilogram shortcuts must convert grams and fractions correctly.');
      const grams = w.fixedQuantityButtons('جرام');
      expect(grams.map(x => x.label).join('|') === '100|200|250|500|750|1000', 'Gram unit must use whole gram amounts.');
      const liter = w.fixedQuantityButtons('لتر');
      expect(liter.map(x => x.label).join('|') === '100 مل|200 مل|¼|½|¾|1' && liter[0].value === 0.1, 'Liter must show 100 ml, 200 ml, quarter, half, three-quarter and one.');
      const sandwich = w.fixedQuantityButtons('سندوتش');
      expect(sandwich.map(x => x.label).join('|') === '½|1', 'Sandwich unit must use half and one only.');
      const piece = w.fixedQuantityButtons('قطعة');
      expect(piece.map(x => x.label).join('|') === '½|1', 'Piece unit must use half and one only.');
      const bag = w.fixedQuantityButtons('كيس');
      expect(bag.map(x => x.label).join('|') === '1', 'Bag unit must show one only.');
      const pack = w.fixedQuantityButtons('باكو');
      expect(pack.map(x => x.label).join('|') === '1', 'Pack unit must show one only.');
      expect(w.fixedQuantityButtons('ملليلتر').map(x => x.label).join('|') === '100|200|250|500|750|1000', 'Milliliter unit must use whole milliliter amounts.');
      expect(w.fixedQuantityButtons('كيلو').map(x => x.label).join('|') === '100 جم|200 جم|¼|½|¾|1', 'Kilogram unit must include the full approved shortcut set.');
    });
    check('Shortcut buttons render as one compact row in the agreed order', () => {
      const holder = d.createElement('div');
      holder.innerHTML = w.quantityShortcutsMarkup(w.activeCommittee(), 'كيلو', 'qty-qa');
      const buttons = [...holder.querySelectorAll('.quantity-shortcut')];
      expect(buttons.length === 6, 'All six agreed kilogram shortcuts should render.');
      expect(buttons.map(x => x.textContent).join('|') === '100 جم|200 جم|¼|½|¾|1', 'Rendered shortcut order must match the approved layout.');
      expect(!holder.querySelector('.quantity-shortcut-group'), 'Shortcut buttons must not be split into titled groups.');
      expect(buttons.every(x => x.dataset.target === 'qty-qa'), 'Every shortcut must target the requested quantity input.');
    });
    check('The 100 g shortcut adds 0.1 kg and calculates the correct total', async () => {
      selectAllShiftOfficers(w);
      fill(w, '#breakfast-item-search', 'دقيق اختبار QA');
      await sleep(20);
      click(w, '[data-action="meal-cart-add-item"][data-id="qa-item-kilo"]');
      click(w, '.quantity-shortcuts[data-quantity-unit="كيلو"] button[data-value="0.1"]');
      const input = get(d.querySelector('#meal-qty-breakfast-0'));
      expect(Number(input.value) === 0.1, 'The displayed quantity must be 0.1 kg.');
      expect(d.querySelector('#meal-cart-line-total-breakfast-0').textContent.includes('10'), '100 EGP/kg × 0.1 kg must equal 10 EGP.');
      click(w, '[data-action="save-meal-cart"][data-meal="breakfast"]');
      await sleep(100);
      const c = active(state(w), rt.cId), date = d.querySelector('#global-date').value, saved = entries(c, date, 'breakfast').filter(x => x.itemId === 'qa-item-kilo');
      expect(saved.length === 2, 'The shared meal must create one line per selected officer.');
      expect(saved.every(x => x.totalQty === 0.1 && x.lineTotal === 10 && x.unitPrice === 100), 'Per-officer rows must retain the full group quantity and total.');
      expect(saved.every(x => x.isTemporaryItem !== true), 'Catalog lines must not be marked temporary.');
      const savedOfficerList = d.querySelector('.officer-stacked-list');
      expect(savedOfficerList && savedOfficerList.children.length === 2, 'Saved breakfast officers must render one per line.');
      const breakfastGroup = w.groupBreakfastOrders(saved)[0];
      expect(breakfastGroup && breakfastGroup.perOfficerTotal === 5 && breakfastGroup.lines[0].perOfficer === 5, 'A 10 EGP breakfast shared by two officers must show 5 EGP per officer.');
      expect(w.officerEntryAmount(saved[0], new Map([[saved[0].batchId, 2]]), c.items) === 5, 'The breakfast account must charge the officer only 5 EGP.');
      expect(savedOfficerList.closest('tr')?.textContent.includes('5 ج'), 'The saved breakfast row must display the 5 EGP individual share.');
      expect(cssSource.includes('.officer-stacked-list{display:flex;flex-direction:column'), 'Saved participant lists must use vertical layout.');
    });
    check('Breakfast invoices can be edited while preserving the same officers and entry IDs', async () => {
      const before = active(state(w), rt.cId), date = d.querySelector('#global-date').value;
      const original = entries(before, date, 'breakfast').find(x => x.itemId === 'qa-item-kilo');
      expect(original && original.orderId, 'The test invoice must be saved as a grouped order.');
      const orderId = original.orderId;
      const oldIds = entries(before, date, 'breakfast').filter(x => x.orderId === orderId).map(x => x.id).sort();
      const oldOfficers = entries(before, date, 'breakfast').filter(x => x.orderId === orderId).map(x => x.officerId).sort();
      click(w, '[data-action="edit-meal-order"][data-meal="breakfast"][data-id="' + orderId + '"]');
      fill(w, '#meal-order-edit [name="lineQty"]', '0.1');
      fill(w, '#meal-order-edit [name="linePrice"]', '120');
      await submit(w, '#meal-order-edit');
      const after = active(state(w), rt.cId), edited = entries(after, date, 'breakfast').filter(x => x.orderId === orderId);
      expect(edited.length === oldIds.length, 'Editing must keep one record per original officer.');
      expect(edited.map(x => x.id).sort().join('|') === oldIds.join('|'), 'Editing must preserve the original entry IDs.');
      expect(edited.map(x => x.officerId).sort().join('|') === oldOfficers.join('|'), 'Editing must preserve the original officer set.');
      expect(edited.every(x => x.totalQty === 0.1 && x.unitPrice === 120 && x.lineTotal === 12), 'Updated quantity, unit price and invoice total must be saved.');
    });
    check('The newest breakfast item is placed at the top of the invoice', () => {
      const c = active(state(w), rt.cId), candidates = c.items.filter(x => x.active !== false && x.id !== 'qa-item-kilo');
      expect(candidates.length >= 2, 'The test data must contain two additional catalog items.');
      click(w, '[data-action="meal-cart-add-item"][data-id="' + candidates[0].id + '"]');
      click(w, '[data-action="meal-cart-add-item"][data-id="' + candidates[1].id + '"]');
      const rows = [...d.querySelectorAll('.breakfast-cart tbody tr')];
      expect(rows.length === 2, 'Both selected items must be present in the draft invoice.');
      expect(rows[0].textContent.includes(candidates[1].name), 'The second item added must appear first.');
      click(w, '[data-action="remove-meal-cart-item"][data-meal="breakfast"][data-index="1"]');
      click(w, '[data-action="remove-meal-cart-item"][data-meal="breakfast"][data-index="0"]');
    });
    check('Breakfast accepts a temporary item and keeps it outside the catalog', async () => {
      click(w, '[data-action="meal-tab"][data-meal="breakfast"]');
      selectAllShiftOfficers(w);
      click(w, '[data-action="toggle-custom-item"][data-meal="breakfast"]');
      fill(w, '[data-custom-item-form="breakfast"] [name="itemName"]', 'صنف اختبار إفطار');
      fill(w, '[data-custom-item-form="breakfast"] [name="unit"]', 'كيلو');
      fill(w, '[data-custom-item-form="breakfast"] [name="price"]', '100');
      click(w, '#breakfast-custom-shortcuts button[data-value="0.1"]');
      expect(Number(d.querySelector('#breakfast-custom-qty').value) === 0.1, 'The grams shortcut must work in temporary item mode.');
      expect(d.querySelector('#breakfast-custom-total').textContent.includes('10'), 'Temporary item estimate must recalculate.');
      await submit(w, '#custom-meal-item-add');
      expect(d.querySelector('.temporary-item-pill'), 'Temporary entry must be visibly marked.');
      click(w, '[data-action="save-meal-cart"][data-meal="breakfast"]');
      await sleep(100);
      const c = active(state(w), rt.cId), date = d.querySelector('#global-date').value, saved = entries(c, date, 'breakfast').filter(x => x.name === 'صنف اختبار إفطار');
      expect(saved.length === 2, 'Temporary breakfast item must be shared across the selected officers.');
      expect(saved.every(x => x.itemId === '' && x.isTemporaryItem === true && x.unit === 'كيلو'), 'Temporary rows must be explicitly flagged and have no catalog ID.');
      expect(saved.every(x => x.totalQty === 0.1 && x.lineTotal === 10), 'Temporary item pricing must be correct.');
      expect(!c.items.some(x => x.name === 'صنف اختبار إفطار'), 'Temporary items must not enter the unified catalog.');
    });
    check('Dinner supports numeric fractions and manual one-time items', async () => {
      click(w, '[data-action="meal-tab"][data-meal="dinner"]');
      selectAllShiftOfficers(w);
      click(w, '[data-action="toggle-custom-item"][data-meal="dinner"]');
      fill(w, '[data-custom-item-form="dinner"] [name="itemName"]', 'صنف اختبار عشاء');
      fill(w, '[data-custom-item-form="dinner"] [name="unit"]', 'قطعة');
      fill(w, '[data-custom-item-form="dinner"] [name="price"]', '40');
      click(w, '#dinner-custom-shortcuts button[data-value="0.5"]');
      expect(Number(d.querySelector('#dinner-custom-qty').value) === 0.5, 'Half must be stored as numeric 0.5.');
      expect(d.querySelector('#dinner-custom-total').textContent.includes('20'), 'Half of a 40 EGP unit must total 20 EGP.');
      await submit(w, '#custom-meal-item-add');
      click(w, '[data-action="save-meal-cart"][data-meal="dinner"]');
      await sleep(100);
      let c = active(state(w), rt.cId); const date = d.querySelector('#global-date').value, saved = entries(c, date, 'dinner').filter(x => x.name === 'صنف اختبار عشاء');
      expect(saved.length === 2 && saved.every(x => x.isTemporaryItem === true && x.lineTotal === 20), 'Dinner temporary item should be saved with correct price.');
      const dinnerOfficerList = d.querySelector('.officer-stacked-list');
      expect(dinnerOfficerList && dinnerOfficerList.children.length === 2, 'Saved dinner officers must render one per line.');
      const dinnerGroup = w.groupBreakfastOrders(saved)[0];
      expect(dinnerGroup && dinnerGroup.perOfficerTotal === 10 && dinnerGroup.lines[0].perOfficer === 10, 'A 20 EGP dinner shared by two officers must show 10 EGP per officer.');
      expect(w.officerEntryAmount(saved[0], new Map([[saved[0].batchId, 2]]), c.items) === 10, 'The dinner account must charge the officer only 10 EGP.');
      expect(dinnerOfficerList.closest('tr')?.textContent.includes('10'), 'The saved dinner row must display the 10 EGP individual share.');
      expect(!c.items.some(x => x.name === 'صنف اختبار عشاء'), 'Dinner temporary item must not be added to catalog.');
      const order = saved[0].orderId;
      click(w, '[data-action="edit-meal-order"][data-meal="dinner"][data-id="' + order + '"]');
      fill(w, '#meal-order-edit [name="lineQty"]', '0.75');
      fill(w, '#meal-order-edit [name="linePrice"]', '50');
      await submit(w, '#meal-order-edit');
      c = active(state(w), rt.cId);
      const edited = entries(c, date, 'dinner').filter(x => x.orderId === order);
      expect(edited.length === 2 && edited.every(x => x.totalQty === 0.75 && x.lineTotal === 37.5), 'Dinner invoice editing must update the total for the same officers.');
    });
    check('Lunch supports manual temporary components and correct group totals', async () => {
      click(w, '[data-action="meal-tab"][data-meal="lunch"]');
      selectAllShiftOfficers(w);
      fill(w, '#lunch-name-save [name="mealName"]', 'وجبة اختبار غداء');
      click(w, '[data-action="toggle-custom-item"][data-meal="lunch"]');
      fill(w, '[data-custom-item-form="lunch"] [name="itemName"]', 'مكون اختبار غداء');
      fill(w, '[data-custom-item-form="lunch"] [name="unit"]', 'كيلو');
      fill(w, '[data-custom-item-form="lunch"] [name="price"]', '200');
      click(w, '#lunch-custom-shortcuts button[data-value="0.25"]');
      expect(Number(d.querySelector('#lunch-custom-qty').value) === 0.25, 'Quarter shortcut must work in lunch manual mode.');
      await submit(w, '#lunch-component-add');
      expect(d.querySelector('.lunch-workflow tbody tr'), 'Lunch temporary component must appear in the draft.');
      click(w, '[data-action="save-lunch-meal"]');
      await sleep(100);
      const c = active(state(w), rt.cId), date = d.querySelector('#global-date').value, saved = entries(c, date, 'lunch').filter(x => x.name === 'مكون اختبار غداء');
      expect(saved.length === 2 && saved.every(x => x.isTemporaryItem === true && x.itemId === ''), 'Lunch temporary component must be saved for each selected officer.');
      expect(saved.every(x => x.totalQty === 0.25 && x.lineTotal === 50 && x.unitPrice === 200), 'Lunch group total must be retained on each officer row.');
      const savedLunch = d.querySelector('.officer-stacked-list');
      expect(savedLunch && savedLunch.children.length === 2, 'Saved lunch officers must render one per line.');
      const lunchGroup = w.groupLunchMeals(saved)[0];
      expect(lunchGroup && lunchGroup.perOfficerTotal === 25 && lunchGroup.components[0].perOfficer === 25, 'A 50 EGP lunch shared by two officers must show 25 EGP per officer.');
      expect(w.officerEntryAmount(saved[0], new Map([[saved[0].batchId, 2]]), c.items) === 25, 'The lunch account must charge the officer only 25 EGP.');
      expect(savedLunch.closest('tr')?.textContent.includes('25'), 'The saved lunch row must display the 25 EGP individual share.');
      expect(d.querySelector('.lunch-workflow')?.textContent.includes('نصيب الضابط'), 'Lunch draft must show the individual share before saving.');
      expect(!c.items.some(x => x.name === 'مكون اختبار غداء'), 'Lunch temporary component must not enter catalog.');
    });
    check('Temporary records survive reload and pass the app data loader', async () => {
      const saved = state(w), date = d.querySelector('#global-date').value, c = active(saved, rt.cId);
      expect(entries(c, date, 'breakfast').some(x => x.isTemporaryItem), 'Breakfast temporary row must persist.');
      expect(entries(c, date, 'lunch').some(x => x.isTemporaryItem), 'Lunch temporary row must persist.');
      expect(entries(c, date, 'dinner').some(x => x.isTemporaryItem), 'Dinner temporary row must persist.');
      const second = new JSDOM(htmlSource, { url: 'https://committee-food-reload.test/', runScripts: 'outside-only', pretendToBeVisual: true });
      second.window.confirm = () => true;
      second.window.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
      second.window.localStorage.setItem(STORE_KEY, JSON.stringify(saved));
      second.window.eval(appSource);
      await waitFor(() => second.window.document.querySelector('.meal-tabs-simple'), 'reload after temporary item save');
      expect(second.window.document.querySelector('#page-content').textContent.includes('صنف اختبار إفطار'), 'Reload must display saved temporary breakfast item.');
      second.window.close();
    });
    check('Lunch layout gives more width to quantity and keeps price cards compact', () => {
      click(w, '[data-action="meal-tab"][data-meal="lunch"]');
      const form = d.querySelector('#lunch-component-add');
      expect(form?.classList.contains('lunch-component-form'), 'Lunch component form must use the dedicated layout.');
      expect(form?.querySelector('.lunch-item-field'), 'Lunch item picker must use the compact column.');
      expect(form?.querySelector('.meal-quantity-field'), 'Lunch quantity field must use the wider area.');
      expect(cssSource.includes('.lunch-component-form .meal-quantity-field{grid-column:span 2'), 'Lunch quantity field must span the wider area.');
      expect(cssSource.includes('.lunch-component-form .lunch-item-field{grid-column:span 1'), 'Lunch item field must stay compact.');
    });
    check('Settings can add and rename units without altering historical entry units', async () => {
      click(w, '[data-page="settings"]');
      await sleep(20);
      fill(w, '#unit-add [name="name"]', 'صندوق QA');
      await submit(w, '#unit-add');
      let c = active(state(w), rt.cId);
      expect(c.units.includes('صندوق QA'), 'Adding a unit must create its quick button configuration.');
      fill(w, '#item-add [name="name"]', 'صنف داخل وحدة QA');
      fill(w, '#item-add [name="unit"]', 'صندوق QA');
      fill(w, '#item-add [name="price"]', '7');
      await submit(w, '#item-add');
      click(w, '[data-action="edit-unit"][data-unit="صندوق QA"]');
      fill(w, '#unit-edit [name="name"]', 'صندوق معدل QA');
      await submit(w, '#unit-edit');
      c = active(state(w), rt.cId);
      expect(c.units.includes('صندوق معدل QA') && !c.units.includes('صندوق QA'), 'Unit name must be renamed.');
      expect(c.items.find(x => x.name === 'صنف داخل وحدة QA').unit === 'صندوق معدل QA', 'Catalog item unit must follow the rename.');
      const historic = entries(c, d.querySelector('#global-date').value, 'breakfast').find(x => x.name === 'صنف اختبار إفطار');
      expect(historic && historic.unit === 'كيلو', 'Renaming a unit must not rewrite historical meal snapshots.');
    });
    check('Settings keep unit management but remove shortcut customization', async () => {
      click(w, '[data-page="settings"]');
      await sleep(20);
      const content = d.querySelector('#page-content');
      expect(!content.querySelector('.unit-shortcut-managers,.unit-shortcut-editor,.unit-quick-form'), 'Settings must not render quantity shortcut customization.');
      expect(content.textContent.includes('وحدات القياس'), 'Settings must retain the unit management section.');
    });
    check('Deleting a unit in use offers replacement and preserves catalog records', async () => {
      click(w, '[data-action="delete-unit"][data-unit="صندوق معدل QA"]');
      await sleep(20);
      expect(d.querySelector('#unit-replace-save'), 'Deleting a used unit must ask for a replacement unit.');
      fill(w, '#unit-replace-save [name="replacement"]', 'قطعة');
      await submit(w, '#unit-replace-save');
      const c = active(state(w), rt.cId);
      expect(!c.units.includes('صندوق معدل QA'), 'Used unit should be removed after reassignment.');
      expect(c.items.find(x => x.name === 'صنف داخل وحدة QA').unit === 'قطعة', 'Catalog item should be reassigned to replacement unit.');
    });
    check('Final data keeps all historical and newly recorded meal rows', () => {
      const current = active(state(w), rt.cId), date = d.querySelector('#global-date').value;
      expect(rt.originalIds.every(id => Object.values(current.days).flatMap(x => Object.values(x.meals || {}).flatMap(m => (m.entries || []).map(e => e.id))).includes(id)), 'Original meal IDs must still exist.');
      expect(entries(current, date, 'breakfast').some(x => x.name === 'صنف اختبار إفطار'), 'Breakfast manual record remains.');
      expect(entries(current, date, 'lunch').some(x => x.name === 'مكون اختبار غداء'), 'Lunch manual record remains.');
      expect(entries(current, date, 'dinner').some(x => x.name === 'صنف اختبار عشاء'), 'Dinner manual record remains.');
      expect(!current.items.some(x => ['صنف اختبار إفطار','مكون اختبار غداء','صنف اختبار عشاء'].includes(x.name)), 'No temporary item should leak into the catalog.');
    });


    check('Purchase entry is right-aligned and quantity shortcuts follow the selected unit', async () => {
      click(w, '[data-page="purchases"]');
      await sleep(20);
      const form = d.querySelector('#purchase-line-add');
      expect(form?.classList.contains('purchase-line-form'), 'Purchase form class must be present.');
      expect(cssSource.includes('margin:0 0 16px auto;'), 'Purchase form must align to the right on desktop.');
      expect(d.querySelectorAll('#purchase-qty-shortcuts .quantity-shortcut').length === 1, 'Other units must show only one by default.');
      const unit = get(form.querySelector('#purchase-line-unit'));
      unit.value = 'كيلو';
      unit.dispatchEvent(new w.Event('change', { bubbles: true }));
      expect(d.querySelector('#purchase-qty-shortcuts').textContent.includes('100 جم'), 'Kilogram must show the 100 g shortcut.');
      click(w, '#purchase-qty-shortcuts button[data-value="0.1"]');
      expect(Number(d.querySelector('#purchase-line-qty').value) === 0.1, '100 g shortcut must select 0.1 kg.');
      unit.value = 'كيس';
      unit.dispatchEvent(new w.Event('change', { bubbles: true }));
      expect([...d.querySelectorAll('#purchase-qty-shortcuts .quantity-shortcut')].map(x => x.textContent).join('|') === '1', 'Bag purchase quantity must use fractions up to one.');
      click(w, '#purchase-qty-shortcuts button[data-value="1"]');
      expect(Number(d.querySelector('#purchase-line-qty').value) === 1, 'A bag shortcut must select one bag.');
    });
    check('Purchase invoice item fields and invoice lines are stacked vertically', async () => {
      click(w, '[data-page="purchases"]');
      await sleep(20);
      const form = d.querySelector('#purchase-line-add');
      expect(form?.classList.contains('purchase-line-form'), 'Invoice item form must use the vertical layout.');
      expect(['name','qty','unit','total','kind'].every(name => !!form.querySelector('[name="'+name+'"]')), 'All invoice line fields must remain available.');
      expect(cssSource.includes('.purchase-line-form{'), 'Invoice item form must have a dedicated vertical style.');
      expect(cssSource.includes('grid-template-columns:minmax(0,1fr)'), 'Invoice item form must use one column.');
      fill(w, '#purchase-line-add [name="name"]', 'بند أول QA');
      fill(w, '#purchase-line-add [name="qty"]', '2');
      fill(w, '#purchase-line-add [name="unit"]', 'كيلو');
      fill(w, '#purchase-line-add [name="total"]', '100');
      await submit(w, '#purchase-line-add');
      fill(w, '#purchase-line-add [name="name"]', 'بند ثاني QA');
      fill(w, '#purchase-line-add [name="qty"]', '1');
      fill(w, '#purchase-line-add [name="unit"]', 'مرة');
      fill(w, '#purchase-line-add [name="total"]', '25');
      await submit(w, '#purchase-line-add');
      const cards = [...d.querySelectorAll('.purchase-draft-card')];
      expect(cards.length === 2, 'Each added item must appear as its own stacked card.');
      expect(cards[0].textContent.includes('بند أول QA') && cards[1].textContent.includes('بند ثاني QA'), 'Invoice items must appear one below another in entry order.');
      expect(cards.every(card => card.querySelector('.purchase-draft-details')), 'Each stacked item must show quantity, unit and line total.');
      click(w, '[data-action="delete-purchase-line"][data-index="1"]');
      expect(d.querySelectorAll('.purchase-draft-card').length === 1 && d.querySelector('.purchase-draft-card').textContent.includes('بند أول QA'), 'Deleting an item must retain the other invoice item.');
      click(w, '[data-action="delete-purchase-line"][data-index="0"]');
      expect(d.querySelectorAll('.purchase-draft-card').length === 0, 'The draft must become empty after removing its last item.');
    });
    check('Invoice editing preserves payments and protects the paid amount', async () => {
      click(w, '[data-page="purchases"]');
      await sleep(20);
      const date = d.querySelector('#global-date').value;
      fill(w, '#purchase-line-add [name="name"]', 'بند فاتورة اختبار');
      fill(w, '#purchase-line-add [name="qty"]', '1');
      fill(w, '#purchase-line-add [name="unit"]', 'كيلو');
      fill(w, '#purchase-line-add [name="total"]', '100');
      await submit(w, '#purchase-line-add');
      fill(w, '#purchase-save [name="supplier"]', 'مورد اختبار');
      fill(w, '#purchase-save [name="invoiceNo"]', 'QA-INV-1');
      fill(w, '#purchase-save [name="date"]', date);
      fill(w, '#purchase-save [name="cashPaid"]', '40');
      await submit(w, '#purchase-save');
      let c = active(state(w), rt.cId);
      let invoice = c.purchases.find(x => x.invoiceNo === 'QA-INV-1');
      expect(invoice && invoice.total === 100 && invoice.cashPaid === 40, 'Initial invoice must save with its actual paid amount.');
      click(w, '[data-action="pay-invoice"][data-id="' + invoice.id + '"]');
      fill(w, '#invoice-payment [name="amount"]', '10');
      fill(w, '#invoice-payment [name="date"]', date);
      await submit(w, '#invoice-payment');
      c = active(state(w), rt.cId);
      invoice = c.purchases.find(x => x.id === invoice.id);
      expect(invoice.cashPaid === 40 && invoice.payments.reduce((s, x) => s + x.amount, 0) === 10, 'Partial payment must remain separately recorded.');
      click(w, '[data-action="edit-purchase"][data-id="' + invoice.id + '"]');
      fill(w, '#purchase-edit [name="supplier"]', 'مورد بعد التعديل');
      fill(w, '#purchase-edit [name="invoiceNo"]', 'QA-INV-2');
      fill(w, '#purchase-edit [name="lineTotal"]', '80');
      await submit(w, '#purchase-edit');
      c = active(state(w), rt.cId);
      invoice = c.purchases.find(x => x.id === invoice.id);
      expect(invoice.total === 80 && invoice.supplier === 'مورد بعد التعديل' && invoice.invoiceNo === 'QA-INV-2', 'Invoice header and line amount must update.');
      expect(invoice.cashPaid === 40 && invoice.payments.reduce((s, x) => s + x.amount, 0) === 10 && invoice.credit === 30, 'Editing must retain paid history and recalculate the outstanding balance.');
      click(w, '[data-action="edit-purchase"][data-id="' + invoice.id + '"]');
      click(w, '[data-action="purchase-edit-add-line"]');
      const newNames = d.querySelectorAll('#purchase-edit [name="lineName"]');
      const newQtys = d.querySelectorAll('#purchase-edit [name="lineQty"]');
      const newTotals = d.querySelectorAll('#purchase-edit [name="lineTotal"]');
      const newUnits = d.querySelectorAll('#purchase-edit [name="lineUnit"]');
      expect(newNames.length === 2, 'The invoice editor must add a new line.');
      newNames[1].value = 'نقل';
      newQtys[1].value = '1';
      newUnits[1].value = 'مرة';
      newTotals[1].value = '10';
      await submit(w, '#purchase-edit');
      c = active(state(w), rt.cId);
      invoice = c.purchases.find(x => x.id === invoice.id);
      expect(invoice.lines.length === 2 && invoice.total === 90, 'New invoice line must be saved into the invoice total.');
      click(w, '[data-action="edit-purchase"][data-id="' + invoice.id + '"]');
      click(w, '[data-action="purchase-edit-remove-line"][data-index="1"]');
      await submit(w, '#purchase-edit');
      c = active(state(w), rt.cId);
      invoice = c.purchases.find(x => x.id === invoice.id);
      expect(invoice.lines.length === 1 && invoice.total === 80, 'Removing an invoice line must recalculate the total.');
      click(w, '[data-action="edit-purchase"][data-id="' + invoice.id + '"]');
      fill(w, '#purchase-edit [name="lineTotal"]', '40');
      await submit(w, '#purchase-edit');
      c = active(state(w), rt.cId);
      invoice = c.purchases.find(x => x.id === invoice.id);
      expect(invoice.total === 80, 'The editor must reject a total below the paid amount.');
      expect(invoice.cashPaid === 40 && invoice.payments.reduce((s, x) => s + x.amount, 0) === 10, 'Rejected edits must not alter the payment record.');
    });


    check('The consumption report no longer contains officer accounts or meal breakdowns', async () => {
      click(w, '[data-page="reports"]');
      await sleep(20);
      const content = d.querySelector('#page-content');
      expect(!content.textContent.includes('كشف حساب الضابط'), 'Officer statements must be removed from the consumption report.');
      expect(!content.textContent.includes('الاستهلاك حسب الوجبة'), 'Consumption by meal must be removed from the consumption report.');
      expect(d.querySelector('[data-page="closing"]'), 'The committee closing page must be available in the navigation.');
      expect(content.textContent.includes('إجمالي كل صنف'), 'The report must retain meal item quantities.');
    });
    check('Committee closing uses Excel-style breakfast-dinner and lunch columns with automatic incoming endorsements', async () => {
      let c = active(state(w), rt.cId);
      const first = c.officers[0], second = c.officers[1], date = d.querySelector('#global-date').value;
      expect(first && second && first.id !== second.id, 'Two officers are required for this test.');
      const dday = w.getDay(date, true);
      for (const meal of ['breakfast','lunch','dinner']) dday.meals[meal].entries = dday.meals[meal].entries.filter(e => e.officerId !== first.id && e.officerId !== second.id);
      const addEntry = (officer, meal, amount, suffix) => {
        const batchId = 'closing-qa-' + suffix;
        dday.meals[meal].entries.push({
          id:'entry-' + batchId, batchId, officerId:officer.id, officerName:officer.name,
          itemId:'qa-item-kilo', name:'دقيق اختبار QA', qty:1, totalQty:1, unit:'كيلو',
          unitPrice:amount, lineTotal:amount, officerShare:amount
        });
      };
      addEntry(first,'breakfast',50,'first-breakfast');
      addEntry(first,'lunch',80,'first-lunch');
      addEntry(first,'dinner',45,'first-dinner');
      addEntry(second,'breakfast',70,'second-breakfast');
      addEntry(second,'lunch',40,'second-lunch');
      await w.save();
      click(w, '[data-page="closing"]');
      fill(w, '#closing-period-filter [name="from"]', date);
      fill(w, '#closing-period-filter [name="to"]', date);
      await submit(w, '#closing-period-filter');
      let secondRow = d.querySelector('.closing-table [data-id="' + second.id + '"]')?.closest('tr');
      if (!secondRow) {
        const manualSelect = d.querySelector('#closing-add-officer [name="officerId"]');
        expect(manualSelect && [...manualSelect.options].some(x => x.value === second.id), 'The existing officer list must be available for manual addition when the officer is not already listed.');
        manualSelect.value = second.id;
        await submit(w, '#closing-add-officer');
        secondRow = d.querySelector('.closing-table [data-id="' + second.id + '"]')?.closest('tr');
      }
      expect(secondRow && !secondRow.textContent.includes('مضاف يدويًا') && d.querySelectorAll('.closing-table thead th').length === 6, 'The closing ledger must not show a manual status column and must use six Excel-style columns.');
      expect(secondRow.children[1].textContent.includes('70') && secondRow.children[2].textContent.includes('40'), 'The ledger must separate breakfast plus dinner from lunch.');
      click(w, '[data-page="cash"]');
      const addCash = async (officer, amount, description) => {
        fill(w, '#cash-movement-add [name="description"]', description);
        fill(w, '#cash-movement-add [name="amount"]', String(amount));
        const type = d.querySelector('#cash-movement-add [name="type"]');
        if (type) type.value = 'in';
        const linked = d.querySelector('#cash-movement-add [name="officerId"]');
        expect(linked, 'Incoming movement must allow linking an officer.');
        linked.value = officer.id;
        await submit(w, '#cash-movement-add');
      };
      await addCash(first,100,'تصديق اختبار تلقائي أول');
      await addCash(second,150,'تصديق اختبار يدوي ثم تلقائي');
      c = active(state(w), rt.cId);
      const firstMovement = c.cashMovements.find(x => x.description === 'تصديق اختبار تلقائي أول');
      expect(firstMovement && firstMovement.officerId === first.id, 'Incoming endorsement must be stored against the selected officer.');
      click(w, '[data-page="closing"]');
      const firstRow = d.querySelector('.closing-table [data-id="' + first.id + '"]')?.closest('tr');
      secondRow = d.querySelector('.closing-table [data-id="' + second.id + '"]')?.closest('tr');
      expect(firstRow && !firstRow.textContent.includes('من الوارد'), 'An incoming endorsement must add an officer automatically without a status label.');
      expect(firstRow.children[1].textContent.includes('95') && firstRow.children[2].textContent.includes('80') && firstRow.children[3].textContent.includes('100') && firstRow.children[5].textContent.includes('75'), 'First officer must show 95 breakfast-dinner, 80 lunch, 100 endorsement and 75 due.');
      expect(secondRow && !secondRow.textContent.includes('مضاف يدويًا'), 'A manually added officer must not show a manual status label.');
      expect(secondRow.children[1].textContent.includes('70') && secondRow.children[2].textContent.includes('40') && secondRow.children[3].textContent.includes('150') && secondRow.children[4].textContent.includes('40') && secondRow.children[5].textContent.includes('0'), 'Second officer must show 70 breakfast-dinner, 40 lunch and 40 remaining from 150 endorsement.');
      click(w, '[data-action="closing-open-officer"][data-id="' + first.id + '"]');
      const statement = d.querySelector('#page-content');
      expect(statement.textContent.includes('ملخص يومي') && statement.textContent.includes('تفاصيل الوجبات'), 'Clicking an officer name must open daily and item-level statement details.');
      expect(statement.textContent.includes('175 ج') && statement.textContent.includes('100 ج') && statement.textContent.includes('75 ج'), 'Officer statement must show meal consumption, endorsement and amount due.');
      click(w, '[data-action="closing-back"]');
      expect(typeof w.editCashMovement === 'function', 'Cash movement edit must remain available.');
      w.editCashMovement(firstMovement.id);
      fill(w, '#cash-movement-edit [name="amount"]', '120');
      await submit(w, '#cash-movement-edit');
      click(w, '[data-page="closing"]');
      const editedRow = d.querySelector('.closing-table [data-id="' + first.id + '"]')?.closest('tr');
      expect(editedRow && editedRow.children[3].textContent.includes('120') && editedRow.children[5].textContent.includes('55'), 'Editing an incoming endorsement must immediately update the closing balance.');
      c = active(state(w), rt.cId);
      expect(c.closingOfficerIds.includes(second.id), 'Manual closing membership must persist in committee data.');
      expect(c.cashMovements.find(x => x.id === firstMovement.id).amount === 120, 'Edited endorsement amount must persist.');
    });
    check('Legacy group lunch cost is divided per officer and shown in the closing account', async () => {
      const c = w.activeCommittee(), third = c.officers[2], fourth = c.officers[3], date = d.querySelector('#global-date').value;
      expect(third && fourth, 'Two additional officers are required for the legacy lunch calculation test.');
      const day = w.getDay(date, true), batchId = 'legacy-group-lunch-cost-qa';
      for (const officer of [third, fourth]) {
        day.meals.lunch.entries.push({
          id:'entry-' + batchId + '-' + officer.id, batchId, officerId:officer.id, officerName:officer.name,
          itemId:'qa-item-kilo', name:'وجبة غداء جماعية قديمة', qty:1, totalQty:2, unit:'كيلو',
          unitPrice:120, lineTotal:120
        });
        if (!c.closingOfficerIds.includes(officer.id)) c.closingOfficerIds.push(officer.id);
      }
      await w.save();
      const rows = w.committeeClosingRows(c, date, date).rows;
      const thirdRow = rows.find(x => x.id === third.id), fourthRow = rows.find(x => x.id === fourth.id);
      expect(thirdRow && Math.abs(thirdRow.lunch - 60) < 0.001, 'A 120 EGP group lunch with two officers must be charged as 60 EGP to the first officer.');
      expect(fourthRow && Math.abs(fourthRow.lunch - 60) < 0.001, 'The same group lunch must be charged as 60 EGP to the second officer.');
      click(w, '[data-page="closing"]');
      const tr = d.querySelector('.closing-table [data-id="' + third.id + '"]')?.closest('tr');
      expect(tr && tr.children[2].textContent.includes('60'), 'The closing ledger must display the individual lunch cost in the officer row.');
      expect(d.querySelector('.closing-table thead th:nth-child(3)')?.textContent.includes('تكلفة الغداء للفرد'), 'The lunch column must clearly identify the cost as an individual amount.');
      expect(cssSource.includes('.closing-table tbody tr:nth-child(odd)>td{background:#fff}') && cssSource.includes('.closing-table tbody tr:nth-child(even)>td{background:#f2f4f7}'), 'Closing rows must alternate only white and light grey at cell level.');
      click(w, '[data-action="closing-open-officer"][data-id="' + third.id + '"]');
      const statement = d.querySelector('#page-content');
      expect(statement.textContent.includes('الغداء') && statement.textContent.includes('60 ج'), 'Officer detail must show the cost of each lunch line for that individual.');
    });
    check('Officer settings are collapsed and their roster has a scroll limit', async () => {
      click(w, '[data-page="settings"]');
      await sleep(20);
      const roster = d.querySelector('.settings-officers-panel');
      expect(roster && !roster.open, 'Officer management must be collapsed by default.');
      expect(cssSource.includes('.settings-officer-table-wrap{max-height:260px;overflow:auto'), 'Officer list must use a capped scrollable height.');
      expect(roster.querySelector('#officer-add') && roster.querySelector('#officer-search'), 'Adding and searching officers must stay available.');
    });
    check('2.10.4 officer names reject duplicates even when Arabic word spacing differs', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'officer name validation screen');
        const c = win.activeCommittee();
        c.officers.push({ id: 'qa-officer-abdelnasser', name: 'عبدالناصر', rank: 'رائد', active: true });
        await win.save();
        click(win, '[data-page="settings"]');
        const roster = get(doc.querySelector('.settings-officers-panel'), 'Officer settings must be available.');
        roster.open = true;
        const before = c.officers.length;
        fill(win, '#officer-add [name="name"]', 'عبد الناصر');
        fill(win, '#officer-add [name="rank"]', 'مقدم');
        await submit(win, '#officer-add');
        expect(win.activeCommittee().officers.length === before, 'Adding عبد الناصر must be rejected when عبدالناصر already exists.');
        expect(doc.querySelector('#officer-add'), 'The add form must remain available after rejecting a duplicate.');
        fill(win, '#officer-add [name="name"]', 'عبدالناصر محمد');
        fill(win, '#officer-add [name="rank"]', 'مقدم');
        await submit(win, '#officer-add');
        expect(win.activeCommittee().officers.some(o => o.name === 'عبدالناصر محمد'), 'A distinct extended name must be accepted.');
        const editable = win.activeCommittee().officers.find(o => o.id === win.activeCommittee().officers[0].id);
        click(win, '[data-action="edit-officer"][data-id="' + editable.id + '"]');
        expect(doc.querySelector('#officer-edit'), 'Officer edit form must open.');
        fill(win, '#officer-edit [name="name"]', 'عبد الناصر');
        await submit(win, '#officer-edit');
        expect(doc.querySelector('#officer-edit'), 'Duplicate edits must leave the edit form open.');
        expect(win.activeCommittee().officers.find(o => o.id === editable.id).name !== 'عبد الناصر', 'Editing another officer to a spaced duplicate must be rejected.');
        fill(win, '#officer-edit [name="name"]', 'اسم اختبار مميز');
        await submit(win, '#officer-edit');
        expect(win.activeCommittee().officers.find(o => o.id === editable.id).name === 'اسم اختبار مميز', 'A unique edited name must be accepted.');
        const countBeforeLookup = win.activeCommittee().officers.length;
        const found = win.getOrCreateOfficer('عبد الناصر');
        expect(found && win.activeCommittee().officers.length === countBeforeLookup, 'Name entry through a cash movement must reuse an existing officer instead of creating a duplicate.');
      } finally { win.close(); }
    });

    check('2.10.5 invoice payment can be reversed without losing payment history', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'invoice payment reversal screen');
        const c = win.activeCommittee(), date = doc.querySelector('#global-date').value;
        const invoice = { id:'qa-undo-paid-invoice', date, supplier:'مورد اختبار', invoiceNo:'UNDO-01', lines:[{id:'qa-undo-line',name:'بند اختبار',qty:1,unit:'مرة',total:100,kind:'item'}], total:100,cashPaid:100,credit:0,payments:[] };
        const cashBefore = win.cashTotals().outgoing;
        c.purchases.push(invoice);
        await win.save();
        click(win, '[data-page="purchases"]');
        let row = [...doc.querySelectorAll('#page-content tbody tr')].find(tr => tr.textContent.includes('UNDO-01'));
        expect(row && row.textContent.includes('100 ج') && row.querySelector('[data-action="undo-invoice-payment"]'), 'A paid invoice must expose a payment reversal action.');
        click(win, '[data-action="undo-invoice-payment"][data-id="qa-undo-paid-invoice"]');
        await sleep(30);
        expect(invoice.cashPaid === 0 && invoice.credit === 100, 'Undoing the original paid amount must restore the full invoice debt.');
        expect(Math.abs(win.cashTotals().outgoing - cashBefore) < 0.001, 'Undoing the original paid amount must remove it from cash outflow.');
        invoice.cashPaid = 40; invoice.payments = [{id:'qa-undo-partial',date,amount:10}]; invoice.credit = 50;
        await win.save();
        win.renderPage();
        click(win, '[data-action="undo-invoice-payment"][data-id="qa-undo-paid-invoice"]');
        await sleep(30);
        expect(invoice.cashPaid === 40 && invoice.payments.length === 0 && invoice.credit === 60, 'Undo must remove only the most recent partial payment and preserve earlier paid amounts.');
        expect(Math.abs(win.cashTotals().outgoing - (cashBefore + 40)) < 0.001, 'Cash outflow must retain only the remaining original payment after reversal.');
      } finally { win.close(); }
    });

    check('The debt tile opens outstanding supplier invoice details', async () => {
      click(w, '[data-page="cash"]');
      await sleep(20);
      click(w, '[data-action="open-debt-details"]');
      await sleep(20);
      const content = d.querySelector('#page-content');
      expect(content.querySelector('h2')?.textContent === 'الدين القائم', 'Debt tile must open the outstanding debt page.');
      expect(content.textContent.includes('QA-INV-2') && content.textContent.includes('مورد بعد التعديل'), 'Outstanding debt page must list the supplier invoice.');
      expect(content.textContent.includes('30 ج'), 'Outstanding debt must equal invoice total minus recorded payments.');
    });

    check('Upward rounding is applied once to the whole meal share, not to each component', () => {
      const c = active(state(w), rt.cId), [first, second] = c.officers;
      const rows = [];
      for (const officer of [first, second]) {
        rows.push({ id: 'round-a-' + officer.id, date: '2026-12-29', meal: 'breakfast', orderId: 'qa-round-order', batchId: 'qa-round-line-a', officerId: officer.id, officerShare: 11.165, lineTotal: 22.33, qty: 1, unitPrice: 11.165 });
        rows.push({ id: 'round-b-' + officer.id, date: '2026-12-29', meal: 'breakfast', orderId: 'qa-round-order', batchId: 'qa-round-line-b', officerId: officer.id, officerShare: 11.165, lineTotal: 22.33, qty: 1, unitPrice: 11.165 });
      }
      expect(w.ceilWhole(22.33) === 23 && w.ceilWhole(23) === 23, 'The rounding helper must round up and leave whole values unchanged.');
      const totals = w.officerMealSpend(rows, [first, second], c.items);
      expect(totals.every(x => x.breakfastDinner === 23 && x.total === 23), 'Each officer must be charged 23 EGP once for the 22.33 EGP whole meal share.');
      expect(w.officerMealChargeGroups(rows, c.items).every(x => x.amount === 23), 'Multiple components must be summed before rounding.');
    });
    check('Temporary lunch components survive edit and save', async () => {
      const c = w.activeCommittee(), date = d.querySelector('#global-date').value, [first, second] = c.officers;
      const mealId = 'qa-temporary-lunch';
      c.days[date] = c.days[date] || { date, meals: { breakfast: { entries: [] }, lunch: { entries: [] }, dinner: { entries: [] } } };
      c.days[date].meals.lunch.entries = [
        { id: 'qa-temp-1', mealId, lineId: 'qa-temp-line', batchId: 'qa-temp-line', mealName: 'وجبة مؤقتة', officerId: first.id, officerName: first.name, itemId: '', name: 'صنف مؤقت', qty: 0.5, totalQty: 1, unit: 'قطعة', unitPrice: 44.66, lineTotal: 44.66, officerShare: 22.33, isTemporaryItem: true },
        { id: 'qa-temp-2', mealId, lineId: 'qa-temp-line', batchId: 'qa-temp-line', mealName: 'وجبة مؤقتة', officerId: second.id, officerName: second.name, itemId: '', name: 'صنف مؤقت', qty: 0.5, totalQty: 1, unit: 'قطعة', unitPrice: 44.66, lineTotal: 44.66, officerShare: 22.33, isTemporaryItem: true }
      ];
      await w.save();
      w.eval("selectedDate = '" + date + "'");
      w.editLunchMeal(mealId);
      const form = get(d.querySelector('#lunch-meal-edit'));
      expect(form.querySelector('[name="componentItemId"]').value === '', 'The temporary component must be represented without forcing a catalog selection.');
      expect(form.querySelector('[name="componentName"]').value === 'صنف مؤقت' && form.querySelector('[name="componentUnit"]').value === 'قطعة', 'The temporary item name and unit must load into the editor.');
      await submit(w, '#lunch-meal-edit');
      const saved = entries(active(state(w), rt.cId), date, 'lunch').filter(x => x.mealId === mealId);
      expect(saved.length === 2 && saved.every(x => x.itemId === '' && x.isTemporaryItem === true), 'Saved temporary components must remain temporary for every officer.');
      expect(saved.every(x => x.name === 'صنف مؤقت' && x.unit === 'قطعة' && x.unitPrice === 44.66), 'Name, unit and price must survive the edit.');
    });
    check('Manual closing officers can be removed from the interface', async () => {
      const c = w.activeCommittee(), officer = c.officers[0];
      c.closingOfficerIds = [officer.id];
      await w.save();
      click(w, '[data-page="closing"]');
      const summary = w.committeeClosingRows(c, '', '');
      expect(summary.rows.some(x => x.id === officer.id && x.manual), 'The manually added officer must be included in closing rows.');
      const remove = d.querySelector('[data-action="closing-remove-manual"][data-id="' + officer.id + '"]');
      expect(remove, 'The manual closing row must have a remove control. Rendered markup: ' + d.querySelector('#page-content').innerHTML.slice(0, 3500));
      click(w, '[data-action="closing-remove-manual"][data-id="' + officer.id + '"]');
      await waitFor(() => !active(state(w), rt.cId).closingOfficerIds.includes(officer.id), 'manual closing officer removal');
    });
    check('Closed committees remain viewable but cannot be edited', async () => {
      const c = w.activeCommittee();
      c.status = 'closed';
      await w.save();
      click(w, '[data-page="settings"]');
      const banner = d.querySelector('.committee-readonly-banner');
      expect(banner && banner.textContent.includes('مقفولة'), 'A closed committee must be identified as read-only.');
      const addOfficer = d.querySelector('#officer-add');
      expect(addOfficer && [...addOfficer.querySelectorAll('input,button')].every(x => x.disabled), 'Officer editing controls must be disabled for a closed committee.');
      const count = c.officers.length;
      addOfficer.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
      await sleep(30);
      expect(active(state(w), rt.cId).officers.length === count, 'The closed committee must reject direct form submissions.');
      expect(!d.querySelector('[data-action="delete-current-committee"]:not(:disabled)'), 'Deleting a closed committee must not be enabled.');
    });
    check('Legacy meal orders migrate without dropping entries', () => {
      const legacy = JSON.parse(JSON.stringify(seedBase)), c = legacy.committees.find(x => x.id === legacy.activeCommitteeId);
      const date = Object.keys(c.days)[0], meal = c.days[date].meals.breakfast;
      const officerId = c.officers[0].id;
      meal.orders = { [officerId]: [{ itemId: c.items[0].id, name: c.items[0].name, qty: 1, unit: c.items[0].unit, price: c.items[0].price }] };
      delete meal.entries;
      const migrated = w.migrateAppData(legacy);
      expect(migrated && Array.isArray(migrated.committees[0].days[date].meals.breakfast.entries), 'Legacy orders must migrate into an entries array.');
      expect(migrated.committees[0].days[date].meals.breakfast.entries.some(x => x.officerId === officerId && x.name === c.items[0].name), 'The legacy meal line must remain attached to its officer.');
    });
    check('Unrecognized saved data is preserved instead of replaced with demo data', async () => {
      const corrupt = '{invalid committee data';
      const dom2 = new JSDOM(htmlSource, { url: 'https://committee-food-recovery.test/', runScripts: 'outside-only', pretendToBeVisual: true });
      const win = dom2.window;
      try {
        win.confirm = () => true;
        win.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
        win.localStorage.setItem(STORE_KEY, corrupt);
        win.eval(appSource);
        await waitFor(() => win.document.querySelector('#recovery-download'), 'recovery screen');
        expect(win.localStorage.getItem(STORE_KEY) === corrupt, 'The original unrecognized data must remain untouched.');
        expect(win.document.querySelector('#page-content').textContent.includes('لم يتم استبدال'), 'The app must show recovery options instead of loading demo data.');
      } finally { win.close(); }
    });
    check('Removal controls ask for confirmation and the closing X sits beside the officer name', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'removal confirmation test app');
        click(win, '[data-action="meal-tab"][data-meal="breakfast"]');
        selectAllShiftOfficers(win);
        fill(win, '#breakfast-item-search', 'دقيق اختبار QA');
        await sleep(20);
        click(win, '[data-action="meal-cart-add-item"][data-id="qa-item-kilo"]');
        const before = doc.querySelectorAll('.breakfast-cart tbody tr').length;
        let prompt = '';
        win.confirm = message => { prompt = String(message); return false; };
        click(win, '[data-action="remove-meal-cart-item"][data-meal="breakfast"][data-index="0"]');
        expect(prompt.includes('دقيق اختبار QA'), 'The confirmation must identify the item being removed.');
        expect(doc.querySelectorAll('.breakfast-cart tbody tr').length === before, 'Cancel must keep the item in the draft.');
        expect(appSource.includes('closing-officer-name-row'), 'The officer name and remove control must share a row.');
        expect(cssSource.includes('.closing-remove-inline{width:18px;height:18px'), 'The closing remove control must be compact.');
      } finally { win.close(); }
    });

    check('Committee position derives cash from cashflow and shows petty cash', async () => {
      const c = w.activeCommittee(), [first, second] = c.officers, date = d.querySelector('#global-date').value;
      c.days = {};
      c.closingOfficerIds = [];
      c.cashMovements = [
        { id:'pos-opening', date, type:'in', description:'رصيد افتتاحي', amount:3160 },
        { id:'pos-in-1', date, type:'in', description:'تحصيل أول', amount:60, officerId:first.id, officerName:first.name },
        { id:'pos-in-2', date, type:'in', description:'تحصيل ثاني', amount:80, officerId:second.id, officerName:second.name }
      ];
      const day = w.getDay(date, true);
      day.meals.breakfast.entries.push(
        { id:'pos-e1', batchId:'pos-b1', officerId:first.id, officerName:first.name, itemId:'qa-item-kilo', name:'دقيق اختبار QA', qty:1, totalQty:1, unit:'كيلو', unitPrice:100, lineTotal:100, officerShare:100 },
        { id:'pos-e2', batchId:'pos-b2', officerId:second.id, officerName:second.name, itemId:'qa-item-kilo', name:'دقيق اختبار QA', qty:1, totalQty:1, unit:'كيلو', unitPrice:55, lineTotal:55, officerShare:55 }
      );
      c.purchases = [{
        id:'pos-p1', date, supplier:'مورد اختبار', invoiceNo:'POS-1', total:2000, cashPaid:800, payments:[],
        lines:[
          { id:'pos-petty', name:'نثريات نقل', qty:1, unit:'مرة', total:75, kind:'petty' },
          { id:'pos-food', name:'مشتريات أخرى', qty:1, unit:'مرة', total:1925, kind:'item' }
        ]
      }];
      c.positionCash = 99999;
      c.positionStock = 4000;
      await w.save();
      click(w, '[data-page="position"]');
      const balance = w.committeePositionOfficerBalances(w.activeCommittee());
      expect(balance.totalDue === 40 && balance.totalCredit === 25, 'Officer receivable and payable totals must be calculated separately.');
      const content = d.querySelector('#page-content');
      expect(content.textContent.includes('موقف اللجنة'), 'The new position page must render.');
      expect(content.textContent.includes('2,500 ج') && content.textContent.includes('4,000 ج') && content.textContent.includes('75 ج'), 'Cash must come from cashflow and petty cash from purchase lines.');
      expect(content.textContent.includes('40 ج') && content.textContent.includes('115 ج') && content.textContent.includes('25 ج') && content.textContent.includes('1,200 ج'), 'The page must show the officer balance plus petty expenses as total receivables, officer payables and supplier debt.');
      expect(content.textContent.includes('5,390 ج') && content.textContent.includes('1,225 ج'), 'Net position must include petty expenses in officer receivables without changing liabilities.');
      expect(content.textContent.includes('مستحقات الضباط المسجلة') && content.textContent.includes('النثريات (توزيع خارجي)'), 'The receivables breakdown must show petty expenses as a separate non-distributed amount.');
      expect(!!content.querySelector('.position-page-scroll'), 'The position page must use its own scroll container.');
    });
    check('Committee position saves inventory only and displays ledger cash automatically', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'position input test app');
        const c = win.activeCommittee(), previousCash = c.positionCash, ledgerCash = win.cashTotals().balance;
        click(win, '[data-page="position"]');
        expect(!doc.querySelector('#position-save [name="positionCash"]'), 'Cash must not be manually editable on the position page.');
        fill(win, '#position-save [name="positionStock"]', '4000');
        await submit(win, '#position-save');
        const saved = active(state(win), temp.cId);
        const formattedCash = Number(ledgerCash).toLocaleString('en-US', { maximumFractionDigits:2 }) + ' ج';
        expect(saved.positionStock === 4000 && saved.positionCash === previousCash, 'Only the inventory value should be saved; the old cash field must remain untouched.');
        expect(doc.querySelector('#page-content').textContent.includes(formattedCash) && doc.querySelector('#page-content').textContent.includes('4,000 ج'), 'The position summary must show current ledger cash and saved inventory.');
      } finally { win.close(); }
    });
    check('Officers are added automatically to closing after a saved meal', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'automatic closing addition test');
        click(win, '[data-action="meal-tab"][data-meal="breakfast"]');
        selectAllShiftOfficers(win);
        fill(win, '#breakfast-item-search', 'دقيق اختبار QA');
        await sleep(20);
        click(win, '[data-action="meal-cart-add-item"][data-id="qa-item-kilo"]');
        fill(win, '.breakfast-cart .meal-cart-qty', '1');
        click(win, '[data-action="save-meal-cart"][data-meal="breakfast"]');
        await waitFor(() => temp.w.activeCommittee().closingOfficerIds.includes(temp.w.activeCommittee().officers[0].id), 'automatic officer closing row');
        const c = active(state(win), temp.cId);
        expect(c.shiftOfficerIds.every(id => c.closingOfficerIds.includes(id)), 'Every participant on the saved meal must be in the closing ledger.');
      } finally { win.close(); }
    });


    check('Selecting an officer for meal entry adds them to closing before saving the meal', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'pre-save officer closing test');
        const c = win.activeCommittee(), officer = c.officers[0];
        c.closingOfficerIds = [];
        await win.save();
        const countBefore = Object.values(c.days).reduce((sum, day) => sum + Object.values(day.meals || {}).reduce((n, meal) => n + (meal.entries || []).length, 0), 0);
        click(win, '[data-action="toggle-shift-officer"][data-id="' + officer.id + '"]');
        await waitFor(() => win.activeCommittee().closingOfficerIds.includes(officer.id), 'officer closing list before meal save');
        const countAfter = Object.values(win.activeCommittee().days).reduce((sum, day) => sum + Object.values(day.meals || {}).reduce((n, meal) => n + (meal.entries || []).length, 0), 0);
        expect(countAfter === countBefore, 'Selecting an officer must not create or save a meal entry.');
      } finally { win.close(); }
    });


    check('Cash attestations list every officer and accept a newly typed officer name', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'cash attestation test app');
        click(win, '[data-page="cash"]');
        const summaryCards = doc.querySelector('#page-content .grid.four');
        expect(summaryCards?.lastElementChild?.classList.contains('cash-balance-highlight'), 'The current balance must appear at the far-left end of the RTL summary cards.');
        const initialRows = [...doc.querySelectorAll('[data-attestation-row]')];
        expect(initialRows.length === win.activeCommittee().officers.length, 'The attestation ledger must list every committee officer, including officers with no deposits.');
        fill(win, '#cash-movement-add [name="description"]', 'تصديق باسم جديد');
        fill(win, '#cash-movement-add [name="officerName"]', 'ضابط جديد للاختبار');
        fill(win, '#cash-movement-add [name="amount"]', '35');
        doc.querySelector('#cash-movement-add [name="type"]').value = 'in';
        await submit(win, '#cash-movement-add');
        const c = active(state(win), temp.cId);
        const officer = c.officers.find(x => x.name === 'ضابط جديد للاختبار');
        const movement = c.cashMovements.find(x => x.description === 'تصديق باسم جديد');
        expect(officer && movement && movement.officerId === officer.id, 'Typing a new name on an incoming movement must create and link that officer.');
        expect(doc.querySelector('[data-attestation-row="' + officer.name + '"]'), 'The new officer must appear in the attestation ledger.');
        fill(win, '#attestation-search', 'ضابط جديد للاختبار');
        const visible = [...doc.querySelectorAll('[data-attestation-row]')].filter(row => row.style.display !== 'none');
        expect(visible.length === 1 && visible[0].textContent.includes('35'), 'Search must isolate the matching officer and show the amount collected.');
      } finally { win.close(); }
    });

    check('Petty cash summary opens its detailed invoice breakdown', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'petty breakdown test app');
        const c = win.activeCommittee();
        c.purchases.push({
          id:'qa-petty-invoice',date:doc.querySelector('#global-date').value,supplier:'مورد اختبار النثريات',
          invoiceNo:'PETTY-QA',lines:[{id:'qa-petty-line',name:'مصروف نقل',qty:1,unit:'مرة',total:45,kind:'petty'}],
          total:45,cashPaid:45,credit:0,payments:[]
        });
        await win.save();
        click(win, '[data-page="purchases"]');
        click(win, '[data-action="petty-total-details"]');
        const modal = doc.querySelector('#modal-root');
        expect(modal.textContent.includes('مصروف نقل') && modal.textContent.includes('مورد اختبار النثريات'), 'The petty summary must show the item and invoice supplier.');
        expect(modal.textContent.includes('45 ج'), 'The petty breakdown must retain the item amount.');
      } finally { win.close(); }
    });

    check('Invoice photos can be compressed, stored and previewed from the invoice list', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'invoice photo test app');
        win.URL.createObjectURL = () => 'blob:qa-image';
        win.URL.revokeObjectURL = () => {};
        win.Image = class {
          constructor(){ this.naturalWidth=900; this.naturalHeight=700; }
          set src(value){ this._src=value; setTimeout(()=>this.onload && this.onload(),0); }
          get src(){ return this._src; }
        };
        win.HTMLCanvasElement.prototype.getContext = () => ({ fillRect(){}, drawImage(){}, set fillStyle(value){} });
        win.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,' + 'A'.repeat(2000);
        const photo = await win.compressInvoicePhoto(new win.File(['test'], 'receipt.png', {type:'image/png'}));
        expect(photo.startsWith('data:image/jpeg;base64,'), 'The photo must be converted to a compressed JPEG data URL.');
        const c = win.activeCommittee();
        let invoice = c.purchases[0];
        if (!invoice) {
          invoice = {id:'qa-photo-invoice',date:doc.querySelector('#global-date').value,supplier:'مورد الصورة',invoiceNo:'PHOTO-QA',lines:[{id:'qa-photo-line',name:'اختبار',qty:1,unit:'مرة',total:10}],total:10,cashPaid:10,payments:[]};
          c.purchases.push(invoice);
        }
        invoice.photoData = photo;
        await win.save();
        click(win, '[data-page="purchases"]');
        click(win, '[data-action="view-invoice-photo"][data-id="' + invoice.id + '"]');
        const image = doc.querySelector('#modal-root .invoice-photo-preview');
        expect(image && image.getAttribute('src') === photo, 'The invoice list action must open the saved receipt image.');
      } finally { win.close(); }
    });

    check('A linked committee opens offline after first online password verification and locks on command', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'offline unlock test app');
        const { webcrypto } = require('node:crypto');
        const { TextEncoder } = require('node:util');
        Object.defineProperty(win, 'crypto', { value:webcrypto, configurable:true });
        win.TextEncoder = TextEncoder;
        const c = win.activeCommittee(), code = 'ABCDEFGHJKLMNPQR';
        c.syncCode = code;
        await win.saveOfflinePassword(code, 'qa-password');
        let networkCalls = 0;
        win.fetch = async () => { networkCalls++; throw new Error('offline'); };
        let wrongRejected = false;
        try { await win.unlockCommitteeSync('incorrect'); } catch (_) { wrongRejected = true; }
        expect(wrongRejected, 'A wrong locally stored password must be rejected.');
        await win.unlockCommitteeSync('qa-password');
        expect(networkCalls === 0, 'A verified password must unlock the local committee without a network request.');
        expect(!doc.querySelector('#sync-unlock-open'), 'Successful offline unlock must open the committee screen.');
        win.lockCurrentSyncSession();
        expect(doc.querySelector('#sync-unlock-open'), 'Locking must return to the committee password screen.');
      } finally { win.close(); }
    });


    check('A closed linked committee can be reopened with its password and edited', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'closed committee unlock test app');
        const { webcrypto } = require('node:crypto');
        const { TextEncoder } = require('node:util');
        Object.defineProperty(win, 'crypto', { value:webcrypto, configurable:true });
        win.TextEncoder = TextEncoder;
        const c = win.activeCommittee(), code = 'BCDEFGHJKLMNPQR2';
        c.syncCode = code;
        c.status = 'closed';
        await win.saveOfflinePassword(code, 'archive-password');
        await win.save();
        win.render();
        expect(doc.querySelector('#sync-unlock-open'), 'A closed linked committee must require its committee password before editing.');
        await win.unlockCommitteeSync('archive-password');
        click(win, '[data-page="settings"]');
        const addForm = get(doc.querySelector('#officer-add'));
        expect([...addForm.querySelectorAll('input,button')].every(x => !x.disabled), 'The archived committee form must be enabled after password unlock.');
        fill(win, '#officer-add [name="name"]', 'ضابط لجنة مؤرشفة');
        fill(win, '#officer-add [name="rank"]', 'رائد');
        await submit(win, '#officer-add');
        expect(win.activeCommittee().officers.some(x => x.name === 'ضابط لجنة مؤرشفة'), 'The unlocked archived committee must accept and save edits.');
      } finally { win.close(); }
    });

    check('2.9.7 purchase suggestions, cumulative quantity, draft editing and closing search work without changing saved invoices', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), '2.9.7 targeted regression app');
        const c = win.activeCommittee();
        const savedCount = c.purchases.length;
        const firstName = c.officers[0].name;
        const secondName = c.officers[1].name;
        c.purchases.push({
          id: 'qa-history-suggestions', date: '2026-12-30', supplier: 'QA',
          invoiceNo: 'QA-SUGGEST', lines: [
            { id: 'qa-suggest-1', name: 'لبن كامل', qty: 1, unit: c.units[0], total: 20, kind: 'item' },
            { id: 'qa-suggest-2', name: 'لَبَن كامل', qty: 1, unit: c.units[0], total: 20, kind: 'item' }
          ], total: 40, cashPaid: 40, credit: 0, payments: []
        });
        click(win, '[data-page="purchases"]');
        await sleep(20);
        const nameInput = get(doc.querySelector('#purchase-line-add [name="name"]'));
        const options = [...doc.querySelectorAll('#purchase-line-name-options option')].map(x => x.value);
        expect(options.includes('لبن كامل'), 'Historic invoice item names must appear as suggestions.');
        expect(options.filter(x => String(x).replace(/[\\u064B-\\u065F\\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').toLowerCase() === 'لبن كامل').length === 1, 'Suggestion names must be deduplicated using normalized text.');
        expect(nameInput.getAttribute('list') === 'purchase-line-name-options', 'Suggestion list must be connected to the free-text name input.');
        const qty = get(doc.querySelector('#purchase-line-qty'));
        expect(qty.value === '', 'Purchase quantity must start empty.');
        const shortcut = get(doc.querySelector('#purchase-qty-shortcuts [data-value="1"]'));
        click(win, '#purchase-qty-shortcuts [data-value="1"]');
        click(win, '#purchase-qty-shortcuts [data-value="1"]');
        click(win, '#purchase-qty-shortcuts [data-value="1"]');
        expect(qty.value === '3', 'Three presses on the 1 shortcut must accumulate to quantity 3.');
        fill(win, '#purchase-line-add [name="name"]', 'بند اختبار جديد');
        fill(win, '#purchase-line-add [name="total"]', '30');
        await submit(win, '#purchase-line-add');
        expect(doc.querySelectorAll('.purchase-draft-card').length === 1, 'The entered item must be added to the current unsaved invoice.');
        click(win, '[data-action="edit-purchase-draft-line"][data-index="0"]');
        expect(doc.querySelector('#purchase-draft-line-edit'), 'Each draft line must open its own edit form.');
        fill(win, '#purchase-draft-line-edit [name="name"]', 'بند بعد التعديل');
        fill(win, '#purchase-draft-line-edit [name="qty"]', '4');
        fill(win, '#purchase-draft-line-edit [name="total"]', '77.5');
        const unit = doc.querySelector('#purchase-draft-line-edit [name="unit"]');
        expect(unit && unit.options.length > 0, 'Draft edit must expose the committee units.');
        unit.value = unit.options[0].value;
        doc.querySelector('#purchase-draft-line-edit [name="kind"]').value = 'petty';
        await submit(win, '#purchase-draft-line-edit');
        const card = get(doc.querySelector('.purchase-draft-card'));
        expect(card.textContent.includes('بند بعد التعديل') && card.textContent.includes('نثريات'), 'Draft edits must save the name and petty-cash type.');
        expect(card.textContent.includes('4') && card.textContent.includes('77.5'), 'Draft edits must save the quantity and line total.');
        expect(c.purchases.length === savedCount + 1 && c.purchases.find(x => x.id === 'qa-history-suggestions').lines[0].name === 'لبن كامل', 'Editing an unsaved line must not alter historic saved invoices.');
        c.closingOfficerIds = [c.officers[0].id, c.officers[1].id];
        click(win, '[data-page="closing"]');
        await sleep(20);
        const rows = [...doc.querySelectorAll('.closing-table tbody tr')];
        expect(rows.length === 2, 'Closing accounts must show the committee officers added for this test.');
        fill(win, '#closing-officer-search', firstName);
        const visible = [...doc.querySelectorAll('.closing-table tbody tr')].filter(row => !row.hidden);
        expect(visible.length === 1 && visible[0].cells[0].textContent.includes(firstName), 'Closing search must isolate the matching officer in the accounts table.');
        expect([...doc.querySelectorAll('.closing-table tbody tr')].filter(row => !row.hidden).every(row => row.closest('.closing-table')), 'Closing search must stay scoped to the accounts ledger.');
        fill(win, '#closing-officer-search', '');
        expect([...doc.querySelectorAll('.closing-table tbody tr')].filter(row => !row.hidden).length === 2, 'Clearing closing search must restore every account row.');
        expect(cssSource.includes('.shift-layout .field input') && cssSource.includes('.shift-layout .item-search-control') && cssSource.includes('.shift-layout .meal-quantity-field'), 'Meal field boundaries must be explicitly styled for the entry forms.');
        expect(secondName !== firstName, 'The QA fixture must use distinct officer names.');
      } finally { win.close(); }
    });

    check('2.9.8 shift roster officer cards are distinct and selected state stays in sync', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), '2.9.8 shift roster card test');
        const first = get(doc.querySelector('.meal-people-list .officer-chip'), 'The shift roster must render an officer card.');
        const officerId = first.dataset.id;
        const wasSelected = first.classList.contains('selected');
        expect(!!officerId && first.querySelectorAll('span').length >= 2, 'Officer cards must retain the name, selection mark and officer ID.');
        expect(cssSource.includes('.meal-people-list .officer-chip{') && cssSource.includes('.meal-people-list .officer-chip.selected{'), 'Roster cards and their selected state must have dedicated styles.');
        expect(cssSource.includes('.meal-people-list .officer-chip>span:first-child') && cssSource.includes('.meal-people-list .officer-chip .rank'), 'Selection mark and rank must remain visually separated from the name.');
        click(win, '.meal-people-list .officer-chip[data-id="' + officerId + '"]');
        const updated = get(doc.querySelector('.meal-people-list .officer-chip[data-id="' + officerId + '"]'));
        expect(updated.classList.contains('selected') !== wasSelected, 'Clicking an officer must toggle the selected card state.');
        click(win, '.meal-people-list .officer-chip[data-id="' + officerId + '"]');
        const restored = get(doc.querySelector('.meal-people-list .officer-chip[data-id="' + officerId + '"]'));
        expect(restored.classList.contains('selected') === wasSelected, 'Toggling the officer again must restore the original selection state.');
        expect(cssSource.includes('.shift-roster-option:focus-within'), 'Officer names in the roster editor must also have a clear keyboard focus state.');
      } finally { win.close(); }
    });

    check('shift roster panel keeps its core controls and officer list', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'shift roster screen');
        const panel = get(doc.querySelector('.meal-people-panel'), 'The shift roster panel must remain present.');
        expect(panel.querySelector('.panel-title') && panel.querySelector('#shift-search') && panel.querySelector('.meal-people-list'), 'Panel heading, search and officer list must stay together.');
        expect(panel.textContent.includes('ضباط الشيفت'), 'The panel must retain its shift roster heading.');
        expect(panel.querySelector('.meal-people-list .officer-chip'), 'The panel must show individual officer cards.');
      } finally { win.close(); }
    });

    check('2.10.3 meal workspace tint and two shift action buttons have the intended contrast', async () => {
      const temp = createRuntime(), win = temp.w, doc = win.document;
      try {
        const style = doc.createElement('style');
        style.textContent = cssSource;
        doc.head.appendChild(style);
        await waitFor(() => doc.querySelector('.meal-tabs-simple'), 'meal screen');
        const panel = get(doc.querySelector('.meal-people-panel'), 'Shift roster panel must remain present.');
        const actions = get(panel.querySelector('.shift-roster-actions'), 'Both remaining shift actions must share one frame.');
        expect(!actions.querySelector('[data-action="select-all-shift"]'), 'Select-all shift action must be removed.');
        expect(actions.querySelector('[data-action="clear-shift"]'), 'Clear-selection action must remain present.');
        expect(actions.querySelector('[data-action="manage-shift-roster"]'), 'Manage-roster action must remain present.');
        expect(actions.querySelectorAll('.btn').length === 2, 'Exactly two actions must appear in the shared frame.');
        const actionStyle = win.getComputedStyle(actions);
        expect(actionStyle.borderTopWidth === '1.5px' && actionStyle.backgroundColor === 'rgb(240, 243, 247)', 'The shared action frame must have a visible border and light surface.');
        for (const button of actions.querySelectorAll('.btn')) {
          expect(win.getComputedStyle(button).color === 'rgb(255, 255, 255)', 'Both remaining action labels must use white text on dark gray buttons.');
          expect(win.getComputedStyle(button).backgroundColor === 'rgb(75, 85, 99)', 'Both remaining action buttons must use dark gray backgrounds.');
          expect(win.getComputedStyle(button).borderTopStyle === 'solid', 'All three actions must have visible outlines.');
        }
        const finalStyles = cssSource.slice(cssSource.lastIndexOf('/* v2.10.3:'));
        expect(finalStyles.includes('.meal-people-panel{') && finalStyles.includes('background:var(--navy)'), 'Shift roster panel must match sidebar navy.');
        expect(finalStyles.includes('.meal-people-panel .meal-people-list .officer-chip{') && finalStyles.includes('background:#fff'), 'Officer cards must remain white on the dark panel.');
        const lunchTab=get(doc.querySelector('[data-action="meal-tab"][data-meal="lunch"]'));
        lunchTab.click();
        await waitFor(() => doc.querySelector('.lunch-workflow'), 'lunch workspace');
        const lunch=doc.querySelector('.lunch-workflow');
        expect(win.getComputedStyle(lunch).backgroundColor === 'rgb(238, 241, 245)', 'Lunch workspace must use the selected blue-gray surface instead of stark white.');
        expect(win.getComputedStyle(lunch.querySelector('#lunch-name-save input')).backgroundColor === 'rgb(255, 255, 255)', 'Lunch name input must remain white for clear field contrast.');
      } finally { win.close(); }
    });

    let failed = 0;
    for (const item of checks) {
      try { await item.fn(); process.stdout.write('PASS ' + item.name + '\n'); }
      catch (error) { failed++; process.stderr.write('FAIL ' + item.name + ': ' + (error.stack || error.message) + '\n'); }
    }
    process.stdout.write('\n' + (checks.length - failed) + '/' + checks.length + ' functional checks passed.\n');
    if (failed) process.exitCode = 1;
  } catch (error) {
    process.stderr.write('FATAL TEST SETUP: ' + (error.stack || error.message) + '\n');
    process.exitCode = 1;
  } finally {
    w.close();
    // window.close() releases the JSDOM runtime.
  }
})();