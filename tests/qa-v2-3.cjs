'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const app = fs.readFileSync('app.js', 'utf8');
const css = fs.readFileSync('styles.css', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
const sw = fs.readFileSync('sw.js', 'utf8');

const checks = [
  ['تحديث إصدار التطبيق', () => assert.match(app, /APP_VERSION='2\.3\.0-pages'/)],
  ['إضافة وحدتي حبة وثمرة إلى اللجان الجديدة', () => assert.match(app, /units:\[[^\]]*'حبة','ثمرة'/)],
  ['إضافة الوحدات الجزئية مرة واحدة دون تكرارها عند كل تحميل', () => assert.match(app, /fractionalUnitsV23/)],
  ['إظهار وحدة الصنف بجوار كمية الفطار والعشا', () => assert.match(app, /class="meal-quantity-control"[\s\S]*?class="quantity-unit-label"/)],
  ['إظهار وحدة الصنف بجوار كمية الغداء', () => assert.match(app, /id="lunch-qty-unit"/)],
  ['السماح بالكميات الكسرية حتى ثلاثة منازل عشرية', () => assert.match(app, /step="0\.001"/)],
  ['عرض تفاصيل الفاتورة داخل عنصر قابل للفتح', () => assert.match(app, /<details class="invoice-details">/)],
  ['إضافة نافذة تعديل الفاتورة', () => assert.match(app, /function editPurchase\(id\)/)],
  ['إضافة وإزالة بنود أثناء تعديل الفاتورة', () => {
    assert.match(app, /purchase-edit-add-line/);
    assert.match(app, /purchase-edit-remove-line/);
  }],
  ['حفظ بيانات رأس الفاتورة وبنودها', () => {
    assert.match(app, /f\.id==='purchase-edit'/);
    assert.match(app, /fd\.getAll\('lineName'\)/);
    assert.match(app, /fd\.getAll\('lineTotal'\)/);
  }],
  ['منع خفض إجمالي الفاتورة دون المدفوع', () => assert.match(app, /total\+0\.001<paid/)],
  ['الحفاظ على أزرار سداد الفاتورة وحذفها', () => {
    assert.match(app, /data-action="pay-invoice"/);
    assert.match(app, /data-action="delete-purchase"/);
  }],
  ['تنسيق تفاصيل الفاتورة وخانات الكمية', () => {
    assert.match(css, /\.invoice-details summary/);
    assert.match(css, /\.meal-cart-qty\{width:100%/);
  }],
  ['تحديث نسخة الواجهة', () => assert.match(html, /2\.3\.0/)],
  ['تحديث ذاكرة الخدمة', () => assert.match(sw, /committee-food-pages-2-3-0/)]
];

let failed = 0;
for (const [name, run] of checks) {
  try { run(); process.stdout.write('PASS ' + name + '\n'); }
  catch (error) { failed++; process.stderr.write('FAIL ' + name + ': ' + error.message + '\n'); }
}
process.stdout.write('\n' + (checks.length - failed) + '/' + checks.length + ' checks passed.\n');
if (failed) process.exitCode = 1;
