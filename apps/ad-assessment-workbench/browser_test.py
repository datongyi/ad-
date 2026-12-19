"""Browser acceptance with an isolated DB, a fresh profile and real downloads."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from server import Server
from result_checks import verify_database
from playwright.sync_api import sync_playwright
import json, os

def run():
    with TemporaryDirectory() as tmp, Server(('127.0.0.1',0),Path(tmp)/'test.sqlite3',demo=True) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        base='http://127.0.0.1:'+str(server.server_port)
        exe=os.getenv('AD_TEST_BROWSER') or next((x for x in [r'C:\Program Files\Google\Chrome\Application\chrome.exe',r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'] if Path(x).exists()),None)
        browser=pw.chromium.launch(executable_path=exe)
        ctx=browser.new_context();p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base);p.locator('#new-p').wait_for()
        p.click('#new-p');p.fill('[name=code]','COURSE-007');p.select_option('[name=education]','中学');p.click('dialog [type=submit]')
        p.get_by_role('button',name='新建评估',exact=True).click()
        p.locator('dialog input[type=checkbox]').nth(0).check();p.locator('[name=research]').check();p.click('dialog [type=submit]')
        p.locator('#clinical legend').wait_for()
        p.evaluate('Store.offlineReady()')
        p.wait_for_function('!!navigator.serviceWorker.controller');ctx.set_offline(True)
        p.click('#mode');p.keyboard.press('Digit0')
        p.wait_for_function("document.querySelector('#clinical h3').textContent.includes('2 / 9')")
        p.close();p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.goto(base);p.get_by_role('button',name='继续评估').click()
        assert '2 / 9' in p.locator('#clinical h3').inner_text()
        for i in range(1,9):
            p.locator('#clinical fieldset button').first.click()
            p.wait_for_function('old=>document.querySelector("#clinical h3").textContent!==old',arg='自评 '+str(i+1)+' / 9')
        p.click('#review');p.fill('[name=by]','演示复核员');p.click('dialog [type=submit]');p.get_by_text('已复核 · 只读',exact=True).wait_for()
        ctx.set_offline(False)
        p.locator('[data-view=data]').click();p.click('#sync');p.wait_for_function("document.querySelector('#sync-state')?.textContent.includes('待传 0')")
        p.locator('#result').get_by_text('COURSE-007',exact=True).wait_for()
        p.click('#export');p.locator('dialog input[type=checkbox]').check()
        with p.expect_download() as dl:p.click('dialog [type=submit]')
        dest=Path(tmp)/'course.json';dl.value.save_as(dest)
        for i in range(2):
            with p.expect_file_chooser() as chooser:p.click('#import')
            chooser.value.set_files(dest)
            p.wait_for_function("document.querySelector('#notice').textContent.includes("+json.dumps('未重复计数' if i else '研究投影更新')+")")
        assert p.locator('#research tbody tr').count()==1
        p.select_option('#site','B');p.locator('#new-p').wait_for();assert p.locator('[data-a]').count()==0
        p.click('#new-p');p.fill('[name=code]','COURSE-007');p.click('dialog [type=submit]');p.get_by_role('button',name='新建评估').wait_for()
        p.get_by_role('button',name='新建评估').click();p.select_option('[name=kind]','MoCA-B')
        p.locator('dialog input[type=checkbox]').nth(0).check();p.locator('[name=research]').check();p.click('dialog [type=submit]')
        p.locator('#clinical legend').wait_for()
        # Feed a known high-score witness through each actual form control.
        # One of five delayed words needs a cue; no immediate trial adds points.
        for stage in range(12):
            p.locator('#clinical select').select_option(str(stage))
            fields=p.locator('#clinical fieldset')
            for ix in range(fields.count()):
                box=fields.nth(ix);entry=box.locator('input,textarea')
                if entry.count():
                    if entry.first.evaluate('el=>el.tagName')=='TEXTAREA':continue
                    entry.fill({3:'13',5:'3',10:'0',11:'0'}.get(stage,'0'));box.get_by_role('button',name='保存此项').click()
                else:
                    choice=0 if stage==7 and ix>0 else 1
                    box.locator('button').nth(choice).click()
                p.wait_for_function('writing===0')
        p.get_by_text('MoCA-B 原始总分 29 / 30；不作教育加分',exact=True).wait_for()
        p.click('#review');p.fill('[name=by]','B院复核员');p.click('dialog [type=submit]');p.get_by_text('已复核 · 只读',exact=True).wait_for()
        p.locator('[data-view=data]').click();p.click('#sync');p.wait_for_function("document.querySelector('#sync-state')?.textContent.includes('待传 0')")
        p.click('#export');p.locator('dialog input[type=checkbox]').check()
        with p.expect_download() as dl:p.click('dialog [type=submit]')
        dest=Path(tmp)/'course-b.json';dl.value.save_as(dest)
        with p.expect_file_chooser() as chooser:p.click('#import')
        chooser.value.set_files(dest);p.wait_for_function("document.querySelectorAll('#research tbody tr').length===2")
        assert '29' in p.locator('#result').inner_text()
        assert not errors, errors
        browser.close();server.shutdown()
        verify_database(server.path)
        print('PASS: site A registration / offline keyboard entry / close and reopen / nine questions / signed review / sync / query / encrypted package imported twice / site B same code / MoCA-B 29 out of 30 / both sites counted')
if __name__=='__main__':run()
