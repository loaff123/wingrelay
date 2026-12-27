from playwright.sync_api import sync_playwright
import shutil,sys
from pathlib import Path
src=Path(__file__).resolve().parent
axe=Path(sys.argv[1]) if len(sys.argv)>1 else src / 'qa/node_modules/axe-core/axe.min.js'
fail=0
with sync_playwright() as pw:
    from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
    import threading
    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self,*args): pass
    server=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=src))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    b=pw.chromium.launch(executable_path=shutil.which('chromium'))
    for w in (1366,320):
        p=b.new_page(viewport={'width':w,'height':850})
        p.goto('http://127.0.0.1:%s/'%server.server_port,wait_until='networkidle')
        p.add_script_tag(path=axe)
        for stage in ['default','edit','lang','guide','locked']:
            if stage in ['edit','guide','lang']:p.locator('#'+stage).click()
            if stage=='locked':
                p.locator('#buffer').fill('0'); p.locator('#buffer').press('Enter')
                p.keyboard.press('Tab')
            result=p.evaluate("""async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return [r.passes.length,r.violations.map(v=>[v.id,v.nodes.map(n=>n.target).slice(0,3),v.nodes[0].failureSummary]),r.incomplete.map(v=>[v.id,v.nodes[0].target])]}""")
            print(w,stage,*result)
            if result[1]:fail+=1
            if stage in ['edit','guide']:p.keyboard.press('Escape')
    b.close()
    server.shutdown()
sys.exit(int(fail>0))
