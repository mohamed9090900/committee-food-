/* نظام إدارة لجنة الطعام - الإصدار 2.10.6
   تسجيل وجبات واستهلاك + مشتريات + صادر ووارد. لا مخزون ولا جرد ولا حسابات ضباط.
*/
const APP_VERSION='2.10.7-quantity-shortcuts-manual-period';
const STORE_KEY='food-committee-v2-demo-data';
const RECOVERY_KEY_PREFIX=STORE_KEY+'-recovery-';
const DB_NAME='food-committee-v2-demo-local';
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const uid=(p='id')=>`${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=v=>Number.isFinite(Number(v))?Number(v):0;
const money=v=>`${n(v).toLocaleString('en-US',{maximumFractionDigits:2})} ج`;
const qtyFmt=v=>n(v).toLocaleString('en-US',{maximumFractionDigits:3});
const todayISO=()=>new Date().toLocaleDateString('en-CA');
const cleanText=s=>String(s??'').trim().replace(/\s+/g,' ');
const validDate=s=>{s=String(s||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T12:00:00');return d.getFullYear()===Number(s.slice(0,4))&&d.getMonth()+1===Number(s.slice(5,7))&&d.getDate()===Number(s.slice(8,10))};
const norm=s=>cleanText(s).replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').toLowerCase();
const officerNameKey=s=>norm(s).replace(/\s+/g,'');
const officerNameExists=(committee,name,exceptId='')=>{const key=officerNameKey(name);return !!key&&committee.officers.some(o=>o.id!==exceptId&&officerNameKey(o.name)===key)};
const DEFAULT_FOOD_UNITS=["كيلو","جرام","سندوتش","طبق","قطعة","عبوة","كيس","لتر","زجاجة","ربطة","علبة","كوب","صينية","مرة","حبة","ثمرة","ملليلتر","رغيف","فنجان","وجبة","باكو","برطمان","جركن","كرتونة","دستة","شريحة","قالب"];
const NEW_FOOD_UNITS=["ملليلتر","رغيف","فنجان","وجبة","باكو","برطمان","جركن","كرتونة","دستة","شريحة","قالب"];

function roundQuantity(v){return Math.round((n(v)+Number.EPSILON)*1000)/1000}
function ceilWhole(v){return Math.max(0,Math.ceil(n(v)-1e-9))}
function fixedQuantityButtons(unit){
 const u=norm(unit),kg=u.includes('كيلو')||u==='كجم'||u==='kg',liter=u==='لتر'||u==='l'||u==='liter'||u==='litre',gram=u==='جرام'||u==='جم'||u==='g',ml=u.includes('ملليلتر')||u.includes('مليلتر')||u==='مل'||u==='ml';
 const fractions=[{label:'ربع',value:.25},{label:'تلت',value:.333},{label:'نص',value:.5},{label:'تلات تربع',value:.75},{label:'1',value:1}];
 if(kg)return [{label:'50 جم',value:.05},{label:'100 جم',value:.1},{label:'150 جم',value:.15},{label:'200 جم',value:.2},...fractions];
 if(liter)return [{label:'50 مل',value:.05},{label:'100 مل',value:.1},{label:'150 مل',value:.15},{label:'200 مل',value:.2},...fractions];
 if(gram||ml)return [100,200,250,500,750,1000].map(value=>({label:String(value),value}));
 return fractions.map(x=>({...x}));
}
function quantityShortcutsMarkup(c,u,target,mode='add'){const rows=fixedQuantityButtons(u);return '<div class="quantity-shortcuts" data-quantity-unit="'+esc(u)+'" dir="rtl">'+rows.map(x=>'<button type="button" class="quantity-shortcut" data-action="quantity-shortcut" data-mode="'+esc(mode)+'" data-target="'+esc(target)+'" data-value="'+esc(x.value)+'" title="'+(mode==='set'?'تحديد':'إضافة')+' '+esc(x.label)+'">'+esc(x.label)+'</button>').join('')+'</div>'}
function customItemToggleMarkup(m){const o=!!manualItemModes[m];return '<button type="button" class="btn '+(o?'secondary':'ghost')+' custom-item-toggle" data-action="toggle-custom-item" data-meal="'+m+'"><span aria-hidden="true">'+(o?'🔓':'🔒')+'</span> '+(o?'إغلاق الإدخال اليدوي':'إضافة صنف غير موجود بالقائمة')+'</button>'}
function customItemFormMarkup(m,c){const u=c.units.includes('كيلو')?'كيلو':(c.units[0]||'قطعة'),q=m+'-custom-qty',form=m==='lunch'?'lunch-component-add':'custom-meal-item-add',submit=m==='lunch'?'إضافة مكون مؤقت':'إضافة الصنف المؤقت للفاتورة';return '<form id="'+form+'" class="form-grid custom-item-form" data-custom-item-form="'+m+'" data-meal="'+m+'"><div class="field span2"><label>اسم الصنف</label><input name="itemName" maxlength="100" placeholder="اكتب اسم الصنف" required></div><div class="field"><label>الوحدة</label><input id="'+m+'-custom-unit" name="unit" list="'+m+'-custom-unit-list" value="'+esc(u)+'" maxlength="40" required><datalist id="'+m+'-custom-unit-list">'+c.units.map(x=>'<option value="'+esc(x)+'"></option>').join('')+'</datalist></div><div class="field"><label>سعر الوحدة</label><input name="price" type="number" min="0" step="0.01" required></div><div class="field meal-quantity-field"><label>الكمية</label><div class="quantity-input-row"><button type="button" class="quantity-step" data-action="quantity-adjust" data-target="'+q+'" data-delta="-1" aria-label="تقليل الكمية">−</button><input id="'+q+'" name="qty" type="number" min="0" step="0.001" value="0" required><button type="button" class="quantity-step" data-action="quantity-adjust" data-target="'+q+'" data-delta="1" aria-label="زيادة الكمية">+</button></div><div id="'+m+'-custom-shortcuts">'+quantityShortcutsMarkup(c,u,q)+'</div></div><div class="field"><label>الإجمالي</label><div class="stat"><strong id="'+m+'-custom-total">—</strong></div></div><div class="field span3"><button class="btn primary" type="submit">'+submit+'</button><small class="muted">الصنف ده للوجبة الحالية فقط، ومش هيتضاف لقائمة الأصناف الأساسية.</small></div></form>'}

let recoverySnapshot=[],db=null,page='meals',selectedDate=todayISO(),activeMeal='breakfast',purchaseDraft={lines:[]},purchaseEditDraft=null,purchaseDraftLineEditIndex=null,mealOrderEditDraft=null,reportFilter={from:'',to:'',active:false},closingPeriod={from:'',to:''},closingOfficerDetailId='',idbPromise=null,persistQueue=Promise.resolve(),restoreInProgress=false,selectedOfficers=new Set(),breakfastDraft=[],dinnerDraft=[],mealSelectedItemId='',lunchSelectedItemId='',lunchDraft=[],lunchMealName='',manualItemModes={breakfast:false,lunch:false,dinner:false};let syncUnlockedCommitteeId='',syncPassword='',pendingSyncDecision=null,syncRunning=false,idleLockTimer=null;
const lockedForms=new WeakSet();
const MEALS={breakfast:'الفطار',lunch:'الغدا',dinner:'العشا'};
function openDB(){if(!window.indexedDB)return Promise.reject(new Error('IndexedDB unavailable'));if(idbPromise)return idbPromise;idbPromise=new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('state'))r.result.createObjectStore('state')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});return idbPromise;}
async function readDB(){const d=await openDB();return new Promise((resolve,reject)=>{const r=d.transaction('state','readonly').objectStore('state').get('main');r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error)});}
async function writeDB(v){const d=await openDB();return new Promise((resolve,reject)=>{const tx=d.transaction('state','readwrite');tx.objectStore('state').put(v,'main');tx.oncomplete=()=>resolve(true);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});}
function persist(){const snap=JSON.parse(JSON.stringify(db));let localSaved=false;try{localStorage.setItem(STORE_KEY,JSON.stringify(snap));localSaved=true}catch(e){console.error('localStorage save failed',e)}if(window.indexedDB){const write=persistQueue.catch(()=>false).then(()=>writeDB(snap)).then(()=>true).catch(e=>{console.error('IndexedDB save failed',e);return false});persistQueue=write;return write.then(idbSaved=>{const ok=localSaved||idbSaved;if(!ok)toast('تعذر حفظ البيانات على هذا الجهاز. نزّل نسخة احتياطية فورًا.','error');return ok})}if(!localSaved)toast('تعذر حفظ البيانات على هذا الجهاز. نزّل نسخة احتياطية فورًا.','error');return Promise.resolve(localSaved)}
function newCommittee(name,officers=[]){const c={id:uid('committee'),name,startDate:'',endDate:'',officers:officers.map(o=>({...o})),shiftOfficerIds:[],closingOfficerIds:[],units:[...DEFAULT_FOOD_UNITS],items:[],purchases:[],cashMovements:[],days:{},positionCash:null,positionStock:null,positionUpdatedAt:''};return c;}
function normalizeCommittee(c){c.status=c.status||'active';if(c.positionCash===undefined)c.positionCash=null;if(c.positionStock===undefined)c.positionStock=null;c.positionUpdatedAt=c.positionUpdatedAt||'';c.officers||=[];c.closingOfficerIds=Array.isArray(c.closingOfficerIds)?[...new Set(c.closingOfficerIds.filter(id=>c.officers.some(o=>o.id===id)))]:[];c.units||=[...DEFAULT_FOOD_UNITS];c.units=c.units.map(x=>typeof x==='string'?x:x?.name).filter(Boolean);const seenUnits=new Set(c.units.map(norm));NEW_FOOD_UNITS.forEach(unit=>{const key=norm(unit);if(!seenUnits.has(key)){c.units.push(unit);seenUnits.add(key)}});c.items||=[];c.items.forEach(x=>{x.price=Number(x.price??x.referencePrice??0);delete x.referencePrice});c.purchases||=[];c.cashMovements||=[];c.days||={};if(!Array.isArray(c.shiftOfficerIds)){const dates=Object.keys(c.days).sort(),seedDay=c.days[selectedDate]||c.days[dates[dates.length-1]];c.shiftOfficerIds=[...new Set(Object.values(seedDay?.meals||{}).flatMap(m=>m.entries||[]).map(e=>e.officerId).filter(id=>c.officers.some(o=>o.id===id)))];}c.shiftOfficerIds=c.shiftOfficerIds.filter(id=>c.officers.some(o=>o.id===id));Object.values(c.days).forEach(d=>{d.meals||={};for(const k of Object.keys(MEALS)){let m=d.meals[k]||{};let entries=Array.isArray(m.entries)?m.entries:[];if(!entries.length&&m.orders){Object.entries(m.orders).forEach(([officerId,lines])=>(lines||[]).forEach(l=>entries.push({id:l.id||uid('entry'),officerId,itemId:l.itemId||'',name:l.name||'',qty:n(l.qty),unit:l.unit||'قطعة'})))}entries.forEach(e=>{const item=c.items.find(x=>x.id===e.itemId),officer=c.officers.find(x=>x.id===e.officerId);if(!e.name&&item)e.name=item.name;if(!e.unit&&item)e.unit=item.unit;if(!e.officerName&&officer)e.officerName=officer.name});d.meals[k]={entries};}});}
function isPlainObject(v){return !!v&&typeof v==='object'&&!Array.isArray(v)}
function validRecordId(v){return typeof v==='string'&&v.trim().length>0&&v.length<256}
function validateAppData(value){
 if(!isPlainObject(value)||!Array.isArray(value.committees)||value.committees.length<1||value.committees.length>100)return false;
 const committeeIds=new Set();
 for(const c of value.committees){
  if(!isPlainObject(c)||!validRecordId(c.id)||committeeIds.has(c.id)||!cleanText(c.name))return false;committeeIds.add(c.id);if((c.startDate&&!validDate(c.startDate))||(c.endDate&&!validDate(c.endDate))||(c.startDate&&c.endDate&&c.startDate>c.endDate))return false;
  if(!Array.isArray(c.officers)||!Array.isArray(c.units)||!Array.isArray(c.items)||!Array.isArray(c.purchases)||!Array.isArray(c.cashMovements)||!isPlainObject(c.days))return false;
  const officerIds=new Set(),itemIds=new Set(),unitNames=new Set(),officerNames=new Set(),itemNames=new Set();
  for(const u of c.units){if(typeof u!=='string'||!cleanText(u)||u.length>80)return false;const k=norm(u);if(unitNames.has(k))return false;unitNames.add(k)}
  for(const o of c.officers){if(!isPlainObject(o)||!validRecordId(o.id)||officerIds.has(o.id)||!cleanText(o.name)||officerNames.has(norm(o.name)))return false;officerIds.add(o.id);officerNames.add(norm(o.name))}
  if(c.closingOfficerIds!==undefined&&(!Array.isArray(c.closingOfficerIds)||new Set(c.closingOfficerIds).size!==c.closingOfficerIds.length||c.closingOfficerIds.some(id=>!officerIds.has(id))))return false;
  for(const i of c.items){if(!isPlainObject(i)||!validRecordId(i.id)||itemIds.has(i.id)||!cleanText(i.name)||itemNames.has(norm(i.name))||typeof i.unit!=='string'||!unitNames.has(norm(i.unit))||!Number.isFinite(Number(i.price??i.referencePrice??0))||Number(i.price??i.referencePrice??0)<0)return false;itemIds.add(i.id);itemNames.add(norm(i.name))}
  for(const [date,d] of Object.entries(c.days)){
   if(!validDate(date)||!isPlainObject(d)||!isPlainObject(d.meals)||(d.date&&d.date!==date))return false;
   for(const meal of Object.keys(MEALS)){const entries=d.meals[meal]?.entries;if(!Array.isArray(entries))return false;const entryIds=new Set();for(const e of entries){if(!isPlainObject(e)||!validRecordId(e.id)||entryIds.has(e.id)||!officerIds.has(e.officerId)||!(itemIds.has(e.itemId)||(e.isTemporaryItem===true&&e.itemId===''))||!cleanText(e.name)||!cleanText(e.unit)||!Number.isFinite(Number(e.qty))||Number(e.qty)<=0)return false;entryIds.add(e.id)}}
  }
  const purchaseIds=new Set(),cashIds=new Set();
  for(const p of c.purchases){if(!isPlainObject(p)||!validRecordId(p.id)||purchaseIds.has(p.id)||!validDate(p.date)||!Array.isArray(p.lines)||p.lines.length<1||!Number.isFinite(Number(p.total))||Number(p.total)<0||!Number.isFinite(Number(p.cashPaid))||Number(p.cashPaid)<0||!Array.isArray(p.payments||[]))return false;purchaseIds.add(p.id);let lineTotal=0;for(const l of p.lines){if(!isPlainObject(l)||!cleanText(l.name)||!cleanText(l.unit)||!Number.isFinite(Number(l.qty))||Number(l.qty)<=0||!Number.isFinite(Number(l.total))||Number(l.total)<0)return false;lineTotal+=Number(l.total)}if(Math.abs(lineTotal-Number(p.total))>0.02)return false;let paid=Number(p.cashPaid),paymentIds=new Set();for(const pay of (p.payments||[])){if(!isPlainObject(pay)||!validRecordId(pay.id)||paymentIds.has(pay.id)||!validDate(pay.date)||!Number.isFinite(Number(pay.amount))||Number(pay.amount)<=0)return false;paymentIds.add(pay.id);paid+=Number(pay.amount)}if(paid>Number(p.total)+0.02)return false;}
  for(const x of c.cashMovements){if(!isPlainObject(x)||!validRecordId(x.id)||cashIds.has(x.id)||!validDate(x.date)||!['in','out'].includes(x.type)||!cleanText(x.description)||!Number.isFinite(Number(x.amount))||Number(x.amount)<=0)return false;cashIds.add(x.id)}
 }
 if(!committeeIds.has(value.activeCommitteeId))return false;
 if(value.settings!==undefined&&!isPlainObject(value.settings))return false;
 if(value.settings?.revision!==undefined&&(!Number.isFinite(Number(value.settings.revision))||Number(value.settings.revision)<0))return false;
 return true;
}
function migrateAppData(value){
 if(!isPlainObject(value)||!Array.isArray(value.committees)||value.committees.length<1||value.committees.length>100)return null;
 let copy;try{copy=JSON.parse(JSON.stringify(value))}catch(e){return null}
 if(copy.settings===undefined)copy.settings={};else if(!isPlainObject(copy.settings))return null;
 for(const c of copy.committees){
  if(!isPlainObject(c)||!validRecordId(c.id)||!cleanText(c.name))return null;
  if(c.officers===undefined)c.officers=[];if(!Array.isArray(c.officers))return null;
  if(c.units===undefined)c.units=[...DEFAULT_FOOD_UNITS];if(!Array.isArray(c.units))return null;
  c.units=c.units.map(x=>typeof x==='string'?x:x?.name).filter(x=>typeof x==='string'&&cleanText(x));
  if(c.items===undefined)c.items=[];if(!Array.isArray(c.items))return null;
  if(c.purchases===undefined)c.purchases=[];if(!Array.isArray(c.purchases))return null;
  if(c.cashMovements===undefined)c.cashMovements=[];if(!Array.isArray(c.cashMovements))return null;
  if(c.days===undefined)c.days={};if(!isPlainObject(c.days))return null;
  if(c.shiftOfficerIds!==undefined&&!Array.isArray(c.shiftOfficerIds))return null;
  if(c.closingOfficerIds!==undefined&&!Array.isArray(c.closingOfficerIds))return null;
  c.items.forEach(item=>{if(isPlainObject(item)&&item.unit&& !c.units.some(u=>norm(u)===norm(item.unit)))c.units.push(item.unit)});
  for(const [date,day] of Object.entries(c.days)){
   if(!isPlainObject(day))return null;
   if(day.meals===undefined)day.meals={};if(!isPlainObject(day.meals))return null;
   for(const mealKey of Object.keys(MEALS)){
    let meal=day.meals[mealKey];if(meal===undefined)meal={};if(!isPlainObject(meal))return null;
    let entries=Array.isArray(meal.entries)?meal.entries:[];
    if(meal.entries!==undefined&&!Array.isArray(meal.entries))return null;
    if(!entries.length&&isPlainObject(meal.orders)){
     entries=[];
     for(const [officerId,lines] of Object.entries(meal.orders)){
      if(!Array.isArray(lines))return null;
      lines.forEach(line=>{
       if(!isPlainObject(line))return;
       const item=c.items.find(x=>x.id===line.itemId)||c.items.find(x=>norm(x.name)===norm(line.name));
       entries.push({id:uid('entry'),officerId,itemId:item?.id||'',name:line.name||item?.name||'',qty:n(line.qty??line.quantity),totalQty:n(line.totalQty??line.qty??line.quantity),unit:line.unit||item?.unit||'قطعة',unitPrice:n(line.unitPrice??line.price??item?.price??0),lineTotal:n(line.lineTotal??(n(line.qty??line.quantity)*n(line.unitPrice??line.price??item?.price??0))),isTemporaryItem:!item});
      });
     }
    }
    const usedIds=new Set();
    entries.forEach(entry=>{
     if(!isPlainObject(entry))return;
     if(!validRecordId(entry.id)||usedIds.has(entry.id))entry.id=uid('entry');
     usedIds.add(entry.id);
     const matchedItem=c.items.find(x=>x.id===entry.itemId)||c.items.find(x=>norm(x.name)===norm(entry.name));
     if(matchedItem)entry.itemId=matchedItem.id;
     else if(!validRecordId(entry.itemId)){entry.itemId='';entry.isTemporaryItem=true}
     if(!entry.name&&matchedItem)entry.name=matchedItem.name;
     if(!entry.unit&&matchedItem)entry.unit=matchedItem.unit;
     if(!entry.unit)entry.unit='قطعة';
     if(entry.qty===undefined&&entry.quantity!==undefined)entry.qty=n(entry.quantity);
     if(entry.totalQty===undefined)entry.totalQty=n(entry.qty);
     if(entry.unitPrice===undefined)entry.unitPrice=n(entry.price??matchedItem?.price??0);
     if(entry.lineTotal===undefined)entry.lineTotal=n(entry.qty)*n(entry.unitPrice);
     if(!entry.itemId)entry.isTemporaryItem=true;
     const officer=c.officers.find(o=>o.id===entry.officerId);if(!entry.officerName&&officer)entry.officerName=officer.name;
    });
    day.meals[mealKey]={...meal,entries};
    delete day.meals[mealKey].orders;
   }
   if(!day.date)day.date=date;
  }
  const uniqueUnits=new Set();c.units=c.units.filter(unit=>{const key=norm(unit);if(!key||uniqueUnits.has(key))return false;uniqueUnits.add(key);return true});
  normalizeCommittee(c);
 }
 if(!copy.activeCommitteeId&&copy.committees.length===1)copy.activeCommitteeId=copy.committees[0].id;
 if(!copy.committees.some(c=>c.id===copy.activeCommitteeId))return null;
 copy.version=APP_VERSION;
 return validateAppData(copy)?copy:null;
}
function parseStored(raw){if(!raw)return null;try{return migrateAppData(JSON.parse(raw))}catch(e){return null}}
function preserveRecoverySnapshot(source,raw){
 let serialized;try{serialized=typeof raw==='string'?raw:JSON.stringify(raw)}catch(e){serialized=String(raw)}
 const record={source,capturedAt:new Date().toISOString(),raw:serialized};
 recoverySnapshot.push(record);
 try{localStorage.setItem(RECOVERY_KEY_PREFIX+Date.now()+'-'+recoverySnapshot.length,JSON.stringify(record))}catch(e){}
}
function downloadRecoverySnapshot(){
 if(!recoverySnapshot.length)return;
 saveBlob('بيانات_لجنة_الطعام_للاستعادة.json',new Blob([JSON.stringify({app:'food-committee-recovery',snapshots:recoverySnapshot},null,2)],{type:'application/json'}));
}
function renderRecoveryScreen(){
 const root=$('#page-content');if(!root)return;
 root.innerHTML='<section class="panel recovery-panel"><h2>تعذر قراءة البيانات المحفوظة</h2><p>لم يتم استبدال بيانات هذا الجهاز ببيانات تجريبية. نزّل نسخة من البيانات كما هي، أو اختر نسخة احتياطية سابقة لاستعادتها.</p><div class="actions"><button type="button" class="btn primary" id="recovery-download">تنزيل نسخة البيانات المحفوظة</button><label class="btn">استرجاع نسخة احتياطية<input type="file" id="recovery-restore-file" accept=".json,application/json" hidden></label></div></section>';
 $('#recovery-download')?.addEventListener('click',downloadRecoverySnapshot);
 $('#recovery-restore-file')?.addEventListener('change',e=>restore(e.target.files?.[0]));
}
async function load(){
 let idbRaw=null,localRaw=null,idbSaved=null,localSaved=null,saved=null,idbPresent=false,localPresent=false;
 try{idbRaw=await readDB();idbPresent=idbRaw!==null&&idbRaw!==undefined;if(idbPresent)idbSaved=migrateAppData(idbRaw)}catch(e){}
 try{localRaw=localStorage.getItem(STORE_KEY);localPresent=localRaw!==null;if(localPresent)localSaved=parseStored(localRaw)}catch(e){}
 const newer=(a,b)=>{const ar=Math.max(0,Number(a?.settings?.revision)||0),br=Math.max(0,Number(b?.settings?.revision)||0);if(ar!==br)return ar>br;return (Date.parse(a?.settings?.lastSavedAt||'')||0)>=(Date.parse(b?.settings?.lastSavedAt||'')||0)};
 if(idbSaved&&localSaved)saved=newer(localSaved,idbSaved)?localSaved:idbSaved;else saved=localSaved||idbSaved;
 if(idbPresent&&(!idbSaved||JSON.stringify(idbSaved)!==JSON.stringify(idbRaw)))preserveRecoverySnapshot('IndexedDB',idbRaw);
 if(localPresent&&(!localSaved||JSON.stringify(localSaved)!==JSON.stringify((()=>{try{return JSON.parse(localRaw)}catch(e){return null}})())))preserveRecoverySnapshot('LocalStorage',localRaw);
 if(!saved&&(idbPresent||localPresent)){renderRecoveryScreen();return}
 if(!saved){try{const r=await fetch('./assets/demo-data-v2.json',{cache:'no-store'});if(r.ok){const candidate=await r.json();saved=migrateAppData(candidate)}}catch(e){}}
 if(!saved){let officers=[];try{const r=await fetch('./assets/officers.json');if(r.ok)officers=await r.json()}catch(e){}const c=newCommittee('اللجنة الحالية',officers);saved={version:APP_VERSION,activeCommitteeId:c.id,committees:[c],settings:{demoMode:false}}}
 db=JSON.parse(JSON.stringify(saved));db.version=APP_VERSION;db.settings||={};db.settings.demoMode=false;db.committees.forEach(normalizeCommittee);db.committees.forEach(c=>{if(!c.fractionalUnitsV23){['حبة','ثمرة'].forEach(u=>{if(!c.units.some(x=>norm(x)===norm(u)))c.units.push(u)});c.fractionalUnitsV23=true}});if(!db.committees.some(c=>c.id===db.activeCommitteeId))db.activeCommitteeId=db.committees[0].id;await persist();
}

function activeCommittee(){return db.committees.find(c=>c.id===db.activeCommitteeId)||db.committees[0]}
function save(){db.settings.revision=Math.max(0,Number(db.settings.revision)||0)+1;db.settings.lastSavedAt=new Date().toISOString();return persist()}
function toast(msg,type=''){const el=document.createElement('div');el.className='toast '+type;el.textContent=msg;$('#toast-root').append(el);setTimeout(()=>el.remove(),3000)}
function pageTitle(){return ({home:'تسجيل الوجبات',meals:'تسجيل الوجبات',purchases:'المشتريات',cash:'الصادر والوارد',reports:'تقرير الاستهلاك',closing:'تقفيل اللجنة',debt:'الدين القائم',position:'موقف اللجنة',settings:'الإعدادات'})[page]||'تسجيل الوجبات'}
function setPage(p){page=p==='home'?'meals':p;$('#page-title').textContent=pageTitle();$$('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.page===page));$('#sidebar').classList.remove('open');renderPage()}
function render(){const sel=$('#committee-select');if(sel)sel.innerHTML=db.committees.map(c=>`<option value="${esc(c.id)}" ${c.id===db.activeCommitteeId?'selected':''}>${esc(c.name)}${c.status==='closed'?' (مقفولة)':' (نشطة)'}</option>`).join('');const date=$('#global-date');if(date)date.value=selectedDate;$('#page-title').textContent=pageTitle();$$('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.page===page));renderPage();updateSyncLastTime()}
function renderPage(){const root=$('#page-content');if(!root)return;const current=activeCommittee();if(current.syncCode&&syncUnlockedCommitteeId!==current.id){root.innerHTML='<section class="panel sync-lock-screen"><h2>اللجنة مقفولة</h2><p>أدخل كلمة المرور لفتح اللجنة. المزامنة متاحة بزر مستقل عند الحاجة.</p><button type="button" class="btn primary" id="sync-unlock-open">فتح اللجنة</button></section>';$('#sync-unlock-open')?.addEventListener('click',openSyncDialog);return}let html='';switch(page){case'home':case'meals':html=renderMeals();break;case'purchases':html=renderPurchases();break;case'cash':html=renderCash();break;case'reports':html=renderReports();break;case'closing':html=renderClosingCommittee(activeCommittee());break;case'debt':html=renderOutstandingDebt(activeCommittee());break;case'position':html=renderCommitteePosition(activeCommittee());break;case'settings':html=renderSettings();break;default:html=renderMeals()}root.innerHTML=html;const closedReadOnly=activeCommittee().status==='closed'&&!(activeCommittee().syncCode&&syncUnlockedCommitteeId===activeCommittee().id);if(closedReadOnly){root.insertAdjacentHTML('afterbegin','<div class="committee-readonly-banner">هذه اللجنة مقفولة. افتحها بكلمة مرورها لتعديل بياناتها.</div>');root.querySelectorAll('form').forEach(form=>{if(!['report-filter','closing-period-filter'].includes(form.id))form.querySelectorAll('input,select,textarea,button').forEach(control=>control.disabled=true)});const allowed=new Set(['closing-open-officer','closing-back','backup','start-new-committee','open-debt-details','modal-close']);root.querySelectorAll('button[data-action]').forEach(button=>{if(!allowed.has(button.dataset.action))button.disabled=true})}updateSyncLastTime()}
function getDay(date=selectedDate,create=false){const c=activeCommittee();if(!c.days[date]&&create)c.days[date]={date,meals:{breakfast:{entries:[]},lunch:{entries:[]},dinner:{entries:[]}}};const d=c.days[date];if(d){d.meals||={};for(const k of Object.keys(MEALS)){d.meals[k]||={entries:[]};d.meals[k].entries||=[]}}return d||null}
function itemById(id){return activeCommittee().items.find(x=>x.id===id)}
function officerName(id){return activeCommittee().officers.find(x=>x.id===id)?.name||'غير محدد'}
function getOrCreateOfficer(name,fallbackId=''){const c=activeCommittee(),clean=cleanText(name);if(!clean)return c.officers.find(o=>o.id===fallbackId)||null;let officer=c.officers.find(o=>officerNameKey(o.name)===officerNameKey(clean));if(!officer){officer={id:uid('officer'),name:clean,rank:'',active:true};c.officers.push(officer)}return officer}
function cashMovementOfficerId(c,movement){if(!movement)return '';const linked=c.officers.find(o=>o.id===movement.officerId);if(linked)return linked.id;const key=officerNameKey(movement.officerName||'');if(!key)return '';const matches=c.officers.filter(o=>officerNameKey(o.name)===key);return matches.length===1?matches[0].id:''}
function ensureClosingOfficers(c,ids){c.closingOfficerIds||=[];ids.forEach(id=>{if(c.officers.some(o=>o.id===id)&&!c.closingOfficerIds.includes(id))c.closingOfficerIds.push(id)})}
function unitOptions(selected=''){return activeCommittee().units.map(u=>`<option value="${esc(u)}" ${u===selected?'selected':''}>${esc(u)}</option>`).join('')}
function allEntries(from='',to=''){const out=[];Object.values(activeCommittee().days).forEach(d=>{if((from&&d.date<from)||(to&&d.date>to))return;for(const [meal,meta] of Object.entries(MEALS))(d.meals?.[meal]?.entries||[]).forEach(e=>out.push({...e,date:d.date,meal,mealLabel:meta,officerName:e.officerName||officerName(e.officerId)}))});return out.sort((a,b)=>a.date.localeCompare(b.date))}
function cashRows(){const c=activeCommittee(),rows=[];c.purchases.forEach(p=>{if(n(p.cashPaid)>0)rows.push({id:p.id,source:'invoice',date:p.date,type:'out',description:`فاتورة مشتريات ${p.invoiceNo||''} ${p.supplier||''}`.trim(),amount:n(p.cashPaid)});(p.payments||[]).forEach(x=>rows.push({id:x.id,purchaseId:p.id,source:'invoice-payment',date:x.date,type:'out',description:`سداد فاتورة ${p.invoiceNo||''} ${p.supplier||''}`.trim(),amount:n(x.amount)}))});c.cashMovements.forEach(x=>rows.push({...x,source:'manual'}));return rows.sort((a,b)=>String(b.date).localeCompare(String(a.date)))}
function cashTotals(){const rows=cashRows();const incoming=rows.filter(x=>x.type==='in').reduce((s,x)=>s+n(x.amount),0),outgoing=rows.filter(x=>x.type==='out').reduce((s,x)=>s+n(x.amount),0);return {incoming,outgoing,balance:incoming-outgoing,rows}}
function outstandingInvoiceDebt(){return activeCommittee().purchases.reduce((sum,p)=>{const paid=n(p.cashPaid)+(p.payments||[]).reduce((s,x)=>s+n(x.amount),0);return sum+Math.max(0,n(p.total)-paid)},0)}
function renderHome(){const c=activeCommittee(),d=getDay(),todayEntries=Object.values(d?.meals||{}).reduce((s,m)=>s+(m.entries||[]).length,0),cash=cashTotals(),weekStart=addDays(selectedDate,-6),usage=allEntries(weekStart,selectedDate);const qty=usage.reduce((s,x)=>s+n(x.qty),0);return `<div class="page-head"><div><h2>شغل اليوم</h2><p>${esc(c.name)} · تاريخ التسجيل ${esc(selectedDate)}</p></div><div class="actions"><button class="btn primary" data-action="go-meal" data-meal="breakfast">تسجيل وجبة</button></div></div>
<div class="grid four" style="margin-bottom:14px"><div class="stat"><label>تسجيلات اليوم</label><strong>${todayEntries}</strong><small>كل الوجبات</small></div><div class="stat"><label>أصناف مسجلة</label><strong>${c.items.length}</strong><small>في القائمة الموحدة</small></div><div class="stat"><label>الوارد</label><strong>${money(cash.incoming)}</strong></div><div class="stat"><label>الصادر</label><strong>${money(cash.outgoing)}</strong></div></div>
<section class="panel"><div class="panel-title"><h3>التسجيل السريع</h3><small>اختار الوجبة</small></div><div class="shortcut-grid"><button class="shortcut" data-action="go-meal" data-meal="breakfast"><strong>تسجيل الفطار</strong><span>اختيار الضابط والصنف والكمية</span></button><button class="shortcut" data-action="go-meal" data-meal="lunch"><strong>تسجيل الغدا</strong><span>اختيار الضابط والصنف والكمية</span></button><button class="shortcut" data-action="go-meal" data-meal="dinner"><strong>تسجيل العشا</strong><span>اختيار الضابط والصنف والكمية</span></button><button class="shortcut" data-page="purchases"><strong>فاتورة مشتريات</strong><span>تسجيل ما تم شراؤه</span></button><button class="shortcut" data-page="cash"><strong>الصادر والوارد</strong><span>تسجيل ومراجعة حركة النقدية</span></button><button class="shortcut" data-page="reports"><strong>تقرير الاستهلاك</strong><span>متابعة الأسبوع والأصناف</span></button></div></section>
<section class="panel"><div class="panel-title"><h3>استهلاك آخر 7 أيام</h3><small>من ${esc(weekStart)} إلى ${esc(selectedDate)}</small></div><div class="grid four"><div class="stat"><label>عدد التسجيلات</label><strong>${usage.length}</strong></div><div class="stat"><label>إجمالي الكميات</label><strong>${qtyFmt(qty)}</strong></div><div class="stat"><label>الرصيد النقدي</label><strong>${money(cash.balance)}</strong></div><button type="button" class="stat negative debt-stat" data-action="open-debt-details"><label>الدين القائم</label><strong>− ${money(outstandingInvoiceDebt())}</strong><small>اضغط لعرض ديون الموردين</small></button></div><div class="actions" style="margin-top:12px"><button class="btn secondary" data-page="reports">فتح تقرير الاستهلاك</button><button class="btn" data-page="settings">إدارة الأصناف والوحدات</button></div></section>`}
function addDays(date,amount){const d=new Date((date||todayISO())+'T12:00:00');d.setDate(d.getDate()+amount);return d.toLocaleDateString('en-CA')}
function itemSearchMarkup(items,id,action,selectedId=''){
 const current=itemById(selectedId);
 return `<div class="field span2 item-search-control"><label>ابحث عن الصنف</label><input class="search-input item-search-input" id="${id}" type="search" autocomplete="off" value="${esc(current?.name||'')}" placeholder="اكتب اسم الصنف..." aria-label="ابحث عن الصنف"><div class="item-search-results" id="${id}-results" hidden>${items.map(x=>`<button type="button" class="item-search-option" data-action="${action}" data-id="${esc(x.id)}"><span>${esc(x.name)}</span><small>${money(x.price||0)} / ${esc(x.unit)}</small></button>`).join('')}</div></div>`;
}
function editShiftRoster(){
 const c=activeCommittee(),chosen=new Set(c.shiftOfficerIds||[]),available=c.officers.filter(o=>o.active!==false);
 showModal(`<h3>اختيار ضباط الشيفت</h3><p class="muted">حدد الأسماء الموجودة في الشيفت. بعد الحفظ هتظهر على الشمال، وتختار منها المشاركين في كل وجبة.</p><form id="shift-roster-save"><input class="search-input" id="shift-roster-search" placeholder="ابحث باسم الضابط..." autocomplete="off"><div class="shift-roster-options">${available.map(o=>`<label class="shift-roster-option"><input type="checkbox" name="shiftOfficerIds" value="${esc(o.id)}" ${chosen.has(o.id)?'checked':''}><span>${esc(o.name)}</span><small>${esc(o.rank||'')}</small></label>`).join('')}</div><div class="modal-actions"><button class="btn primary" type="submit">حفظ ضباط الشيفت</button><button class="btn" type="button" data-action="modal-close">إلغاء</button></div></form>`);
}
function lunchMealKey(e){return e.mealId||(e.mealName?'legacy:'+norm(e.mealName):'legacy:'+(e.batchId||e.id));}
function groupLunchMeals(entries){
 const groups=new Map();
 entries.forEach(e=>{
  const key=lunchMealKey(e);let g=groups.get(key);
  if(!g){g={id:key,name:e.mealName||'وجبة غداء',officers:new Set(),officerDetails:new Map(),officerIds:new Set(),components:new Map(),total:0};groups.set(key,g);}
  g.officers.add(e.officerName||officerName(e.officerId));g.officerDetails.set(e.officerId,e.officerName||officerName(e.officerId));g.officerIds.add(e.officerId);
  const lineKey=e.lineId||e.batchId||e.itemId||e.id;
  if(!g.components.has(lineKey)){
   const line={name:e.name,qty:n(e.totalQty)||n(e.qty),unit:e.unit,total:n(e.lineTotal)||n(e.qty)*n(e.unitPrice)};
   g.components.set(lineKey,line);g.total+=line.total;
  }
 });
 return [...groups.values()].map(g=>({...g,officers:[...g.officers].join('، '),officerList:[...g.officerDetails.values()],officerCount:g.officerIds.size,perOfficerTotal:ceilWhole(g.total/Math.max(1,g.officerIds.size)),components:[...g.components.values()].map(x=>({...x,perOfficer:x.total/Math.max(1,g.officerIds.size)}))}));
}
function groupBreakfastOrders(entries){
 const groups=new Map();
 entries.forEach(e=>{
  const key=e.orderId||e.batchId||e.id;let g=groups.get(key);
  if(!g){g={id:key,officers:new Set(),officerDetails:new Map(),officerIds:new Set(),lines:new Map(),total:0};groups.set(key,g);}
  g.officers.add(e.officerName||officerName(e.officerId));g.officerDetails.set(e.officerId,e.officerName||officerName(e.officerId));g.officerIds.add(e.officerId);
  const lineKey=e.batchId||e.itemId||e.id;
  if(!g.lines.has(lineKey)){
   const line={name:e.name,qty:n(e.totalQty)||n(e.qty),unit:e.unit,total:n(e.lineTotal)||n(e.qty)*n(e.unitPrice)};
   g.lines.set(lineKey,line);g.total+=line.total;
  }
 });
 return [...groups.values()].map(g=>({...g,officers:[...g.officers].join('، '),officerList:[...g.officerDetails.values()],officerCount:g.officerIds.size,perOfficerTotal:ceilWhole(g.total/Math.max(1,g.officerIds.size)),lines:[...g.lines.values()].map(x=>({...x,perOfficer:x.total/Math.max(1,g.officerIds.size)}))}));
}
async function saveMealCart(mealKey){
 const c=activeCommittee(),draft=mealKey==='dinner'?dinnerDraft:breakfastDraft,ids=[...selectedOfficers].filter(id=>(c.shiftOfficerIds||[]).includes(id));
 if(!ids.length||!draft.length){toast('اختار ضباط الوجبة وأضف صنفًا واحدًا على الأقل','error');return;}
 if(draft.some(x=>!(n(x.qty)>0))){toast('اكتب كمية صحيحة لكل صنف','error');return;}
 const d=getDay(selectedDate,true),orderId=uid(mealKey+'-order');
 draft.forEach(line=>{
  const batchId=uid(mealKey+'-line');
  ids.forEach(id=>d.meals[mealKey].entries.push({id:uid('entry'),orderId,batchId,officerId:id,officerName:officerName(id),itemId:line.itemId,name:line.name,qty:line.qty/ids.length,totalQty:line.qty,unit:line.unit,unitPrice:line.price,lineTotal:line.total,officerShare:line.total/ids.length,isTemporaryItem:!!line.isTemporaryItem}));
 });
 ensureClosingOfficers(c,ids);
 const ok=await save();if(!ok)return;if(mealKey==='dinner')dinnerDraft=[];else breakfastDraft=[];renderPage();toast('تم تسجيل فاتورة '+MEALS[mealKey],'success');
}

function captureMealOrderEditForm(){
 const f=$('#meal-order-edit');if(!f||!mealOrderEditDraft)return;
 const fd=new FormData(f),names=fd.getAll('lineName'),batchIds=fd.getAll('lineBatchId'),itemIds=fd.getAll('lineItemId'),units=fd.getAll('lineUnit'),qtys=fd.getAll('lineQty'),prices=fd.getAll('linePrice'),temporary=fd.getAll('lineTemporary');
 mealOrderEditDraft.lines=names.map((name,i)=>({batchId:String(batchIds[i]||uid('meal-line')),itemId:String(itemIds[i]||''),name:cleanText(name),unit:cleanText(units[i]),qty:n(qtys[i]),price:n(prices[i]),isTemporaryItem:temporary[i]==='1'}));
}
function mealOrderUnitOptions(selected,units){
 const all=[...new Set([...units,selected].filter(Boolean))];
 return all.map(u=>'<option value="'+esc(u)+'"'+(u===selected?' selected':'')+'>'+esc(u)+'</option>').join('');
}
function renderMealOrderEditModal(){
 const draft=mealOrderEditDraft;if(!draft)return;
 const units=activeCommittee().units;
 const rows=draft.lines.map((line,i)=>'<tr><td><input name="lineName" value="'+esc(line.name)+'" required><input type="hidden" name="lineBatchId" value="'+esc(line.batchId||'')+'"><input type="hidden" name="lineItemId" value="'+esc(line.itemId||'')+'"><input type="hidden" name="lineTemporary" value="'+(line.isTemporaryItem?'1':'0')+'"></td><td><input name="lineQty" type="number" min="0.001" step="0.001" value="'+esc(line.qty)+'" required></td><td><select name="lineUnit" required>'+mealOrderUnitOptions(line.unit,units)+'</select></td><td><input name="linePrice" type="number" min="0" step="0.01" value="'+esc(line.price)+'" required></td><td><button type="button" class="icon-action danger" data-action="meal-order-edit-remove-line" data-index="'+i+'" aria-label="حذف الصنف" title="حذف الصنف">×</button></td></tr>').join('');
 const total=draft.lines.reduce((sum,line)=>sum+n(line.qty)*n(line.price),0);
 showModal('<h3>تعديل فاتورة '+esc(MEALS[draft.mealKey])+'</h3><p class="muted">عدّل الصنف أو الكمية أو الوحدة أو سعر الوحدة. التعديل هيتطبق على نفس الضباط المسجلين في الفاتورة.</p><div class="stat meal-order-edit-total"><label>إجمالي الفاتورة بعد التعديل</label><strong>'+money(total)+'</strong></div><form id="meal-order-edit" data-meal="'+esc(draft.mealKey)+'" data-id="'+esc(draft.id)+'" data-date="'+esc(draft.date)+'" class="form-grid meal-order-edit-form"><div class="field span3"><div class="table-wrap"><table><thead><tr><th>الصنف</th><th>الكمية</th><th>الوحدة</th><th>سعر الوحدة</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div><button type="button" class="btn secondary" data-action="meal-order-edit-add-line" style="margin-top:9px">إضافة صنف للفاتورة</button></div><div class="field span3"><button class="btn primary" type="submit">حفظ تعديل الفاتورة</button><button class="btn" type="button" data-action="modal-close">إلغاء</button></div></form>');
}
function editMealOrder(mealKey,id){
 const day=getDay(selectedDate),entries=(day?.meals?.[mealKey]?.entries||[]).filter(e=>(e.orderId||e.batchId||e.id)===id);
 if(!entries.length){toast('لم يتم العثور على الفاتورة','error');return}
 const officers=[...new Map(entries.map(e=>[e.officerId,{id:e.officerId,name:e.officerName||officerName(e.officerId)}])).values()];
 const lines=[...new Map(entries.map(e=>{
  const key=e.batchId||e.id;
  return [key,{batchId:key,itemId:e.itemId||'',name:e.name,unit:e.unit||'',qty:n(e.totalQty)||n(e.qty)*officers.length,price:n(e.unitPrice),isTemporaryItem:e.isTemporaryItem===true}];
 })).values()];
 mealOrderEditDraft={mealKey,id,date:selectedDate,officers,lines};
 renderMealOrderEditModal();
}

function editLunchMeal(id){
 const day=getDay(selectedDate),entries=(day?.meals?.lunch?.entries||[]).filter(e=>lunchMealKey(e)===id);
 if(!entries.length){toast('لم يتم العثور على الوجبة','error');return}
 const officers=[...new Map(entries.map(e=>[e.officerId,{id:e.officerId,name:e.officerName||officerName(e.officerId)}])).values()];
 const lines=[...new Map(entries.map(e=>{const key=e.lineId||e.batchId||e.itemId||e.id;return [key,{itemId:e.itemId||'',name:e.name,qty:n(e.totalQty)||n(e.qty)*Math.max(1,officers.length),unit:e.unit||'',price:n(e.unitPrice),isTemporaryItem:e.isTemporaryItem===true||!e.itemId}]})).values()];
 const items=activeCommittee().items;
 const rows=lines.map((line,i)=>`<tr><td><select name="componentItemId" data-lunch-edit-index="${i}"><option value="" ${line.isTemporaryItem?'selected':''}>صنف مؤقت / إدخال يدوي</option>${items.map(x=>`<option value="${esc(x.id)}" ${x.id===line.itemId?'selected':''}>${esc(x.name)}${x.active===false?' (مؤرشف)':''}</option>`).join('')}</select><input name="componentName" value="${esc(line.name)}" placeholder="اسم الصنف" required></td><td><input name="componentUnit" value="${esc(line.unit)}" placeholder="الوحدة" required></td><td><input name="componentQty" type="number" min="0.001" step="0.001" value="${esc(line.qty)}" required></td><td><input name="componentPrice" type="number" min="0" step="0.01" value="${esc(line.price)}" required></td></tr>`).join('');
 showModal(`<h3>تعديل وجبة الغدا</h3><p class="muted">تعديل اسم الوجبة ومكوناتها وكمياتها. الأصناف المؤقتة ستظل محفوظة عند التعديل.</p><form id="lunch-meal-edit" data-id="${esc(id)}" data-date="${esc(selectedDate)}" class="form-grid"><div class="field span3"><label>اسم الوجبة</label><input name="mealName" value="${esc(entries[0].mealName||'')}" required></div><div class="field span3"><label>المكونات</label><div class="table-wrap"><table><thead><tr><th>الصنف</th><th>الوحدة</th><th>الكمية</th><th>سعر الوحدة</th></tr></thead><tbody>${rows}</tbody></table></div></div><div class="field span3"><button class="btn primary" type="submit">حفظ تعديل الوجبة</button><button class="btn" type="button" data-action="modal-close">إلغاء</button></div></form>`);
}

function renderMeals(){
 const c=activeCommittee(),d=getDay(selectedDate,true),entries=d.meals[activeMeal].entries,items=c.items.filter(x=>x.active!==false);
 const roster=(c.shiftOfficerIds||[]).filter(id=>c.officers.some(o=>o.id===id&&o.active!==false));
 const selected=[...selectedOfficers].filter(id=>roster.includes(id));
 const shift=`<section class="panel meal-people-panel"><div class="panel-title"><h3>ضباط الشيفت</h3><small>${roster.length} ضابط</small></div><p class="muted" style="font-size:10px;margin:0 0 8px">اختار المشاركين في ${MEALS[activeMeal]} من الأسماء التالية.</p><input class="search-input" id="shift-search" placeholder="ابحث عن ضابط"><div class="meal-people-list">${roster.map(id=>{const o=c.officers.find(x=>x.id===id);return `<button type="button" class="officer-chip ${selected.includes(id)?'selected':''}" data-action="toggle-shift-officer" data-id="${esc(id)}"><span>${selected.includes(id)?'✓':'○'}</span><span>${esc(o?.name||'')}</span><small class="rank">${esc(o?.rank||'')}</small></button>`;}).join('')||'<div class="empty compact-empty">لم يتم تحديد ضباط الشيفت بعد.</div>'}</div><div class="shift-roster-actions"><div class="actions"><button type="button" class="btn small" data-action="clear-shift">إلغاء اختيار الوجبة</button></div><button type="button" class="btn small shift-roster-manage" data-action="manage-shift-roster">تعديل قائمة ضباط الشيفت</button></div></section>`;
 const top=`<div class="page-head"><div><h2>تسجيل الوجبات</h2><p>حدد ضباط الشيفت مرة واحدة، ثم اختار المشاركين في كل وجبة بشكل مستقل.</p></div></div><div class="meal-tabs meal-tabs-simple">${Object.entries(MEALS).map(([k,v])=>`<button class="meal-tab ${activeMeal===k?'active':''}" data-action="meal-tab" data-meal="${k}">${v}</button>`).join('')}</div>`;
 if(activeMeal==='lunch'){
  const participantCount=selected.length,lunchDraftTotal=lunchDraft.reduce((a,x)=>a+x.total,0);
  const comps=lunchDraft.map((x,i)=>`<tr><td>${esc(x.name)}</td><td>${qtyFmt(x.qty)} ${esc(x.unit)}</td><td>${money(x.price)} / ${esc(x.unit)}</td><td>${money(x.total)}</td><td><button class="icon-action danger" data-action="lunch-remove-component" data-index="${i}" title="حذف" aria-label="حذف">×</button></td></tr>`).join('');
  const saved=groupLunchMeals(entries);
  const lunchItem=lunchSelectedItemId?itemById(lunchSelectedItemId):null;
  const lunchItemSearch=itemSearchMarkup(items,'lunch-item-search','select-lunch-item',lunchSelectedItemId).replace('field span2 item-search-control','field lunch-item-field item-search-control');
  const lunchComponentForm=manualItemModes.lunch?customItemFormMarkup('lunch',c):`<form id="lunch-component-add" class="form-grid lunch-component-form"><input type="hidden" name="itemId" value="${esc(lunchSelectedItemId)}">${lunchItemSearch}<div class="field meal-quantity-field"><label>الكمية</label><div class="quantity-input-row"><button type="button" class="quantity-step" data-action="quantity-adjust" data-target="lunch-component-qty" data-delta="-1" aria-label="تقليل الكمية">−</button><input name="qty" id="lunch-component-qty" type="number" min="0" step="0.001" value="0" placeholder="اختار الكمية بالأزرار" required><button type="button" class="quantity-step" data-action="quantity-adjust" data-target="lunch-component-qty" data-delta="1" aria-label="زيادة الكمية">+</button></div>${quantityShortcutsMarkup(c,lunchItem?.unit||c.units[0]||'قطعة','lunch-component-qty')}<small class="quantity-unit-label" id="lunch-qty-unit">${lunchItem?'الوحدة: '+esc(lunchItem.unit):'الوحدة هتظهر بعد اختيار الصنف'}</small></div><div class="field"><label>سعر الوحدة</label><div class="stat"><strong id="lunch-unit-price">${lunchItem?money(lunchItem.price)+' / '+esc(lunchItem.unit):'اختار الصنف'}</strong></div></div><div class="field"><label>إجمالي قيمة الكمية</label><div class="stat"><strong id="lunch-selected-total">—</strong></div></div><div class="field span3"><button class="btn secondary" type="submit" ${!lunchSelectedItemId?'disabled':''}>إضافة مكون</button></div></form>`;
  return `${top}<div class="shift-layout">${shift}<div><section class="panel lunch-workflow"><div class="panel-title"><h3>وجبة غدا جديدة</h3><small>اختار المشاركين من القائمة على الشمال</small></div><form id="lunch-name-save" class="form-grid"><div class="field span2"><label>اسم الوجبة</label><input name="mealName" value="${esc(lunchMealName)}" placeholder="مثال مكرونة بالبشاميل" required></div></form><section class="panel" style="background:#f8fafc"><div class="panel-title"><h4>مكونات الوجبة</h4>${customItemToggleMarkup('lunch')}</div>${lunchComponentForm}${comps?`<div class="table-wrap"><table><thead><tr><th>المكون</th><th>الكمية</th><th>سعر الوحدة</th><th>التكلفة الكلية</th><th></th></tr></thead><tbody>${comps}</tbody></table></div>`:'<div class="empty">أضف مكونات الوجبة وكمياتها.</div>'}<div class="actions" style="justify-content:space-between;margin-top:12px"><strong>إجمالي تكلفة المكونات: ${money(lunchDraftTotal)}<small class="muted" style="display:block;font-size:10px;margin-top:4px">نصيب الضابط: ${participantCount?money(ceilWhole(lunchDraftTotal/participantCount)):'—'}</small></strong><button class="btn primary" data-action="save-lunch-meal" type="button" ${!selected.length||!lunchDraft.length?'disabled':''}>تسجيل وجبة الغدا</button></div><p class="muted">الكميات المدخلة للمجموعة كلها، وتوزع قيمة الاستهلاك بالتساوي على المختارين. لا توجد مديونية أو خصم مخزون.</p></section></section>
 <section class="panel"><div class="panel-title"><h3>وجبات الغدا المسجلة اليوم</h3><small>${saved.length} وجبة</small></div>${saved.length?`<div class="table-wrap"><table><thead><tr><th>اسم الوجبة</th><th>الضباط</th><th>المكونات</th><th>التكلفة الكلية</th><th>تكلفة الفرد</th><th>إجراء</th></tr></thead><tbody>${saved.map(g=>`<tr><td><strong>${esc(g.name)}</strong></td><td><div class="officer-stacked-list">${g.officerList.map(name=>`<span>${esc(name)}</span>`).join('')}</div></td><td><div class="meal-component-list">${g.components.map(x=>`<div class="meal-component-line"><span>${esc(x.name)} · ${qtyFmt(x.qty)} ${esc(x.unit)}</span><strong>${money(x.total)}</strong></div>`).join('')}</div></td><td><strong>${money(g.total)}</strong></td><td><strong>${money(g.perOfficerTotal)}</strong></td><td><button class="icon-action" data-action="edit-lunch-meal" data-id="${esc(g.id)}" title="تعديل" aria-label="تعديل">✎</button> <button class="icon-action danger" data-action="delete-lunch-meal" data-id="${esc(g.id)}" title="حذف" aria-label="حذف">×</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">لا توجد وجبات غدا مسجلة اليوم.</div>'}</section></div></div>`;
 }
 if(activeMeal==='breakfast'||activeMeal==='dinner'){
  const mealKey=activeMeal,mealDraft=mealKey==='dinner'?dinnerDraft:breakfastDraft;
  const cartTotal=mealDraft.reduce((s,x)=>s+n(x.qty)*n(x.price),0);
  const cart=mealDraft.map((x,i)=>`<tr><td>${esc(x.name)}${x.isTemporaryItem?'<span class="temporary-item-pill">مؤقت</span>':''}</td><td><div class="meal-quantity-control"><div class="quantity-input-row"><button type="button" class="quantity-step" data-action="quantity-adjust" data-target="meal-qty-${mealKey}-${i}" data-delta="-1" aria-label="تقليل الكمية">−</button><input id="meal-qty-${mealKey}-${i}" class="meal-cart-qty" type="number" min="0" step="0.001" value="${esc(x.qty)}" data-index="${i}" data-meal="${mealKey}" aria-label="كمية ${esc(x.name)}"><button type="button" class="quantity-step" data-action="quantity-adjust" data-target="meal-qty-${mealKey}-${i}" data-delta="1" aria-label="زيادة الكمية">+</button></div>${quantityShortcutsMarkup(c,x.unit,'meal-qty-'+mealKey+'-'+i)}<small class="quantity-unit-label">${esc(x.unit)}</small></div></td><td>${money(x.price)} / ${esc(x.unit)}</td><td id="meal-cart-line-total-${mealKey}-${i}">${money(x.qty*x.price)}</td><td><button type="button" class="icon-action danger" data-action="remove-meal-cart-item" data-index="${i}" data-meal="${mealKey}" title="حذف" aria-label="حذف">×</button></td></tr>`).join('');
  const saved=groupBreakfastOrders(entries),label=MEALS[mealKey];
  return `${top}<div class="shift-layout">${shift}<div><section class="panel"><div class="panel-title"><h3>${label}</h3><small>${saved.length} فاتورة مسجلة</small></div><div class="line-add"><div class="quick-step-title">اختار صنفًا من القائمة أو افتح الإدخال اليدوي</div>${customItemToggleMarkup(mealKey)}${manualItemModes[mealKey]?customItemFormMarkup(mealKey,c):itemSearchMarkup(items,mealKey+'-item-search','meal-cart-add-item')}</div><div class="order-list-heading"><h4>أصناف فاتورة ${label} الحالية</h4><small>${mealDraft.length} صنف</small></div>${cart.length?`<div class="table-wrap"><table class="breakfast-cart"><thead><tr><th>الصنف</th><th>الكمية</th><th>سعر الوحدة</th><th>التكلفة الكلية</th><th></th></tr></thead><tbody>${cart}</tbody></table></div>`:'<div class="empty">اكتب اسم الصنف في البحث واختاره، وهيظهر هنا مباشرة.</div>'}<div class="lunch-totals"><div class="stat"><label>إجمالي فاتورة ${label}</label><strong id="meal-cart-total-${mealKey}">${money(cartTotal)}</strong><small class="muted" style="display:block;font-size:10px;margin-top:4px">نصيب الضابط: <strong id="meal-cart-total-share-${mealKey}">${selected.length?money(ceilWhole(cartTotal/selected.length)):'—'}</strong></small></div><button class="btn primary" style="width:100%;margin-top:10px" type="button" data-action="save-meal-cart" data-meal="${mealKey}" ${!cart.length||!selected.length?'disabled':''}>تسجيل ${label}</button></div><p class="muted" style="font-size:10px;margin-top:8px">حدد المشاركين من قائمة ضباط الشيفت على الشمال. الكمية لكل صنف إجمالي المجموعة.</p></section><section class="panel"><div class="panel-title"><h3>فواتير ${label} المسجلة اليوم</h3><small>${saved.length} فاتورة</small></div>${saved.length?`<div class="table-wrap"><table><thead><tr><th>الأصناف</th><th>الضباط</th><th>تفاصيل الفاتورة</th><th>الإجمالي</th><th>تكلفة الفرد</th><th>إجراء</th></tr></thead><tbody>${saved.map(g=>`<tr><td>${g.lines.length} أصناف</td><td><div class="officer-stacked-list">${g.officerList.map(name=>`<span>${esc(name)}</span>`).join('')}</div></td><td><div class="meal-component-list">${g.lines.map(x=>`<div class="meal-component-line"><span>${esc(x.name)} · ${qtyFmt(x.qty)} ${esc(x.unit)}</span><strong>${money(x.total)}</strong></div>`).join('')}</div></td><td><strong>${money(g.total)}</strong></td><td><strong>${money(g.perOfficerTotal)}</strong></td><td><button class="icon-action" data-action="edit-meal-order" data-meal="${mealKey}" data-id="${esc(g.id)}" title="تعديل" aria-label="تعديل">✎</button> <button class="icon-action danger" data-action="delete-meal-order" data-meal="${mealKey}" data-id="${esc(g.id)}" title="حذف" aria-label="حذف">×</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">لا توجد فواتير مسجلة اليوم.</div>'}</section></div></div>`;
 }
 const grouped=groupEntries(entries);
 const mealItem=mealSelectedItemId?itemById(mealSelectedItemId):null;
 return `${top}<div class="shift-layout">${shift}<div><section class="panel"><div class="panel-title"><h3>${MEALS[activeMeal]}</h3><small>${entries.length} تسجيل</small></div><form id="meal-entry-add" class="form-grid meal-entry-form"><input type="hidden" name="itemId" value="${esc(mealSelectedItemId)}">${itemSearchMarkup(items,'meal-item-search','select-meal-item',mealSelectedItemId)}<div class="field meal-quantity-field"><label>الكمية للمجموعة كلها</label><input name="qty" type="number" min="0.001" step="0.001" placeholder="مثال 0.5" required><small class="quantity-unit-label">${mealItem?"الوحدة: "+esc(mealItem.unit):"اختار الصنف لعرض وحدة القياس"}</small></div><div class="field span3"><div class="grid two"><div class="stat"><label>سعر الوحدة</label><strong id="selected-item-price">${mealItem?money(mealItem.price)+' / '+esc(mealItem.unit):'اختار الصنف'}</strong></div><div class="stat"><label>إجمالي قيمة الكمية</label><strong id="selected-item-total">—</strong></div></div><button class="btn primary" type="submit" ${!items.length?'disabled':''}>تسجيل ${MEALS[activeMeal]}</button><small class="muted">الكمية إجمالي المجموعة، والقيمة تتوزع بالتساوي على الضباط المختارين.</small></div></form></section><section class="panel"><div class="panel-title"><h3>التسجيلات المسجلة اليوم</h3><small>تجميع حسب الصنف والطلب</small></div>${entries.length?`<div class="table-wrap"><table><thead><tr><th>الصنف</th><th>الضباط</th><th>إجمالي الكمية</th><th>إجمالي القيمة</th><th>إجراء</th></tr></thead><tbody>${grouped.map(g=>`<tr><td>${esc(g.name)}</td><td>${esc(g.officers)}</td><td>${qtyFmt(g.totalQty||g.qty)} ${esc(g.unit)}</td><td>${money(g.lineTotal||0)}</td><td><button class="icon-action danger" data-action="delete-meal-batch" data-id="${esc(g.batchId)}" title="حذف" aria-label="حذف">×</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">لسه مفيش تسجيلات في الوجبة دي النهارده.</div>'}</section></div></div>`;
}
function groupEntries(entries){const m=new Map();entries.forEach(e=>{const k=e.batchId||e.id;let g=m.get(k);if(!g){g={batchId:k,name:e.name,mealName:e.mealName||'',unit:e.unit,qty:0,totalQty:n(e.totalQty)||n(e.qty),lineTotal:n(e.lineTotal),officers:[]};m.set(k,g)}g.qty+=n(e.qty);if(!g.officers.includes(e.officerName||officerName(e.officerId)))g.officers.push(e.officerName||officerName(e.officerId));});return [...m.values()].map(g=>({...g,officers:g.officers.join('، ')}));}
function renderPurchaseLineRows(){const lines=purchaseDraft.lines;if(!lines.length)return '<div class="empty">أضف البنود اللي اشتريتها في الفاتورة.</div>';return '<div class="purchase-draft-list">'+lines.map((x,i)=>'<article class="purchase-draft-card"><div class="purchase-draft-card-head"><div><small>البند '+(i+1)+'</small><strong>'+esc(x.name)+'</strong>'+(x.kind==='petty'?' <span class="pill open">نثريات</span>':'')+'</div><div class="purchase-draft-actions"><button class="icon-action" type="button" data-action="edit-purchase-draft-line" data-index="'+i+'" title="تعديل البند" aria-label="تعديل البند">✎</button><button class="icon-action danger" type="button" data-action="delete-purchase-line" data-index="'+i+'" title="حذف البند" aria-label="حذف البند">×</button></div></div><div class="purchase-draft-details"><div><small>الكمية</small><strong>'+qtyFmt(x.qty)+'</strong></div><div><small>الوحدة</small><strong>'+esc(x.unit)+'</strong></div><div><small>إجمالي البند</small><strong>'+money(x.total)+'</strong></div></div></article>').join('')+'</div>'}
function purchaseLineNameSuggestionsMarkup(c){
 const names=new Map();
 [...(c.purchases||[]).flatMap(p=>(p.lines||[]).map(line=>line.name)),...purchaseDraft.lines.map(line=>line.name)].forEach(value=>{
  const name=cleanText(value),key=norm(name);
  if(key&&!names.has(key))names.set(key,name);
 });
 return '<datalist id="purchase-line-name-options">'+[...names.values()].sort((a,b)=>a.localeCompare(b,'ar')).map(name=>'<option value="'+esc(name)+'"></option>').join('')+'</datalist>';
}
function renderPurchaseDraftLineEditModal(index){
 const line=purchaseDraft.lines[index];if(!line)return;
 purchaseDraftLineEditIndex=index;
 const units=[...new Set([...activeCommittee().units,line.unit].filter(Boolean))];
 const options=units.map(unit=>'<option value="'+esc(unit)+'"'+(unit===line.unit?' selected':'')+'>'+esc(unit)+'</option>').join('');
 showModal('<h3>تعديل بند الفاتورة الحالية</h3><p class="muted">عدّل بيانات البند قبل حفظ الفاتورة. التعديل هنا لا يؤثر على الفواتير المحفوظة.</p><form id="purchase-draft-line-edit" data-index="'+index+'" class="form-grid"><div class="field span3"><label>اسم الصنف أو البند</label><input name="name" maxlength="120" value="'+esc(line.name)+'" required></div><div class="field"><label>الكمية</label><input name="qty" type="number" min="0.001" step="0.001" value="'+esc(line.qty)+'" required></div><div class="field"><label>الوحدة</label><select name="unit" required>'+options+'</select></div><div class="field"><label>إجمالي سعر البند</label><input name="total" type="number" min="0" step="0.01" value="'+esc(line.total)+'" required></div><div class="field"><label>نوع البند</label><select name="kind"><option value="item"'+(line.kind==='petty'?'':' selected')+'>مشتريات</option><option value="petty"'+(line.kind==='petty'?' selected':'')+'>نثريات</option></select></div><div class="field span3"><button class="btn primary" type="submit">حفظ تعديل البند</button><button class="btn" type="button" data-action="modal-close">إلغاء</button></div></form>');
}

function renderPurchases(){const c=activeCommittee(),purchaseDefaultUnit=c.units.includes('مرة')?'مرة':(c.units[0]||'قطعة'),total=purchaseDraft.lines.reduce((s,x)=>s+n(x.total),0),allTotal=c.purchases.reduce((s,p)=>s+n(p.total),0),pettyTotal=c.purchases.reduce((s,p)=>s+(p.lines||[]).filter(l=>l.kind==='petty').reduce((a,l)=>a+n(l.total),0),0);return `<div class="page-head"><div><h2>المشتريات</h2><p>سجّل الفواتير والنثريات في نفس الفاتورة، من غير مخزون.</p></div></div><div class="grid two" style="margin-bottom:14px"><div class="stat"><label>إجمالي تكلفة الفواتير</label><strong>${money(allTotal+total)}</strong></div><button type="button" class="stat petty-total-stat" data-action="petty-total-details"><label>إجمالي النثريات</label><strong>${money(pettyTotal+purchaseDraft.lines.filter(x=>x.kind==='petty').reduce((a,x)=>a+n(x.total),0))}</strong><small>اضغط لعرض البنود</small></button></div>
<section class="panel"><div class="panel-title"><h3>إضافة بند للفاتورة</h3><small>تقدر تكتب أي صنف أو خامة</small></div><form id="purchase-line-add" class="form-grid purchase-line-form"><div class="field span2"><label>اسم الصنف أو البند</label><input name="name" list="purchase-line-name-options" placeholder="مثال بانيه أو جبنة رومي أو نقل" autocomplete="off" required>${purchaseLineNameSuggestionsMarkup(c)}</div><div class="field"><label>الوحدة</label><select id="purchase-line-unit" name="unit">${unitOptions(purchaseDefaultUnit)}</select></div><div class="field"><label>الكمية</label><input id="purchase-line-qty" name="qty" type="number" min="0.001" step="0.001" placeholder="اكتب الكمية" required><div id="purchase-qty-shortcuts">${quantityShortcutsMarkup(c,purchaseDefaultUnit,'purchase-line-qty','add')}</div></div><div class="field"><label>إجمالي سعر البند</label><div class="money-input-wrap"><input name="total" type="number" min="0" step="0.01" required><span class="money-input-currency" aria-hidden="true">ج.م</span></div></div><div class="field"><label>نوع البند</label><select name="kind"><option value="item">مشتريات</option><option value="petty">نثريات</option></select></div><div class="field"><button class="btn secondary" type="submit">إضافة للفاتورة</button></div></form>${renderPurchaseLineRows()}<div class="stat" style="margin-top:12px"><label>إجمالي الفاتورة الحالية</label><strong>${money(total)}</strong></div>
<form id="purchase-save" class="form-grid" style="margin-top:14px"><div class="field"><label>المورد</label><input name="supplier" placeholder="اسم المورد (اختياري)"></div><div class="field"><label>رقم الفاتورة</label><input name="invoiceNo" placeholder="رقم الفاتورة (اختياري)"></div><div class="field"><label>تاريخ الفاتورة</label><input name="date" type="date" value="${esc(selectedDate)}" required></div><div class="field"><label>المبلغ المدفوع فعليًا</label><input name="cashPaid" type="number" min="0" max="${total}" step="0.01" value="${total}" required></div><div class="field span3"><button class="btn primary" type="submit" ${!purchaseDraft.lines.length?'disabled':''}>حفظ الفاتورة وتسجيل المدفوع في الصادر</button></div></form></section>
<section class="panel"><div class="panel-title"><h3>سجل الفواتير</h3><small>${c.purchases.length} فاتورة</small></div>${c.purchases.length?`<div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>رقم الفاتورة</th><th>المورد</th><th>تفاصيل الأصناف</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th><th></th></tr></thead><tbody>${[...c.purchases].sort((a,b)=>b.date.localeCompare(a.date)).map(p=>{const paid=n(p.cashPaid)+(p.payments||[]).reduce((s,x)=>s+n(x.amount),0);const due=Math.max(0,n(p.total)-paid);return `<tr><td>${esc(p.date)}</td><td>${esc(p.invoiceNo||'—')}</td><td>${esc(p.supplier||'—')}</td><td>${invoiceDetailsMarkup(p)}</td><td>${money(p.total)}</td><td>${money(paid)}</td><td>${money(due)}</td><td><button class="icon-action" data-action="edit-purchase" data-id="${esc(p.id)}" title="تعديل الفاتورة" aria-label="تعديل الفاتورة">✎</button> ${due>0?`<button class="btn small" data-action="pay-invoice" data-id="${esc(p.id)}">تسجيل سداد</button>`:'<span class="pill approved">مسدد</span>'} ${paid>0?`<button type="button" class="btn small secondary" data-action="undo-invoice-payment" data-id="${esc(p.id)}">تراجع عن السداد</button>`:""} ${(p.photoDataList?.length||p.photoData)?`<button type="button" class="btn small secondary" data-action="view-invoice-photo" data-id="${esc(p.id)}">عرض الصور (${p.photoDataList?.length||1})</button>`:""} <button type="button" class="btn small" data-action="attach-invoice-photo" data-id="${esc(p.id)}">إضافة صور</button> <button class="icon-action danger" data-action="delete-purchase" data-id="${esc(p.id)}" title="حذف" aria-label="حذف">×</button></td></tr>`}).join('')}</tbody></table></div>`:'<div class="empty">لا توجد فواتير مسجلة.</div>'}</section>`}
function renderCash(){
 const c=activeCommittee(),t=cashTotals(),incoming=t.rows.filter(x=>x.type==='in').map(x=>({...x,officerId:cashMovementOfficerId(c,x)})),outgoing=t.rows.filter(x=>x.type==='out');
 const table=(rows)=>rows.length?'<div class="table-wrap"><table><thead><tr><th>التاريخ</th>'+(rows.some(x=>x.type==='in')?'<th>الضابط</th>':'')+'<th>البيان</th><th>المبلغ</th><th>إجراء</th></tr></thead><tbody>'+rows.map(x=>'<tr><td class="cash-date">('+esc(x.date)+')</td>'+(rows.some(r=>r.type==='in')?'<td>'+(x.type==='in'?esc(x.officerName||(x.officerId?officerName(x.officerId):'—')):'—')+'</td>':'')+'<td>'+esc(x.description)+'</td><td>'+money(x.amount)+'</td><td>'+(x.source==='manual'?'<button class="icon-action" data-action="edit-cash" data-id="'+esc(x.id)+'" title="تعديل" aria-label="تعديل">✎</button> <button class="icon-action danger" data-action="delete-cash" data-id="'+esc(x.id)+'" title="حذف" aria-label="حذف">×</button>':'<span class="muted">من الفاتورة</span>')+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty">لا توجد حركات في هذا الجانب.</div>';
 const totals=new Map(c.officers.map(o=>[o.id,{id:o.id,name:o.name,total:0,count:0}]));
 incoming.filter(x=>x.officerId).forEach(x=>{const row=totals.get(x.officerId);if(row){row.total+=n(x.amount);row.count++}});
 const attestationRows=[...totals.values()].sort((a,b)=>a.name.localeCompare(b.name,'ar'));
 const attestationTable=attestationRows.length?'<div class="table-wrap attestation-list-scroll"><table class="attestation-table"><thead><tr><th>اسم الضابط</th><th>عدد الدفعات</th><th>إجمالي ما دفعه</th><th>الحالة</th></tr></thead><tbody>'+attestationRows.map(x=>'<tr data-attestation-row="'+esc(norm(x.name))+'"><td>'+esc(x.name)+'</td><td>'+x.count+'</td><td><strong>'+money(x.total)+'</strong></td><td>'+(x.count?'<span class="pill approved">دفع</span>':'<span class="pill open">لم يدفع</span>')+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty">لا توجد أسماء ضباط مسجلة.</div>';
 return '<div class="page-head"><div><h2>الصادر والوارد</h2><p>كل حركة تدخل تحت عنوانها. فواتير المشتريات والمدفوع منها تظهر تلقائيًا في الصادر.</p></div></div>'+
 '<div class="grid four" style="margin-bottom:14px"><div class="stat positive"><label>إجمالي الوارد</label><strong>'+money(t.incoming)+'</strong></div><div class="stat negative"><label>إجمالي الصادر</label><strong>'+money(t.outgoing)+'</strong></div><button type="button" class="stat negative debt-stat" data-action="open-debt-details"><label>الدين القائم</label><strong>− '+money(outstandingInvoiceDebt())+'</strong><small>اضغط لعرض ديون الموردين</small></button><div class="stat cash-balance-highlight '+(t.balance<0?'negative':'positive')+'"><label>الرصيد الحالي</label><strong>'+money(t.balance)+'</strong></div></div>'+
 '<div class="grid two cash-split"><section class="panel cash-half"><div class="cash-half-title incoming-title"><h3>الوارد</h3><strong>'+money(t.incoming)+'</strong></div>'+table(incoming)+'</section><section class="panel cash-half"><div class="cash-half-title outgoing-title"><h3>الصادر</h3><strong>'+money(t.outgoing)+'</strong></div>'+table(outgoing)+'</section></div>'+
 '<section class="panel"><div class="panel-title"><h3>إضافة حركة جديدة</h3><small>تسجيل التحصيلات باسم الضابط لعرضها في تصديق الضباط فقط</small></div><form id="cash-movement-add" class="form-grid"><div class="field"><label>نوع الحركة</label><select name="type"><option value="in">وارد</option><option value="out">صادر</option></select></div><div class="field span2"><label>البيان</label><input name="description" list="cash-description-options" placeholder="مثال تصديق أو توريد أو مصروف نقل" required><datalist id="cash-description-options"><option value="تصديق"></option><option value="تحصيل نقدي"></option><option value="توريد"></option><option value="مصروف نقل"></option></datalist></div><div class="field"><label>اسم الضابط (للتصديق فقط)</label><input name="officerName" list="cash-officer-options" autocomplete="off" placeholder="اكتب اسم الضابط"><datalist id="cash-officer-options">'+c.officers.map(o=>'<option value="'+esc(o.name)+'"></option>').join('')+'</datalist><select name="officerId" aria-hidden="true" tabindex="-1" style="display:none"><option value="">بدون اسم</option>'+c.officers.map(o=>'<option value="'+esc(o.id)+'">'+esc(o.name)+'</option>').join('')+'</select></div><div class="field"><label>المبلغ</label><input name="amount" type="number" min="0.01" step="0.01" required></div><div class="field span3"><button class="btn primary" type="submit">تسجيل الحركة</button></div></form></section>'+
 '<section class="panel"><div class="panel-title"><h3>تصديق الضباط</h3><small>ابحث عن اسم الضابط واعرف موقف التصديق</small></div><div class="toolbar"><input class="search-input" id="attestation-search" type="search" placeholder="ابحث باسم الضابط" autocomplete="off"></div>'+attestationTable+'<details class="details"><summary>تفاصيل عمليات التحصيل</summary><div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>الضابط</th><th>البيان</th><th>المبلغ</th></tr></thead><tbody>'+incoming.filter(x=>x.officerId).map(x=>'<tr><td class="cash-date">'+esc(x.date)+'</td><td>'+esc(x.officerName||officerName(x.officerId))+'</td><td>'+esc(x.description)+'</td><td>'+money(x.amount)+'</td></tr>').join('')+'</tbody></table></div></details></section>';
}
function officerMealChargeGroups(rows,items){
 const batchMembers=new Map();
 rows.forEach(e=>{if(!e.batchId)return;let set=batchMembers.get(e.batchId);if(!set){set=new Set();batchMembers.set(e.batchId,set)}set.add(e.officerId)});
 const batchSizes=new Map([...batchMembers].map(([key,set])=>[key,set.size])),groups=new Map();
 rows.forEach(e=>{
  const mealGroup=e.meal==='lunch'?lunchMealKey(e):(e.orderId||e.batchId||e.id);
  const key=[e.date,e.meal,mealGroup,e.officerId].join('|');
  let group=groups.get(key);
  if(!group){group={date:e.date,meal:e.meal,mealGroup,officerId:e.officerId,exact:0};groups.set(key,group)}
  group.exact+=officerEntryAmount(e,batchSizes,items);
 });
 return [...groups.values()].map(group=>({...group,amount:ceilWhole(group.exact)}));
}
function officerMealSpend(rows,officers,items){
 const result=new Map(officers.map(o=>[o.id,{officer:o.name,breakfastDinner:0,lunch:0,total:0}]));
 officerMealChargeGroups(rows,items).forEach(group=>{
  const row=result.get(group.officerId);if(!row)return;
  if(group.meal==='lunch')row.lunch+=group.amount;
  else if(group.meal==='breakfast'||group.meal==='dinner')row.breakfastDinner+=group.amount;
  row.total=row.breakfastDinner+row.lunch;
 });
 return [...result.values()];
}

function renderReports(){
 const from=reportFilter.active?reportFilter.from:addDays(selectedDate,-6),to=reportFilter.active?reportFilter.to:selectedDate,rows=allEntries(from,to),items=new Map();
 rows.forEach(x=>{const key=norm(x.name)+'|'+norm(x.unit),v=items.get(key)||{name:x.name,unit:x.unit,qty:0};v.qty+=n(x.qty);items.set(key,v)});
 const itemRows=[...items.values()].sort((x,y)=>x.name.localeCompare(y.name,'ar'));
 const table=itemRows.length?`<div class="table-wrap"><table><thead><tr><th>الصنف</th><th>الكمية</th><th>الوحدة</th></tr></thead><tbody>${itemRows.map(x=>`<tr><td>${esc(x.name)}</td><td><strong>${qtyFmt(x.qty)}</strong></td><td>${esc(x.unit)}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">لا توجد تسجيلات في الفترة.</div>';
 return `<div class="page-head"><div><h2>تقرير الاستهلاك</h2><p>إجمالي كميات الأصناف المسجلة في الوجبات خلال الفترة.</p></div></div><section class="panel"><form id="report-filter" class="form-grid"><div class="field"><label>من تاريخ</label><input type="date" name="from" value="${esc(from)}"></div><div class="field"><label>إلى تاريخ</label><input type="date" name="to" value="${esc(to)}"></div><div class="field"><label>فترة سريعة</label><select name="preset"><option value="custom">الفترة المحددة</option><option value="week">آخر 7 أيام</option><option value="all">كل الفترة</option></select></div><div class="field span3"><button class="btn primary" type="submit">عرض التقرير</button></div></form></section><div class="panel report-period"><strong>الفترة (${esc(from||'كل الفترة')} — ${esc(to||'كل الفترة')})</strong></div><section class="panel"><div class="panel-title"><h3>إجمالي كل صنف</h3><small>كمية كل صنف خلال الفترة المحددة</small></div>${table}</section>`;
}
function officerEntryAmount(e,batchSizes,items){
 if(e.officerShare!==undefined&&e.officerShare!==null&&e.officerShare!==''&&Number.isFinite(Number(e.officerShare)))return n(e.officerShare);
 if(e.batchId&&e.lineTotal!==undefined&&e.lineTotal!==null&&e.lineTotal!==''&&Number.isFinite(Number(e.lineTotal)))return n(e.lineTotal)/Math.max(1,batchSizes.get(e.batchId)||1);
 if(e.unitPrice!==undefined&&e.unitPrice!==null&&e.unitPrice!==''&&Number.isFinite(Number(e.unitPrice)))return n(e.qty)*n(e.unitPrice);
 const item=items.find(x=>x.id===e.itemId);return n(e.qty)*n(item?.price??item?.referencePrice??0);
}

function committeeClosingRows(c,from,to){
 const all=allEntries(from,to),spent=new Map();
 officerMealChargeGroups(all,c.items).forEach(group=>{
  const row=spent.get(group.officerId)||{breakfastDinner:0,lunch:0};
  if(group.meal==='lunch')row.lunch+=group.amount;else row.breakfastDinner+=group.amount;
  spent.set(group.officerId,row);
 });
 const incoming=c.cashMovements.filter(x=>x.type==='in'&&(!from||x.date>=from)&&(!to||x.date<=to)).map(x=>({...x,officerId:cashMovementOfficerId(c,x)})).filter(x=>x.officerId),credits=new Map();
 incoming.forEach(x=>credits.set(x.officerId,(credits.get(x.officerId)||0)+n(x.amount)));
 const automaticIds=new Set(incoming.map(x=>x.officerId)),ids=new Set([...(c.closingOfficerIds||[]),...automaticIds]);
 const rows=[...ids].map(id=>{
  const officer=c.officers.find(o=>o.id===id);if(!officer)return null;
  const meal=spent.get(id)||{breakfastDinner:0,lunch:0},consumption=meal.breakfastDinner+meal.lunch,endorsement=credits.get(id)||0;
  return {id,name:officer.name,rank:officer.rank||'',breakfastDinner:meal.breakfastDinner,lunch:meal.lunch,consumption,endorsement,due:Math.max(0,consumption-endorsement),credit:Math.max(0,endorsement-consumption),automatic:automaticIds.has(id),manual:(c.closingOfficerIds||[]).includes(id)};
 }).filter(Boolean).sort((x,y)=>x.name.localeCompare(y.name,'ar'));
 return {rows,totalBreakfastDinner:rows.reduce((s,x)=>s+x.breakfastDinner,0),totalLunch:rows.reduce((s,x)=>s+x.lunch,0),totalConsumption:rows.reduce((s,x)=>s+x.consumption,0),totalEndorsement:rows.reduce((s,x)=>s+x.endorsement,0),totalDue:rows.reduce((s,x)=>s+x.due,0),totalCredit:rows.reduce((s,x)=>s+x.credit,0)};
}

function committeeClosingDateRange(c){
 const storedDates=[...Object.keys(c.days||{}),...(c.cashMovements||[]).map(x=>x.date),...(c.purchases||[]).map(x=>x.date)].filter(validDate).sort();
 const defaultFrom=validDate(c.startDate)?c.startDate:(storedDates[0]||todayISO().slice(0,7)+'-01');
 const defaultTo=validDate(c.endDate)?c.endDate:todayISO();
 return {from:closingPeriod.from||defaultFrom,to:closingPeriod.to||defaultTo};
}
function renderClosingCommittee(c){
 const {from,to}=committeeClosingDateRange(c);
 if(closingOfficerDetailId)return renderClosingOfficerDetails(c,closingOfficerDetailId);
 const summary=committeeClosingRows(c,from,to),shown=new Set(summary.rows.map(x=>x.id)),available=c.officers.filter(o=>!shown.has(o.id));
 const table=summary.rows.length?`<div class="table-wrap"><table class="closing-table"><thead><tr><th>الضابط</th><th>الفطار والعشاء</th><th>تكلفة الغداء للفرد</th><th>التصديق</th><th>له</th><th>عليه</th></tr></thead><tbody>${summary.rows.map(x=>`<tr><td><div class="closing-officer-name-row">${x.manual?`<button type="button" class="icon-action danger closing-remove-inline" data-action="closing-remove-manual" data-id="${esc(x.id)}" title="إزالة الإضافة اليدوية" aria-label="إزالة الإضافة اليدوية">×</button>`:''}<button type="button" class="closing-officer-link" data-action="closing-open-officer" data-id="${esc(x.id)}">${esc(x.name)}</button></div>${x.rank?'<small class="muted">'+esc(x.rank)+'</small>':''}</td><td>${money(x.breakfastDinner)}</td><td>${money(x.lunch)}</td><td>${money(x.endorsement)}</td><td class="positive-text">${money(x.credit)}</td><td class="negative-text">${money(x.due)}</td></tr>`).join('')}</tbody><tfoot><tr><th>الإجمالي</th><th>${money(summary.totalBreakfastDinner)}</th><th>${money(summary.totalLunch)}</th><th>${money(summary.totalEndorsement)}</th><th>${money(summary.totalCredit)}</th><th>${money(summary.totalDue)}</th></tr></tfoot></table></div>`:'<div class="empty">لا توجد أسماء في تقفيل اللجنة خلال الفترة. أضف ضابطًا أو سجّل له تصديقًا في الوارد.</div>';
 return `<div class="page-head"><div><h2>تقفيل اللجنة</h2><p>الضباط المضافون يدويًا أو المرتبطون بتصديق وارد يظهرون هنا تلقائيًا.</p></div></div><section class="panel"><form id="closing-period-filter" class="form-grid"><div class="field"><label>من تاريخ</label><input type="date" name="from" value="${esc(from)}" required></div><div class="field"><label>إلى تاريخ</label><input type="date" name="to" value="${esc(to)}" required></div><div class="field span3"><button class="btn primary" type="submit">عرض الفترة</button></div></form><div class="muted closing-period-note">التصديق يُجمع من الوارد المرتبط باسم الضابط. والاستهلاك يُحسب من وجباته خلال نفس الفترة.</div></section><section class="panel"><div class="panel-title"><h3>إضافة ضابط للتقفيل</h3><small>اختار الاسم من قاعدة بيانات الضباط</small></div><form id="closing-add-officer" class="inline-form"><div class="field"><label>الضابط</label><select name="officerId" required><option value="">اختار الضابط</option>${available.map(o=>`<option value="${esc(o.id)}">${esc(o.name)}${o.rank?' — '+esc(o.rank):''}${o.active===false?' (مؤرشف)':''}</option>`).join('')}</select></div><button class="btn secondary" type="submit" ${!available.length?'disabled':''}>إضافة للتقفيل</button></form></section><section class="panel"><div class="panel-title closing-accounts-title"><div><h3>حسابات الضباط</h3><small>${summary.rows.length} ضابط في الفترة</small></div><input id="closing-officer-search" class="search-input closing-officer-search" type="search" placeholder="ابحث باسم الضابط..." autocomplete="off" aria-label="البحث في أسماء حسابات الضباط"></div>${table}<p id="closing-officer-search-empty" class="muted closing-search-empty" hidden>لا توجد أسماء مطابقة لبحثك.</p><p class="muted closing-table-hint">اضغط على اسم الضابط لفتح كشف حسابه اليومي. «له» هو المتبقي من التصديق، و«عليه» هو ما زاد من استهلاكه عن التصديق.</p></section><div class="grid four closing-totals"><div class="stat"><label>إجمالي الاستهلاك</label><strong>${money(summary.totalConsumption)}</strong></div><div class="stat"><label>إجمالي التصديقات</label><strong>${money(summary.totalEndorsement)}</strong></div><div class="stat positive"><label>إجمالي له</label><strong>${money(summary.totalCredit)}</strong></div><div class="stat negative"><label>إجمالي عليه</label><strong>${money(summary.totalDue)}</strong></div></div>`;
}
function renderClosingOfficerDetails(c,id){
 const officer=c.officers.find(o=>o.id===id);if(!officer)return '<section class="panel"><div class="empty">الضابط غير موجود في قاعدة البيانات.</div><button class="btn" data-action="closing-back">العودة لتقفيل اللجنة</button></section>';
 const {from,to}=committeeClosingDateRange(c),all=allEntries(from,to),entries=all.filter(e=>e.officerId===id),charges=officerMealChargeGroups(all,c.items).filter(x=>x.officerId===id),days=new Map(),mealTotals={breakfast:0,lunch:0,dinner:0};
 charges.forEach(group=>{
  const day=days.get(group.date)||{breakfast:0,lunch:0,dinner:0,total:0};
  if(day[group.meal]!==undefined){day[group.meal]+=group.amount;mealTotals[group.meal]+=group.amount}
  day.total+=group.amount;days.set(group.date,day);
 });
 const deposits=c.cashMovements.filter(x=>x.type==='in'&&(!from||x.date>=from)&&(!to||x.date<=to)).map(x=>({...x,officerId:cashMovementOfficerId(c,x)})).filter(x=>x.officerId===id),endorsement=deposits.reduce((s,x)=>s+n(x.amount),0),consumption=mealTotals.breakfast+mealTotals.lunch+mealTotals.dinner,due=Math.max(0,consumption-endorsement),credit=Math.max(0,endorsement-consumption);
 const dayRows=days.size?`<div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>الفطار</th><th>الغداء</th><th>العشاء</th><th>إجمالي اليوم</th></tr></thead><tbody>${[...days.entries()].sort((x,y)=>x[0].localeCompare(y[0])).map(([date,x])=>`<tr><td class="cash-date">${esc(date)}</td><td>${money(x.breakfast)}</td><td>${money(x.lunch)}</td><td>${money(x.dinner)}</td><td><strong>${money(x.total)}</strong></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">لا توجد وجبات مسجلة للضابط في الفترة.</div>';
 const mealRows=entries.length?`<div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>الوجبة</th><th>الصنف</th><th>الكمية</th></tr></thead><tbody>${entries.map(e=>`<tr><td class="cash-date">${esc(e.date)}</td><td>${esc(e.mealName||e.mealLabel)}</td><td>${esc(e.name)}</td><td>${qtyFmt(e.qty)} ${esc(e.unit)}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">لا توجد تفاصيل وجبات.</div>';
 const depositRows=deposits.length?`<div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>البيان</th><th>المبلغ</th></tr></thead><tbody>${deposits.map(x=>`<tr><td class="cash-date">${esc(x.date)}</td><td>${esc(x.description)}</td><td>${money(x.amount)}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">لا توجد تصديقات واردة للضابط في الفترة.</div>';
 return `<div class="page-head"><div><h2>كشف حساب ${esc(officer.name)}</h2><p>الفطار والغداء والعشاء والتصديقات خلال الفترة.</p></div><button class="btn" data-action="closing-back">العودة لتقفيل اللجنة</button></div><section class="panel"><form id="closing-period-filter" class="form-grid"><div class="field"><label>من تاريخ</label><input type="date" name="from" value="${esc(from)}" required></div><div class="field"><label>إلى تاريخ</label><input type="date" name="to" value="${esc(to)}" required></div><div class="field span3"><button class="btn primary" type="submit">عرض حساب الفترة</button></div></form></section><div class="panel report-period"><strong>كشف ${esc(officer.name)} من ${esc(from)} إلى ${esc(to)}</strong></div><div class="grid four statement-summary"><div class="stat"><label>الفطار</label><strong>${money(mealTotals.breakfast)}</strong></div><div class="stat"><label>الغداء</label><strong>${money(mealTotals.lunch)}</strong></div><div class="stat"><label>العشاء</label><strong>${money(mealTotals.dinner)}</strong></div><div class="stat"><label>إجمالي الاستهلاك</label><strong>${money(consumption)}</strong></div></div><div class="grid three closing-balance-cards"><div class="stat"><label>التصديق</label><strong>${money(endorsement)}</strong></div><div class="stat positive"><label>له</label><strong>${money(credit)}</strong></div><div class="stat negative"><label>عليه</label><strong>${money(due)}</strong></div></div><section class="panel"><div class="panel-title"><h3>ملخص يومي</h3><small>قيمة كل وجبة وإجمالي اليوم</small></div>${dayRows}</section><section class="panel"><div class="panel-title"><h3>تفاصيل الوجبات</h3><small>الأصناف والكميات</small></div>${mealRows}</section><section class="panel"><div class="panel-title"><h3>التصديقات المسجلة في الوارد</h3><small>إجمالي ${money(endorsement)}</small></div>${depositRows}</section>`;
}

function renderOutstandingDebt(c){
 const rows=c.purchases.map(p=>{const paid=n(p.cashPaid)+(p.payments||[]).reduce((s,x)=>s+n(x.amount),0);return {...p,paid,due:Math.max(0,n(p.total)-paid)}}).filter(p=>p.due>0.009).sort((x,y)=>String(x.date).localeCompare(String(y.date))),dueTotal=rows.reduce((s,x)=>s+x.due,0);
 const table=rows.length?`<div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>المورد</th><th>رقم الفاتورة</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th><th>التفاصيل</th></tr></thead><tbody>${rows.map(p=>`<tr><td class="cash-date">${esc(p.date)}</td><td>${esc(p.supplier||'—')}</td><td>${esc(p.invoiceNo||'—')}</td><td>${money(p.total)}</td><td>${money(p.paid)}</td><td class="negative-text"><strong>${money(p.due)}</strong></td><td><details class="details"><summary>البنود</summary>${(p.lines||[]).map(l=>'<div class="meal-component-line"><span>'+esc(l.name)+' · '+qtyFmt(l.qty)+' '+esc(l.unit)+'</span><strong>'+money(l.total)+'</strong></div>').join('')}${(p.payments||[]).length?'<hr><small>دفعات لاحقة</small>'+(p.payments||[]).map(x=>'<div class="meal-component-line"><span>'+esc(x.date)+'</span><strong>'+money(x.amount)+'</strong></div>').join(''):''}</details></td></tr>`).join('')}</tbody><tfoot><tr><th colspan="5">إجمالي الدين القائم</th><th>${money(dueTotal)}</th><th></th></tr></tfoot></table></div>`:'<div class="empty">لا توجد فواتير عليها مبالغ مستحقة.</div>';
 return `<div class="page-head"><div><h2>الدين القائم</h2><p>فواتير الموردين التي لم يتم سدادها بالكامل.</p></div><button class="btn" data-page="cash">العودة للصادر والوارد</button></div><div class="grid two"><div class="stat negative"><label>إجمالي الدين القائم</label><strong>${money(dueTotal)}</strong></div><div class="stat"><label>عدد الفواتير المستحقة</label><strong>${rows.length}</strong></div></div><section class="panel"><div class="panel-title"><h3>ديون الموردين</h3><small>الفاتورة والمدفوع والمتبقي</small></div>${table}</section>`;
}
function committeePositionOfficerBalances(c){
 const mealOfficerIds=allEntries('','').map(e=>e.officerId).filter(Boolean);
 const ids=[...new Set([...(c.closingOfficerIds||[]),...mealOfficerIds])];
 return committeeClosingRows({...c,closingOfficerIds:ids},'','');
}
function renderCommitteePosition(c){
 const balances=committeePositionOfficerBalances(c);
 const supplierRows=c.purchases.map(p=>{
  const paid=n(p.cashPaid)+(p.payments||[]).reduce((s,x)=>s+n(x.amount),0);
  return {...p,paid,due:Math.max(0,n(p.total)-paid)};
 }).filter(p=>p.due>0.009);
 const supplierDebt=supplierRows.reduce((s,p)=>s+p.due,0);
 const hasStock=c.positionStock!==null&&c.positionStock!==undefined&&Number.isFinite(Number(c.positionStock));
 const cash=cashTotals().balance,stock=hasStock?n(c.positionStock):0;
 const pettyTotal=c.purchases.reduce((sum,p)=>sum+(p.lines||[]).filter(line=>line.kind==='petty').reduce((subtotal,line)=>subtotal+n(line.total),0),0);
 const officerReceivableTotal=balances.totalDue+pettyTotal;
 const totalLiabilities=balances.totalCredit+supplierDebt;
 const netPosition=hasStock?cash+stock+officerReceivableTotal-totalLiabilities:null;
 const payableOfficers=balances.rows.filter(x=>x.credit>0.009);
 const receivableOfficers=balances.rows.filter(x=>x.due>0.009);
 const officerPayables=payableOfficers.length?'<div class="table-wrap"><table><thead><tr><th>الضابط</th><th>المبلغ المستحق له</th></tr></thead><tbody>'+payableOfficers.map(x=>'<tr><td>'+esc(x.name)+'</td><td class="negative-text">'+money(x.credit)+'</td></tr>').join('')+'</tbody><tfoot><tr><th>الإجمالي</th><th>'+money(balances.totalCredit)+'</th></tr></tfoot></table></div>':'<div class="empty">لا توجد أرصدة مستحقة للضباط حاليًا.</div>';
 const officerReceivables=(receivableOfficers.length||pettyTotal>0.009)?'<div class="table-wrap position-officer-receivables-scroll"><table><thead><tr><th>الضابط</th><th>المبلغ المستحق للجنة</th></tr></thead><tbody>'+(receivableOfficers.length?receivableOfficers.map(x=>'<tr><td>'+esc(x.name)+'</td><td class="positive-text">'+money(x.due)+'</td></tr>').join(''):'<tr><td colspan="2">لا توجد مستحقات فردية مسجلة على الضباط.</td></tr>')+'</tbody><tfoot><tr><th>مستحقات الضباط المسجلة</th><th>'+money(balances.totalDue)+'</th></tr><tr><th>النثريات (توزيع خارجي)</th><th>'+money(pettyTotal)+'</th></tr><tr><th>إجمالي المستحقات</th><th>'+money(officerReceivableTotal)+'</th></tr></tfoot></table></div>':'<div class="empty">لا توجد مبالغ مستحقة على الضباط.</div>';
 const supplierDetails=supplierRows.length?'<div class="table-wrap"><table><thead><tr><th>المورد</th><th>الفاتورة</th><th>المتبقي</th></tr></thead><tbody>'+supplierRows.map(p=>'<tr><td>'+esc(p.supplier||'غير محدد')+'</td><td>'+esc(p.invoiceNo||'—')+'</td><td class="negative-text">'+money(p.due)+'</td></tr>').join('')+'</tbody><tfoot><tr><th colspan="2">الإجمالي</th><th>'+money(supplierDebt)+'</th></tr></tfoot></table></div>':'<div class="empty">لا توجد مبالغ مستحقة للموردين.</div>';
 const liabilityStatus=totalLiabilities>0.009?'<div class="stat negative"><label>إجمالي ما على اللجنة للغير</label><strong>'+money(totalLiabilities)+'</strong><small>مستحقات الضباط والموردين</small></div>':'<div class="stat positive"><label>مستحقات اللجنة للغير</label><strong>صفر جنيه</strong><small>لا توجد أرصدة مستحقة للضباط أو الموردين</small></div>';
 const result=netPosition===null?'<div class="position-result"><strong>أدخل قيمة الجرد لحساب صافي موقف اللجنة.</strong></div>':'<div class="position-result '+(netPosition<0?'negative':'positive')+'"><label>صافي موقف اللجنة</label><strong>'+money(netPosition)+'</strong><small>الخزنة من الصادر والوارد + الجرد + مستحقات اللجنة عند الضباط شامل النثريات − مستحقات الضباط − ديون الموردين</small></div>';
 return '<div class="position-page-scroll" tabindex="0">'+
 '<div class="page-head"><div><h2>موقف اللجنة</h2><p>ملخص الموجودات والمبالغ المستحقة على اللجنة في الوقت الحالي.</p></div></div>'+
 '<section class="panel"><div class="panel-title"><h3>البيانات الفعلية</h3><small>الخزنة تُحسب تلقائيًا من الصادر والوارد</small></div><form id="position-save" class="form-grid"><div class="field"><label>إجمالي قيمة الجرد المتبقي</label><input name="positionStock" type="number" min="0" step="0.01" value="'+(hasStock?esc(stock):'')+'" placeholder="اكتب إجمالي الجرد" required></div><div class="field span2"><div class="muted" style="font-size:11px;line-height:1.8;padding:8px 0">الخزنة الفعلية لا تحتاج إدخالًا يدويًا. يتم حسابها من كل حركات الوارد والصادر وفواتير المشتريات.</div></div><div class="field span3"><button class="btn primary" type="submit">حفظ قيمة الجرد</button></div></form><div class="muted" style="font-size:11px">آخر تحديث للجرد: '+(c.positionUpdatedAt?esc(formatDate(c.positionUpdatedAt)):'لم يتم تسجيله بعد')+'</div></section>'+
 '<div class="grid four position-cards"><div class="stat"><label>الخزنة الفعلية</label><strong>'+money(cash)+'</strong></div><div class="stat"><label>قيمة الجرد</label><strong>'+(hasStock?money(stock):'غير مسجل')+'</strong></div><div class="stat positive position-officer-receivables-stat"><label>فلوس اللجنة عند الضباط</label><strong>'+money(officerReceivableTotal)+'</strong><div class="position-officer-receivables-breakdown"><div><small>فلوس الضباط</small><b>'+money(balances.totalDue)+'</b></div><span class="position-officer-receivables-divider" aria-hidden="true"></span><div><small>النثريات</small><b>'+money(pettyTotal)+'</b></div></div></div><div class="stat negative"><label>فلوس الضباط عند اللجنة</label><strong>'+money(balances.totalCredit)+'</strong></div></div>'+
 '<div class="grid two position-liability-grid">'+liabilityStatus+'<div class="stat"><label>ديون الموردين</label><strong>'+money(supplierDebt)+'</strong></div></div>'+
 result+
 '<section class="panel"><div class="panel-title"><h3>الضباط اللي ليهم فلوس عند اللجنة</h3><small>'+payableOfficers.length+' ضابط</small></div>'+officerPayables+'</section>'+
 '<section class="panel"><div class="panel-title"><h3>الضباط اللي عليهم فلوس للجنة</h3><small>'+receivableOfficers.length+' ضابط</small></div>'+officerReceivables+'</section>'+
 '<section class="panel"><div class="panel-title"><h3>الموردون اللي ليهم فلوس عند اللجنة</h3><small>'+supplierRows.length+' فاتورة</small></div>'+supplierDetails+'</section>'+
 '</div>';
}
function startNewCommitteeModal(){
 const nextNumber=db.committees.length+1;
 showModal(`<h3>بدء لجنة جديدة</h3><p class="muted">سيتم حفظ اللجنة الحالية بكل وجباتها وفواتيرها وتصديقاتها في الأرشيف. اللجنة الجديدة ستبدأ بحسابات فارغة، مع الاحتفاظ بأسماء الضباط والأصناف والوحدات وأسعارها.</p><form id="committee-new" class="form-grid"><div class="field span2"><label>اسم اللجنة الجديدة</label><input name="name" value="اللجنة ${nextNumber}" required></div><div class="field"><label>بداية اللجنة الجديدة</label><input name="startDate" type="date" value="${todayISO()}" required></div><div class="field"><label>نهاية فترة اللجنة الجديدة (اختياري)</label><input name="endDate" type="date"></div><div class="field"><label>تاريخ إغلاق اللجنة الحالية</label><input name="closeDate" type="date" value="${selectedDate}"></div><div class="field span3"><small class="muted">تغيير الشهر وحده لا يغلق اللجنة ولا يغيّر بياناتها. إغلاق اللجنة يتم عند بدء لجنة جديدة يدويًا.</small></div><div class="field span3"><button class="btn primary" type="submit">حفظ اللجنة وبدء الجديدة</button><button class="btn" type="button" data-action="modal-close">إلغاء</button></div></form>`);
}
function renderSettings(){const c=activeCommittee();return `<div class="page-head"><div><h2>الإعدادات</h2><p>إدارة قائمة الضباط والأصناف والوحدات والنسخ الاحتياطي.</p></div></div>${renderSyncSettingsPanel(c)}<section class="panel"><div class="panel-title"><h3>اللجان المحفوظة</h3><small>${db.committees.length} لجنة</small></div><p class="muted" style="font-size:11px">عند بدء لجنة جديدة تُحفظ اللجنة الحالية كاملة. تقدر تختار أي لجنة قديمة من القائمة اللي فوق لمراجعة حساباتها، أو تحذفها نهائيًا من هنا.</p><div class="actions"><button class="btn primary" data-action="start-new-committee">بدء لجنة جديدة</button><button class="icon-action danger" data-action="delete-current-committee" ${db.committees.length<=1?'disabled':''} title="حذف اللجنة المختارة نهائيًا" aria-label="حذف اللجنة المختارة نهائيًا">×</button></div></section><section class="panel"><div class="panel-title"><h3>بيانات اللجنة</h3></div><form id="committee-info" class="form-grid"><div class="field span2"><label>اسم اللجنة</label><input name="name" value="${esc(c.name)}" required></div><div class="field"><label>بداية الفترة</label><input name="startDate" type="date" value="${esc(c.startDate||'')}"></div><div class="field"><label>نهاية الفترة</label><input name="endDate" type="date" value="${esc(c.endDate||'')}"></div><div class="field span3"><small class="muted">فترة اللجنة هي من تاريخ البداية إلى تاريخ النهاية المسجلين. دخول شهر جديد لا يغلق اللجنة ولا يصفر أو يغيّر أي بيانات تلقائيًا.</small></div><div class="field span3"><button class="btn primary" type="submit">حفظ</button></div></form></section>
<div class="grid two"><section class="panel"><div class="panel-title"><h3>الأصناف الموحدة</h3><small>${c.items.filter(x=>x.active!==false).length} نشط · ${c.items.filter(x=>x.active===false).length} مؤرشف</small></div><div class="toolbar"><input class="search-input" id="items-search" placeholder="ابحث عن صنف لتعديله"></div><form id="item-add" class="form-grid"><div class="field span2"><label>اسم الصنف</label><input name="name" placeholder="مثال بانيه خام أو سندوتش رومي" required></div><div class="field"><label>وحدة الصنف</label><select name="unit">${unitOptions(c.units[0])}</select></div><div class="field"><label>سعر الوحدة</label><input name="price" type="number" min="0" step="0.01" placeholder="السعر الذي يحسب به الاستهلاك" required></div><div class="field span3"><button class="btn primary" type="submit">إضافة الصنف</button></div></form><p class="muted" style="font-size:11px">كل الأصناف تظهر في الفطار والغدا والعشا. سعر الوحدة يُستخدم تلقائيًا لحساب قيمة الاستهلاك والتقارير فقط، ولا ينشئ مديونية على الضباط.</p>${c.items.length?`<div class="table-wrap settings-items-table-wrap"><table class="settings-items-table"><thead><tr><th>الصنف</th><th>الوحدة</th><th>سعر الوحدة</th><th></th></tr></thead><tbody>${c.items.map(x=>`<tr data-item-row="${esc(norm(x.name))}"><td>${esc(x.name)}${x.active===false?'<span class="pill open">مؤرشف</span>':''}</td><td>${esc(x.unit)}</td><td>${money(x.price||0)}</td><td><button class="icon-action" data-action="edit-item" data-id="${esc(x.id)}" title="تعديل" aria-label="تعديل">✎</button> ${x.active===false?`<button class="icon-action" data-action="restore-item" data-id="${esc(x.id)}" title="استعادة" aria-label="استعادة">↺</button>`:`<button class="icon-action danger" data-action="delete-item" data-id="${esc(x.id)}" title="حذف" aria-label="حذف">×</button>`}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">أضف الأصناف مرة واحدة، وستظهر في الوجبات كلها.</div>'}</section>
<section class="panel"><div class="panel-title"><h3>وحدات القياس</h3><small>${c.units.length} وحدة</small></div><form id="unit-add" class="inline-form"><div class="field"><label>اسم الوحدة الجديدة</label><input name="name" placeholder="مثال كرتونة أو صينية أو جركن" required></div><button class="btn primary" type="submit">إضافة وحدة</button></form><div class="unit-chips">${c.units.map(u=>`<span class="unit-chip">${esc(u)} <button type="button" data-action="edit-unit" data-unit="${esc(u)}" aria-label="تعديل اسم الوحدة">✎</button> <button type="button" data-action="delete-unit" data-unit="${esc(u)}" aria-label="حذف الوحدة">×</button></span>`).join('')}</div><p class="muted" style="font-size:11px">تقدر تضيف وحدة أو تعدل اسمها أو تحذفها. أزرار الكميات بتظهر تلقائيًا تحت خانة الكمية حسب الوحدة.</p></section></div>
<details class="panel settings-officers-panel"><summary class="settings-officers-summary"><strong>إدارة الضباط</strong><small>${c.officers.filter(x=>x.active!==false).length} نشط · ${c.officers.filter(x=>x.active===false).length} مؤرشف</small></summary><div class="settings-officers-content"><form id="officer-add" class="inline-form"><div class="field"><label>اسم الضابط</label><input name="name" required></div><div class="field"><label>الرتبة</label><input name="rank"></div><button class="btn secondary" type="submit">إضافة</button></form><div class="toolbar"><input class="search-input" id="officer-search" placeholder="بحث في الأسماء"></div><div class="table-wrap settings-officer-table-wrap"><table><thead><tr><th>الاسم</th><th>الرتبة</th><th></th></tr></thead><tbody>${c.officers.map(o=>`<tr data-officer-row="${esc(norm(o.name))}"><td>${esc(o.name)}${o.active===false?'<span class="pill open">مؤرشف</span>':''}</td><td>${esc(o.rank||'')}</td><td><button class="icon-action" data-action="edit-officer" data-id="${esc(o.id)}" title="تعديل" aria-label="تعديل">✎</button> ${o.active===false?`<button class="icon-action" data-action="restore-officer" data-id="${esc(o.id)}" title="استعادة" aria-label="استعادة">↺</button>`:`<button class="icon-action danger" data-action="delete-officer" data-id="${esc(o.id)}" title="حذف" aria-label="حذف">×</button>`}</td></tr>`).join('')}</tbody></table></div></div></details>
<section class="panel"><div class="panel-title"><h3>النسخ الاحتياطي ونقل البيانات</h3></div><div class="actions"><button class="btn primary" data-action="backup">تنزيل نسخة احتياطية كاملة</button><label class="btn">استرجاع نسخة<input type="file" id="restore-file" accept=".json,application/json" hidden></label></div><p class="muted" style="font-size:11px">انقل ملف النسخة الاحتياطية إلى الفلاشة لاسترجاع بيانات اللجنة على جهاز آخر.</p><div class="status-line">آخر حفظ ${esc(formatDate(db.settings.lastSavedAt))}</div></section>`}
function formatDate(v){if(!v)return 'لم يتم بعد';const d=new Date(v);return Number.isNaN(d.getTime())?'—':d.toLocaleString('ar-EG')}
function showModal(html){$('#modal-root').innerHTML=`<div class="modal-backdrop" data-action="modal-backdrop"><div class="modal" role="dialog" aria-modal="true"><button type="button" class="modal-close-btn" data-action="modal-close" aria-label="إغلاق" title="إغلاق">×</button>${html}</div></div>`}
function closeModal(){$('#modal-root').innerHTML=''}
const SYNC_META_PREFIX=STORE_KEY+'-sync-meta-';
async function readSyncMeta(code){
 try{
  if(window.indexedDB){const d=await openDB();return await new Promise((resolve,reject)=>{const tx=d.transaction('state','readonly'),r=tx.objectStore('state').get('sync-meta:'+code);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error)})}
 }catch(e){}
 try{return JSON.parse(localStorage.getItem(SYNC_META_PREFIX+code)||'null')}catch(e){return null}
}
async function writeSyncMeta(code,meta){
 try{
  if(window.indexedDB){const d=await openDB();await new Promise((resolve,reject)=>{const tx=d.transaction('state','readwrite');tx.objectStore('state').put(meta,'sync-meta:'+code);tx.oncomplete=()=>resolve(true);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});return true}
 }catch(e){}
 try{localStorage.setItem(SYNC_META_PREFIX+code,JSON.stringify(meta));return true}catch(e){toast('تعذر حفظ سجل المزامنة على هذا الجهاز.','error');return false}
}
function syncErrorText(error){
 const code=error?.message||'';
 const map={WRONG_PASSWORD:'كلمة المرور غير صحيحة.',TOO_MANY_ATTEMPTS:'تم إيقاف المحاولات مؤقتًا. حاول بعد 10 دقائق.',COMMITTEE_NOT_FOUND:'كود اللجنة غير موجود.',ALREADY_REGISTERED:'اللجنة مرتبطة بالفعل. استخدم الانضمام أو فتح اللجنة.',REVISION_CONFLICT:'تغيرت البيانات على جهاز آخر. لم يتم استبدال أي بيانات.',SYNC_BUSY:'فيه عملية مزامنة أخرى شغالة. جرّب مرة أخرى.',SYNC_BACKEND_UNAVAILABLE:'خدمة المزامنة غير متاحة حاليًا.',SYNC_BACKEND_ERROR:'تعذر الاتصال بخدمة المزامنة.'};
 return map[code]||'تعذر تنفيذ المزامنة. راجع الاتصال وحاول مرة أخرى.';
}
function resetSyncDrafts(){
 selectedOfficers.clear();breakfastDraft=[];dinnerDraft=[];mealSelectedItemId='';lunchSelectedItemId='';lunchDraft=[];lunchMealName='';purchaseDraft={lines:[]};purchaseEditDraft=null;mealOrderEditDraft=null;
}
function renderSyncSettingsPanel(c){
 const linked=!!c.syncCode,unlocked=syncUnlockedCommitteeId===c.id;
 let detail=linked?('<p>كود اللجنة</p><div class="sync-code-value"><code>'+esc(c.syncCode)+'</code><button type="button" class="btn small secondary" data-sync-action="copy-code">نسخ الكود</button></div><p class="muted">'+(unlocked?'اللجنة مفتوحة على هذا الجهاز.':'اللجنة مقفولة وتحتاج كلمة المرور عند فتحها.')+'</p>'):'<p class="muted">اللجنة غير مرتبطة بالسحابة. اضغط «مزامنة» لإنشاء كود وكلمة مرور، أو للانضمام إلى لجنة موجودة.</p>';
 let help='<p class="muted sync-settings-help">الكود مخصص لربط جهاز آخر بنفس اللجنة. على الجهاز الجديد اضغط «مزامنة» ثم «الانضمام إلى لجنة موجودة»، واكتب الكود وكلمة المرور. بعد الربط اضغط «مزامنة» لنقل التغييرات بين الأجهزة.</p>';
 let actions=linked&&unlocked?'<div class="actions"><button type="button" class="btn primary" id="sync-settings-run">مزامنة</button><button type="button" class="btn" data-sync-action="lock-current">قفل اللجنة</button></div>':'';
 let lastSync=linked?'<div class="status-line sync-last-time">آخر مزامنة: جارٍ الفحص</div>':'';
 return '<section class="panel sync-settings-panel"><div class="panel-title"><h3>مزامنة الأجهزة</h3><small>'+(linked?'مرتبطة':'غير مرتبطة')+'</small></div>'+detail+help+actions+lastSync+'</section>';
}
function openSyncDialog(){
 const c=activeCommittee();
 if(c.syncCode){
  if(syncUnlockedCommitteeId===c.id&&syncPassword){runCommitteeSync();return}
  showModal('<h3>فتح اللجنة</h3><p class="muted">أدخل كلمة المرور لفتح البيانات المحفوظة على هذا الجهاز. المزامنة لا تعمل إلا عند الضغط على زر «مزامنة».</p><form id="sync-unlock-form" class="form-grid"><div class="field span3"><label>كلمة المرور</label><input name="password" type="password" minlength="1" maxlength="128" autocomplete="current-password" required></div><div class="field span3"><button class="btn primary" type="submit">فتح اللجنة</button></div></form>');
  return;
 }
 showModal('<h3>مزامنة لجنة الطعام</h3><p class="muted">أنشئ كلمة مرور لهذه اللجنة لتربط أجهزتك. استخدم كود اللجنة وكلمة المرور على الجهاز الآخر.</p><form id="sync-create-form" class="form-grid"><div class="field span3"><label>كلمة مرور اللجنة</label><input name="password" type="password" minlength="1" maxlength="128" autocomplete="new-password" required></div><div class="field span3"><label>تأكيد كلمة المرور</label><input name="confirmPassword" type="password" minlength="1" maxlength="128" autocomplete="new-password" required></div><div class="field span3"><button class="btn primary" type="submit">إنشاء اللجنة وربطها</button></div></form><div class="sync-dialog-divider"></div><h3>الانضمام إلى لجنة موجودة</h3><p class="muted">اكتب كود اللجنة وكلمة مرورها. ستظهر بياناتها على هذا الجهاز.</p><form id="sync-join-form" class="form-grid"><div class="field span3"><label>كود اللجنة</label><input name="code" minlength="16" maxlength="16" autocomplete="off" required></div><div class="field span3"><label>كلمة المرور</label><input name="password" type="password" minlength="1" maxlength="128" autocomplete="current-password" required></div><div class="field span3"><button class="btn secondary" type="submit">الانضمام للجنة</button></div></form>');
}
async function finishSyncMeta(c,revision,updatedAt,base){
 const lastSyncAt=new Date().toISOString();
 const ok=await writeSyncMeta(c.syncCode,{revision:Number(revision),updatedAt:updatedAt||lastSyncAt,lastSyncAt,base:CommitteeSync.clone(base||c)});
 if(!ok)throw new Error('SYNC_META_SAVE_FAILED');
 db.settings.lastSyncAtByCommittee||={};db.settings.lastSyncAtByCommittee[c.id]=lastSyncAt;
 await persist();updateSyncLastTime();
}
async function applyRemoteCommittee(payload){
 const candidate=migrateAppData({version:APP_VERSION,activeCommitteeId:payload?.id,committees:[payload],settings:{demoMode:false}});
 if(!candidate)throw new Error('REMOTE_DATA_INVALID');
 const remote=candidate.committees[0],existing=db.committees.find(x=>x.id===remote.id);
 if(existing)Object.assign(existing,remote);
 else{if(db.committees.length>=100)throw new Error('COMMITTEE_LIMIT_REACHED');db.committees.push(remote)}
 db.activeCommitteeId=remote.id;normalizeCommittee(existing||remote);resetSyncDrafts();selectedDate=todayISO();page='meals';
 await save();
 return activeCommittee();
}
function showSyncDecision(pending){
 pendingSyncDecision=pending;
 const paths=(pending.conflicts||[]).slice(0,12).map(x=>'<li>'+esc(x)+'</li>').join('');
 const intro=pending.mode==='missing-base'?'سجل المقارنة المحلي غير موجود. اختر النسخة التي تريد الاحتفاظ بها.':'وجد البرنامج تعديلات متعارضة على نفس السجلات. لم يستبدل أي بيانات.';
 showModal('<h3>مراجعة اختلافات المزامنة</h3><p>'+intro+'</p>'+(paths?'<ul class="sync-conflict-list">'+paths+'</ul>':'')+'<p class="muted">تحميل نسخة السحابة يستبدل بيانات اللجنة الحالية على هذا الجهاز. اعتماد نسخة هذا الجهاز يستبدل النسخة الموجودة على السحابة.</p><div class="actions"><button type="button" class="btn secondary" data-sync-choice="cloud">تحميل نسخة السحابة</button><button type="button" class="btn primary" data-sync-choice="device">اعتماد نسخة هذا الجهاز</button></div>');
}
async function reconcileCommittee(c,remote,password){
 const meta=await readSyncMeta(c.syncCode),local=CommitteeSync.clone(c);
 if(!meta||!meta.base||!Number.isInteger(Number(meta.revision))){
  showSyncDecision({mode:'missing-base',committeeId:c.id,remote,localPayload:local,password,code:c.syncCode});
  return;
 }
 if(Number(remote.revision)===Number(meta.revision)){
  if(CommitteeSync.same(local,meta.base)){
   await finishSyncMeta(c,remote.revision,remote.updatedAt,remote.payload);
   toast('لا توجد تغييرات جديدة. البيانات متزامنة.','success');return;
  }
  await save();
  const result=await CommitteeSync.call('sync',{code:c.syncCode,password,payload:local,baseRevision:Number(meta.revision)});
  await finishSyncMeta(c,result.revision,result.updatedAt,local);
  toast('تم رفع التغييرات إلى الأجهزة الأخرى.','success');return;
 }
 const merged=CommitteeSync.mergeThreeWay(meta.base,local,remote.payload);
 if(merged.conflicts.length){
  showSyncDecision({mode:'conflict',committeeId:c.id,remote,localPayload:local,password,code:c.syncCode,conflicts:merged.conflicts});
  return;
 }
 if(CommitteeSync.same(merged.merged,remote.payload)){
  Object.assign(c,merged.merged);normalizeCommittee(c);await save();
  await finishSyncMeta(c,remote.revision,remote.updatedAt,remote.payload);
  render();toast('تم تنزيل التغييرات من الجهاز الآخر.','success');return;
 }
 Object.assign(c,merged.merged);normalizeCommittee(c);await save();
 const result=await CommitteeSync.call('sync',{code:c.syncCode,password,payload:CommitteeSync.clone(c),baseRevision:Number(remote.revision)});
 await finishSyncMeta(c,result.revision,result.updatedAt,c);
 render();toast('تم دمج التغييرات وإرسالها للأجهزة الأخرى.','success');
}
async function runCommitteeSync(){
 if(syncRunning)return;
 const c=activeCommittee();
 if(!c.syncCode||syncUnlockedCommitteeId!==c.id||!syncPassword){openSyncDialog();return}
 syncRunning=true;
 try{
  const remote=await CommitteeSync.call('join',{code:c.syncCode,password:syncPassword});
  await reconcileCommittee(c,remote,syncPassword);
 }catch(error){console.error('committee sync failed',error);toast(syncErrorText(error),'error')}
 finally{syncRunning=false}
}
async function createCommitteeSync(password){
 const c=activeCommittee(),code=CommitteeSync.randomCode(),payload=CommitteeSync.clone(c);
 payload.syncCode=code;
 const result=await CommitteeSync.call('create',{code,password,payload});
 c.syncCode=code;
 const saved=await save();
 if(!saved){
  try{await CommitteeSync.call('delete',{code,password,confirm:code})}catch(e){}
  delete c.syncCode;throw new Error('LOCAL_SAVE_FAILED');
 }
 await finishSyncMeta(c,result.revision,result.updatedAt,c);
 await saveOfflinePassword(c.syncCode,password);
 syncPassword=password;syncUnlockedCommitteeId=c.id;closeModal();armIdleLockTimer();render();
 toast('تم ربط اللجنة. احتفظ بكودها وكلمة المرور للجهاز الآخر.','success');
}
async function joinCommitteeSync(code,password){
 const result=await CommitteeSync.call('join',{code,password});
 const remote=await applyRemoteCommittee(result.payload);
 await finishSyncMeta(remote,result.revision,result.updatedAt,remote);
 await saveOfflinePassword(remote.syncCode,password);
 syncPassword=password;syncUnlockedCommitteeId=remote.id;closeModal();armIdleLockTimer();render();
 toast('تم تحميل اللجنة على هذا الجهاز.','success');
}
async function unlockCommitteeSync(password){
 const c=activeCommittee(),match=await verifyOfflinePassword(c.syncCode,password);
 if(match===false)throw new Error('WRONG_PASSWORD');
 if(match===null){
  await CommitteeSync.call('join',{code:c.syncCode,password});
  await saveOfflinePassword(c.syncCode,password);
  syncPassword=password;syncUnlockedCommitteeId=c.id;closeModal();armIdleLockTimer();render();
  toast('تم فتح اللجنة على بيانات هذا الجهاز. اضغط «مزامنة» لتنزيل أو إرسال التغييرات.','success');
  return;
 }
 syncPassword=password;syncUnlockedCommitteeId=c.id;closeModal();armIdleLockTimer();render();
 toast('تم فتح اللجنة دون اتصال بالإنترنت.','success');
}
async function resolveSyncChoice(choice){
 const p=pendingSyncDecision;if(!p)return;
 const c=db.committees.find(x=>x.id===p.committeeId);if(!c)return;
 if(choice==='cloud'){
  const remote=await applyRemoteCommittee(p.remote.payload);
  await finishSyncMeta(remote,p.remote.revision,p.remote.updatedAt,remote);
  await saveOfflinePassword(remote.syncCode,p.password);syncPassword=p.password;syncUnlockedCommitteeId=remote.id;pendingSyncDecision=null;closeModal();armIdleLockTimer();render();
  toast('تم اعتماد نسخة السحابة على هذا الجهاز.','success');return;
 }
 if(!confirm('سيتم استبدال بيانات اللجنة الموجودة على السحابة ببيانات هذا الجهاز. هل تريد المتابعة؟'))return;
 const payload=CommitteeSync.clone(p.localPayload);
 const result=await CommitteeSync.call('sync',{code:p.code,password:p.password,payload,baseRevision:Number(p.remote.revision)});
 Object.assign(c,payload);normalizeCommittee(c);await save();
 await finishSyncMeta(c,result.revision,result.updatedAt,c);
 await saveOfflinePassword(c.syncCode,p.password);syncPassword=p.password;syncUnlockedCommitteeId=c.id;pendingSyncDecision=null;closeModal();armIdleLockTimer();render();
 toast('تم اعتماد نسخة هذا الجهاز وإرسالها للسحابة.','success');
}
function armIdleLockTimer(){if(idleLockTimer)clearTimeout(idleLockTimer);idleLockTimer=null;if(syncUnlockedCommitteeId)idleLockTimer=setTimeout(()=>lockCurrentSyncSession(false),300000)}
function lockCurrentSyncSession(showMessage=false){
 if(idleLockTimer)clearTimeout(idleLockTimer);idleLockTimer=null;
 if(!syncUnlockedCommitteeId)return;
 syncUnlockedCommitteeId='';syncPassword='';pendingSyncDecision=null;closeModal();
 if(db&&activeCommittee().syncCode)renderPage();
 if(showMessage)toast('تم قفل اللجنة.','success');
}
async function handleSyncFormSubmit(e){
 const f=e.target;if(!['sync-create-form','sync-join-form','sync-unlock-form'].includes(f?.id))return;
 e.preventDefault();e.stopImmediatePropagation();
 const submit=f.querySelector('[type="submit"]');if(submit)submit.disabled=true;
 try{
  const fd=new FormData(f),password=String(fd.get('password')||'');
  if(f.id==='sync-create-form'){
   const confirmPassword=String(fd.get('confirmPassword')||'');
   if(password.length<1||password.length>128||password!==confirmPassword){toast('اكتب كلمة المرور التي تريدها وتأكد من تطابقها.','error');return}
   await createCommitteeSync(password);
  }else if(f.id==='sync-join-form'){
   const code=String(fd.get('code')||'').toUpperCase().replace(/\s+/g,'');
   if(!/^[A-HJ-NP-Z2-9]{16}$/.test(code)||password.length<1){toast('راجع كود اللجنة وكلمة المرور.','error');return}
   if(!confirm('سيتم إضافة بيانات اللجنة التي اخترتها على هذا الجهاز. متابعة؟'))return;
   await joinCommitteeSync(code,password);
  }else{
   if(password.length<1){toast('كلمة المرور غير صحيحة.','error');return}
   await unlockCommitteeSync(password);
  }
 }catch(error){console.error('sync form failed',error);toast(syncErrorText(error),'error')}
 finally{if(submit&&submit.isConnected)submit.disabled=false}
}
document.addEventListener('submit',handleSyncFormSubmit,true);
document.addEventListener('click',async e=>{
 const choice=e.target.closest?.('[data-sync-choice]');
 if(choice){e.preventDefault();try{await resolveSyncChoice(choice.dataset.syncChoice)}catch(error){console.error(error);toast(syncErrorText(error),'error')}return}
 const action=e.target.closest?.('[data-sync-action]');
 if(!action)return;
 if(action.dataset.syncAction==='lock-current'){lockCurrentSyncSession(true);return}
 if(action.dataset.syncAction==='copy-code'){
  const code=activeCommittee().syncCode;
  try{await navigator.clipboard.writeText(code);toast('تم نسخ كود اللجنة.','success')}catch(e){toast('انسخ كود اللجنة: '+code,'error')}
 }
});
$('#sync-button')?.addEventListener('click',openSyncDialog);
$('#sync-settings-run')?.addEventListener('click',runCommitteeSync);
document.addEventListener('click',e=>{if(e.target.closest?.('#sync-settings-run'))runCommitteeSync()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)lockCurrentSyncSession(false)});
window.addEventListener('pagehide',()=>{lockCurrentSyncSession(false)});
['pointerdown','keydown','input','touchstart','change','wheel','scroll'].forEach(type=>document.addEventListener(type,()=>{if(syncUnlockedCommitteeId)armIdleLockTimer()},true));


const OFFLINE_PASSWORD_PREFIX=STORE_KEY+'-offline-password-';
async function readOfflinePasswordRecord(code){
 const key='offline-password:'+code;
 try{if(window.indexedDB){const d=await openDB();const value=await new Promise((resolve,reject)=>{const tx=d.transaction('state','readonly'),r=tx.objectStore('state').get(key);r.onsuccess=()=>resolve(r.result??null);r.onerror=()=>reject(r.error)});if(value)return value}}catch(e){}
 try{return JSON.parse(localStorage.getItem(OFFLINE_PASSWORD_PREFIX+code)||'null')}catch(e){return null}
}
async function saveOfflinePassword(code,password){
 if(!window.crypto?.subtle)throw new Error('OFFLINE_PASSWORD_UNAVAILABLE');
 const salt=crypto.getRandomValues(new Uint8Array(16)),material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 const hash=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:250000,hash:'SHA-256'},material,256));
 const record={algorithm:'PBKDF2-SHA256',iterations:250000,salt:Array.from(salt),hash:Array.from(hash),savedAt:new Date().toISOString()},key='offline-password:'+code;
 let saved=false;
 try{if(window.indexedDB){const d=await openDB();await new Promise((resolve,reject)=>{const tx=d.transaction('state','readwrite');tx.objectStore('state').put(record,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});saved=true}}catch(e){}
 if(!saved){try{localStorage.setItem(OFFLINE_PASSWORD_PREFIX+code,JSON.stringify(record));saved=true}catch(e){}}
 if(!saved)throw new Error('OFFLINE_PASSWORD_SAVE_FAILED');
}
async function verifyOfflinePassword(code,password){
 const record=await readOfflinePasswordRecord(code);if(!record)return null;
 if(!window.crypto?.subtle)return null;
 try{
  const salt=new Uint8Array(record.salt),expected=new Uint8Array(record.hash),material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
  const actual=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:Number(record.iterations)||250000,hash:'SHA-256'},material,256));
  if(actual.length!==expected.length)return false;let diff=0;for(let i=0;i<actual.length;i++)diff|=actual[i]^expected[i];return diff===0;
 }catch(e){return false}
}
async function updateSyncLastTime(){
 if(!db)return;const c=activeCommittee();
 let stamp=db.settings?.lastSyncAtByCommittee?.[c.id]||'';
 if(!stamp&&c.syncCode){const meta=await readSyncMeta(c.syncCode);stamp=meta?.lastSyncAt||''}
 const label='آخر مزامنة: '+(stamp?formatDate(stamp):'لم تتم بعد');
 if(activeCommittee().id===c.id)$$('.sync-last-time').forEach(el=>{if(el.isConnected)el.textContent=label});
}

function showPettyBreakdown(){
 const c=activeCommittee(),rows=[];
 c.purchases.forEach(p=>(p.lines||[]).filter(x=>x.kind==='petty').forEach(x=>rows.push({date:p.date,invoice:p.invoiceNo||'—',supplier:p.supplier||'—',name:x.name,qty:x.qty,unit:x.unit,total:n(x.total)})));
 purchaseDraft.lines.filter(x=>x.kind==='petty').forEach(x=>rows.push({date:selectedDate,invoice:'فاتورة غير محفوظة',supplier:'—',name:x.name,qty:x.qty,unit:x.unit,total:n(x.total)}));
 const total=rows.reduce((sum,x)=>sum+x.total,0);
 const body=rows.length?'<div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>الفاتورة / المورد</th><th>البند</th><th>الكمية</th><th>القيمة</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.date)+'</td><td>'+esc(x.invoice)+'<small class="muted" style="display:block">'+esc(x.supplier)+'</small></td><td>'+esc(x.name)+'</td><td>'+qtyFmt(x.qty)+' '+esc(x.unit)+'</td><td><strong>'+money(x.total)+'</strong></td></tr>').join('')+'</tbody></table></div>':'<div class="empty">لا توجد بنود نثريات مسجلة.</div>';
 showModal('<h3>تفاصيل النثريات</h3><p class="muted">بنود النثريات المسجلة في الفواتير، مع المورد والتاريخ والقيمة.</p>'+body+'<div class="stat" style="margin-top:12px"><label>الإجمالي</label><strong>'+money(total)+'</strong></div><div class="modal-actions"><button class="btn" type="button" data-action="modal-close">إغلاق</button></div>');
}
async function compressInvoicePhoto(file){
 if(!file||!String(file.type||'').startsWith('image/'))throw new Error('اختار صورة بصيغة صورة.');
 const url=URL.createObjectURL(file),img=new Image();
 try{
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('تعذر قراءة الصورة.'));img.src=url});
  const maxSide=1100,scale=Math.min(1,maxSide/Math.max(img.naturalWidth||img.width,img.naturalHeight||img.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round((img.naturalWidth||img.width)*scale));canvas.height=Math.max(1,Math.round((img.naturalHeight||img.height)*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('تعذر تجهيز الصورة.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  let data=canvas.toDataURL('image/jpeg',0.62);
  if(data.length>360000){const smaller=document.createElement('canvas');smaller.width=Math.max(1,Math.round(canvas.width*0.72));smaller.height=Math.max(1,Math.round(canvas.height*0.72));const smallCtx=smaller.getContext('2d');smallCtx.fillStyle='#fff';smallCtx.fillRect(0,0,smaller.width,smaller.height);smallCtx.drawImage(canvas,0,0,smaller.width,smaller.height);data=smaller.toDataURL('image/jpeg',0.48)}
  if(data.length>420000)throw new Error('الصورة حجمها كبير. اختار صورة بدقة أقل.');
  return data;
 }finally{URL.revokeObjectURL(url)}
}
function invoicePhotos(p){
 return Array.isArray(p.photoDataList)&&p.photoDataList.length?p.photoDataList:(p.photoData?[p.photoData]:[]);
}
function selectInvoicePhoto(id){
 const p=activeCommittee().purchases.find(x=>x.id===id);if(!p)return;
 const picker=document.createElement('input');
 picker.type='file';picker.accept='image/*';picker.multiple=true;
 picker.style.position='fixed';picker.style.left='-9999px';document.body.appendChild(picker);
 picker.addEventListener('change',async()=>{
  const files=Array.from(picker.files||[]);picker.remove();if(!files.length)return;
  const oldList=Array.isArray(p.photoDataList)?[...p.photoDataList]:null,oldSingle=p.photoData;
  try{
   const added=[];
   for(const file of files)added.push(await compressInvoicePhoto(file));
   p.photoDataList=[...invoicePhotos(p),...added];delete p.photoData;
   const ok=await save();
   if(!ok)throw new Error('تعذر حفظ الصور. مساحة التخزين على الجهاز قد تكون ممتلئة.');
   renderPage();toast('تمت إضافة '+added.length+' صورة للفاتورة','success');
  }catch(error){
   if(oldList)p.photoDataList=oldList;else delete p.photoDataList;
   if(oldSingle!==undefined)p.photoData=oldSingle;else delete p.photoData;
   toast(error.message||'تعذر إضافة الصور','error');
  }
 });
 picker.addEventListener('cancel',()=>picker.remove(),{once:true});
 picker.click();
}
function viewInvoicePhoto(id,index=0){
 const p=activeCommittee().purchases.find(x=>x.id===id),photos=p?invoicePhotos(p):[];
 if(!photos.length)return;
 const i=Math.max(0,Math.min(photos.length-1,Number(index)||0));
 showModal('<h3>صور الفاتورة</h3><p class="muted">الصورة '+(i+1)+' من '+photos.length+'</p><img class="invoice-photo-preview" src="'+esc(photos[i])+'" alt="صورة الفاتورة '+(i+1)+'"><div class="modal-actions"><button class="btn secondary" type="button" data-action="invoice-photo-prev" data-id="'+esc(id)+'" data-index="'+Math.max(0,i-1)+'" '+(i===0?'disabled':'')+'>السابق</button><button class="btn secondary" type="button" data-action="invoice-photo-next" data-id="'+esc(id)+'" data-index="'+Math.min(photos.length-1,i+1)+'" '+(i===photos.length-1?'disabled':'')+'>التالي</button><button class="btn danger" type="button" data-action="invoice-photo-delete" data-id="'+esc(id)+'" data-index="'+i+'">حذف الصورة</button><button class="btn" type="button" data-action="modal-close">إغلاق</button></div>');
}
async function deleteInvoicePhoto(id,index){
 const p=activeCommittee().purchases.find(x=>x.id===id);if(!p)return;
 const oldList=Array.isArray(p.photoDataList)?[...p.photoDataList]:null,oldSingle=p.photoData;
 const photos=invoicePhotos(p);if(index<0||index>=photos.length)return;
 if(!confirm('تحذف الصورة رقم '+(index+1)+' من الفاتورة؟'))return;
 const next=photos.filter((_,i)=>i!==index);
 if(next.length){p.photoDataList=next;delete p.photoData;}
 else{delete p.photoDataList;delete p.photoData;}
 const ok=await save();
 if(!ok){
  if(oldList)p.photoDataList=oldList;else delete p.photoDataList;
  if(oldSingle!==undefined)p.photoData=oldSingle;else delete p.photoData;
  toast('تعذر حفظ حذف الصورة','error');return;
 }
 renderPage();
 if(next.length)viewInvoicePhoto(id,Math.min(index,next.length-1));
 else showModal('<h3>صور الفاتورة</h3><p>تم حذف آخر صورة مرفقة.</p><div class="modal-actions"><button class="btn" type="button" data-action="modal-close">إغلاق</button></div>');
 toast('تم حذف الصورة','success');
}
document.addEventListener('input',e=>{if(e.target?.id==='attestation-search'){const q=norm(e.target.value);$$('[data-attestation-row]').forEach(row=>row.style.display=norm(row.dataset.attestationRow).includes(q)?'table-row':'none')}});
document.addEventListener('input',e=>{if(e.target?.id==='closing-officer-search'){const q=norm(e.target.value);$$('.closing-table tbody tr').forEach(row=>{const name=norm(row.cells[0]?.textContent||'');row.hidden=!!q&&!name.includes(q)});const empty=$('#closing-officer-search-empty');if(empty)empty.hidden=!q||$$('.closing-table tbody tr:not([hidden])').length>0}});
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-action="petty-total-details"],[data-action="attach-invoice-photo"],[data-action="view-invoice-photo"],[data-action="invoice-photo-prev"],[data-action="invoice-photo-next"],[data-action="invoice-photo-delete"]');
 if(!b)return;
 e.preventDefault();e.stopImmediatePropagation();
 if(b.dataset.action==='petty-total-details')showPettyBreakdown();
 else if(b.dataset.action==='attach-invoice-photo')selectInvoicePhoto(b.dataset.id);
 else if(b.dataset.action==='view-invoice-photo')viewInvoicePhoto(b.dataset.id);
 else if(b.dataset.action==='invoice-photo-prev'||b.dataset.action==='invoice-photo-next')viewInvoicePhoto(b.dataset.id,Number(b.dataset.index));
 else if(b.dataset.action==='invoice-photo-delete')deleteInvoicePhoto(b.dataset.id,Number(b.dataset.index));
},true);
function saveBlob(name,blob){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
async function backup(){try{db.settings.lastBackupAt=new Date().toISOString();const saved=await save();if(!saved)throw Error('storage unavailable');const backupData=JSON.parse(JSON.stringify(db));saveBlob(`نسخة_لجنة_الطعام_${todayISO()}.json`,new Blob([JSON.stringify({app:'food-committee-v2',data:backupData},null,2)],{type:'application/json'}));toast('تم تنزيل النسخة الاحتياطية','success')}catch(e){console.error(e);toast('تعذر تجهيز النسخة الاحتياطية','error')}}
async function restore(file){if(!file||restoreInProgress)return;restoreInProgress=true;const previous=db;try{const parsed=JSON.parse(await file.text()),candidate=migrateAppData(parsed?.data||parsed);if(!candidate)throw Error('invalid schema');const replacement=JSON.parse(JSON.stringify(candidate));if(!confirm('استبدال البيانات الحالية بالنسخة المختارة؟'))return;replacement.version=APP_VERSION;replacement.settings||={};replacement.settings.revision=Math.max(Number(previous?.settings?.revision)||0,Number(replacement.settings.revision)||0);replacement.committees.forEach(normalizeCommittee);db=replacement;const saved=await save();if(!saved)throw Error('storage failed');selectedDate=todayISO();reportFilter={from:'',to:'',active:false};closingPeriod={from:'',to:''};purchaseDraft={lines:[]};selectedOfficers.clear();lunchDraft=[];lunchMealName='';render();toast('تم استرجاع النسخة','success')}catch(e){db=previous;if(e.message!=='invalid schema'&&e.name!=='SyntaxError')console.error('restore failed',e);toast('ملف النسخة غير صالح أو لا يمكن حفظه. بياناتك الحالية لم تتغير.','error')}finally{restoreInProgress=false;const input=$('#restore-file')||$('#recovery-restore-file');if(input)input.value=''}}
function editMealEntry(id){const e=Object.values(activeCommittee().days).flatMap(d=>Object.values(d.meals).flatMap(m=>m.entries)).find(x=>x.id===id);if(!e)return;showModal(`<h3>تعديل تسجيل الوجبة</h3><form id="meal-entry-edit" data-id="${esc(id)}" class="form-grid"><div class="field span2"><label>الضابط</label><select name="officerId">${activeCommittee().officers.map(o=>`<option value="${esc(o.id)}" ${o.id===e.officerId?'selected':''}>${esc(o.name)}</option>`).join('')}</select></div><div class="field span2"><label>الصنف</label><input value="${esc(e.name)}" readonly></div><div class="field"><label>الكمية</label><input name="qty" type="number" min="0.001" step="0.001" value="${esc(e.qty)}" required></div><div class="field span3"><button class="btn primary" type="submit">حفظ التعديل</button><button class="btn" type="button" data-action="modal-close">إلغاء</button></div></form>`)}

function invoiceDetailsMarkup(p){
 const lines=(p.lines||[]).map(x=>'<tr><td>'+esc(x.name)+(x.kind==='petty'?' <span class="pill open">نثريات</span>':'')+'</td><td>'+qtyFmt(x.qty)+' '+esc(x.unit)+'</td><td>'+money(x.total)+'</td></tr>').join('');
 return '<details class="invoice-details"><summary>فتح الفاتورة · '+(p.lines||[]).length+' بند</summary><div class="invoice-details-body"><table><thead><tr><th>الصنف / البند</th><th>الكمية والوحدة</th><th>الإجمالي</th></tr></thead><tbody>'+lines+'</tbody></table></div></details>';
}
function capturePurchaseEditForm(){
 const f=$('#purchase-edit');if(!f||!purchaseEditDraft)return;
 const fd=new FormData(f),names=fd.getAll('lineName'),ids=fd.getAll('lineId'),qtys=fd.getAll('lineQty'),units=fd.getAll('lineUnit'),totals=fd.getAll('lineTotal'),kinds=fd.getAll('lineKind');
 purchaseEditDraft.supplier=String(fd.get('supplier')||'').trim();
 purchaseEditDraft.invoiceNo=String(fd.get('invoiceNo')||'').trim();
 purchaseEditDraft.date=String(fd.get('date')||'');
 purchaseEditDraft.lines=names.map((name,i)=>({id:String(ids[i]||uid('buy')),name:String(name||''),qty:n(qtys[i]),unit:String(units[i]||''),total:n(totals[i]),kind:kinds[i]==='petty'?'petty':'item'}));
}
function purchaseEditUnitOptions(selected,allUnits){
 return allUnits.map(u=>'<option value="'+esc(u)+'"'+(u===selected?' selected':'')+'>'+esc(u)+'</option>').join('');
}
function renderPurchaseEditModal(){
 const p=purchaseEditDraft;if(!p)return;
 const c=activeCommittee(),units=[...new Set([...c.units,...p.lines.map(x=>x.unit)].filter(Boolean))];
 const rows=p.lines.map((x,i)=>'<tr><td><input name="lineName" value="'+esc(x.name)+'" required><input type="hidden" name="lineId" value="'+esc(x.id||'')+'"></td><td><input name="lineQty" type="number" min="0.001" step="0.001" value="'+esc(x.qty)+'" required></td><td><select name="lineUnit" required>'+purchaseEditUnitOptions(x.unit,units)+'</select></td><td><input name="lineTotal" type="number" min="0" step="0.01" value="'+esc(x.total)+'" required></td><td><select name="lineKind"><option value="item"'+(x.kind==='petty'?'':' selected')+'>مشتريات</option><option value="petty"'+(x.kind==='petty'?' selected':'')+'>نثريات</option></select></td><td><button type="button" class="icon-action danger" data-action="purchase-edit-remove-line" data-index="'+i+'" aria-label="حذف البند" title="حذف البند">×</button></td></tr>').join('');
 const paid=n(p.cashPaid)+(p.payments||[]).reduce((s,x)=>s+n(x.amount),0);
 showModal('<h3>تعديل الفاتورة</h3><p class="muted">سيظل ما تم سداده مسجلًا كما هو. لا يمكن خفض إجمالي الفاتورة إلى أقل من المدفوع.</p><div class="grid three invoice-edit-meta"><div class="stat"><label>المدفوع حتى الآن</label><strong>'+money(paid)+'</strong></div><div class="stat"><label>عدد البنود</label><strong>'+p.lines.length+'</strong></div><div class="stat"><label>الإجمالي الحالي</label><strong>'+money(p.lines.reduce((s,x)=>s+n(x.total),0))+'</strong></div></div><form id="purchase-edit" data-id="'+esc(p.id)+'" class="form-grid invoice-edit-form"><div class="field"><label>المورد</label><input name="supplier" value="'+esc(p.supplier||'')+'" placeholder="اسم المورد (اختياري)"></div><div class="field"><label>رقم الفاتورة</label><input name="invoiceNo" value="'+esc(p.invoiceNo||'')+'" placeholder="رقم الفاتورة (اختياري)"></div><div class="field"><label>تاريخ الفاتورة</label><input name="date" type="date" value="'+esc(p.date)+'" required></div><div class="field span3"><div class="table-wrap invoice-edit-table"><table><thead><tr><th>الصنف / البند</th><th>الكمية</th><th>الوحدة</th><th>الإجمالي</th><th>النوع</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div><button type="button" class="btn secondary" data-action="purchase-edit-add-line">إضافة بند للفاتورة</button></div><div class="field span3"><button class="btn primary" type="submit">حفظ تعديل الفاتورة</button><button class="btn" type="button" data-action="modal-close">إلغاء</button></div></form>');
}
function editPurchase(id){
 const p=activeCommittee().purchases.find(x=>x.id===id);if(!p)return;
 purchaseEditDraft={id:p.id,supplier:p.supplier||'',invoiceNo:p.invoiceNo||'',date:p.date,lines:(p.lines||[]).map(x=>({...x}))};
 renderPurchaseEditModal();
}

function undoInvoicePayment(id){
 const c=activeCommittee(),p=c.purchases.find(x=>x.id===id);
 if(!p)return;
 const payments=Array.isArray(p.payments)?p.payments:[];
 const lastPayment=payments.length?payments[payments.length-1]:null;
 const amount=lastPayment?n(lastPayment.amount):n(p.cashPaid);
 if(amount<=0){toast('لا يوجد سداد يمكن التراجع عنه','error');return}
 const label=p.invoiceNo?'رقم '+p.invoiceNo:(p.supplier||'الفاتورة');
 const action=lastPayment?'آخر دفعة مسجلة':'المبلغ المسجل عند حفظ الفاتورة';
 if(!confirm('التراجع عن '+action+' بقيمة '+money(amount)+' للفاتورة '+label+'؟ سيتم إعادة المبلغ إلى رصيد الصادر وتحديث الدين القائم.'))return;
 if(lastPayment)payments.pop();else p.cashPaid=0;
 p.payments=payments;
 const paid=n(p.cashPaid)+payments.reduce((sum,x)=>sum+n(x.amount),0);
 p.credit=Math.max(0,n(p.total)-paid);
 save().then(ok=>{if(ok){renderPage();toast('تم التراجع عن السداد وتحديث رصيد الفاتورة','success')}});
}
function payInvoice(id){const p=activeCommittee().purchases.find(x=>x.id===id);if(!p)return;const paid=n(p.cashPaid)+(p.payments||[]).reduce((s,x)=>s+n(x.amount),0),due=Math.max(0,n(p.total)-paid);showModal(`<h3>تسجيل سداد فاتورة</h3><p>${esc(p.supplier||'مورد')} · المتبقي ${money(due)}</p><form id="invoice-payment" data-id="${esc(id)}" class="form-grid"><div class="field"><label>المبلغ</label><input name="amount" type="number" min="0.01" max="${due}" step="0.01" required></div><div class="field"><label>التاريخ</label><input name="date" type="date" value="${esc(selectedDate)}" required></div><div class="field span3"><button class="btn primary" type="submit">تسجيل السداد في الصادر</button></div></form>`)}
function editCashMovement(id){const x=activeCommittee().cashMovements.find(r=>r.id===id);if(!x)return;const officers=activeCommittee().officers;showModal(`<h3>تعديل حركة نقدية</h3><form id="cash-movement-edit" data-id="${esc(id)}" class="form-grid"><div class="field"><label>نوع الحركة</label><select name="type"><option value="in" ${x.type==='in'?'selected':''}>وارد</option><option value="out" ${x.type==='out'?'selected':''}>صادر</option></select></div><div class="field span2"><label>البيان</label><input name="description" value="${esc(x.description)}" required></div><div class="field"><label>الضابط المرتبط بالوارد</label><input name="officerName" list="cash-edit-officer-options" value="${esc(x.officerName||officerName(x.officerId))}" autocomplete="off"><datalist id="cash-edit-officer-options">${officers.map(o=>`<option value="${esc(o.name)}"></option>`).join('')}</datalist><select name="officerId" aria-hidden="true" tabindex="-1" style="display:none"><option value="">بدون اسم</option>${officers.map(o=>`<option value="${esc(o.id)}" ${x.officerId===o.id?'selected':''}>${esc(o.name)}</option>`).join('')}</select></div><div class="field"><label>المبلغ</label><input name="amount" type="number" min="0.01" step="0.01" value="${esc(x.amount)}" required></div><div class="field"><label>التاريخ</label><input name="date" type="date" value="${esc(x.date)}" required></div><div class="field span3"><button class="btn primary" type="submit">حفظ التعديل</button><button class="btn" type="button" data-action="modal-close">إلغاء</button></div></form>`)}function allEntryStats(){const rows=allEntries();return rows.length}
function handleClick(e){const b=e.target.closest('button,[data-page]');if(!b)return;const p=b.dataset.page;if(p){if(p==='closing')closingOfficerDetailId='';setPage(p);return}const a=b.dataset.action;if(!a)return;if(a==='download-recovery-snapshot'){downloadRecoverySnapshot();return}const c=activeCommittee();if(c.status==='closed'&&!(c.syncCode&&syncUnlockedCommitteeId===c.id)&&!['start-new-committee','open-debt-details','closing-open-officer','closing-back','backup','modal-close','modal-backdrop'].includes(a)){toast('اللجنة مقفولة للعرض فقط. افتحها بكلمة مرورها للتعديل.','error');return}if(a==='toggle-custom-item'){const m=b.dataset.meal;if(Object.prototype.hasOwnProperty.call(manualItemModes,m)){manualItemModes[m]=!manualItemModes[m];renderPage()}return}else if(a==='quantity-shortcut'||a==='quantity-adjust'){const input=document.getElementById(b.dataset.target||'');if(!input)return;const amount=a==='quantity-adjust'?n(b.dataset.delta):n(b.dataset.value),next=a==='quantity-adjust'||b.dataset.mode!=='set'?n(input.value)+amount:amount;input.value=String(roundQuantity(Math.max(0,next)));input.dispatchEvent(new Event('input',{bubbles:true}));return}else if(a==='open-debt-details'){page='debt';renderPage();return}else if(a==='closing-open-officer'){closingOfficerDetailId=b.dataset.id;page='closing';renderPage();return}else if(a==='closing-back'){closingOfficerDetailId='';page='closing';renderPage();return}else if(a==='closing-remove-manual'){const o=c.officers.find(x=>x.id===b.dataset.id);if(!o||!confirm('إزالة '+o.name+' من الإضافة اليدوية للتقفيل؟ إذا كان له تصديق وارد فسيظل ظاهرًا تلقائيًا.'))return;const id=b.dataset.id;c.closingOfficerIds=(c.closingOfficerIds||[]).filter(x=>x!==id);save().then(()=>{renderPage();toast('تم حذف الإضافة اليدوية. أي تصديق وارد سيظل يظهر تلقائيًا.','success')});return}else if(a==='edit-unit'){const u=b.dataset.unit;if(!c.units.includes(u))return;showModal('<h3>تعديل اسم الوحدة</h3><form id="unit-edit" data-unit="'+esc(u)+'" class="form-grid"><div class="field span3"><label>اسم الوحدة</label><input name="name" value="'+esc(u)+'" maxlength="80" required></div><div class="field span3"><button class="btn primary" type="submit">حفظ اسم الوحدة</button><button class="btn" type="button" data-action="modal-close">إلغاء</button></div></form>');return}else if(a==='start-new-committee'){startNewCommitteeModal()}else if(a==='delete-current-committee'){if(db.committees.length<=1){toast('لا يمكن حذف آخر لجنة محفوظة.','error');return}if(confirm('حذف اللجنة المحددة نهائيًا بكل وجباتها وفواتيرها وتصديقاتها؟ لا يمكن التراجع عن هذا الحذف.')){const removeId=c.id;db.committees=db.committees.filter(x=>x.id!==removeId);if(db.activeCommitteeId===removeId){const next=db.committees[db.committees.length-1];db.activeCommitteeId=next.id;next.status='active'}save().then(()=>{selectedOfficers.clear();page='meals';render();toast('تم حذف اللجنة المحددة','success')})}}else if(a==='go-meal'||a==='meal-tab'){const nextMeal=b.dataset.meal||'breakfast';if(nextMeal!==activeMeal){selectedOfficers.clear();mealSelectedItemId='';}activeMeal=nextMeal;setPage('meals')}else if(a==='toggle-shift-officer'){const id=b.dataset.id;if(!(c.shiftOfficerIds||[]).includes(id))return;selectedOfficers.has(id)?selectedOfficers.delete(id):selectedOfficers.add(id);if(selectedOfficers.has(id)){ensureClosingOfficers(c,[id]);save()}renderPage()}else if(a==='select-all-shift'){(c.shiftOfficerIds||[]).forEach(id=>selectedOfficers.add(id));ensureClosingOfficers(c,[...selectedOfficers]);save();renderPage()}else if(a==='clear-shift'){selectedOfficers.clear();renderPage()}else if(a==='manage-shift-roster'){editShiftRoster()}else if(a==='meal-cart-add-item'){const item=itemById(b.dataset.id),mealKey=activeMeal,draft=mealKey==='dinner'?dinnerDraft:breakfastDraft;if(!item)return;if(draft.some(x=>x.itemId===item.id)){toast('الصنف موجود بالفعل. عدّل كميته من الفاتورة.');return}draft.unshift({itemId:item.id,name:item.name,unit:item.unit,price:n(item.price),qty:0,total:0,isTemporaryItem:false});renderPage();$('#'+mealKey+'-item-search')?.focus()}else if(a==='remove-meal-cart-item'){const draft=b.dataset.meal==='dinner'?dinnerDraft:breakfastDraft,line=draft[n(b.dataset.index)];if(!line||!confirm('إزالة '+line.name+' من الفاتورة الحالية؟'))return;draft.splice(n(b.dataset.index),1);renderPage()}else if(a==='save-meal-cart'){saveMealCart(b.dataset.meal||activeMeal)}else if(a==='edit-meal-order'){editMealOrder(b.dataset.meal||activeMeal,b.dataset.id)}else if(a==='meal-order-edit-add-line'){captureMealOrderEditForm();if(mealOrderEditDraft){mealOrderEditDraft.lines.push({batchId:uid('meal-line'),itemId:'',name:'',unit:c.units[0]||'قطعة',qty:1,price:0,isTemporaryItem:true});renderMealOrderEditModal()}}else if(a==='meal-order-edit-remove-line'){captureMealOrderEditForm();const line=mealOrderEditDraft?.lines[n(b.dataset.index)];if(!line||!confirm('إزالة '+(line.name||'الصنف')+' من الفاتورة الجاري تعديلها؟'))return;mealOrderEditDraft.lines.splice(n(b.dataset.index),1);renderMealOrderEditModal()}else if(a==='select-lunch-item'){lunchSelectedItemId=b.dataset.id||'';renderPage();$('#lunch-component-qty')?.focus()}else if(a==='select-meal-item'){mealSelectedItemId=b.dataset.id||'';renderPage();$('#meal-entry-add [name=qty]')?.focus()}else if(a==='delete-meal-order'){const mealKey=b.dataset.meal||'breakfast';if(confirm('حذف فاتورة '+MEALS[mealKey]+' بكل أصنافها؟')){const d=getDay();d.meals[mealKey].entries=d.meals[mealKey].entries.filter(x=>(x.orderId||x.batchId||x.id)!==b.dataset.id);save();renderPage()}}else if(a==='edit-lunch-meal'){editLunchMeal(b.dataset.id)}else if(a==='delete-lunch-meal'){if(confirm('حذف وجبة الغدا بكل مكوناتها؟')){const d=getDay();d.meals.lunch.entries=d.meals.lunch.entries.filter(x=>lunchMealKey(x)!==b.dataset.id);save();renderPage()}}else if(a==='lunch-remove-component'){const line=lunchDraft[n(b.dataset.index)];if(!line||!confirm('إزالة '+line.name+' من مكونات الوجبة؟'))return;lunchDraft.splice(n(b.dataset.index),1);renderPage()}else if(a==='save-lunch-meal'){const name=cleanText(lunchMealName),ids=[...selectedOfficers],c=activeCommittee();if(!name||!ids.length||!lunchDraft.length){toast('اكتب اسم الوجبة واختار الضباط والمكونات','error');return}const d=getDay(selectedDate,true);const mealId=uid('lunch-meal');ensureClosingOfficers(c,ids);for(const line of lunchDraft){const lineId=uid('lunch-line'),shareQty=line.qty/ids.length,total=line.total;ids.forEach(id=>d.meals.lunch.entries.push({id:uid('entry'),mealId,lineId,batchId:lineId,mealName:name,officerId:id,officerName:officerName(id),itemId:line.itemId,name:line.name,qty:shareQty,totalQty:line.qty,unit:line.unit,unitPrice:line.price,lineTotal:total,officerShare:total/ids.length,isTemporaryItem:!!line.isTemporaryItem}))}lunchDraft=[];lunchMealName='';lunchSelectedItemId='';save().then(()=>{renderPage();toast('تم تسجيل وجبة الغدا','success')})}else if(a==='delete-meal-batch'){const d=getDay(),line=d.meals[activeMeal].entries.find(x=>(x.batchId||x.id)===b.dataset.id);if(!line||!confirm('حذف تسجيل '+line.name+' من الوجبة بكل الضباط المرتبطين به؟'))return;d.meals[activeMeal].entries=d.meals[activeMeal].entries.filter(x=>(x.batchId||x.id)!==b.dataset.id);save();renderPage()}else if(a==='backup')backup();else if(a==='modal-close'){purchaseEditDraft=null;purchaseDraftLineEditIndex=null;mealOrderEditDraft=null;closeModal();}else if(a==='modal-backdrop'&&e.target===b)closeModal();else if(a==='delete-meal-entry'){const d=getDay();d.meals[activeMeal].entries=d.meals[activeMeal].entries.filter(x=>x.id!==b.dataset.id);save();renderPage()}else if(a==='edit-meal-entry')editMealEntry(b.dataset.id);else if(a==='edit-purchase-draft-line'){renderPurchaseDraftLineEditModal(n(b.dataset.index))}else if(a==='delete-purchase-line'){const line=purchaseDraft.lines[n(b.dataset.index)];if(!line||!confirm('إزالة '+line.name+' من فاتورة المشتريات الحالية؟'))return;purchaseDraft.lines.splice(n(b.dataset.index),1);renderPage()}else if(a==='edit-purchase'){editPurchase(b.dataset.id)}else if(a==='purchase-edit-add-line'){capturePurchaseEditForm();if(purchaseEditDraft){purchaseEditDraft.lines.push({id:uid('buy'),name:'',qty:1,unit:activeCommittee().units[0]||'مرة',total:0,kind:'item'});renderPurchaseEditModal()}}else if(a==='purchase-edit-remove-line'){capturePurchaseEditForm();const line=purchaseEditDraft?.lines[n(b.dataset.index)];if(!line||!confirm('إزالة '+(line.name||'البند')+' من الفاتورة الجاري تعديلها؟'))return;purchaseEditDraft.lines.splice(n(b.dataset.index),1);renderPurchaseEditModal()}else if(a==='pay-invoice')payInvoice(b.dataset.id);else if(a==='undo-invoice-payment')undoInvoicePayment(b.dataset.id);else if(a==='edit-cash')editCashMovement(b.dataset.id);else if(a==='delete-cash'){if(confirm('حذف الحركة النقدية؟')){c.cashMovements=c.cashMovements.filter(x=>x.id!==b.dataset.id);save();renderPage()}}else if(a==='delete-purchase'){if(confirm('حذف الفاتورة وكل ما يرتبط بها من مبالغ ظهرت في الصادر؟')){c.purchases=c.purchases.filter(x=>x.id!==b.dataset.id);save();renderPage()}}else if(a==='delete-item'){const x=c.items.find(i=>i.id===b.dataset.id);if(!x)return;const used=Object.values(c.days).some(d=>Object.values(d.meals||{}).some(m=>(m.entries||[]).some(e=>e.itemId===x.id)));if(!confirm(used?'الصنف مستخدم في سجلات سابقة. سيتم أرشفته وإخفاؤه من الاختيارات الجديدة مع الاحتفاظ بالتقارير. متأكد؟':'حذف الصنف نهائيًا؟'))return;if(used)x.active=false;else c.items=c.items.filter(i=>i.id!==x.id);save().then(()=>{renderPage();toast(used?'تمت أرشفة الصنف وحفظ سجلاته':'تم حذف الصنف','success')})}else if(a==='restore-item'){const x=c.items.find(i=>i.id===b.dataset.id);if(!x)return;x.active=true;save().then(()=>{renderPage();toast('تمت استعادة الصنف','success')})}else if(a==='delete-officer'){const o=c.officers.find(x=>x.id===b.dataset.id);if(!o)return;const used=Object.values(c.days).some(d=>Object.values(d.meals||{}).some(m=>(m.entries||[]).some(e=>e.officerId===o.id)))||c.cashMovements.some(x=>x.officerId===o.id)||(c.closingOfficerIds||[]).includes(o.id);if(!confirm(used?'الضابط مرتبط بوجبات أو تصديقات قديمة. سيتم أرشفته وإخفاؤه من الاختيارات الجديدة مع الاحتفاظ بتاريخه. متأكد؟':'حذف الضابط نهائيًا؟'))return;if(used){o.active=false;c.shiftOfficerIds=(c.shiftOfficerIds||[]).filter(id=>id!==o.id);selectedOfficers.delete(o.id)}else{c.officers=c.officers.filter(x=>x.id!==o.id);c.shiftOfficerIds=(c.shiftOfficerIds||[]).filter(id=>id!==o.id);selectedOfficers.delete(o.id)}save().then(()=>{renderPage();toast(used?'تمت أرشفة الضابط وحفظ سجلاته':'تم حذف الضابط','success')})}else if(a==='restore-officer'){const o=c.officers.find(x=>x.id===b.dataset.id);if(!o)return;o.active=true;save().then(()=>{renderPage();toast('تمت استعادة الضابط','success')})}else if(a==='edit-item'){const x=c.items.find(i=>i.id===b.dataset.id);if(!x)return;showModal(`<h3>تعديل الصنف</h3><form id="item-edit" data-id="${esc(x.id)}" class="form-grid"><div class="field span2"><label>اسم الصنف</label><input name="name" value="${esc(x.name)}" required></div><div class="field"><label>الوحدة</label><select name="unit">${unitOptions(x.unit)}</select></div><div class="field"><label>سعر الوحدة</label><input name="price" type="number" min="0" step="0.01" value="${esc(x.price||0)}" required></div><div class="field span3"><button class="btn primary" type="submit">حفظ</button></div></form>`)}else if(a==='edit-officer'){const x=c.officers.find(i=>i.id===b.dataset.id);if(x)showModal(`<h3>تعديل الضابط</h3><form id="officer-edit" data-id="${esc(x.id)}" class="form-grid"><div class="field"><label>الاسم</label><input name="name" value="${esc(x.name)}" required></div><div class="field"><label>الرتبة</label><input name="rank" value="${esc(x.rank||'')}"></div><div class="field span3"><button class="btn primary" type="submit">حفظ</button></div></form>`)}else if(a==='delete-unit'){const u=b.dataset.unit,used=c.items.filter(x=>x.unit===u),remaining=c.units.filter(x=>x!==u);if(!u||!c.units.includes(u))return;if(!remaining.length){toast('لا يمكن حذف آخر وحدة قياس.','error');return}if(used.length){showModal(`<h3>حذف وحدة ${esc(u)}</h3><p class="muted">الوحدة مرتبطة بـ ${used.length} صنف. اختار الوحدة البديلة لنقل الأصناف إليها قبل حذفها.</p><form id="unit-replace-save" data-unit="${esc(u)}" class="form-grid"><div class="field span3"><label>الوحدة البديلة</label><select name="replacement">${remaining.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select></div><div class="field span3"><button class="btn primary" type="submit">نقل الأصناف وحذف الوحدة</button><button class="btn" type="button" data-action="modal-close">إلغاء</button></div></form>`)}else if(confirm(`حذف وحدة ${u}؟`)){c.units=remaining;save();renderPage()}}else if(a==='reset-demo'){if(!confirm('استعادة بيانات العرض الأصلية؟ سيتم إلغاء التعديلات التي تمت في النسخة التجريبية.'))return;fetch('./assets/demo-data-v2.json',{cache:'no-store'}).then(r=>r.json()).then(x=>{db=x;purchaseDraft={lines:[]};reportFilter={from:'',to:'',active:false};selectedOfficers.clear();breakfastDraft=[];dinnerDraft=[];mealSelectedItemId='';lunchSelectedItemId='';lunchDraft=[];lunchMealName='';normalizeCommittee(activeCommittee());save();render();toast('تمت استعادة بيانات العرض','success')}).catch(()=>toast('تعذر تحميل بيانات العرض','error'))}else if(a==='start-clean'){if(!confirm('مسح الفواتير والوجبات والحركات التجريبية والبدء ببيانات فعلية؟ ستظل أسماء الضباط والوحدات والأصناف، وستُصفّر أسعار الوحدات.'))return;const c=activeCommittee();purchaseDraft={lines:[]};reportFilter={from:'',to:'',active:false};selectedOfficers.clear();breakfastDraft=[];dinnerDraft=[];mealSelectedItemId='';lunchSelectedItemId='';lunchDraft=[];lunchMealName='';c.days={};c.purchases=[];c.cashMovements=[];c.items.forEach(x=>x.price=0);db.settings.demoMode=false;save().then(()=>{render();toast('تم مسح بيانات العرض. يمكنك بدء التسجيل الفعلي الآن.','success')})}}
function handleChange(e){if(e.target.id==='purchase-line-unit')updatePurchaseUnitShortcuts(e.target);else if(e.target.matches?.('[data-lunch-edit-index]')){const select=e.target,item=itemById(select.value),row=select.closest('tr');if(item&&row){row.querySelector('[name=componentName]').value=item.name;row.querySelector('[name=componentUnit]').value=item.unit;row.querySelector('[name=componentPrice]').value=String(n(item.price||0));}}else if(e.target.id==='committee-select'){const previous=activeCommittee(),next=db.committees.find(x=>x.id===e.target.value);if(!next)return;if(previous.id!==next.id){purchaseEditDraft=null;closingPeriod={from:'',to:''};if(idleLockTimer)clearTimeout(idleLockTimer);idleLockTimer=null;syncUnlockedCommitteeId='';syncPassword='';pendingSyncDecision=null;closeModal();}db.activeCommitteeId=e.target.value;selectedOfficers.clear();breakfastDraft=[];dinnerDraft=[];mealSelectedItemId='';lunchSelectedItemId='';lunchDraft=[];lunchMealName='';purchaseDraft={lines:[]};save();render()}else if(e.target.id==='global-date'){selectedDate=e.target.value;renderPage()}else if(e.target.name==='itemId'){const x=itemById(e.target.value),u=$('#meal-unit-preview'),pr=$('#selected-item-price');if(u)u.value=x?x.unit:'تتحدد من الصنف';if(pr)pr.textContent=x?`${money(x.price||0)} / ${x.unit}`:'اختار الصنف';updateMealEstimate()}else if(e.target.id==='restore-file'||e.target.id==='recovery-restore-file'){if(db&&activeCommittee().status==='closed'){toast('اللجنة مقفولة للعرض فقط.','error');e.target.value='';return}restore(e.target.files?.[0]);}}
function updateMealEstimate(){const f=$('#meal-entry-add'),item=itemById(f?.querySelector('[name=itemId]')?.value),qty=n(f?.querySelector('[name=qty]')?.value),out=$('#selected-item-total'),price=$('#selected-item-price');if(out)out.textContent=item&&qty>0?money(qty*n(item.price||0)):'—';if(price)price.textContent=item?`${money(item.price||0)} / ${item.unit}`:'اختار الصنف'}
function updateLunchEstimate(){const f=$('#lunch-component-add'),item=itemById(f?.querySelector('[name=itemId]')?.value),qty=n(f?.querySelector('[name=qty]')?.value),out=$('#lunch-selected-total'),price=$('#lunch-unit-price');if(out)out.textContent=item&&qty>0?money(qty*n(item.price||0)):'—';if(price)price.textContent=item?`${money(item.price||0)} / ${item.unit}`:'اختار الصنف'}
function updateCustomItemEstimate(form){if(!form)return;const q=n(form.querySelector('[name=qty]')?.value),p=n(form.querySelector('[name=price]')?.value),m=form.dataset.customItemForm,out=$('#'+m+'-custom-total');if(out)out.textContent=q>0?money(q*p):'—'}
function updateCustomUnitShortcuts(input){const f=input.closest('[data-custom-item-form]');if(!f)return;const m=f.dataset.customItemForm,box=$('#'+m+'-custom-shortcuts');if(box)box.innerHTML=quantityShortcutsMarkup(activeCommittee(),cleanText(input.value)||'قطعة',m+'-custom-qty')}
function updatePurchaseUnitShortcuts(select){const box=$('#purchase-qty-shortcuts');if(box)box.innerHTML=quantityShortcutsMarkup(activeCommittee(),cleanText(select.value)||'قطعة','purchase-line-qty','set')}
function updateMealCartLine(mealKey,index,value){const draft=mealKey==='dinner'?dinnerDraft:breakfastDraft,line=draft[index];if(!line)return;line.qty=roundQuantity(Math.max(0,n(value)));line.total=line.qty*n(line.price);const count=[...selectedOfficers].filter(id=>(activeCommittee().shiftOfficerIds||[]).includes(id)).length,lineTotal=$(`#meal-cart-line-total-${mealKey}-${index}`),lineShare=null,grand=$(`#meal-cart-total-${mealKey}`),grandShare=$(`#meal-cart-total-share-${mealKey}`),total=draft.reduce((s,x)=>s+n(x.qty)*n(x.price),0);if(lineTotal)lineTotal.textContent=money(line.total);if(grand)grand.textContent=money(total);if(grandShare)grandShare.textContent=count?money(ceilWhole(total/count)):'—'}
function handleInput(e){const el=e.target;if(['breakfast-item-search','dinner-item-search','lunch-item-search','meal-item-search'].includes(el.id)){const results=$(`#${el.id}-results`),q=norm(el.value);if(results){results.hidden=!q;let count=0;$$('.item-search-option',results).forEach(b=>{const show=norm(b.textContent).includes(q);b.style.display=show?'flex':'none';if(show)count++});let empty=results.querySelector('.item-search-empty');if(!count&&!empty){empty=document.createElement('div');empty.className='item-search-empty muted';empty.textContent='لا توجد أصناف مطابقة';results.append(empty)}if(empty)empty.hidden=count>0;}if(el.id==='lunch-item-search'){lunchSelectedItemId='';const f=$('#lunch-component-add');if(f?.querySelector('[name=itemId]'))f.querySelector('[name=itemId]').value='';updateLunchEstimate();}if(el.id==='meal-item-search'){mealSelectedItemId='';const f=$('#meal-entry-add');if(f?.querySelector('[name=itemId]'))f.querySelector('[name=itemId]').value='';updateMealEstimate();}return;}if(el.closest?.('[data-custom-item-form]')&&(el.name==='qty'||el.name==='price'))updateCustomItemEstimate(el.closest('[data-custom-item-form]'));else if(el.name==='unit'&&el.closest?.('[data-custom-item-form]'))updateCustomUnitShortcuts(el);else if(el.name==='qty'&&el.closest?.('#meal-entry-add'))updateMealEstimate();else if(el.name==='qty'&&el.closest?.('#lunch-component-add'))updateLunchEstimate();else if(el.classList?.contains('meal-cart-qty'))updateMealCartLine(el.dataset.meal,n(el.dataset.index),el.value);else if(el.id==='shift-search'){const q=norm(el.value);$$('.officer-chip').forEach(r=>r.style.display=norm(r.textContent).includes(q)?'flex':'none')}else if(el.name==='mealName'){lunchMealName=el.value}else if(el.id==='shift-roster-search'){const q=norm(el.value);$$('.shift-roster-option').forEach(r=>r.style.display=norm(r.textContent).includes(q)?'flex':'none')}else if(el.id==='items-search'){const q=norm(el.value);$$('[data-item-row]').forEach(r=>r.style.display=norm(r.dataset.itemRow).includes(q)?'table-row':'none')}else if(el.id==='officer-search'){const q=norm(el.value);$$('[data-officer-row]').forEach(r=>r.style.display=norm(r.dataset.officerRow).includes(q)?'table-row':'none')}}
async function handleSubmit(e){const f=e.target;if(!f?.id&&!f?.dataset?.formKind)return;e.preventDefault();if(lockedForms.has(f))return;lockedForms.add(f);const controls=[...(f.querySelectorAll?.('button[type=submit],input[type=submit]')||[])];controls.forEach(x=>{x.disabled=true;x.dataset.wasDisabled='0'});try{await handleSubmitCore(e)}catch(err){console.error('form submit failed',err);toast('حصل خطأ أثناء الحفظ. راجع البيانات وحاول مرة أخرى.','error')}finally{lockedForms.delete(f);controls.forEach(x=>{if(x.dataset.wasDisabled==='0')x.disabled=false;delete x.dataset.wasDisabled})}}
async function handleSubmitCore(e){const f=e.target;if(!f.id&&!f.dataset.formKind)return;e.preventDefault();const fd=new FormData(f),c=activeCommittee();if(c.status==='closed'&&!(c.syncCode&&syncUnlockedCommitteeId===c.id)&&!['report-filter','closing-period-filter','committee-new'].includes(f.id)){toast('اللجنة مقفولة للعرض فقط. افتحها بكلمة مرورها للتعديل.','error');return}if(f.id==='committee-new'){const name=cleanText(fd.get('name')),startDate=fd.get('startDate'),endDate=fd.get('endDate'),closeDate=fd.get('closeDate');if(!name||!validDate(startDate)||(endDate&&!validDate(endDate))||(endDate&&endDate<startDate)||(closeDate&&!validDate(closeDate))||(closeDate&&c.startDate&&closeDate<c.startDate)||db.committees.some(x=>norm(x.name)===norm(name))){toast('راجع اسم اللجنة والتواريخ وتأكد أن الاسم غير مكرر','error');return}const now=new Date().toISOString();db.committees.forEach(x=>{if(x.status!=='closed'){x.status='closed';x.closedAt=now;if(x.id===c.id&&closeDate)x.endDate=closeDate}});const next={id:uid('committee'),name,startDate,endDate:endDate||'',officers:c.officers.map(x=>({...x})),shiftOfficerIds:[],closingOfficerIds:[],units:[...c.units],items:c.items.map(x=>({...x})),purchases:[],cashMovements:[],days:{},positionCash:null,positionStock:null,positionUpdatedAt:'',status:'active',createdAt:now};db.committees.push(next);db.activeCommitteeId=next.id;selectedDate=startDate;selectedOfficers.clear();breakfastDraft=[];dinnerDraft=[];lunchDraft=[];lunchMealName='';mealSelectedItemId='';lunchSelectedItemId='';purchaseDraft={lines:[]};reportFilter={from:'',to:'',active:false};closingPeriod={from:'',to:''};await save();closeModal();page='meals';render();toast('تم حفظ اللجنة السابقة وبدء لجنة جديدة. الحسابات بدأت من الصفر.','success')}
else if(f.id==='position-save'){const stock=Number(fd.get('positionStock'));if(!Number.isFinite(stock)||stock<0){toast('اكتب قيمة صحيحة للجرد','error');return}c.positionStock=stock;c.positionUpdatedAt=new Date().toISOString();await save();renderPage();toast('تم تحديث موقف اللجنة','success')}
else if(f.id==='closing-period-filter'){const from=fd.get('from'),to=fd.get('to');if(!validDate(from)||!validDate(to)||from>to){toast('راجع تاريخ بداية ونهاية الفترة','error');return}closingPeriod={from,to};renderPage()}
else if(f.id==='closing-add-officer'){const officerId=fd.get('officerId');if(!c.officers.some(o=>o.id===officerId)){toast('اختار ضابطًا من قاعدة البيانات','error');return}c.closingOfficerIds||=[];if(c.closingOfficerIds.includes(officerId)){toast('الضابط مضاف بالفعل','error');return}c.closingOfficerIds.push(officerId);await save();renderPage();toast('تمت إضافة الضابط لتقفيل اللجنة','success')}
else if(f.id==='unit-replace-save'){const oldUnit=f.dataset.unit,replacement=fd.get('replacement');if(!c.units.includes(oldUnit)||!c.units.includes(replacement)||oldUnit===replacement){toast('اختار وحدة بديلة صحيحة','error');return}c.items.filter(x=>x.unit===oldUnit).forEach(x=>x.unit=replacement);c.units=c.units.filter(x=>x!==oldUnit);await save();closeModal();renderPage();toast('تم نقل الأصناف وحذف الوحدة','success')}
else if(f.id==='shift-roster-save'){c.shiftOfficerIds=fd.getAll('shiftOfficerIds').filter(id=>c.officers.some(o=>o.id===id));selectedOfficers.clear();await save();closeModal();renderPage();toast('تم حفظ قائمة ضباط الشيفت','success')}
else if(f.id==='meal-entry-add'){const officerIds=[...selectedOfficers].filter(id=>(c.shiftOfficerIds||[]).includes(id));if(!officerIds.length&&fd.get('officerId'))officerIds.push(fd.get('officerId'));const item=itemById(fd.get('itemId')),qty=n(fd.get('qty'));if(!officerIds.length||!item||qty<=0){toast('اختار ضابطًا واحدًا على الأقل والصنف والكمية','error');return}const batchId=uid('batch'),d=getDay(selectedDate,true),total=qty*n(item.price||0),shareQty=qty/officerIds.length,shareCost=total/officerIds.length;ensureClosingOfficers(c,officerIds);officerIds.forEach(id=>d.meals[activeMeal].entries.push({id:uid('entry'),batchId,officerId:id,officerName:officerName(id),itemId:item.id,name:item.name,qty:shareQty,totalQty:qty,unit:item.unit,unitPrice:n(item.price||0),lineTotal:total,officerShare:shareCost}));await save();mealSelectedItemId='';renderPage();toast('تم تسجيل الوجبة للمجموعة','success')}
else if(f.id==='lunch-meal-edit'){
 const day=c.days[f.dataset.date],mealId=f.dataset.id,oldEntries=day?.meals?.lunch?.entries?.filter(e=>lunchMealKey(e)===mealId)||[],name=cleanText(fd.get('mealName')),ids=[...new Map(oldEntries.map(e=>[e.officerId,{id:e.officerId,name:e.officerName||officerName(e.officerId)}])).values()],itemIds=fd.getAll('componentItemId'),names=fd.getAll('componentName'),units=fd.getAll('componentUnit'),quantities=fd.getAll('componentQty'),prices=fd.getAll('componentPrice');
 if(!day||!oldEntries.length||!name||!ids.length||!itemIds.length||itemIds.length!==quantities.length||itemIds.length!==names.length||itemIds.length!==units.length||itemIds.length!==prices.length){toast('راجع اسم الوجبة والمكونات والكميات','error');return}
 const lines=itemIds.map((itemId,i)=>{
  const item=itemId?c.items.find(x=>x.id===itemId):null,componentName=cleanText(names[i])||(item?.name||''),unit=cleanText(units[i])||(item?.unit||''),qty=n(quantities[i]),price=Number(prices[i]);
  if((itemId&&!item)||!componentName||!unit||qty<=0||!Number.isFinite(price)||price<0)return null;
  return {itemId:item?item.id:'',name:componentName,unit,qty,price,isTemporaryItem:!item};
 });
 if(lines.some(x=>!x)){toast('راجع اسم كل مكون ووحدته وكميته وسعره','error');return}
 day.meals.lunch.entries=day.meals.lunch.entries.filter(e=>lunchMealKey(e)!==mealId);
 lines.forEach(line=>{const lineId=uid('lunch-line'),total=line.qty*line.price;ids.forEach(officer=>day.meals.lunch.entries.push({id:uid('entry'),mealId,lineId,batchId:lineId,mealName:name,officerId:officer.id,officerName:officer.name,itemId:line.itemId,name:line.name,qty:line.qty/ids.length,totalQty:line.qty,unit:line.unit,unitPrice:line.price,lineTotal:total,officerShare:total/ids.length,isTemporaryItem:line.isTemporaryItem}))});
 await save();closeModal();renderPage();toast('تم تعديل وجبة الغدا ومكوناتها','success')
}

else if(f.id==='meal-order-edit'){
 const draft=mealOrderEditDraft,mealKey=f.dataset.meal,id=f.dataset.id,date=f.dataset.date,day=c.days[date];
 const names=fd.getAll('lineName'),batchIds=fd.getAll('lineBatchId'),itemIds=fd.getAll('lineItemId'),units=fd.getAll('lineUnit'),qtys=fd.getAll('lineQty'),prices=fd.getAll('linePrice'),temporary=fd.getAll('lineTemporary');
 if(!draft||draft.id!==id||draft.mealKey!==mealKey||!day||!['breakfast','dinner'].includes(mealKey)||!names.length||names.length!==batchIds.length||names.length!==itemIds.length||names.length!==units.length||names.length!==qtys.length||names.length!==prices.length||names.length!==temporary.length){toast('راجع بيانات الفاتورة','error');return}
 const lines=names.map((name,i)=>({batchId:String(batchIds[i]||uid('meal-line')),itemId:String(itemIds[i]||''),name:cleanText(name),unit:cleanText(units[i]),qty:n(qtys[i]),price:n(prices[i]),isTemporaryItem:temporary[i]==='1'}));
 if(lines.some(line=>!line.name||!line.unit||line.qty<=0||!Number.isFinite(line.price)||line.price<0)){toast('راجع اسم كل صنف ووحدته وكميته وسعره','error');return}
 const oldEntries=day.meals[mealKey].entries.filter(e=>(e.orderId||e.batchId||e.id)===id);
 if(!oldEntries.length){toast('الفاتورة لم تعد موجودة','error');return}
 const oldByOfficerLine=new Map(oldEntries.map(e=>[(e.batchId||e.id)+'|'+e.officerId,e]));
 const officers=draft.officers;
 if(!officers.length){toast('الفاتورة لا تحتوي على ضباط مسجلين','error');return}
 day.meals[mealKey].entries=day.meals[mealKey].entries.filter(e=>(e.orderId||e.batchId||e.id)!==id);
 lines.forEach(line=>{
  const batchId=line.batchId||uid('meal-line'),lineTotal=line.qty*line.price;
  officers.forEach(officer=>{
   const previous=oldByOfficerLine.get(batchId+'|'+officer.id);
   day.meals[mealKey].entries.push({...previous,id:previous?.id||uid('entry'),orderId:id,batchId,officerId:officer.id,officerName:officer.name,itemId:line.itemId,name:line.name,qty:roundQuantity(line.qty/officers.length),totalQty:roundQuantity(line.qty),unit:line.unit,unitPrice:line.price,lineTotal,officerShare:lineTotal/officers.length,isTemporaryItem:line.isTemporaryItem||!line.itemId});
  });
 });
 const ok=await save();if(!ok)return;mealOrderEditDraft=null;closeModal();renderPage();toast('تم تعديل فاتورة '+MEALS[mealKey]+' بنجاح','success')
}

else if(f.id==='custom-meal-item-add'){const m=f.dataset.meal||'breakfast',name=cleanText(fd.get('itemName')),unit=cleanText(fd.get('unit')),price=Number(fd.get('price')),qty=n(fd.get('qty'));if(!['breakfast','dinner'].includes(m)||!name||!unit||!Number.isFinite(price)||price<0||qty<=0){toast('راجع اسم الصنف والوحدة والسعر والكمية','error');return}const draft=m==='dinner'?dinnerDraft:breakfastDraft,q=roundQuantity(qty);draft.unshift({itemId:'',name,unit,price,qty:q,total:q*price,isTemporaryItem:true});manualItemModes[m]=false;renderPage();toast('تمت إضافة الصنف المؤقت للفاتورة','success')}
else if(f.id==='lunch-component-add'){const qty=n(fd.get('qty'));if(f.hasAttribute('data-custom-item-form')){const name=cleanText(fd.get('itemName')),unit=cleanText(fd.get('unit')),price=Number(fd.get('price'));if(!name||!unit||!Number.isFinite(price)||price<0||qty<=0){toast('راجع اسم المكون والوحدة والسعر والكمية','error');return}const q=roundQuantity(qty);lunchDraft.push({itemId:'',name,qty:q,unit,price,total:q*price,isTemporaryItem:true});manualItemModes.lunch=false;renderPage();toast('تمت إضافة المكون المؤقت للوجبة','success');return}const item=itemById(fd.get('itemId'));if(!item||qty<=0){toast('اختار مكونًا واكتب كمية صحيحة','error');return}const q=roundQuantity(qty);lunchDraft.push({itemId:item.id,name:item.name,qty:q,unit:item.unit,price:n(item.price||0),total:q*n(item.price||0),isTemporaryItem:false});lunchSelectedItemId='';renderPage()}
else if(f.id==='lunch-name-save'){toast('اكتب اسم الوجبة ثم أضف المكونات واضغط تسجيل وجبة الغدا','success')}
else if(f.id==='meal-entry-edit'){const id=f.dataset.id;let found=null;for(const d of Object.values(c.days))for(const m of Object.values(d.meals))found||=m.entries.find(x=>x.id===id);const officerId=fd.get('officerId'),qty=n(fd.get('qty'));if(!found||!c.officers.some(o=>o.id===officerId)||qty<=0){toast('راجع الضابط والكمية','error');return}if(found){found.officerId=officerId;found.officerName=officerName(officerId);found.qty=qty;await save();closeModal();renderPage();toast('تم تعديل التسجيل','success')}}
else if(f.id==='purchase-line-add'){const name=String(fd.get('name')||'').trim(),qty=n(fd.get('qty')),total=n(fd.get('total'));if(!name||qty<=0||total<0||!c.units.includes(fd.get('unit'))){toast('راجع اسم البند والكمية والوحدة والإجمالي','error');return}purchaseDraft.lines.push({id:uid('buy'),name,qty,unit:fd.get('unit'),total,kind:fd.get('kind')==='petty'?'petty':'item'});renderPage()}
else if(f.id==='purchase-draft-line-edit'){const index=n(f.dataset.index),line=purchaseDraft.lines[index],name=cleanText(fd.get('name')),qtyValue=fd.get('qty'),qty=n(qtyValue),unit=cleanText(fd.get('unit')),totalValue=fd.get('total'),total=n(totalValue),kind=fd.get('kind');if(!line||!name||!Number.isFinite(Number(qtyValue))||qty<=0||!c.units.includes(unit)||!Number.isFinite(Number(totalValue))||total<0||!['item','petty'].includes(kind)){toast('راجع اسم البند والكمية والوحدة والإجمالي والنوع','error');return}Object.assign(line,{name,qty:roundQuantity(qty),unit,total,kind});purchaseDraftLineEditIndex=null;closeModal();renderPage();toast('تم تعديل بند الفاتورة الحالية','success')}
else if(f.id==='purchase-save'){const date=fd.get('date'),total=purchaseDraft.lines.reduce((s,x)=>s+n(x.total),0),cashPaid=n(fd.get('cashPaid'));if(!purchaseDraft.lines.length||cashPaid<0||cashPaid>total||!validDate(date)){toast('راجع الفاتورة والمبلغ المدفوع','error');return}c.purchases.push({id:uid('invoice'),date,supplier:String(fd.get('supplier')||'').trim(),invoiceNo:String(fd.get('invoiceNo')||'').trim(),lines:purchaseDraft.lines.map(x=>({...x})),total,cashPaid,credit:total-cashPaid,payments:[]});purchaseDraft={lines:[]};await save();renderPage();toast('تم حفظ الفاتورة. المدفوع ظهر في الصادر','success')}
else if(f.id==='purchase-edit'){
 const p=c.purchases.find(x=>x.id===f.dataset.id),date=fd.get('date'),supplier=String(fd.get('supplier')||'').trim(),invoiceNo=String(fd.get('invoiceNo')||'').trim();
 const names=fd.getAll('lineName'),ids=fd.getAll('lineId'),qtys=fd.getAll('lineQty'),units=fd.getAll('lineUnit'),totals=fd.getAll('lineTotal'),kinds=fd.getAll('lineKind');
 if(!p||!validDate(date)||!names.length||names.length!==qtys.length||names.length!==units.length||names.length!==totals.length||names.length!==kinds.length){toast('راجع بيانات الفاتورة وبنودها','error');return}
 const lines=names.map((name,i)=>({id:String(ids[i]||uid('buy')),name:cleanText(name),qty:n(qtys[i]),unit:cleanText(units[i]),total:n(totals[i]),kind:kinds[i]==='petty'?'petty':'item'}));
 if(lines.some(x=>!x.name||x.qty<=0||!x.unit||x.total<0)){toast('راجع اسم كل بند وكميته ووحدته وإجماليه','error');return}
 const total=lines.reduce((s,x)=>s+x.total,0),paid=n(p.cashPaid)+(p.payments||[]).reduce((s,x)=>s+n(x.amount),0);
 if(total+0.001<paid){toast('إجمالي الفاتورة لا يمكن أن يقل عن المبلغ الذي تم سداده بالفعل','error');return}
 Object.assign(p,{date,supplier,invoiceNo,lines,total,credit:Math.max(0,total-paid)});
 await save();purchaseEditDraft=null;closeModal();renderPage();toast('تم تعديل الفاتورة مع الحفاظ على سجل السداد','success')
}
else if(f.id==='invoice-payment'){const p=c.purchases.find(x=>x.id===f.dataset.id);if(p){const amount=n(fd.get('amount')),date=fd.get('date'),paid=n(p.cashPaid)+(p.payments||[]).reduce((s,x)=>s+n(x.amount),0),due=p.total-paid;if(amount<=0||amount>due||!validDate(date)){toast('راجع قيمة السداد','error');return}p.payments.push({id:uid('payment'),date,amount});await save();closeModal();renderPage();toast('تم تسجيل السداد في الصادر','success')}}
else if(f.id==='cash-movement-edit'){const x=c.cashMovements.find(x=>x.id===f.dataset.id),amount=n(fd.get('amount')),description=cleanText(fd.get('description')),type=fd.get('type'),date=fd.get('date'),officer=type==='in'?getOrCreateOfficer(fd.get('officerName'),fd.get('officerId')||''):null,officerId=officer?.id||'';if(!x||amount<=0||!description||!['in','out'].includes(type)||!validDate(date)){toast('راجع بيانات الحركة','error');return}Object.assign(x,{amount,description,type,date,officerId,officerName:officer?officer.name:''});await save();closeModal();renderPage();toast('تم تعديل الحركة','success')}
else if(f.id==='cash-movement-add'){const amount=n(fd.get('amount')),description=cleanText(fd.get('description')),type=fd.get('type');if(amount<=0||!description||!['in','out'].includes(type)||!validDate(selectedDate)){toast('راجع نوع الحركة والبيان والمبلغ والتاريخ','error');return}const officer=type==='in'?getOrCreateOfficer(fd.get('officerName'),fd.get('officerId')||''):null,officerId=officer?.id||'';c.cashMovements.push({id:uid('cash'),date:selectedDate,type,description,amount,officerId,officerName:officer?officer.name:''});await save();renderPage();toast('تم تسجيل الحركة','success')}
else if(f.id==='item-add'){const name=cleanText(fd.get('name'));if(!name){toast('اكتب اسم الصنف','error');return}if(c.items.some(x=>norm(x.name)===norm(name))){toast('الصنف موجود بالفعل','error');return}const unit=fd.get('unit'),price=n(fd.get('price'));if(!c.units.includes(unit)||!Number.isFinite(price)||price<0){toast('راجع وحدة الصنف والسعر','error');return}c.items.push({id:uid('item'),name,unit,price,active:true});await save();renderPage();toast('تمت إضافة الصنف للقائمة الموحدة','success')}
else if(f.id==='item-edit'){const x=c.items.find(x=>x.id===f.dataset.id);if(x){const name=cleanText(fd.get('name'));if(!name||c.items.some(i=>i.id!==x.id&&norm(i.name)===norm(name))){toast('اكتب اسمًا صحيحًا وغير مكرر','error');return}if(!c.units.includes(fd.get('unit'))||!Number.isFinite(n(fd.get('price')))||n(fd.get('price'))<0){toast('اختر وحدة صحيحة وسعرًا غير سالب','error');return}x.name=name;x.unit=fd.get('unit');x.price=n(fd.get('price'));await save();closeModal();renderPage();toast('تم تعديل الصنف','success')}}
else if(f.id==='unit-add'){const name=cleanText(fd.get('name'));if(!name){toast('اكتب اسم الوحدة','error');return}if(c.units.some(x=>norm(x)===norm(name))){toast('الوحدة موجودة بالفعل','error');return}c.units.push(name);await save();renderPage();toast('تمت إضافة الوحدة','success')}
else if(f.id==='unit-edit'){const old=f.dataset.unit,name=cleanText(fd.get('name'));if(!c.units.includes(old)||!name||name.length>80||c.units.some(x=>x!==old&&norm(x)===norm(name))){toast('اكتب اسم وحدة صحيحًا وغير مكرر','error');return}const i=c.units.indexOf(old);c.units[i]=name;c.items.filter(x=>x.unit===old).forEach(x=>x.unit=name);await save();closeModal();renderPage();toast('تم تعديل اسم الوحدة','success')}
else if(f.id==='officer-add'){const name=cleanText(fd.get('name'));if(!name){toast('اكتب اسم الضابط','error');return}if(officerNameExists(c,name)){toast('الاسم موجود بالفعل أو يختلف فقط في المسافات. اكتب اسمًا يميّزه.','error');return}c.officers.push({id:uid('officer'),name,rank:String(fd.get('rank')||'').trim(),active:true});await save();renderPage();toast('تمت إضافة الضابط','success')}
else if(f.id==='officer-edit'){const x=c.officers.find(x=>x.id===f.dataset.id);if(x){const name=cleanText(fd.get('name'));if(!name||officerNameExists(c,name,x.id)){toast('اكتب اسمًا صحيحًا وغير مكرر. الاسم المسجل لا يُقبل مع اختلاف المسافات فقط.','error');return}x.name=name;x.rank=cleanText(fd.get('rank'));await save();closeModal();renderPage();toast('تم تعديل الاسم','success')}}
else if(f.id==='committee-info'){const name=cleanText(fd.get('name')),startDate=fd.get('startDate'),endDate=fd.get('endDate');if(!name||(startDate&&!validDate(startDate))||(endDate&&!validDate(endDate))||(startDate&&endDate&&startDate>endDate)){toast('راجع اسم اللجنة وتواريخ الفترة','error');return}c.name=name;c.startDate=startDate;c.endDate=endDate;await save();render();toast('تم حفظ بيانات اللجنة','success')}
else if(f.id==='report-filter'){const from=fd.get('from'),to=fd.get('to');if((from&&!validDate(from))||(to&&!validDate(to))||(from&&to&&from>to)){toast('تاريخ البداية يجب أن يسبق تاريخ النهاية','error');return}reportFilter={from,to,active:true};if(fd.get('preset')==='week')reportFilter={from:addDays(selectedDate,-6),to:selectedDate,active:true};else if(fd.get('preset')==='all')reportFilter={from:'',to:'',active:true};renderPage()}}
function addDays(date,amount){const d=new Date((date||todayISO())+'T12:00:00');d.setDate(d.getDate()+amount);return d.toLocaleDateString('en-CA')}
$('#mobile-menu').addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
document.addEventListener('click',handleClick);document.addEventListener('change',handleChange);document.addEventListener('input',handleInput);document.addEventListener('submit',handleSubmit);
(async function boot(){await load();if(db)render()})()
