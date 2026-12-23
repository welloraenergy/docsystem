from playwright.sync_api import sync_playwright
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
import os
os.chdir(Path(__file__).resolve().parents[1])
class H(SimpleHTTPRequestHandler):
 def do_GET(self):
  if self.path.startswith('/fixture'):
   self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(b'''<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/preset-typography.css"><style>@media screen{.form-only .preset-terms-list{background:#171717!important;color:#f5f5f5!important}.preset-terms-list > div,.preset-terms-list strong,.preset-terms-list label,.preset-terms-list div{color:#f5f5f5!important}}</style><header style="position:sticky;top:0;height:40px">Header</header><label>Notes<textarea id="notes">First line</textarea></label><label>Qty<input id="qty" type="number" value="5"></label><textarea data-panel-text="header:0">[b]Hello[/b]</textarea><table class="preset-item-editor"><tbody><tr><td><textarea id="quoteDescription" data-table="rental" data-key="description">Quote text</textarea></td><td><input id="quoteQty" type="number" value="3"></td></tr></tbody></table><table id="itemsEditor"><tbody><tr><td><textarea id="invoiceDescription" data-row="0" data-col="description">Invoice text</textarea></td></tr></tbody></table><table id="itemEditor"><tbody><tr><td><textarea id="ticketDescription" data-row="0" data-col="description">Ticket text</textarea></td></tr></tbody></table><div class="form-only"><div class="preset-terms-list" id="statementList"><div><label>Heading<input id="statementHeading" data-quote-extra-title value="Heading"></label><label>Statement<textarea id="statementBody" data-quote-extra-body>[b]Bold[/b] [i]Italic[/i] [u]Underlined[/u] [color=#ffffff]Legacy[/color]</textarea></label></div></div></div><div class="paper"></div><iframe src="/child"></iframe><div style="height:1000px"></div><script src="/universal-formatting.js"></script>''');return
  if self.path.startswith('/child'):
   self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(b'''<!doctype html><textarea data-prop="body">Template text</textarea><script src="/universal-formatting.js"></script>''');return
  super().do_GET()
server=ThreadingHTTPServer(('127.0.0.1',0),H);Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':390,'height':844})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(f'http://127.0.0.1:{server.server_port}/fixture')
 page.wait_for_selector('#notes + .doc-rich-field')
 # regression: actual preset stylesheet must not reveal the backing control
 for width in [390,1280]:
  page.set_viewport_size({'width':width,'height':844})
  for field in ['quoteDescription','invoiceDescription','ticketDescription']:
   source=page.locator('#'+field)
   rich=page.locator('#'+field+' + .doc-rich-field')
   assert source.is_hidden(),f'{field} source visible at {width}px'
   assert rich.count()==1 and rich.is_visible(),f'{field} rich editor missing at {width}px'
  assert page.locator('#quoteQty').is_visible()
 page.set_viewport_size({'width':390,'height':844})
 page.evaluate("""()=>{document.querySelector('.preset-item-editor tbody').insertAdjacentHTML('beforeend','<tr><td><textarea id="newDescription" data-table="rental" data-key="description">New text</textarea></td></tr>')}""")
 page.wait_for_selector('#newDescription + .doc-rich-field')
 assert page.locator('#newDescription').is_hidden()
 assert page.locator('#newDescription + .doc-rich-field').count()==1
 # Mobile dock must exist before focus and follow scroll/viewport changes.
 page.wait_for_selector('.doc-format-toolbar')
 assert page.locator('[data-format=bold]').is_disabled()
 page.evaluate("window.scrollTo(0,document.body.scrollHeight)")
 page.wait_for_function("""()=>{const r=document.querySelector('.doc-format-toolbar').getBoundingClientRect();return r.bottom<=innerHeight&&r.bottom>=innerHeight-12}""")
 page.set_viewport_size({'width':390,'height':480})
 page.wait_for_function("""()=>{const r=document.querySelector('.doc-format-toolbar').getBoundingClientRect();return r.bottom<=innerHeight&&r.bottom>=innerHeight-12}""")
 page.set_viewport_size({'width':390,'height':844})
 page.evaluate("window.scrollTo(0,0)")
 # selection and keyboard
 ed=page.locator('#notes + .doc-rich-field');ed.click();page.keyboard.press('Control+a');page.keyboard.press('Control+b')
 assert page.locator('#notes').input_value()=='[b]First line[/b]',page.locator('#notes').input_value()
 assert page.locator('.doc-format-toolbar button[data-format=bold]').get_attribute('aria-pressed')=='true'
 page.keyboard.press('Control+i');assert '[i]' in page.locator('#notes').input_value()
 page.keyboard.press('Control+u');assert '[u]' in page.locator('#notes').input_value()
 assert page.locator('.doc-format-toolbar button').count()==3
 assert page.locator('.doc-format-toolbar button').evaluate_all("(buttons)=>buttons.map(b=>b.dataset.format)")==['bold','italic','underline']
 page.locator('[data-format=underline]').click();assert '[u]' not in page.locator('#notes').input_value(),page.locator('#notes').input_value()
 page.keyboard.press('Control+z');assert '[u]' in page.locator('#notes').input_value(),page.locator('#notes').input_value()
 page.keyboard.press('Control+Shift+z');assert '[u]' not in page.locator('#notes').input_value()
 # Existing highlights remain readable and editable even without a highlight button.
 page.evaluate("document.querySelector('#notes').value='[mark]Legacy highlight[/mark]'")
 assert ed.locator('span').inner_text()=='Legacy highlight'
 # Regression: dark terms section must never override white editors with white text.
 page.evaluate("""()=>{document.querySelector('#statementList').insertAdjacentHTML('beforeend','<div><label>Heading<input id="addedHeading" data-quote-extra-title value="New heading"></label><label>Statement<textarea id="addedBody" data-quote-extra-body>New statement</textarea></label></div>')}""")
 page.wait_for_selector('#addedBody + .doc-rich-field')
 for width in [390,1280]:
  page.set_viewport_size({'width':width,'height':844})
  for field in ['statementHeading','statementBody','addedHeading','addedBody']:
   rich=page.locator('#'+field+' + .doc-rich-field')
   assert rich.evaluate("(e)=>getComputedStyle(e).backgroundColor")=='rgb(255, 255, 255)'
   assert rich.evaluate("(e)=>[e,...e.querySelectorAll('*')].every(n=>getComputedStyle(n).color==='rgb(0, 0, 0)' && getComputedStyle(n).webkitTextFillColor==='rgb(0, 0, 0)')")
  assert page.locator('#statementList label').first.evaluate("(e)=>getComputedStyle(e).color")=='rgb(245, 245, 245)'
 assert page.locator('#statementBody').input_value()=='[b]Bold[/b] [i]Italic[/i] [u]Underlined[/u] [color=#ffffff]Legacy[/color]'
 added=page.locator('#addedBody + .doc-rich-field');added.click();page.keyboard.press('Control+a');page.keyboard.press('Control+b')
 assert page.locator('#addedBody').input_value()=='[b]New statement[/b]'
 assert added.locator('b,strong').evaluate("(e)=>getComputedStyle(e).color")=='rgb(0, 0, 0)'
 page.set_viewport_size({'width':390,'height':844})
 # native unsupported field
 page.locator('#qty').click();assert page.locator('[data-format=bold]').is_disabled()
 assert page.locator('#qty').input_value()=='5'
 assert page.locator('.doc-format-toolbar').is_visible()
 # same toolbar for child frame
 frame=page.frame_locator('iframe');child=frame.locator('.doc-rich-field');child.click();page.keyboard.press('Control+a');page.locator('[data-format=bold]').click()
 assert frame.locator('[data-prop=body]').input_value()=='[b]Template text[/b]',frame.locator('[data-prop=body]').input_value()
 assert frame.locator('.doc-format-toolbar').count()==0
 # saved source refresh
 page.evaluate("document.querySelector('#notes').value='[u]Saved[/u]'")
 assert ed.locator('u').inner_text()=='Saved'

 # Real Quotation clause renderer + real shared paginator, using a formatted form value.
 quote=Path('preset-quotation.html').read_text()
 clause_source=quote[quote.index('function quoteClauseHtml(body){'):quote.index('const editingPresetTemplate=')]
 page.set_viewport_size({'width':1280,'height':844})
 page.evaluate("""async source=>{
  const {richPresetText,richPresetLetteredParts}=await import('/preset-shared.js');
  const {paginatePresetDocument}=await import('/preset-pagination.js');
  const render=new Function('richPresetText','richPresetLetteredParts',source+';return renderClauses')(richPresetText,richPresetLetteredParts);
  const style=document.createElement('style');style.textContent='#paginationRegression article.paper{box-sizing:border-box;width:210mm;height:297mm;padding:12mm;margin:0;font:14px/20px Arial;background:white;color:black}#paginationRegression .excel-term{display:grid;grid-template-columns:24px 1fr}#paginationRegression .term-text{white-space:pre-wrap}';document.head.append(style);
  const root=document.createElement('div');root.id='paginationRegression';document.body.append(root);
  const build=(clauses,fit='flow')=>{
   root.innerHTML='<article class="paper"><div style="height:160mm"></div><section class="excel-terms-section"><div class="excel-terms-header">Terms</div><div class="excel-terms">'+render(clauses)+'</div></section></article>';
   paginatePresetDocument(root,{size:7,fit});
  };
  const sourceField=document.querySelector('#addedBody');
  build([{num:1,title:'[i]Styled heading[/i]',body:sourceField.value}]);
  const short=root.querySelector('.term-text');
  if(!short.querySelector('strong em')||!short.querySelector(':scope > strong:last-child')||short.textContent!=='Styled heading: New statement')throw new Error('Form formatting lost before pagination: '+short.innerHTML);
  const sample='nested words '.repeat(1600).trim();
  const body='[b][i][u]'+sample+'[/u][/i][/b]';
  build([{num:1,title:'[u]Long heading[/u]',body}]);
  const fragments=[...root.querySelectorAll('.term-text')];
  if(fragments.length<2||root.querySelectorAll('article.paper').length<2)throw new Error('Expected multiple pages');
  if(fragments.map(e=>e.textContent).join('')!=='Long heading: '+sample)throw new Error('Pagination changed wording');
  if(root.querySelectorAll('.term-num').length!==fragments.length||[...root.querySelectorAll('.term-num')].filter(e=>e.textContent.trim()).length!==1)throw new Error('Clause numbering changed');
  const allStyled=[...root.querySelectorAll('.term-text u')].filter(e=>e.closest('em')&&e.closest('strong')).map(e=>e.textContent).join('');
  if(allStyled!==sample)throw new Error('Pagination removed nested formatting');
  build([{num:1,title:'',body:'[b]No heading but bold[/b] [i]italic[/i] [u]underlined[/u]'}]);
  if(root.querySelector('.term-text').textContent!=='No heading but bold italic underlined'||!root.querySelector('.term-text strong')||!root.querySelector('.term-text em')||!root.querySelector('.term-text u'))throw new Error('Body-only formatting failed');
  build([{num:1,title:'Lettered',body:'[i]a) First b) Second[/i]'}]);
  const items=[...root.querySelectorAll('.quote-lettered-item')];
  if(items.length!==2||items.some(e=>!e.querySelector('em'))||items.map(e=>e.textContent).join('|')!=='(a) First|(b) Second')throw new Error('Lettered formatting lost');
  build([{num:1,title:'[u]Print heading[/u]',body:'[b]Bold[/b] [i]Italic[/i] [u]Underlined[/u]'}],'normal');
  if(!root.querySelector('.term-text strong')||!root.querySelector('.term-text em')||!root.querySelector('.term-text u'))throw new Error('Normal fit formatting lost');
 }""",clause_source)
 page.emulate_media(media='print')
 assert page.locator('#paginationRegression .term-text em').evaluate("(e)=>getComputedStyle(e).fontStyle")=='italic'
 assert page.locator('#paginationRegression .term-text u').first.evaluate("(e)=>getComputedStyle(e).textDecorationLine")=='underline'
 assert int(page.locator('#paginationRegression .term-text strong').last.evaluate("(e)=>getComputedStyle(e).fontWeight"))>=600
 page.emulate_media(media='screen')

 # print and safe renderer
 result=page.evaluate("""async()=>{const {richPresetText}=await import('/preset-shared.js');return richPresetText('[b]outer [b]inner[/b][/b] [mark]yellow[/mark] <img src=x onerror=alert(1)>')}""")
 assert '<strong>outer <strong>inner</strong></strong>' in result and '<mark' in result and '&lt;img' in result
 page.evaluate("(html)=>document.querySelector('.paper').innerHTML=html",result)
 page.emulate_media(media='print');assert not page.locator('.doc-format-toolbar').is_visible()
 page.pdf(path='/tmp/format-test.pdf',print_background=True)
 assert not errors,errors
 print('PASS: form-to-preview formatting, nested multi-page clipping, lettered clauses, print styles, black text in dark-theme statement editors, persistent mobile dock, scroll and viewport resize, single Description editor on desktop/mobile, dynamic rows, three-button B/I/U toolbar, selection, legacy highlight, native undo/redo, unsupported fields, embedded template editor, legacy reload, safe nested rendering, print/PDF, mobile viewport')
 browser.close()
