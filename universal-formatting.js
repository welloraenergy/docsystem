// Shared editor and one toolbar per top-level window. Storage stays compatible
// with existing shortcode strings; ordinary fields retain their native controls.
(() => {
 const SELECTORS = [
 '#notes','#documentTerms','#companyInfo','#companyFooter','#docTitle','#tplTitle',
 '#sig1','#sig2','#sig3','#sigName1','#sigName2','#sigName3',
 '[data-panel-text]','[data-preset-header-field]:not([data-preset-header-field="logo"])',
 '[data-prop="title"]','[data-prop="body"]',
 '[data-ri][data-key="description"]','[data-ri][data-key="remarks"]',
 '[data-table][data-key="description"]','[data-row][data-col="description"]','[data-row][data-key="description"]',
 '[data-array="items"][data-key="description"]','[data-field="statement"]',
 '[data-field="notes"]','[data-field="comments"]','[data-field="certification"]','[data-field="packingDetails"]','[data-field="docTitle"]','[data-field="headingLines"]',
 '#terms','#ticketComments','[data-quote-extra-title]','[data-quote-extra-body]','textarea[data-quote-replace]',
 '[data-po-extra-title]','[data-po-extra-body]','textarea[data-term]','[data-vendor-ack]',
 '[data-invoice-extra-note]','#comments','[data-group="fields"][data-key="comments"]',
 '[data-group="fields"][data-key="certification"]',
 '[data-field="reason"]','[data-field="terms"]'
 ].join(',');
 const fonts = ['Arial','Georgia','Verdana','Tahoma','Courier New','Times New Roman'];
 const tags = /\[(\/?)(b|i|u|mark|size|font|color)(?:=([^\]\r\n]+))?\]/gi;
 const escape = s => String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 // The existing safe renderer understands these same shortcodes. A stack
 // handles nested styles, and unbalanced legacy tags remain literal.
 function markup(value) {
  const source=String(value??''); let out='', pos=0, stack=[];
  for(const m of source.matchAll(tags)){
   out+=escape(source.slice(pos,m.index)).replace(/\r\n?|\n/g,'<br>');
   pos=m.index+m[0].length;
   const closing=m[1],name=m[2].toLowerCase(),arg=m[3];
   const simple={b:['<strong>','</strong>'],i:['<em>','</em>'],u:['<u>','</u>'],mark:['<span style="background-color:#ffeb3b">','</span>']};
   let pair=simple[name];
   if(name==='size'&&/^\d{1,2}$/.test(arg||''))pair=['<span style="font-size:'+Math.max(6,Math.min(36,+arg))+'pt">','</span>'];
   if(name==='font'&&fonts.includes(arg))pair=['<span style="font-family:'+arg+'">','</span>'];
   if(name==='color'&&/^#[a-f0-9]{6}$/i.test(arg||''))pair=['<span style="color:'+arg+'">','</span>'];
   if(closing&&stack.at(-1)?.name===name){out+=stack.pop().end;continue}
   if(!closing&&pair&&source.slice(pos).toLowerCase().includes('[/'+name+']')){out+=pair[0];stack.push({name,end:pair[1]});continue}
   out+=escape(m[0]);
  }
  return out+escape(source.slice(pos)).replace(/\r\n?|\n/g,'<br>')+stack.reverse().map(x=>x.end).join('');
 }
 function hex(color){
  let m=String(color).match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
  return m?'#'+m.slice(1).map(n=>Number(n).toString(16).padStart(2,'0')).join(''):/^#[a-f0-9]{6}$/i.test(color)?color:'';
 }
 function serial(editor){
  function children(node){return [...node.childNodes].map((child,i)=>{
    let s=visit(child);
    if(child.nodeType===1&&/^(DIV|P)$/.test(child.tagName)&&i>0&&node.childNodes[i-1]?.nodeName!=='BR')s='\n'+s;
    return s;
   }).join('')}
  function visit(n){
   if(n.nodeType===3)return n.data.replace(/\u00a0/g,' ');
   if(n.nodeType!==1)return '';
   if(n.tagName==='BR')return '\n';
   if(/^(DIV|P)$/.test(n.tagName)&&n.innerHTML==='<br>')return '';
   if(/^(SCRIPT|STYLE|IFRAME|OBJECT|IMG)$/.test(n.tagName))return '';
   let s=children(n),st=n.style,wrap=(key,arg)=>{if(s)s='['+key+(arg?'='+arg:'')+']'+s+'[/'+key+']'};
   if(n.matches('b,strong')||st.fontWeight==='bold'||+st.fontWeight>=600)wrap('b');
   if(n.matches('i,em')||st.fontStyle==='italic')wrap('i');
   if(n.matches('u')||st.textDecorationLine.includes('underline')||st.textDecoration.includes('underline'))wrap('u');
   if(n.matches('mark')||st.backgroundColor&&!['transparent','rgba(0, 0, 0, 0)'].includes(st.backgroundColor))wrap('mark');
   const font=st.fontFamily.replace(/["']/g,'');
   if(fonts.includes(font))wrap('font',font);
   if(/^\d+pt$/.test(st.fontSize))wrap('size',parseInt(st.fontSize,10));
   const color=hex(st.color||n.getAttribute('color')||'');if(color)wrap('color',color);
   return s;
  }
  return editor.innerHTML==='<br>'?'':children(editor);
 }
 const own = window === window.parent || !(() => {try{return window.parent.DocFormatting||window.parent.document.querySelector('script[src*="universal-formatting.js"]')||window.parent.document.getElementById('presetWorkspaceFrame')}catch{return false}})();
 const host = own ? window : window.parent;
 let active=null,range=null,bar=null,position=()=>{};
 const contexts=new Map();
 function eligible(field){return field.matches('textarea,input:not([type]),input[type="text"]')&&field.matches(SELECTORS)&&!field.readOnly&&!field.disabled}
 function contextVisible(doc){
  try{let win=doc.defaultView;if(!win)return false;
   while(win!==host){const frame=win.frameElement;if(!frame||!frame.isConnected||frame.contentDocument!==win.document||!frame.getClientRects().length||frame.ownerDocument.defaultView.getComputedStyle(frame).visibility==='hidden')return false;win=win.parent}
   return true;
  }catch{return false}
 }
 function canEdit(e){return !!(e?.isConnected&&e.contentEditable==='true'&&e.getClientRects().length&&e.ownerDocument.defaultView.getComputedStyle(e).visibility!=='hidden'&&contextVisible(e.ownerDocument))}
 function saveRange(editor){
  const selection=editor.ownerDocument.getSelection();
  if(selection.rangeCount&&editor.contains(selection.anchorNode)&&editor.contains(selection.focusNode))return selection.getRangeAt(0).cloneRange();
  return null;
 }
 function styleState(command){
  try {return active.ownerDocument.queryCommandState(command)}catch{return false}
 }
 function refresh(){
  if(!bar)return;
  const ready=canEdit(active);
  if(!ready){active=null;range=null}
  let available=false;
  for(const [doc,editors] of contexts){
   if(!doc.defaultView||(doc!==document&&doc.defaultView.frameElement?.contentDocument!==doc)){contexts.delete(doc);continue}
   if(contextVisible(doc)&&editors.some(canEdit))available=true;
  }
  const shouldHide=!available&&!ready;
  if(bar.hidden!==shouldHide)bar.hidden=shouldHide;
  if(!shouldHide)position();
  for(const btn of bar.querySelectorAll('button')){
   btn.disabled=!ready;
   btn.setAttribute('aria-pressed',String(ready&&styleState(btn.dataset.format)));
  }
 }
 function apply(command){
  if(!canEdit(active)||!['bold','italic','underline'].includes(command))return false;
  const doc=active.ownerDocument,sel=doc.getSelection(),priorRange=range;
  active.focus({preventScroll:true});
  if(priorRange&&active.contains(priorRange.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(priorRange)}
  if(!saveRange(active))return false;
  try {
   const ok=doc.execCommand(command,false,null);
   if(ok){active.dispatchEvent(new Event('input',{bubbles:true}));range=saveRange(active);refresh()}
   return ok;
  }catch{return false}
 }
 if(own){
  const style=document.createElement('style');
  style.textContent=`
  .doc-format-toolbar{position:fixed;z-index:999;top:var(--doc-format-top,0px);left:50%;transform:translateX(-50%);display:flex;gap:5px;align-items:center;padding:5px 8px;background:#fff;color:#152439;border:1px solid #cbd5e1;border-radius:0 0 8px 8px;box-shadow:0 2px 6px #0002;width:max-content;max-width:calc(100vw - 12px)}
  @media(max-width:767px),(pointer:coarse){.doc-format-toolbar{border-radius:9px;box-shadow:0 2px 12px #0003}.doc-format-toolbar button{min-width:44px;min-height:44px}}
  .doc-format-toolbar[hidden]{display:none!important}
  .doc-format-toolbar button{min-width:38px;min-height:38px;font:600 16px Arial,sans-serif!important;background:#fff!important;color:#172435!important;border:1px solid #cbd5e1!important;border-radius:5px;padding:5px!important}
  .doc-format-toolbar button[aria-pressed=true]{background:#dbeafe!important;border-color:#2563eb!important;color:#174393!important}
  .doc-format-toolbar button:disabled{opacity:.45}
  @media print{.doc-format-toolbar{display:none!important}}
  `;
  document.head.append(style);
  bar=document.createElement('div');bar.className='doc-format-toolbar';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','Text formatting');bar.hidden=true;
  for(const [cmd,label,title] of [['bold','B','Bold (Ctrl/Cmd+B)'],['italic','I','Italic (Ctrl/Cmd+I)'],['underline','U','Underline (Ctrl/Cmd+U)']]){
   const b=document.createElement('button');b.type='button';b.dataset.format=cmd;b.textContent=label;b.title=title;b.setAttribute('aria-label',title);b.setAttribute('aria-pressed','false');
   if(cmd==='italic')b.style.setProperty('font-style','italic','important');
   if(cmd==='underline')b.style.textDecoration='underline';
   b.addEventListener('pointerdown',e=>e.preventDefault());b.addEventListener('click',()=>apply(cmd));bar.append(b);
  }
  document.body.append(bar);
  position=()=>{
   if(bar.hidden)return;
   const vv=window.visualViewport;
   const mobile=matchMedia('(max-width:767px),(pointer:coarse)').matches;
   const h=document.querySelector('body>header');
   const top=mobile?Math.max(0,(vv?.offsetTop||0)+(vv?.height||innerHeight)-bar.offsetHeight-8):h&&h.getClientRects().length?Math.max(0,h.getBoundingClientRect().bottom):0;
   const center=(vv?.offsetLeft||0)+(vv?.width||innerWidth)/2;
   const y=Math.round(top)+'px',x=Math.round(center)+'px';
   if(bar.style.getPropertyValue('--doc-format-top')!==y)bar.style.setProperty('--doc-format-top',y);
   if(bar.style.left!==x)bar.style.left=x;
  };
  addEventListener('scroll',position,{passive:true});addEventListener('resize',position);
  window.visualViewport?.addEventListener('scroll',position,{passive:true});
  window.visualViewport?.addEventListener('resize',position);
  if(window.ResizeObserver){const ro=new ResizeObserver(position);ro.observe(bar);const header=document.querySelector('body>header');if(header)ro.observe(header)}
  position();
  window.DocFormatting={
   select(editor){active=editor;range=editor?saveRange(editor):null;refresh()},
   update(editor){if(active===editor){const r=saveRange(editor);if(r)range=r;refresh()}},
   hide(){active=null;range=null;refresh()},
   register(doc,editors){contexts.set(doc,editors);refresh()},
   unregister(doc){contexts.delete(doc);if(active?.ownerDocument===doc){active=null;range=null}refresh()},
   apply
  };
 }
 const bridge={select:editor=>host.DocFormatting?.select(editor),update:editor=>host.DocFormatting?.update(editor),hide:()=>host.DocFormatting?.hide(),apply:command=>host.DocFormatting?.apply(command),register:(doc,editors)=>host.DocFormatting?.register(doc,editors),unregister:doc=>host.DocFormatting?.unregister(doc)};
 const css=document.createElement('style');
 css.textContent=`
 .doc-format-source{display:none!important}
 .doc-rich-field{box-sizing:border-box;width:100%;min-width:0;border:1px solid #94a3b8;border-radius:5px;background:#fff;color:#000;font:inherit;font-weight:normal;padding:8px;white-space:pre-wrap;overflow-wrap:anywhere;overflow:auto;min-height:36px;scroll-margin-top:110px}
 @media(max-width:767px),(pointer:coarse){.doc-rich-field{scroll-margin-bottom:80px}html{scroll-padding-bottom:80px}}
 /* White editor surfaces must not inherit the dark workspace's !important text palette.
    Legacy colour shortcodes stay intact in storage and document rendering. */
 .doc-rich-field[contenteditable][role="textbox"]{background:#fff!important}
 .doc-rich-field[contenteditable][role="textbox"],.doc-rich-field[contenteditable][role="textbox"] *{color:#000!important;-webkit-text-fill-color:#000!important}
 .doc-rich-field::selection,.doc-rich-field *::selection{background:#bfdbfe;color:#000}
 .doc-rich-field[data-multiline=true]{min-height:60px;resize:vertical}
 .doc-rich-field:focus{outline:2px solid #317cb4;outline-offset:0}
 .doc-rich-field[contenteditable=false]{opacity:.55}
 .doc-rich-field:empty:before{content:attr(data-placeholder);color:#64748b;-webkit-text-fill-color:#64748b;pointer-events:none}
 .doc-rich-field mark,.paper mark{background:#ffeb3b;color:inherit;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .panel-inline-tools,.heading-format-controls{display:none!important}
 @media print{.doc-rich-field{display:none!important}}
 `;
 document.head.append(css);
 const entries=new Map();
 function upgrade(field){
  if(entries.has(field)||!eligible(field))return;
  const ed=document.createElement('div');ed.className='doc-rich-field';ed.contentEditable=String(!field.matches(':disabled')&&!field.readOnly);ed.setAttribute('role','textbox');
  const multi=field.tagName==='TEXTAREA';ed.dataset.multiline=String(multi);ed.setAttribute('aria-multiline',String(multi));
  ed.setAttribute('aria-label',field.getAttribute('aria-label')||field.closest('label')?.textContent.trim()||'Formatted text');
  ed.dataset.placeholder=field.placeholder||'';ed.spellcheck=field.spellcheck;
  if(multi&&field.rows>3)ed.style.minHeight=(field.rows*18+16)+'px';
  ed.innerHTML=markup(field.value);
  // Keep the original input and its value API for all existing save/render code.
  const desc=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field),'value');
  let syncing=false;
  Object.defineProperty(field,'value',{configurable:true,get(){return desc.get.call(this)},set(value){desc.set.call(this,value);if(!syncing&&ed.isConnected&&serial(ed)!==desc.get.call(this))ed.innerHTML=markup(desc.get.call(this))}});
  field.classList.add('doc-format-source');
  // Preset item tables use display:block!important with ID selectors. A
  // cascading class rule alone cannot hide the backing storage control.
  field.style.setProperty('display','none','important');
  field.setAttribute('aria-hidden','true');field.tabIndex=-1;
  field.after(ed);entries.set(field,ed);
  ed.addEventListener('focus',()=>bridge.select(ed));
  ed.addEventListener('input',e=>{
   e.stopPropagation();
   const next=serial(ed);
   if(next===field.value)return;
   syncing=true;field.value=next;field.dispatchEvent(new Event('input',{bubbles:true}));syncing=false;
   bridge.update(ed);
  });
  ed.addEventListener('blur',()=>field.dispatchEvent(new Event('change',{bubbles:true})));
  ed.addEventListener('keydown',e=>{
   if(!multi&&e.key==='Enter'){e.preventDefault();return}
   if(e.isComposing||e.altKey||e.shiftKey||!(e.ctrlKey||e.metaKey))return;
   const command={b:'bold',i:'italic',u:'underline'}[e.key.toLowerCase()];
   if(command){bridge.select(ed);if(bridge.apply(command))e.preventDefault()}
  });
  // Keep native clipboard shortcuts. Only sanitise pasted content to plain
  // text, avoiding external HTML/style injection and preserving native undo.
  ed.addEventListener('paste',e=>{if(!e.clipboardData)return;e.preventDefault();let text=e.clipboardData.getData('text/plain');if(!multi)text=text.replace(/[\r\n]+/g,' ');document.execCommand('insertText',false,text)});
  ed.addEventListener('drop',e=>e.preventDefault());
 }
 function scan(){
  for(const [field,ed] of entries){
   if(!field.isConnected){ed.remove();entries.delete(field);continue}
   if(ed.hidden!==field.hidden)ed.hidden=field.hidden;
   const enabled=String(!field.matches(':disabled')&&!field.readOnly);if(ed.contentEditable!==enabled)ed.contentEditable=enabled;
  }
  document.querySelectorAll(SELECTORS).forEach(upgrade);
  bridge.register(document,[...entries.values()]);
 }
 let queued=false;
 new MutationObserver(records=>{if(queued||records.every(r=>r.target.nodeType===1&&r.target.closest('.doc-format-toolbar')))return;queued=true;requestAnimationFrame(()=>{queued=false;scan()})}).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','readonly','hidden','class','style']});
 if(!own)host.addEventListener('load',scan,{once:true});
 document.addEventListener('focusin',e=>{
  if(e.target.closest('.doc-format-toolbar,.doc-rich-field'))return;
  if(e.target.matches('input,textarea,select')){if([...entries.values()].some(x=>canEdit(x)))bridge.select(null);else bridge.hide()}
  else if(!e.target.closest('button'))bridge.hide();
 });
 document.addEventListener('selectionchange',()=>{const e=document.activeElement;if(e?.matches('.doc-rich-field'))bridge.update(e)});
 document.addEventListener('click',e=>{if(!e.target.closest('.doc-format-toolbar,.doc-rich-field,input,textarea,select,label')&&e.target.closest('button,a,[data-page]'))bridge.hide()});
 addEventListener('pagehide',()=>bridge.unregister(document));
 scan();
})();
