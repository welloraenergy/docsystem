// Shared, safe rendering for Business Profile preset headers.
// Both Quotation and PO use the same saved presetHeader and global placeholders.
const safe = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
function formatEscapedText(value){
 const source=String(value??'');
 const token=/\[(\/?)(b|i|u|mark|size|font|color)(?:=([^\]\r\n]+))?\]/gi;
 const parts=[...source.matchAll(token)];
 const stack=[],pairs=new Map();
 const style=(name,arg)=>{
  if(name==='b'&&!arg)return ['<strong>','</strong>'];
  if(name==='i'&&!arg)return ['<em>','</em>'];
  if(name==='u'&&!arg)return ['<u>','</u>'];
  if(name==='mark'&&!arg)return ['<mark style="background:#ffeb3b;color:inherit;print-color-adjust:exact;-webkit-print-color-adjust:exact">','</mark>'];
  if(name==='size'&&/^\d{1,2}$/.test(arg||''))return ['<span style="font-size:'+Math.max(6,Math.min(36,Number(arg)))+'pt">','</span>'];
  if(name==='font'&&/^(Arial|Georgia|Verdana|Tahoma|Courier New|Times New Roman)$/.test(arg||''))return ['<span style="font-family:'+arg+'">','</span>'];
  if(name==='color'&&/^#[0-9a-f]{6}$/i.test(arg||''))return ['<span style="color:'+arg+'">','</span>'];
  return null;
 };
 for(const m of parts){
  const name=m[2].toLowerCase();
  if(!m[1]){const tags=style(name,m[3]);if(tags)stack.push({name,m,tags})}
  else if(!m[3]&&stack.at(-1)?.name===name){const entry=stack.pop();pairs.set(entry.m.index,entry.tags[0]);pairs.set(m.index,entry.tags[1])}
 }
 let result='',pos=0;
 for(const m of parts){result+=source.slice(pos,m.index)+(pairs.get(m.index)??m[0]);pos=m.index+m[0].length}
 return result+source.slice(pos);
}
export function richPresetText(value){return formatEscapedText(safe(value))}

// Clone only the requested visible-text range, retaining inline markup even
// when both ends fall inside the same bold, italic or underline element.
export function cloneRichTextSlice(root,start,end){
 const walker=root.ownerDocument.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 const nodes=[];let node,total=0;
 while(node=walker.nextNode()){nodes.push({node,start:total,end:total+node.length});total+=node.length}
 const range=root.ownerDocument.createRange();
 const point=(offset)=>{const entry=nodes.find(n=>offset<=n.end)||nodes.at(-1);return [entry.node,Math.max(0,Math.min(entry.node.length,offset-entry.start))]};
 if(start<=0||!nodes.length)range.setStart(root,0);else range.setStart(...point(start));
 if(end>=total||!nodes.length)range.setEnd(root,root.childNodes.length);else range.setEnd(...point(end));
 let fragment=range.cloneContents(),ancestor=range.commonAncestorContainer;
 if(ancestor.nodeType===Node.TEXT_NODE)ancestor=ancestor.parentNode;
 while(ancestor!==root){const wrapper=ancestor.cloneNode(false);wrapper.append(fragment);fragment=root.ownerDocument.createDocumentFragment();fragment.append(wrapper);ancestor=ancestor.parentNode}
 return fragment;
}
// Split lettered clauses after rendering the complete shortcode string, not
// before: a single formatting span can cover multiple lettered items.
export function richPresetLetteredParts(value){
 const root=document.createElement('div');root.innerHTML=richPresetText(value);
 const raw=root.textContent;
 const markers=[...raw.matchAll(/(?:^|\s)(\(?([a-z])\)\s)/gi)];
 if(!markers.some(m=>m[2].toLowerCase()==='a')||!markers.some(m=>m[2].toLowerCase()==='b'))return null;
 const starts=markers.map(m=>m.index+m[0].length-m[1].length);
 const slice=(start,end)=>{
  while(start<end&&/\s/.test(raw[start]))start++;
  while(end>start&&/\s/.test(raw[end-1]))end--;
  if(start===end)return '';
  const box=document.createElement('div');box.append(cloneRichTextSlice(root,start,end));return box.innerHTML;
 };
 return {intro:slice(0,starts[0]),items:starts.map((start,i)=>{
  const html=slice(start,starts[i+1]??raw.length);
  // Keep existing (a), (b) presentation for plain a), b) markers.
  const box=document.createElement('div');box.innerHTML=html;
  const w=document.createTreeWalker(box,NodeFilter.SHOW_TEXT);const first=w.nextNode();
  if(first&&/^[a-z]\)/i.test(first.data))first.data='('+first.data;
  return box.innerHTML;
 })};
}

function webLink(value) {
 const label=String(value??'').trim();if(!label)return '';
 try {
  const url=new URL(/^https?:\/\//i.test(label)?label:'https://'+label);
  if(['http:','https:'].includes(url.protocol)&&url.hostname.includes('.')&&!/\s/.test(label))return '<a href="'+safe(url.href)+'" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none">'+safe(label)+'</a>';
 } catch {}
 return safe(label);
}
export function sharedPresetSlot(slot, company={}, config={}, globals={}) {
 const defaults={logo:'{logo}',name:'{companyName}',details:'{companyInfo}'};
 const source=config[slot]===undefined?defaults[slot]:String(config[slot]??'');
 if(!source.trim())return '';
 const sizeValue=Number(config[slot+'Size']);
 const size=Number.isFinite(sizeValue)&&sizeValue>=6&&sizeValue<=36?sizeValue:(slot==='name'?13:slot==='details'?8:10);
 const font=['Arial','Georgia','Verdana','Tahoma','Courier New','Times New Roman'].includes(config[slot+'Font'])?config[slot+'Font']:'Arial';
 const align=['left','center','right'].includes(config[slot+'Align'])?config[slot+'Align']:'left';
 const color=/^#[0-9a-fA-F]{6}$/.test(String(config[slot+'Color']||''))?config[slot+'Color']:(slot==='name'?'#081527':'#111111');
 const variables={...globals,...(company.placeholders||{})};
 const values={
  logo:company.logo||'',companyName:company.name||'',companyname:company.name||'',
  companyInfo:company.info||'',doctype:company.documentTitle||'',
  documentTitle:company.documentTitle||'',docno:company.documentNumber||'',
  docdate:company.documentDate||'',page:String(company.page||1)
 };
 const keys=[];
 const marked=source.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g,(match,key)=>{
  const exists=Object.hasOwn(values,key)||Object.hasOwn(variables,key);
  if(!exists)return match;
  keys.push(key);return 'DOCSYSTEM_SAFE_PLACEHOLDER_'+(keys.length-1)+'_END';
 });
 return '<div class="preset-header-slot" style="font-family:'+font+';font-size:'+size+'pt;text-align:'+align+';color:'+color+';white-space:pre-wrap">'+richPresetText(marked).replace(/DOCSYSTEM_SAFE_PLACEHOLDER_(\d+)_END/g,(_,n)=>{
  const key=keys[Number(n)];
  if(key==='logo')return company.logo?'<img src="'+safe(company.logo)+'" alt="Company logo" style="width:'+Math.max(10,Math.min(70,Number(config.logoWidth)||35))+'mm;max-width:100%;height:auto">':'';
  const value=Object.hasOwn(values,key)?values[key]:variables[key];
  return key==='website'?webLink(value):richPresetText(String(value??'').replace(/\[\/?size(?:=\d{1,2})?\]/gi,''));
 })+'</div>';
}

export function expandPresetText(source,company={},globals={}) {
 const variables={...globals,...(company.placeholders||{})};
 const builtins={
  companyName:company.name||'',companyname:company.name||'',
  companyInfo:company.info||'',doctype:company.documentTitle||'',
  documentTitle:company.documentTitle||'',docno:company.documentNumber||'',
  docdate:company.documentDate||'',page:String(company.page||1)
 };
 let result=String(source??'');
 const seen=new Set();
 for(let pass=0;pass<4;pass++){
  if(seen.has(result))break;
  seen.add(result);
  const next=result.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g,(match,key)=>{
   if(Object.hasOwn(builtins,key))return String(builtins[key]??'');
   if(Object.hasOwn(variables,key))return String(variables[key]??'');
   return match;
  });
  if(next===result)break;
  result=next;
 }
 return result;
}

// Protected original terms; shared by the configuration editor and document presets.
const quotationTermsOriginal=[
  {
    "id": "q1",
    "title": "Purchase Order and Ordering Requirements",
    "body": "A formal Purchase Order (\"PO\") must be issued to Wellora Energy Sdn. Bhd. (1690936-D) prior to any preparation, dispatch, mobilisation, or load-out of the rental equipment. All POs shall be addressed to: Wellora Energy Sdn. Bhd. (1690936-D), Lot 38, Block D, 2nd Floor, Lazenda Centre, Jalan Okk Abdullah, 87000 W.P. Labuan, Malaysia.",
    "enabled": true
  },
  {
    "id": "q2",
    "title": "Correspondence",
    "body": "All correspondence and documentation relating to this quotation shall be addressed to Wellora Energy Sdn. Bhd. (1690936-D).",
    "enabled": true
  },
  {
    "id": "q3",
    "title": "Wellora Energy's Designated Facility Address",
    "body": "{facilityAddress}",
    "enabled": true
  },
  {
    "id": "q4",
    "title": "Equipment Availability and Price Adjustment",
    "body": "All quoted equipment is subject to availability at the time the order is placed. Any subsequent variation in the quantity of equipment required or the rental period may result in a corresponding adjustment to the quoted rates and/or charges.",
    "enabled": true
  },
  {
    "id": "q5",
    "title": "Mobilisation, Demobilisation, Load Out and Backload",
    "body": "All expenses incurred in connection with the mobilisation, demobilisation, load out, and backload of equipment between Wellora Energy's designated facility and the Client's nominated location shall be under the Client's expense. Such costs may include, but are not limited to, transportation, trucking, crane and/or forklift services, cargo baskets, pallets, and other related logistics. If such services are required to be provided by Wellora Energy, these expenses shall be charged on a reimbursable basis at the actual documented cost plus fifteen percent (15%).",
    "enabled": true
  },
  {
    "id": "q6",
    "title": "Rental Commencement and Completion",
    "body": "The rental period shall begin on the date the equipment leaves Wellora Energy's designated facility and shall remain in effect until the equipment has been returned to the same location and formally accepted by Wellora Energy. The commencement and return dates shall be determined based on the duly completed and signed Wellora Energy's Delivery Ticket (\"DT\") and Return Ticket (\"RT\") by the Client or its authorised representative. Where such documentation is unavailable or has not been duly signed, Wellora Energy's records shall be deemed conclusive for the purpose of determining the rental period.",
    "enabled": true
  },
  {
    "id": "q7",
    "title": "Acceptance",
    "body": "The Client shall be deemed to have accepted the equipment in its delivered condition upon the duly signed DT by the Client or its authorised representative.",
    "enabled": true
  },
  {
    "id": "q8",
    "title": "Post-Rental Inspection",
    "body": "Upon return of the equipment, Wellora Energy shall conduct a post-rental inspection equivalent to the pre-rental inspection specifications. Any inspection related costs shall be chargeable to the Client at the actual documented cost plus fifteen percent (15%).",
    "enabled": true
  },
  {
    "id": "q9",
    "title": "Repair, Maintenance and Redress",
    "body": "Equipment returned following the rental period that requires repair, maintenance, refurbishment, redress, or connection repair shall be subject to additional charges. Such charges shall be calculated based on the actual documented cost incurred by Wellora Energy plus fifteen percent (15%).",
    "enabled": true
  },
  {
    "id": "q10",
    "title": "Handling and Material Handling Equipment",
    "body": "Where applicable, all costs relating to equipment handling and the use of Material Handling Equipment (\"MHE\") in connection with inspection, repair, maintenance, redress, or other post-rental activities shall be borne by the Client. If such services are required to be provided by Wellora Energy, these expenses shall be charged on a reimbursable basis at the actual documented cost plus fifteen percent (15%).",
    "enabled": true
  },
  {
    "id": "q11",
    "title": "Loss or Damage to Equipment",
    "body": "The Client shall remain responsible for the equipment throughout the rental period and shall be liable for any loss or damage to the equipment. Any repair, refurbishment, replacement, transportation, handling, or other costs arising from such loss or damage shall be charged to the Client based on the actual documented cost plus fifteen percent (15%), unless stated in the quotation otherwise.",
    "enabled": true
  },
  {
    "id": "q12",
    "title": "Consumables",
    "body": "(a) New single-legged slings supplied, if requested by the Client, shall be treated as direct sale items and charged at cost plus fifteen percent (15%).\n(b) Thread protectors lost or damaged shall be replaced at the Client's cost, charged at cost plus fifteen percent (15%).\n(c) Plastic pallets, where required, shall be treated as direct sale items and charged at cost plus fifteen percent (15%).",
    "enabled": true
  },
  {
    "id": "q13",
    "title": "Taxes, Duties and Other Statutory Charges",
    "body": "All quoted rates and prices are exclusive of any applicable taxes, levies, duties, withholding taxes, bank charges, or other statutory charges. Any such charges shall be borne by the Client. Where importation or exportation of equipment is required, all associated costs, including customs duties, taxes, port charges, clearance fees, and related expenses, shall be reimbursed by the Client at the actual documented cost plus fifteen percent (15%) handling fee. Where applicable, Sales and Service Tax (\"SST\") shall be imposed at the prevailing statutory rate, currently six percent (6%).",
    "enabled": true
  },
  {
    "id": "q14",
    "title": "Cancellation and Minimum Rental Commitment",
    "body": "Should the Client cancel the order after issuance of the PO, the Client shall be liable for a minimum rental charge equivalent to {minDays} days together with reimbursement of all costs and expenses already incurred by Wellora Energy in connection with the order. Such costs may include, but are not limited to, inspection, repair, mobilisation, freight, trucking, lifting services, and other logistics or preparation costs.",
    "enabled": true
  },
  {
    "id": "q15",
    "title": "Minimum Rental Period",
    "body": "A minimum rental period of {minDays} days shall apply to all equipment rented under this quotation. The Client shall be liable for the rental charges for the full minimum rental period of {minDays} days regardless of the actual period of equipment usage or early return.",
    "enabled": true
  },
  {
    "id": "q16",
    "title": "Payment Terms",
    "body": "Payment for rental equipment shall be made within {paymentDays} days from the date of the invoice. Invoice shall be billed monthly.",
    "enabled": true
  },
  {
    "id": "q17",
    "title": "Late Payment",
    "body": "A late payment charge of {interestRate} per {interestBasis} shall apply to any outstanding amount remaining unpaid after the expiry of the agreed {paymentDays} days payment period.",
    "enabled": true
  },
  {
    "id": "q18",
    "title": "Quotation Validity",
    "body": "This quotation shall remain valid for {validityDays} days from the quotation date stated herein, unless otherwise agreed in writing.",
    "enabled": true
  }
];
export function originalPresetTerms(family,presetId,invoiceNotes=[]){
 if(family==='purchase-order')return {defaults:{},statements:invoiceNotes.map(t=>({id:'po'+t.number,title:t.title,body:t.number===2?'{fulfillmentAddress}':t.number===3?'{fulfillmentDate}':t.number===4?'{fulfillmentInstructions}':t.number===6?'(a) Contact Name: {welloraContactName}\n(b) Contact Number: {welloraContactPhone}\n(c) Contact Email: {welloraContactEmail}':t.clauses?t.clauses.map(c=>'('+c.label.replace(/[^a-z]/gi,'')+') '+c.sourceText).join('\n'):t.sourceText||'',enabled:true}))};
 if(!['quotation','invoice'].includes(family)){
  const initial={'salary-payslip':[{id:'statement',title:'',body:'This document is generated electronically, no signature required',enabled:true}],'goods-received-note':[{id:'acknowledgement',title:'',body:'We acknowledge receipt of the above items in good order.',enabled:true}]}[family]||[];
  return {defaults:{},statements:initial};
 }
 if(family==='quotation')return {statements:presetId==='consumable'?[]:JSON.parse(JSON.stringify(quotationTermsOriginal)),defaults:{minDays:30,paymentDays:30,validityDays:30,interestRate:10,interestBasis:'annum',facilityAddress:''}};
 return {statements:invoiceNotes.map(n=>({id:'i'+n.no,title:'',body:(n.no==='1'?[n.title,...n.lines].join('\n'):n.text).replace(/(Account No:\s*)([^\n]+)/i,'$1{bankAccount}').replace('seven (7) days','{queryDays}').replace('thirty (30) days','{paymentDays}').replace('2% per month','{interestRate}% per {interestBasis}'),enabled:true})),defaults:{queryDays:7,paymentDays:30,interestRate:2,interestBasis:'month'}};
}
export function presetTermsTokens(family){return family==='purchase-order'?['fulfillmentAddress','fulfillmentDate','fulfillmentInstructions','welloraContactName','welloraContactPhone','welloraContactEmail']:[]}
export function presetNotesText(cfg,exclude=[]){return cfg.statements.filter(s=>s.enabled&&!exclude.includes(s.id)).map(s=>[s.title?'[b]'+s.title+'[/b]:':'',s.body].filter(Boolean).join(' ')).filter(Boolean).join('\n')}
export function validatePresetTerms(value,family){
 if(!value||!Array.isArray(value.statements)||value.statements.length>100||!value.defaults||typeof value.defaults!=='object'||Array.isArray(value.defaults))throw Error('Expected statements array (maximum 100) and defaults object.');
 const keys=!['quotation','invoice'].includes(family)?[]:family==='invoice'?['queryDays','paymentDays','interestRate','interestBasis']:['minDays','paymentDays','validityDays','interestRate','interestBasis','facilityAddress'];
 if(Object.keys(value.defaults).some(k=>!keys.includes(k))||keys.some(k=>!Object.hasOwn(value.defaults,k)))throw Error('Default fields must match this preset.');
 const defaults={};for(const k of keys){const v=value.defaults[k];if(k==='interestBasis'){if(!['day','month','annum'].includes(v))throw Error('Invalid interest basis.');}else if(k==='facilityAddress'){if(typeof v!=='string'||v.length>2000||v.split(/\r?\n/).length>3)throw Error('Invalid facility address.');}else if(typeof v!=='number'||!Number.isFinite(v)||v<0||(k!=='interestRate'&&(!Number.isInteger(v)||v<1||v>999999)))throw Error('Invalid '+k);defaults[k]=v;}
 const ids=new Set();const statements=value.statements.map(s=>{if(!s||typeof s.id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(s.id)||ids.has(s.id)||typeof s.title!=='string'||s.title.length>300||typeof s.body!=='string'||s.body.length>12000||typeof s.enabled!=='boolean')throw Error('Invalid or duplicate statement.');ids.add(s.id);for(const m of s.body.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g))if(!keys.includes(m[1])&&!presetTermsTokens(family).includes(m[1])&&!(family==='invoice'&&m[1]==='bankAccount'))throw Error('Unknown field: '+m[1]);return {id:s.id,title:s.title,body:s.body,enabled:s.enabled};});
 if(JSON.stringify({statements,defaults}).length>180000)throw Error('Terms configuration is too large.');return {statements,defaults};
}
export function resolvePresetTerms(body,tokens){return String(body||'').replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g,(m,k)=>Object.hasOwn(tokens,k)?String(tokens[k]):m)}
