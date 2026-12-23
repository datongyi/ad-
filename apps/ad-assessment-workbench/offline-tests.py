"""Run: python offline-tests.py (Python Playwright + Edge or Chrome). No existing data used."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import os
from playwright.sync_api import sync_playwright
from server import Server

def run(base):
    with sync_playwright() as pw:
        edge=Path(os.environ.get("ProgramFiles(x86)",""))/"Microsoft/Edge/Application/msedge.exe"
        browser=pw.chromium.launch(executable_path=str(edge) if edge.is_file() else None)
        def device():
            ctx=browser.new_context()
            page=ctx.new_page()
            page.goto(base+"/patient.html")
            page.add_script_tag(url="/session.js")
            page.evaluate("ADSession.connect()")
            page.add_script_tag(url="/offline.js")
            page.add_script_tag(url="/media.js")
            page.evaluate("Store.init()")
            page.evaluate("Store.offlineReady()")
            page.wait_for_function("navigator.serviceWorker.controller!==null")
            return ctx,page
        ctx,a=device()
        a.evaluate("""async()=>{await Store.addPatient('A',{id:'p1',code:'DEMO-1',education:'大学'});
          await Store.addPatient('B',{id:'p2',code:'DEMO-1'});
          await Store.addAssessment('A',{id:'a1',patient:'p1',visit:'v1',kind:'MoCA-B'});
          await Store.save('A','a1','fluency',3);await Store.save('A','a1','pay',1);}""")
        ctx.set_offline(True)
        a.close()
        a=ctx.new_page();a.goto(base+"/")
        a.wait_for_function("typeof Store==='object'")
        data=a.evaluate("Store.load('A')");assert data['answers']['a1']['fluency']==3 and data['pending']==3
        a.goto(base+"/patient.html?s=assets/s01.png");a.wait_for_function("document.querySelector('img').naturalWidth>0")
        assert a.locator("#guide").is_visible()
        assert not a.locator("#draw-note").is_visible()
        assert not a.locator("#drawing-controls").is_visible()
        a.add_script_tag(url="/offline.js");a.add_script_tag(url="/media.js")
        a.evaluate("MediaUI.open('a1','A')")
        a.get_by_text("载入合成语音").click();a.get_by_text("确认并保存").click()
        a.get_by_text("已保存的本机证据（1）").wait_for()
        a.get_by_text("照片",exact=True).click();a.get_by_text("保存示例纸笔照片").click()
        a.get_by_text("已保存的本机证据（2）").wait_for()
        a.get_by_text("笔迹",exact=True).click()
        box=a.locator("dialog section canvas").first.bounding_box()
        a.mouse.move(box['x']+20,box['y']+20);a.mouse.down();a.mouse.move(box['x']+40,box['y']+40,steps=5);a.mouse.up()
        a.get_by_text("保存本次笔迹").click();a.get_by_text("已保存的本机证据（3）").wait_for()
        a.get_by_text("关闭",exact=True).click()
        with a.expect_popup() as opened:
            a.evaluate("showStimulus('assets/s01.png','a1','A')")
        patient=opened.value
        patient.on("dialog",lambda dialog:dialog.accept())
        patient.locator("canvas").wait_for(state="visible")
        box=patient.locator("canvas").bounding_box()
        patient.mouse.move(box['x']+30,box['y']+30);patient.mouse.down()
        patient.mouse.move(box['x']+70,box['y']+80,steps=5);patient.mouse.up()
        patient.get_by_role("button",name="确认提交").click();patient.get_by_text("已收到，感谢您完成本题。",exact=True).wait_for()
        patient.close();a.reload();a.add_script_tag(url="/offline.js");a.add_script_tag(url="/media.js")
        a.evaluate("MediaUI.open('a1','A')");a.get_by_text("已保存的本机证据（4）").wait_for()
        assert a.locator('article').filter(has_text="MoCA-B 执行连线笔迹").locator('canvas').evaluate("(c)=>getComputedStyle(c).backgroundImage.includes('s01.png')")
        replay=a.locator('article').filter(has_text='MoCA-B 执行连线笔迹').get_by_text('按采集时间回放')
        replay.click();a.wait_for_function("document.querySelectorAll('article button:disabled').length===0")
        backup=a.evaluate("async()=>(await Store.backup('A',false)).text()")
        assert a.evaluate("(async()=>(await Store.load('A')).pending)()")==3
        ctx.set_offline(False)
        a.add_script_tag(url="/session.js")
        a.evaluate("ADSession.connect()")
        ack=a.evaluate("Store.sync('A')");assert len(ack['acked'])==3 and ack['pending']==0,ack
        ctx2,b=device()
        b.evaluate("Store.sync('A')");assert b.evaluate("(async()=>(await Store.load('A')).answers.a1.fluency)()")==3
        b.evaluate("Store.save('A','a1','fluency',4)");a.evaluate("Store.save('A','a1','fluency',2)")
        a.evaluate("Store.sync('A')");ack=b.evaluate("Store.sync('A')")
        assert len(ack['conflicts'])==1 and ack['pending']==0,ack
        assert b.evaluate("(async()=>(await Store.load('A')).answers.a1.fluency)()")==2
        b.evaluate("""async()=>{const r=await(await fetch('/api/conflicts?site=A')).json();await ADSession.request('/api/resolve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({site:'A',id:r.rows[0].id,expectedHead:r.rows[0].head,choice:'candidate',reviewer:'模拟复核',reason:'核对记录'})});await Store.sync('A');}""")
        assert b.evaluate("(async()=>(await Store.load('A')).answers.a1.fluency)()")==4
        assert b.evaluate("(async()=>(await Store.listMedia('A','a1')).length)()")==0
        ctx3,c=device();c.evaluate("s=>Store.restore('A',new Blob([s]))",backup)
        assert c.evaluate("(async()=>(await Store.listMedia('A','a1')).length)()")==4
        assert c.evaluate("(async()=>(await Store.load('A')).pending)()")==3
        try:c.evaluate("s=>Store.restore('A',new Blob([s]))",backup)
        except Exception as err:assert '已有数据' in str(err)
        else:raise AssertionError("non-empty restore must fail")
        ack=c.evaluate("Store.sync('A')");assert ack['pending']==0
        assert c.evaluate("(async()=>(await Store.load('A')).answers.a1.fluency)()")==4
        assert c.evaluate("async()=>(await (await fetch('/api/query?site=A')).json()).rows.length")==1
        # Two devices register different patients with the same code before either has pulled.
        for page,patient in [(a,'left'),(b,'right')]:
            page.evaluate("""async id=>{
              await Store.addPatient('A',{id,code:'DEMO-X'});
              await Store.addAssessment('A',{id,patient:id,visit:id,kind:'SCD'});
              await Store.save('A',id,'s0','是');
            }""",patient)
        assert not a.evaluate("Store.sync('A')")['conflicts']
        same=b.evaluate("Store.sync('A')")
        assert same['pending']==0 and '同院编号' in same['conflicts'][0]['reason'],same
        ctx4,d=device()
        for page in (a,b,d):
            assert page.evaluate("Store.sync('A')")['pending']==0
            data=page.evaluate("Store.load('A')")
            assert {p['id'] for p in data['patients'] if p.get('duplicate')}=={'left','right'}
            assert all(data['answers'][k]['s0']=='是' for k in ('left','right'))
        d.evaluate("""async()=>{await Store.addPatient('B',{id:'other',code:'DEMO-X'});
          await Store.addAssessment('B',{id:'other',patient:'other',visit:'v',kind:'SCD'});}""")
        assert not d.evaluate("Store.sync('B')")['conflicts']
        review=ctx4.new_page()
        review.goto(base,wait_until='networkidle')
        review.click('[data-view=data]')
        card=review.locator('.ux-conflict-card').filter(has_text='@assessment')
        card.get_by_text('建档尚未生效',exact=False).wait_for()
        assert not card.get_by_text('保留院内版本').count()
        card.get_by_text('采纳本机提交值').click()
        assert review.locator('dialog [name=choice] option').all_text_contents()==['采纳本机提交值']
        review.fill('dialog [name=patientCode]','DEMO-Y')
        review.fill('dialog [name=reviewer]','模拟复核')
        review.fill('dialog [name=reason]','核实为独立档案')
        review.click('dialog [type=submit]')
        review.locator('dialog[open]').wait_for(state='hidden')
        review.close()
        a.evaluate("Store.sync('A')")
        assert a.evaluate("async()=> (await Store.load('A')).patients.find(p=>p.id==='right').code")=='DEMO-Y'

        # Legacy invalid text, a correction already in the queue and an unrelated assessment.
        bad=a.evaluate("""async()=>{
          await Store.save('A','left','inter0','是');
          const bad=await Store.save('A','left','inter0.e','3个月');
          await Store.save('A','left','inter0.e','3');
          await Store.save('A','a1','fluency',7);
          return bad.id;
        }""")
        ack=a.evaluate("Store.sync('A')")
        assert ack['invalid'][0]['id']==bad and ack['pending']==0 and not ack['conflicts'],ack
        assert a.evaluate("""async id=>JSON.parse(await (await Store.backup('A',false)).text())
          .events.some(e=>e.id===id&&e.invalid&&e.value==='3个月')""",bad)
        d.evaluate("Store.sync('A')")
        a.evaluate("""async()=>{
          const answers={exec:'完全按顺序',fluency:7,pay:1,'att.white':1,'att.black':2};
          for(const prefix of ['imm0','imm1','abstract','visual','name']){
            const count={imm0:5,imm1:5,abstract:3,visual:10,name:4}[prefix];
            for(let i=0;i<count;i++)answers[prefix+'.'+i]='命中';
          }
          for(let i=0;i<6;i++)answers['ori.'+i]='正确';
          for(let i=0;i<5;i++)answers['delay.'+i]='分类提示后找回';
          for(const [key,value] of Object.entries(answers))await Store.save('A','a1',key,value);
        }""")
        assert not a.evaluate("Store.sync('A')")['conflicts']
        for page in (c,d):page.evaluate("Store.sync('A')")
        answers=d.evaluate("async()=> (await Store.load('A')).answers")
        assert answers['left']['inter0.e']=='3' and answers['a1']['fluency']==7
        a.evaluate("Store.save('A','left','inter0.e','-1')")
        assert a.evaluate("Store.sync('A')")['invalid']
        a.evaluate("Store.save('A','left','inter0.e','NA')")
        assert not a.evaluate("Store.sync('A')")['conflicts']
        d.evaluate("Store.sync('A')")
        assert d.evaluate("async()=> (await Store.load('A')).answers.left['inter0.e']")=='NA'
        # A rejected signature and an unrelated field error share the same assessment.
        bad=a.evaluate("""async()=>{
          await Store.save('A','a1','pay.note',123);
          await Store.sync('A');
          await Store.submit('A','a1',(await Store.load('A')).versions.a1,0,{by:'模拟'});
          await Store.sync('A');
          return (await Store.load('A')).issues;
        }""")
        assert {i['key'] for i in bad if i['assessment']=='a1'}=={'pay.note','__status'}
        # A single queued envelope cannot straddle the 100-entry upload page.
        result=a.evaluate("""async()=>{
          for(let i=0;i<99;i++)await Store.save('A','a1','fluency',i);
          const versions=(await Store.load('A')).versions.a1;
          await Store.save('A','a1','pay',2);
          try{await Store.submit('A','a1',versions,24,{by:'模拟'})}catch(e){
            if(!e.message.includes('已改变'))throw e;
          }
          const latest=await Store.load('A');
          await Store.submit('A','a1',latest.versions.a1,24,{by:'模拟'});
          return Store.sync('A');
        }""")
        assert len(result['acked'])==101 and result['pending']==0 and not result['conflicts'],result
        local=a.evaluate("Store.load('A')")
        assert [i['key'] for i in local['issues'] if i['assessment']=='a1']==['pay.note']
        d.evaluate("Store.sync('A')")
        current=d.evaluate("async()=> (await Store.load('A')).answers.a1")
        assert current['__score']==24 and current['__status']=='signed' and current['__review']
        c.evaluate("async()=>Store.submit('A','a1',(await Store.load('A')).versions.a1,null,{by:'模拟'})")
        for page in (c,d):
            try:page.evaluate("Store.save('A','a1','pay',0)")
            except Exception as err:assert '刷新' in str(err)
            else:raise AssertionError('pending or signed assessment must reject stale writes')
        try:c.evaluate("Store.putMedia('A','a1',{type:'trace',paths:[]})")
        except Exception as err:assert '已复核' in str(err)
        else:raise AssertionError("reviewed assessment must reject more media")
        # This device last pulled a draft. Only its upload arrives after signoff.
        b.evaluate("""async()=>{
          await Store.save('A','a1','fluency',1);
          for(let i=0;i<198;i++)await Store.save('A','left','s1','是');
          const fork=(await Store.sync('A')).conflicts.find(c=>c.assessment==='a1');
          const current=(await (await fetch('/api/conflicts?site=A')).json()).rows.find(c=>c.id===fork.id);
          const result=await ADSession.request('/api/resolve',{method:'POST',headers:{'Content-Type':'application/json'},
             body:JSON.stringify({site:'A',id:fork.id,expectedHead:current.head,choice:'candidate',reason:'核对后更正'})});
          if(!result.ok)throw Error(await result.text());
          await Store.save('A','left','s2','否');await Store.sync('A');
        }""")
        pages=[]
        def drop_second(route):
            pages.append(route.request.url)
            if len(pages)>1:route.abort()
            else:route.continue_()
        d.route('**/api/pull?*',drop_second)
        try:d.evaluate("Store.sync('A')")
        except Exception:assert len(pages)==2,pages
        else:raise AssertionError('second page should have been interrupted')
        d.unroute('**/api/pull?*',drop_second)
        d.reload()
        for script in ('session','offline','clinical'):d.add_script_tag(url='/'+script+'.js')
        d.evaluate("ADSession.connect()")
        local=d.evaluate("Store.load('A')")
        assert local['answers']['a1']['__status']=='draft' and local['answers']['a1']['fluency']==1
        assert not any(i['assessment']=='a1' for i in local['issues'])
        assert d.evaluate("a=>Clinical.summary('MoCA-B',a).score",local['answers']['a1'])==22
        assert 's2' not in local['answers']['left']
        d.evaluate("Store.sync('A')")
        assert d.evaluate("async()=> (await Store.load('A')).answers.left.s2")=='否'
        print("PASS: offline shell + stimulus, close/reopen, three evidence types, patient-window trace with anchored replay, signed attachment lock, two-device conflict/resolution, empty-site restore, old-backup replay")
        browser.close()

if __name__=="__main__":
    with TemporaryDirectory() as tmp:
        with Server(('127.0.0.1',0),Path(tmp)/'demo.db',demo=True) as server:
            thread=Thread(target=server.serve_forever,daemon=True);thread.start()
            try:run('http://127.0.0.1:'+str(server.server_port))
            finally:server.shutdown();thread.join()
