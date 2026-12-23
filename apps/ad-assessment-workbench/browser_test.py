"""Browser acceptance with an isolated DB, a fresh profile and real downloads."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from server import Server
from test_answers import moca_answers, scd_answers, cdr_answers
from result_checks import verify_database
from playwright.sync_api import sync_playwright
import json, os, re


def offline_audit_and_evidence(browser,base):
    ctx=browser.new_context()
    page=ctx.new_page()
    page.goto(base,wait_until='networkidle')
    page.evaluate("""async ([scd,cdr])=>{
      await Store.addPatient('A',{id:'history',code:'SYN-HISTORY'});
      for(const [id,kind,answers] of [['history','SCD',scd],['evidence','CDR',cdr]]){
        await Store.addAssessment('A',{id,patient:'history',kind,visit:id,created:new Date().toISOString()});
        for(const [key,value] of Object.entries(answers))await Store.save('A',id,key,value);
      }
      await Store.save('A','history','s0','否');
      await Store.sync('A');await refresh();
    }""",[scd_answers(),{**cdr_answers(),'cdr.family':'拒答','cdr.self':'中断'}])
    page.click('[data-a=evidence]')
    assert 'CDR-SB 1.5' in page.inner_text('#clinical')
    assert page.locator('.ux-missing-list button').count()==2
    page.click('#review')
    page.fill('dialog [name=by]','模拟复核')
    page.click('dialog [type=submit]')
    page.locator('dialog [role=alert]',has_text='请先补齐').wait_for()
    page.keyboard.press('Escape')
    page.click('#back')
    page.click('[data-a=history]')
    page.click('#review')
    page.fill('dialog [name=by]','模拟复核')
    page.click('dialog [type=submit]')
    page.get_by_text('已复核 · 只读',exact=True).wait_for()
    page.click('#audit-trail')
    dialog=page.locator('#ux-audit-dialog')
    dialog.get_by_text('完整性校验通过',exact=False).wait_for()
    online=dialog.locator('.ux-audit-item').all_inner_texts()
    assert len(online)==14
    dialog.get_by_role('button',name='关闭').click()
    page.route('**/api/audit?*',lambda route:route.abort())
    for disconnected in (False,True):
        ctx.set_offline(disconnected)
        page.click('#audit-trail')
        dialog.get_by_text('联网后可核验',exact=False).wait_for()
        body=dialog.inner_text()
        assert '离线视图' in body and '已复核' in body and '草稿' not in body
        assert '校验通过' not in body and not dialog.locator('.ux-kpi,.ux-sig-box').count()
        offline=dialog.locator('.ux-audit-item').all_inner_texts()
        assert offline==[line.partition(' · 摘要：')[0] for line in online]
        dialog.get_by_role('button',name='关闭').click()
    ctx.close()


def conflict_owners(browser,base):
    ctx=browser.new_context()
    page=ctx.new_page()
    page.goto(base,wait_until='networkidle')
    page.evaluate("""async()=>{
      const events=[];
      for(const [id,code] of [['visitA1','SYN-ALPHA'],['visitA2','SYN-BETA']]){
        const e={site:'A',device:'same-device',assessment:id,patient:id,visit:id,kind:'SCD',
                 base:null,time:'2026-11-24T16:01:00Z'};
        const assessment={id,patient:id,visit:id,kind:e.kind,created:e.time};
        events.push({...e,id:id+'-meta',key:'@assessment',value:{assessment,patient:{id,code}}},
                    {...e,id:id+'-head',key:'s0',value:'是'},{...e,id:id+'-fork',key:'s0',value:'否'});
      }
      const r=await ADSession.request('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({site:'A',events})});
      if(!r.ok)throw Error(await r.text());
    }""")
    page.click('#nav [data-view=data]')
    for aid,code in [('visitA1','SYN-ALPHA'),('visitA2','SYN-BETA')]:
        card=page.locator('.ux-conflict-card',has_text=code)
        card.get_by_role('button',name='采纳本机提交值').click()
        for text in [card.inner_text(),page.inner_text('dialog[open]')]:
            assert all(v in text for v in ('院区 A',code,aid,'SCD','2026-11-25','候选设备 same-device')),text
        page.click('dialog[open] .cancel')
    ctx.close()


def duplicate_demo_registration_and_recovery(browser,base):
    first=browser.new_context()
    p=first.new_page()
    p.goto(base,wait_until='networkidle')
    p.evaluate("""async()=>{
      await Store.addPatient('A',{id:'existing-demo',code:'DEMO-MOCA'});
      await Store.addAssessment('A',{id:'existing-scd',patient:'existing-demo',kind:'SCD',visit:'v-existing'});
      await Store.save('A','existing-scd','s0','是');
      await Store.sync('A');await refresh();await Store.offlineReady();
    }""")
    p.get_by_role('button',name='3分钟快速验收').click()
    p.locator('#ux-sandbox').get_by_role('button',name='一键载入演示病例').click()
    p.locator('.ux-case-links button').first.wait_for()
    before=p.evaluate("Store.load('A')")['answers']['sandbox-demo-moca']
    assert len(before)==44 and before['__score']==24
    p.click('#nav [data-view=data]')
    card=p.locator('.ux-conflict-card',has_text='DEMO-MOCA')
    card.get_by_role('button',name='采纳本机提交值').click()
    p.fill('dialog[open] [name=patientCode]','DEMO-MOCA-02')
    p.fill('dialog[open] [name=reviewer]','复核员')
    p.fill('dialog[open] [name=reason]','同院重号改为独立演示编号')
    p.click('dialog[open] [type=submit]')
    p.locator('dialog[open]').wait_for(state='hidden')
    p.locator('#notice',has_text='裁决已记录').wait_for()
    p.evaluate("async()=>{await Store.sync('A');await refresh()}")
    after_first=p.evaluate("Store.load('A')")
    assert any(pt['code']=='DEMO-MOCA-02' for pt in after_first['patients'])
    assert len(after_first['answers']['sandbox-demo-moca'])==44 and after_first['answers']['sandbox-demo-moca']['__score']==24
    p.click('#nav [data-view=home]')
    p.click('[data-a=sandbox-demo-moca]')
    assert 'DEMO-MOCA-02' in p.inner_text('#main') and '24 / 30' in p.inner_text('#clinical')

    fresh_ctx=browser.new_context()
    fresh=fresh_ctx.new_page()
    fresh.goto(base,wait_until='networkidle')
    fresh.evaluate("async()=>{await Store.sync('A');await refresh()}")
    after_fresh=fresh.evaluate("Store.load('A')")
    assert any(pt['code']=='DEMO-MOCA-02' for pt in after_fresh['patients'])
    assert len(after_fresh['answers']['sandbox-demo-moca'])==44 and after_fresh['answers']['sandbox-demo-moca']['__score']==24
    fresh.click('[data-a=sandbox-demo-moca]')
    assert 'DEMO-MOCA-02' in fresh.inner_text('#main') and '24 / 30' in fresh.inner_text('#clinical')
    report=fresh.evaluate("fetch('/api/reports/assessment?site_id=A&assessment_id=sandbox-demo-moca').then(r=>r.json())")
    assert report['total_score']==24
    fresh_ctx.close()

    # Simulate a client already wiped by a legacy resetSize resolution, while keeping pending edits and media.
    gen=p.evaluate("""async()=>{
      const data=await Store.load('A');
      const a=data.assessments.find(x=>x.id==='sandbox-demo-moca');
      await Store.putMedia('A',a.id,{generation:a.generation,type:'audio',label:'模拟语音',text:'同代保留附件'});
      return a.generation;
    }""")
    first.set_offline(True)
    p.evaluate("""async gen=>{
      await Store.save('A',{id:'sandbox-demo-moca',generation:gen},'pay.note','同代待传原话');
      await new Promise((resolve,reject)=>{
        const req=indexedDB.open('ad-course-terminal-v1');
        req.onsuccess=()=>{
          const db=req.result,tx=db.transaction('heads','readwrite'),st=tx.objectStore('heads');
          const cur=st.openCursor(IDBKeyRange.bound(['A','sandbox-demo-moca'],['A','sandbox-demo-moca',[]]));
          cur.onsuccess=()=>{const c=cur.result;if(!c)return;if(c.value.key!=='@assessment')c.delete();c.continue();};
          tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
        };
      });
    }""",gen)
    p.reload()
    p.click('[data-a=sandbox-demo-moca]')
    assert '24 / 30' in p.inner_text('#clinical')
    rebuilt=p.evaluate("Store.load('A')")
    assert rebuilt['pending']==1 and rebuilt['answers']['sandbox-demo-moca']['__score']==24
    assert rebuilt['answers']['sandbox-demo-moca']['pay.note']=='同代待传原话'
    media=p.evaluate("gen=>Store.listMedia('A','sandbox-demo-moca',gen)",gen)
    assert len(media)==1 and media[0]['text']=='同代保留附件'
    first.set_offline(False)
    assert not p.evaluate("Store.sync('A')")['pending']
    report=p.evaluate("fetch('/api/reports/assessment?site_id=A&assessment_id=sandbox-demo-moca').then(r=>r.json())")
    assert report['total_score']==24
    first.close()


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


def signed_tabs_and_pending_edits(browser,base):
    profile,remote=browser.new_context(),browser.new_context()
    old,signer,mixed=profile.new_page(),profile.new_page(),remote.new_page()
    old.goto(base,wait_until='networkidle')
    old.evaluate("""async answers=>{
      await Store.addPatient('A',{id:'locked',code:'LOCKED'});
      await Store.addAssessment('A',{id:'locked',patient:'locked',kind:'SCD',visit:'v'});
      for(const [k,v] of Object.entries(answers))await Store.save('A','locked',k,v);
      await Store.sync('A');await refresh();await Store.offlineReady();
    }""",scd_answers())
    for p in (signer,mixed):
        p.goto(base,wait_until='networkidle')
        p.click('[data-a=locked]')
    old.click('[data-a=locked]')
    old.select_option('#clinical select','0')
    signer.click('#review')
    signer.fill('dialog [name=by]','复核员')
    signer.click('dialog [type=submit]')
    signer.get_by_text('已复核 · 只读',exact=True).wait_for()
    profile.set_offline(True)
    old.locator('#clinical fieldset').get_by_text('否',exact=True).click()
    old.locator('#notice',has_text='刷新').wait_for()
    old.close()
    reopened=profile.new_page()
    reopened.goto(base)
    reopened.click('[data-a=locked]')
    reopened.get_by_text('已复核 · 只读',exact=True).wait_for()
    assert '9 / 9' in reopened.inner_text('#clinical')
    reopened.click('#review')
    assert '9 / 9' in reopened.inner_text('dialog')
    local=reopened.evaluate("Store.load('A')")
    assert local['pending']==0 and local['answers']['locked']['s0']=='是'
    assert local['answers']['locked']['__score']==9
    profile.close()

    # A separate device writes after queue collection but before receiving the signature.
    def edit_during_pull(route):
        mixed.evaluate("Store.save('A','locked','s0','否')")
        route.continue_()
    mixed.route('**/api/pull?*',edit_during_pull,times=1)
    mixed.evaluate("async()=>{await Store.sync('A');await refresh()}")
    mixed.locator('#saved',has_text='待核对').wait_for()
    local=mixed.evaluate("Store.load('A')")
    assert local['pending']==1 and local['answers']['locked']['s0']=='否'
    assert '8 / 9' in mixed.inner_text('#clinical') and mixed.is_disabled('#review')
    assert '已复核 · 只读' not in mixed.inner_text('#main')
    mixed.click('#clinical-report')
    report=mixed.inner_text('#ux-report-dialog')
    assert '本机改动待核对' in report and '院内已签核' not in report
    remote.close()


def explicit_answers_and_print(browser,base):
    ctx=browser.new_context()
    p=ctx.new_page()
    p.goto(base,wait_until='networkidle')
    p.evaluate("""async answers=>{
      await Store.addPatient('A',{id:'objects',code:'OBJECTS',education:'文盲/小学'});
      for(const [id,pay] of Object.entries({scalar:2,wrapped:{answer_state:'answered',value:2},
                                            refusal:{answer_state:'refused',value:null}})){
        await Store.addAssessment('A',{id,patient:'objects',kind:'MoCA-B',visit:id});
        for(const [key,value] of Object.entries({...answers,pay}))await Store.save('A',id,key,value);
        if(id!=='refusal')await Store.submit('A',id,(await Store.load('A')).versions[id],23,{by:'复核员'});
      }
      await Store.sync('A');await refresh();
    }""",moca_answers())
    for aid in ('scalar','wrapped','refusal'):
        p.click(f'[data-a={aid}]')
        p.select_option('#clinical select','5')
        pay=p.locator('#clinical input[type=number]')
        card=p.inner_text('#ux-score-root')
        if aid=='scalar':
            assert '教育层别未确认' in card and '教育层别未确认' in p.inner_text('#clinical')
            assert '19 分' not in card
        p.click('#clinical-report')
        report=p.inner_text('#ux-report-dialog')
        if aid=='refusal':
            assert pay.input_value()=='' and '拒答 1 项' in card
            assert '正确付款方式数 · 拒答' in report and 'MoCA-B 未齐' in report
        else:
            assert pay.input_value()=='2' and pay.is_disabled() and '23 / 30' in card
            assert '未作答 0 项' in card and '当前步骤范围内没有缺项' in p.inner_text('.ux-missing-list')
            assert '院内已签核' in report and '23 / 30' in report and 'MoCA-B 未齐' not in report
            assert '正确付款方式数' in report
        p.keyboard.press('Escape')
        p.click('#back')
    saved=p.evaluate("async()=> (await Store.load('A')).answers.wrapped.pay")
    assert saved==dict(answer_state='answered',value=2)
    ctx.set_offline(True)
    p.evaluate("""async()=>{
      for(const [k,state] of Object.entries({'att.white':'interrupted','att.black':'not_checked',fluency:'unknown'}))
        await Store.save('A','refusal',k,{answer_state:state,value:null});
      await refresh();
    }""")
    p.click('[data-a=refusal]')
    card=p.inner_text('#ux-score-root')
    p.click('#clinical-report')
    report=p.inner_text('#ux-report-dialog')
    for label in ('拒答','中断','待核对','未知'):
        assert label+' 1 项' in card and ' · '+label in report
    ctx.set_offline(False)
    assert not p.evaluate("Store.sync('A')")['invalid']
    p.reload(wait_until='networkidle')
    p.click('[data-a=refusal]')
    card=p.inner_text('#ux-score-root')
    for label in ('拒答','中断','待核对','未知'):
        assert label+' 1 项' in card
    ctx.close()


def offline_interruption_and_quarantine(browser,base):
    ctx=browser.new_context()
    p=ctx.new_page()
    p.goto(base,wait_until='networkidle')
    p.evaluate("""async answers=>{
      await Store.addPatient('A',{id:'m7',code:'RECONNECT'});
      await Store.addAssessment('A',{id:'m7',patient:'m7',kind:'MoCA-B',visit:'v'});
      for(const [k,v] of Object.entries(answers))await Store.save('A','m7',k,v);
      await Store.save('A','m7','__score',23);
      await Store.sync('A');await refresh();await Store.offlineReady();
    }""",moca_answers())
    p.click('[data-a=m7]')
    assert '23 / 30' in p.inner_text('#clinical')
    ctx.set_offline(True)
    p.evaluate("Store.save('A','m7','att.white',{answer_state:'interrupted',value:null})")
    p.reload()
    p.click('[data-a=m7]')
    assert '中断 1 项' in p.inner_text('#ux-score-root')
    assert p.evaluate("Store.load('A')")['pending']==1
    ctx.set_offline(False)
    receipt=p.evaluate("Store.sync('A')")
    assert not receipt['invalid'] and not receipt['pending']
    p.close()
    p=ctx.new_page()
    p.goto(base,wait_until='networkidle')
    p.click('[data-a=m7]')
    def report():
        return p.evaluate("fetch('/api/reports/assessment?site_id=A&assessment_id=m7').then(r=>r.json())")
    def review():
        p.click('#review')
        p.fill('dialog [name=by]','复核员')
        p.click('dialog [type=submit]')
    def blocked():
        for sign in (False,True):
            reason=p.evaluate("""async sign=>{
              const data=await Store.load('A');
              try{await Store.submit('A','m7',data.versions.m7,23,sign?{by:'复核员'}:undefined)}
              catch(e){return e.message}
            }""",sign)
            assert reason and '必答' in reason,reason
        review()
        p.locator('dialog[open] [role=alert]').filter(has_text=re.compile('必填|必答')).wait_for()
        p.click('dialog[open] .cancel')
        assert report()['status']=='draft' and not p.evaluate("Store.load('A')")['pending']
    r=report()
    assert r['total_score'] is None and r['reminders']['interrupted_items']==['att.white']
    assert r['reminders']['missing_items']==['att.white'] and '中断 1 项' in p.inner_text('#ux-score-root')
    blocked()
    p.evaluate("""async()=>{
      await Store.save('A','m7','att.white',1);await Store.sync('A');
      await Store.save('A','m7','att.white',-1);
      await Store.save('A','m7','pay.note',123);
      await Store.sync('A');
    }""")
    p.reload(wait_until='networkidle')
    p.click('[data-a=m7]')
    data=p.evaluate("Store.load('A')")
    assert data['answers']['m7']['att.white']==1
    assert {i['key'] for i in data['issues'] if i['assessment']=='m7'}=={'att.white','pay.note'}
    blocked()
    p.select_option('#clinical select','10')
    p.fill('#clinical input','1')
    p.get_by_role('button',name='保存此项').click()
    p.wait_for_function('writing===0')
    review()
    p.get_by_text('已复核 · 只读',exact=True).wait_for()
    r=report()
    assert r['status']=='signed' and r['total_score']==23 and not r['reminders']['interrupted_items']
    ctx.close()


def legacy_codes_and_site_steps(browser,base):
    ctx=browser.new_context()
    p=ctx.new_page()
    p.goto(base,wait_until='networkidle')
    p.evaluate("""async()=>{
      for(const site of ['A','B']){
        await Store.addPatient(site,{id:'steps',code:'STEPS'});
        await Store.addAssessment(site,{id:'steps',patient:'steps',kind:site==='A'?'SCD':'ADAS',visit:'v'});
        await Store.sync(site);
      }
      await refresh();await Store.offlineReady();
    }""")
    p.click('[data-a=steps]')
    p.select_option('#clinical select','9')
    p.select_option('#site','B')
    p.click('[data-a=steps]')
    p.locator('#clinical h3',has_text='第 1 试').wait_for()
    assert p.locator('#clinical fieldset').count()==10
    p.select_option('#clinical select','3')
    p.locator('#clinical select').evaluate("""s=>{
        s.add(new Option('旧步骤','99'));s.value='99';s.dispatchEvent(new Event('change'));
    }""")
    assert p.input_value('#clinical select')=='0'
    p.select_option('#site','A')
    p.click('[data-a=steps]')
    assert p.input_value('#clinical select')=='9'
    # Simulate the patient table already cached by an older release.
    ctx.set_offline(True)
    p.evaluate("""async()=>new Promise((resolve,reject)=>{
      const request=indexedDB.open('ad-course-terminal-v1');
      request.onsuccess=()=>{
        const db=request.result,t=db.transaction(['patients','assessments'],'readwrite');
        t.objectStore('patients').put({id:'legacy',site:'A'});
        t.objectStore('assessments').put({site:'A',id:'legacy',patient:'legacy',visit:'v',kind:'SCD'});
        t.oncomplete=()=>{db.close();resolve()};t.onabort=()=>reject(t.error);
      };
    })""")
    p.reload()
    p.locator('[data-a=steps]').wait_for()
    p.fill('#search','编号待补')
    assert '编号待补' in p.inner_text('#people') and p.locator('[data-a]').count()==1
    p.click('[data-a=legacy]')
    assert '编号待补' in p.inner_text('#main')
    p.click('#back')
    p.fill('#search','steps')
    p.click('[data-a=steps]')
    p.locator('#clinical h3').wait_for()
    ctx.close()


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
        signed_tabs_and_pending_edits(browser,base)
        explicit_answers_and_print(browser,base)
        offline_interruption_and_quarantine(browser,base)
        legacy_codes_and_site_steps(browser,base)
        offline_audit_and_evidence(browser,base)
        conflict_owners(browser,base)
        duplicate_demo_registration_and_recovery(browser,base)
        assert not errors, errors
        browser.close();server.shutdown()
        verify_database(server.path)
        print('PASS: site A registration / offline keyboard entry / close and reopen / nine questions / signed review / sync / query / encrypted package imported twice / site B same code / MoCA-B 29 out of 30 / both sites counted')
if __name__=='__main__':run()
