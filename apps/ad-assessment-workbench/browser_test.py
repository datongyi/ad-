"""Browser acceptance with an isolated DB, a fresh profile and real downloads."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from server import Server
from result_checks import verify_database
from playwright.sync_api import sync_playwright
import json, os, re


def stale_tabs(browser,base):
    profile=browser.new_context()
    a,b=profile.new_page(),profile.new_page()
    a.goto(base,wait_until='networkidle')
    a.evaluate("""async()=>{
      await Store.addPatient('A',{id:'tabs',code:'TABS'});
      await Store.addAssessment('A',{id:'tabs',patient:'tabs',kind:'SCD',visit:'v'});
      await Store.sync('A');await refresh();
    }""")
    b.goto(base,wait_until='networkidle')
    for p in (a,b):
        p.click('[data-a=tabs]')
        p.locator('#clinical fieldset').wait_for()
    def choose(p,label):
        p.locator('#clinical fieldset').first.get_by_text(label,exact=True).click()
        p.wait_for_function('writing===0')
    choose(a,'是')
    choose(b,'否')
    b.get_by_text('本题作答已改变',exact=False).first.wait_for()
    # A different question on the same stale page can still be saved.
    b.select_option('#clinical select','1')
    choose(b,'否')
    b.evaluate("Store.sync('A')")
    assert b.evaluate("async()=> (await Store.load('A')).answers.tabs")=={'s0':'是','s1':'否'}
    a.select_option('#clinical select','0')
    remote=browser.new_context()
    other=remote.new_page()
    other.goto(base,wait_until='networkidle')
    other.evaluate("""async()=>{
      await Store.sync('A');await Store.save('A','tabs','s0','否');await Store.sync('A');
    }""")
    b.goto(base,wait_until='networkidle')  # Background pull while the first tab stays on the form.
    b.wait_for_function("async()=> (await Store.load('A')).answers.tabs.s0==='否'")
    choose(a,'否')
    a.get_by_text('本题作答已改变',exact=False).first.wait_for()
    assert a.evaluate("async()=> (await Store.load('A')).pending")==0
    log=a.evaluate("async()=> (await ADSession.request('/api/audit?site=A&assessment=tabs')).json()")
    assert [e['value'] for e in log['events'] if e['key']=='s0']==['是','否']
    profile.close();remote.close()


def corrected_review_and_print(browser,base):
    profile=browser.new_context()
    p=profile.new_page()
    p.goto(base,wait_until='networkidle')
    p.evaluate("""async()=>{
      for(const site of ['A','B']){
        await Store.addPatient(site,{id:'同一编号',code:'PAPER'});
        await Store.addAssessment(site,{id:'paper',patient:'同一编号',kind:'SCD',visit:'v',created:new Date().toISOString()});
        for(let i=0;i<9;i++)await Store.save(site,'paper','s'+i,i===3?'从未':[4,6].includes(i)?'经常':'是');
        await Store.sync(site);
      }
      await refresh();
    }""")
    def review():
        p.click('#review')
        p.fill('dialog [name=by]','复核员')
        p.click('dialog [type=submit]')
        p.locator('dialog[open]').wait_for(state='hidden')
    p.click('[data-a=paper]')
    review()
    data=p.evaluate("Store.load('A')")
    assert any(i['assessment']=='paper' and i['key']=='__status' and '400' in i['error'] for i in data['issues'])
    p.select_option('#clinical select','3')
    p.locator('#clinical fieldset').first.get_by_text('偶尔',exact=True).click()
    p.wait_for_function('writing===0')
    review()
    p.get_by_text('已复核 · 只读',exact=True).wait_for()
    data=p.evaluate("Store.load('A')")
    assert not data['pending'] and not any(i['assessment']=='paper' for i in data['issues'])
    assert data['answers']['paper']['__score']==8.5
    assert p.evaluate("""async()=>JSON.parse(await(await Store.backup('A',false)).text())
                     .events.some(e=>e.assessment==='paper'&&e.key==='__status'&&e.invalid)""")
    codes=[]
    for site in ('A','B'):
        p.reload(wait_until='networkidle')
        if site=='B':p.select_option('#site','B')
        record=p.locator('[data-a=paper]')
        if site=='A':
            assert record.inner_text()=='查看复核' and '400' not in record.locator('..').inner_text()
        record.click()
        profile.set_offline(True)
        p.click('#clinical-report')
        report=p.inner_text('#ux-report-dialog')
        if site=='A':assert '院内已签核' in report and '本机记录 · 待核对' not in report
        code=re.search('院内-[a-f0-9]{10}',report).group()
        codes.append(code)
        profile.set_offline(False)
        result=p.evaluate("""async ([site,code])=>(await ADSession.request('/api/reports/assessment?'+
                    new URLSearchParams({site_id:site,patient_code:code}))).json()""",[site,code])
        assert result['assessment_id']=='paper' and result['deidentified_profile']['site_id']==site
        if site=='A':assert result['clinical_signoff']['signed'] and result['total_score']==8.5
    assert codes[0]!=codes[1]
    profile.close()

def stale_review(browser,base):
    first,second=browser.new_context(),browser.new_context()
    a,b=first.new_page(),second.new_page()
    for page in (a,b):
        page.goto(base,wait_until='networkidle')
        page.locator('#new-p').wait_for()
    a.evaluate("""async()=>{
      await Store.addPatient('A',{id:'race',code:'RACE'});
      await Store.addAssessment('A',{id:'race',patient:'race',kind:'SCD',visit:'v',created:new Date().toISOString()});
      for(let i=0;i<9;i++)await Store.save('A','race','s'+i,[3,4,6].includes(i)?'经常':'是');
      await Store.sync('A');await refresh();
    }""")
    b.evaluate("Store.sync('A')")
    a.click('[data-a=race]')
    a.select_option('#clinical select','10')
    a.locator('#clinical fieldset').first.get_by_text('是',exact=True).click()
    a.locator('#clinical textarea').fill('3个月')
    a.locator('#clinical fieldset').last.get_by_text('保存此项').click()
    assert '非负整数或 NA' in a.inner_text('#clinical')
    assert a.evaluate("async()=> (await Store.load('A')).pending")==1
    a.evaluate("Store.sync('A')")
    a.click('#review')
    assert '9 / 9' in a.inner_text('dialog')
    b.evaluate("""async()=>{await Store.save('A','race','s0','否');await Store.sync('A')}""")
    a.fill('dialog [name=by]','甲')
    a.click('dialog [type=submit]')
    a.locator('dialog').wait_for(state='hidden')
    assert '待裁决' in a.inner_text('#notice')
    assert '8 / 9' in a.inner_text('#clinical')
    local=a.evaluate("Store.load('A')")
    assert not local['pending'] and not {'__score','__review','__status'} & local['answers']['race'].keys()
    audit=a.evaluate("async()=> (await ADSession.request('/api/audit?site=A&assessment=race')).json()")
    assert audit['assessment']['score'] is None and audit['assessment']['status']=='draft'
    assert audit['summary']['signature_count']==0 and audit['summary']['open_conflicts']==1
    assert audit['events'][-1]['key']=='__status' and audit['events'][-1]['state']=='conflict'
    first.close();second.close()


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
        p.click('#review');p.fill('[name=by]','演示复核员');p.click('dialog [type=submit]');p.get_by_text('待同步 · 本机暂锁',exact=True).wait_for()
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
        stale_review(browser,base)
        stale_tabs(browser,base)
        corrected_review_and_print(browser,base)
        assert not errors, errors
        browser.close();server.shutdown()
        verify_database(server.path)
        print('PASS: site A registration / offline keyboard entry / close and reopen / nine questions / signed review / sync / query / encrypted package imported twice / site B same code / MoCA-B 29 out of 30 / both sites counted')
if __name__=='__main__':run()
