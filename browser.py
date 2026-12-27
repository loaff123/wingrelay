"""Run the same interaction tests on a staged project subpath and the published site."""
import argparse
import subprocess
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import tempfile
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from release import WEB, ROOT, get


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def check(browser,url,w,h,out):
    errors=[]
    seen=set()

    def open_page():
        page=browser.new_page(viewport=dict(width=w,height=h),has_touch=w<=390)
        page.set_default_timeout(10000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type in ('warning','error') else None)
        page.on('requestfailed',lambda r:errors.append(r.url) if r.failure!='net::ERR_ABORTED' else None)
        page.on('response',lambda r:seen.add(r.url) if r.ok or r.status==304 else errors.append(str(r.status)))
        return page,page.locator

    page,L=open_page()

    def click(id):
        L('#'+id).click()

    def check_layout():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not page.evaluate("""[...document.querySelectorAll('button,select,input,textarea')].some(
        e=>e.offsetWidth>0 && !(e.textContent.trim() || e.labels?.length || e.getAttribute('aria-label')))""")
        assert not page.evaluate("""[...document.querySelectorAll('input,select,button')].some(
        e=>e.offsetWidth && !e.closest(".scroll,#canvas") && e.getBoundingClientRect().right > innerWidth+0.5)""")

    def ready():
        expect(L('#board')).to_be_visible(timeout=15000)
        expect(L('#export')).to_be_enabled()
        check_layout()

    def download(id):
        with page.expect_download() as d:
            click(id)
        return d.value.path().read_bytes()

    example=json.loads(get('evidence/report.json'))
    page.goto(url,wait_until='networkidle')
    ready()
    expect(L('#metrics')).to_contain_text('17 s')
    expect(L('#detail')).to_contain_text('Veil')
    expect(L('#block button')).to_have_count(5)
    expect(L('#sheetTable tbody tr')).to_have_count(14)
    page.screenshot(path=out/f'en-{w}.png',full_page=True)
    assert json.loads(download('proof'))==example
    assert json.loads(download('save'))==example['job']
    assert download('export')==subprocess.check_output(['node',str(ROOT/'cli.mjs'),'card',str(ROOT/'examples/matinee.json')])
    schedule=download('export')
    L('#manual summary').click()
    L('#manualFile').set_input_files(dict(name='assign.csv',mimeType='text/csv',buffer=schedule.replace(b',11,24',b',0,0')))
    expect(L('#result')).to_contain_text('Feasible')
    assert download('corrected')==schedule
    L('#manualFile').set_input_files(dict(name='bad.csv',mimeType='text/csv',buffer=schedule.replace(b'2,Gala,2',b'1,Gala,2')))
    expect(L('#result')).to_contain_text('Rejected')
    expect(L('#corrected')).to_be_hidden()
    L('#manual summary').click()
    L('[data-index="0"]').click()
    expect(L('#prev')).to_be_disabled()
    click('greedy')
    expect(L('#metrics')).to_contain_text('79 s')
    assert any(s.startswith('6,') for s in download('export').decode().splitlines())
    click('plan')
    L('[data-proof="9"]').click()
    expect(L('[data-slot="9"]')).to_be_focused()
    page.keyboard.press('ArrowRight')
    expect(L('[data-slot="10"]')).to_be_focused()
    page.keyboard.press('Home')
    expect(L('#prev')).to_be_disabled()
    click('next')
    click('prev')
    click('tight')
    expect(L('#detail')).to_contain_text('17 s')
    click('try')
    expect(L('#buffer')).to_have_value('18')
    expect(L('#block button')).to_have_count(6)
    L('#choose').select_option('1')
    assert L('#sheetTable tbody tr').count() < 14
    page.emulate_media(media='print')
    expect(L('#board')).to_be_hidden()
    expect(L('#sheetTable')).to_be_visible()
    page.emulate_media(media='screen')
    L('#buffer').fill('5')
    expect(L('#pending')).to_be_visible()
    L('#buffer').press('Enter')
    expect(L('#pending')).to_be_hidden()
    click('lang')
    check_layout()
    expect(L('#metrics')).to_contain_text('17 秒')
    page.screenshot(path=out/f'zh-{w}.png',full_page=True)
    click('guide')
    expect(L('#help')).to_be_visible()
    page.keyboard.press('Escape')
    expect(L('#guide')).to_be_focused()
    click('edit')
    check_layout()
    L('#calls').fill('A,0,10,West,0')
    expect(L('#apply')).to_be_disabled()
    click('reset')
    L('#times').fill('0')
    expect(L('#apply')).to_be_disabled()
    L('#file').set_input_files(dict(name='large.json',mimeType='application/json',buffer=b'A'*200001))
    expect(L('#message')).to_contain_text('file size')
    L('#file').set_input_files(dict(name='bad.json',mimeType='application/json',buffer=get('evidence/damaged.json')))
    expect(L('#message')).to_contain_text('report mismatch')
    L('#file').set_input_files(dict(name='report.json',mimeType='application/json',buffer=get('evidence/report.json')))
    expect(L('#apply')).to_be_enabled()
    route=get('examples/equal.json')
    L('#file').set_input_files(dict(name='show.json',mimeType='application/json',buffer=route))
    expect(L('#calls')).to_have_value('\n'.join(','.join(map(str,[k,a,b,json.loads(route)['zones'][z],n])) for k,a,b,z,n in json.loads(route)['calls']))
    click('apply')
    ready()
    with tempfile.TemporaryDirectory() as folder:
        source=Path(folder)/'show.json'
        source.write_bytes(route)
        blob=Path(folder)/'result.json'
        blob.write_bytes(download('proof'))
        subprocess.check_output(['node',str(ROOT/'cli.mjs'),'verify',str(source),str(blob)])
    click('edit')
    L('#calls').fill('幕启,1,12,West,2')
    click('apply')
    expect(L('#tight')).to_be_disabled()
    expect(L('#try')).to_be_hidden()
    assert '幕启' in download('export').decode()
    if w==390:
        click('edit')
        L('#calls').fill('\n'.join('Q%d,0,5,West,4'%i for i in range(100)))
        click('apply')
        expect(L('#canvas button')).to_have_count(400)
        L('[data-slot="0"]').press('End')
        expect(L('[data-slot="399"]')).to_be_focused()
        check_layout()
        assert len(download('export').splitlines())==401
    page.reload(wait_until='networkidle')
    ready()
    assert json.loads(download('proof'))==example
    assert all(u.startswith(url) for u in seen),seen
    assert {url+x for x in ('timeline.mjs','app.mjs','solve.mjs','style.css','examples/matinee.json')}<=seen
    assert not errors,errors
    print('PASS',w,h,'EN ZH, keyboard, margin, proof, print layout, JSON, CSV, CLI, reload, console',flush=True)
    page.close()


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--live',action='store_true')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        if args.live:
            url='https://loaff123.github.io/wingrelay/'
        else:
            stage=Path(temp)/'wingrelay'
            stage.mkdir()
            for f in WEB:
                (stage/f).parent.mkdir(exist_ok=True,parents=True)
                shutil.copyfile(ROOT/f,stage/f)
            srv=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=temp))
            Thread(target=srv.serve_forever,daemon=True).start()
            url=f'http://127.0.0.1:{srv.server_port}/wingrelay/'
        for f in WEB:
            if f!='.nojekyll':
                with urlopen(url+('' if f=='index.html' else f),timeout=25) as r:
                    assert r.read()==get(f),f
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        if not args.live:
            p=browser.new_page()
            p.route('**/examples/matinee.json',lambda route:route.fulfill(status=200,body='broken'))
            p.goto(url)
            expect(p.locator('#retry')).to_be_visible()
            p.unroute('**/examples/matinee.json')
            p.locator('#retry').click()
            expect(p.locator('#metrics')).to_contain_text('17 s')
            p.close()
        print(url,browser.version,flush=True)
        for w,h in [(1366,900),(390,844),(320,720),(768,1024)]:
            check(browser,url,w,h,args.output)
        browser.close()
        if not args.live:
            srv.shutdown()
            srv.server_close()


if __name__=='__main__':
    main()
