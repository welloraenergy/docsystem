from playwright.sync_api import sync_playwright
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
import os
os.chdir(Path(__file__).resolve().parents[1])
class H(SimpleHTTPRequestHandler):
 def do_GET(self):
  if self.path.startswith('/fixture'):
   self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(b'''<!doctype html><header style="position:sticky;top:0;height:40px">Header</header><label>Notes<textarea id="notes">First line</textarea></label><label>Qty<input id="qty" type="number" value="5"></label><textarea data-panel-text="header:0">[b]Hello[/b]</textarea><div class="paper"></div><iframe src="/child"></iframe><script src="/universal-formatting.js"></script>''');return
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
 # selection and keyboard
 ed=page.locator('#notes + .doc-rich-field');ed.click();page.keyboard.press('Control+a');page.keyboard.press('Control+b')
 assert page.locator('#notes').input_value()=='[b]First line[/b]',page.locator('#notes').input_value()
 assert page.locator('.doc-format-toolbar button[data-format=bold]').get_attribute('aria-pressed')=='true'
 page.keyboard.press('Control+i');assert '[i]' in page.locator('#notes').input_value()
 page.keyboard.press('Control+u');assert '[u]' in page.locator('#notes').input_value()
 page.locator('[data-format=highlight]').click();assert '[mark]' in page.locator('#notes').input_value(),page.locator('#notes').input_value()
 page.locator('[data-format=removeFormat]').click();assert page.locator('#notes').input_value()=='First line',page.locator('#notes').input_value()
 page.keyboard.press('Control+z');assert page.locator('#notes').input_value()!='First line',page.locator('#notes').input_value()
 page.keyboard.press('Control+Shift+z');assert page.locator('#notes').input_value()=='First line'
 # native unsupported field
 page.locator('#qty').click();assert page.locator('[data-format=bold]').is_disabled()
 assert page.locator('#qty').input_value()=='5'
 # same toolbar for child frame
 frame=page.frame_locator('iframe');child=frame.locator('.doc-rich-field');child.click();page.keyboard.press('Control+a');page.locator('[data-format=bold]').click()
 assert frame.locator('[data-prop=body]').input_value()=='[b]Template text[/b]',frame.locator('[data-prop=body]').input_value()
 assert frame.locator('.doc-format-toolbar').count()==0
 # saved source refresh
 page.evaluate("document.querySelector('#notes').value='[u]Saved[/u]'")
 assert ed.locator('u').inner_text()=='Saved'
 # print and safe renderer
 result=page.evaluate("""async()=>{const {richPresetText}=await import('/preset-shared.js');return richPresetText('[b]outer [b]inner[/b][/b] [mark]yellow[/mark] <img src=x onerror=alert(1)>')}""")
 assert '<strong>outer <strong>inner</strong></strong>' in result and '<mark' in result and '&lt;img' in result
 page.evaluate("(html)=>document.querySelector('.paper').innerHTML=html",result)
 page.emulate_media(media='print');assert not page.locator('.doc-format-toolbar').is_visible()
 page.pdf(path='/tmp/format-test.pdf',print_background=True)
 assert not errors,errors
 print('PASS: B/I/U, selection, highlight, clear, native undo/redo, unsupported fields, embedded template editor, legacy reload, safe nested rendering, print/PDF, mobile viewport')
 browser.close()
