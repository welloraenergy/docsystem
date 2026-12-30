import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { encodePreset, decodePreset } from '../preset-online-sync.js';
import { originalPresetTerms, validatePresetTerms, resolvePresetTerms } from '../preset-shared.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const short = 'Lot 12\nJalan Industri\nSelangor';
const long = 'Lot 12\nBlock A\nIndustrial Park\nJalan Industri & Utama\nShah Alam\nSelangor';
const more = long + '\nMalaysia';

const cases = [
 ['preset-quotation.html', {field:'address'}, ['address']],
 ['preset-quotation.html', {}, ['facilityAddress'], 'facilityAddress'],
 ['preset-quotation.html', {}, ['pickupAddress'], 'pickupAddress'],
 ['preset-quotation.html', {}, ['returnAddress'], 'returnAddress'],
 ['preset-po.html', {poField:'vendorAddress'}, ['fields','vendorAddress']],
 ['preset-po.html', {poField:'fulfillmentAddress'}, ['fields','fulfillmentAddress']],
 ['preset-do.html', {group:'collection',key:'address'}, ['collection','address']],
 ['preset-do.html', {group:'deliverTo',key:'address'}, ['deliverTo','address']],
 ['preset-return.html', {group:'collection',key:'address'}, ['collection','address']],
 ['preset-return.html', {group:'deliverTo',key:'address'}, ['deliverTo','address']],
 ['preset-invoice.html', {group:'client',key:'address'}, ['client','address']],
 ['preset-cipl.html', {group:'consignee',key:'address'}, ['consignee','address']],
 ['preset-cipl.html', {group:'delivery',key:'address'}, ['delivery','address']],
 ['preset-cipl.html', {group:'collection',key:'address'}, ['collection','address']],
 ['preset-grn.html', {group:'deliveryTo',key:'address'}, ['deliveryTo','address']],
 ['preset-grn.html', {group:'collection',key:'address'}, ['collection','address']],
 ['preset-grn.html', {group:'billTo',key:'address'}, ['billTo','address']],
 ['index.html', {field:'address'}, ['fieldValues','address']],
 ['index.html', {field:'extra_001'}, ['fieldValues','extra_001']]
];

for (const [file, dataset, path, id=''] of cases) {
 const source = read(file);
 const start = source.indexOf("document.addEventListener('input',e=>");
 assert(start >= 0, file);
 const end = source.indexOf('});',start)+3;
 let input, renders=0;
 const state = path.length===2 ? {[path[0]]:{}} : {};
 const document = {addEventListener(type, handler){ assert.equal(type,'input'); input=handler; }};
 const render=()=>{renders++;};
 runInNewContext(source.slice(start,end),{document,state,doc:state,render,renderPreview:render,drawRows(){}});
 assert(input,file);
 for(const address of [short,long,more,short,'']){
  // A textarea's native Enter/paste/delete produces an input event with its
  // entire updated value; the production handler must not truncate that value.
  const target={dataset,id,value:address,matches(selector){
   if(selector==='[data-date-picker]')return false;
   return selector.includes('address')||selector.includes('Address');
  },setSelectionRange(){}};
  input({target});
  assert.equal(target.value,address,file+' editor');
  assert.equal(path.reduce((value,key)=>value[key],state),address,file+' state');
  const restored=decodePreset(JSON.parse(JSON.stringify(encodePreset(state))));
  assert.equal(path.reduce((value,key)=>value[key],restored),address,file+' saved/reopened');
 }
 assert.equal(renders,5,file+' preview update');
}

for(const file of new Set(cases.map(c=>c[0]).concat('preset-terms.html'))){
 const source=read(file);
 assert.match(source,/field-sizing:content;height:auto;min-height:80px;max-height:none/,file+' expandable field');
 assert.doesNotMatch(source,/data-address-max-lines|addressMaxLines|lines\.slice\(0,3\)/,file+' no line cap');
}
for(const family of ['cipl','grn']){
 assert.match(read('preset-'+family+'.html'),new RegExp('\\.'+family+'-address-lines\\{[^}]*min-height:12mm;overflow-wrap:anywhere\\}'),family+' expandable preview');
}

const terms=originalPresetTerms('quotation','rental3');
terms.defaults.facilityAddress=more;
const restored=validatePresetTerms(JSON.parse(JSON.stringify(terms)),'quotation');
assert.equal(restored.defaults.facilityAddress,more);
assert.equal(resolvePresetTerms('{facilityAddress}',restored.defaults),more);
console.log('PASS: '+cases.length+' address bindings; 3/6/7-line input, shrink, clear, serialization, preview update, and configured facility address.');
