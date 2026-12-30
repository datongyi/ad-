"""End-to-end acceptance for the workbench UX additions."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import json
import os

from playwright.sync_api import sync_playwright

from server import Server


ROOT = Path(__file__).resolve().parents[2]
MESSY_CSV = ROOT / "datasets" / "examples" / "external_group_messy.csv"


def check_workbench(page, browser, base, guide):
    aid = 'sandbox-demo-moca'
    def sync():
        old = page.locator('#mode').element_handle()
        page.get_by_role('button', name='立即同步', exact=True).click()
        page.wait_for_function('el=>!el.isConnected', arg=old)

    def review():
        page.click('#review')
        page.fill('dialog [name=by]', '模拟复核')
        page.click('dialog [type=submit]')
        page.locator('dialog[open]').wait_for(state='hidden')

    page.select_option('#clinical select','1')
    page.click('#mode')
    sync()
    assert page.inner_text('#mode')=='评分热键：关'
    page.keyboard.press('Digit0')
    local=page.evaluate("Store.load('A')")
    assert local['answers'][aid]['imm0.0']=='命中' and local['pending']==0

    page.select_option('#clinical select','0')
    with page.expect_popup() as opened:
        page.get_by_role('button',name='在受试屏展示本题图版').click()
    patient=opened.value
    patient.on('dialog',lambda d:d.accept())
    canvas=patient.locator('canvas')
    canvas.wait_for(state='visible')
    show=page.get_by_role('button',name='在受试屏展示本题图版')
    show.click()
    box=canvas.bounding_box()
    patient.mouse.move(box['x']+20,box['y']+20)
    patient.mouse.down()
    page.click('#patient-break')
    patient.locator('#pause-screen').wait_for(state='visible')
    assert not canvas.evaluate("el=>el.hasPointerCapture(1)")
    patient.mouse.move(box['x']+70,box['y']+70,steps=6)
    patient.mouse.up()
    page.click('#patient-break')
    patient.locator('#pause-screen').wait_for(state='hidden')
    patient.mouse.click(box['x']+35,box['y']+35)
    show.click()  # Re-displaying an unfinished trial must retain both strokes.
    patient.click('#submit')
    patient.locator('#receipt').wait_for(state='visible',timeout=5500)
    generation=page.evaluate("id=>state.assessments.find(a=>a.id===id).generation",aid)
    paths=page.evaluate("async ([id,g])=>(await Store.listMedia('A',id,g)).at(-1).paths",[aid,generation])
    assert len(paths)==2 and paths[0]['interrupted'] and len(paths[0]['points'])==1,paths
    old_url=patient.url
    show.click()
    patient.wait_for_url(lambda url: url!=old_url)
    canvas.wait_for(state='visible')
    assert not patient.locator('#receipt').is_visible()
    patient.mouse.click(box['x']+45,box['y']+45)
    patient.click('#submit')
    patient.locator('#receipt').wait_for(state='visible',timeout=5500)
    page.click('#patient-break')
    page.select_option('#clinical select','8')
    show.click()
    patient.wait_for_url('**/*s02.png*')
    patient.locator('#pause-screen').wait_for(state='visible')
    assert not patient.locator('img').is_visible()
    assert page.inner_text('#patient-break')=='恢复受试端界面'
    page.click('#patient-break')
    patient.locator('img').wait_for(state='visible')
    assert not patient.locator('#pause-screen').is_visible()
    page.select_option('#clinical select','0')
    show.click()
    canvas.wait_for(state='visible')
    patient.mouse.click(box['x']+25,box['y']+25)
    page.click('#media')
    page.get_by_text('载入合成语音').click()
    note=page.get_by_label('已核对的原话')
    page.get_by_text('请试听、核对原话，然后保存。').wait_for()
    note.fill('模拟第一代原话')
    page.get_by_text('确认并保存',exact=True).click()
    page.get_by_text('已保存的本机证据（3）').wait_for()
    page.locator('dialog[open]').get_by_role('button',name='关闭',exact=True).click()
    evidence=page.evaluate("([id,g])=>Store.listMedia('A',id,g)",[aid,generation])
    assert [len(m['paths']) for m in evidence if m['type']=='trace']==[2,1]
    assert len({m['generation'] for m in evidence})==1

    report=page.locator('#ux-report-dialog')
    page.select_option('#clinical select','3')
    page.fill('#clinical textarea','梨、苹果、桃子')
    assert page.locator('#clinical [data-unsaved]').first.is_visible()
    page.fill('#clinical input[type=number]','14')
    page.locator('#clinical fieldset').last.get_by_text('保存此项').click()
    page.wait_for_function("writing===0")
    assert page.locator('#clinical textarea').input_value()=='梨、苹果、桃子'
    assert '尚未保存' in page.inner_text('#clinical')
    saved_mid=page.evaluate("Store.load('A')")['answers'][aid]
    assert saved_mid['fluency']==14 and 'fluency.note' not in saved_mid
    page.locator('#clinical fieldset').first.get_by_text('保存此项').click()
    page.wait_for_function("writing===0")
    assert not page.locator('#clinical [data-unsaved]').first.is_visible()
    assert page.evaluate("Store.load('A')")['answers'][aid]['fluency.note']=='梨、苹果、桃子'
    page.click('#clinical-report')
    assert '25 / 30' in report.inner_text() and '本机草稿' in report.inner_text()
    assert '有效水果个数　14' in report.text_content()
    report.get_by_role('button',name='关闭').click()
    page.select_option('#clinical select','4')
    page.locator('#clinical fieldset').first.get_by_text('待核对',exact=True).click()
    page.wait_for_function("writing===0")
    for synced in (False,True):
        if synced:sync()
        page.click('#patient-timeline')
        timeline=page.locator('#ux-timeline-dialog')
        assert '暂缓原始总分' in timeline.inner_text() and '24 ·' not in timeline.inner_text()
        assert timeline.locator('.ux-trend-svg,.ux-delta-bar').count()==0
        timeline.get_by_role('button',name='关闭').click()
        page.click('#clinical-report')
        assert '暂缓原始总分' in report.inner_text() and '时间　待核对' in report.text_content()
        assert not report.locator('.ux-report-bar').count()
        report.get_by_role('button',name='关闭').click()
    page.select_option('#clinical select','4')
    page.locator('#clinical fieldset').first.get_by_text('正确',exact=True).click()
    page.wait_for_function('writing===0')
    page.select_option('#clinical select','5')
    page.fill('#clinical textarea','旧付款原话')
    page.locator('#clinical fieldset').first.get_by_text('保存此项').click()
    page.wait_for_function('writing===0')
    review()
    page.get_by_text('已复核 · 只读',exact=True).wait_for()
    second=browser.new_context()
    other=second.new_page()
    other.goto(base,wait_until='networkidle')
    other.evaluate("Store.sync('A')")
    before=other.evaluate("Store.load('A')")['answers'][aid]
    assert before['pay.note']=='旧付款原话' and before['__review'] and before['__status']=='signed'
    other.evaluate("Store.save('A','sandbox-demo-sync','pay.note','另存的旧改动')")
    guide.get_by_role('button',name='一键载入演示病例').click()
    page.wait_for_function("state.answers['sandbox-demo-moca'].__status===undefined")
    for device in (other,page):
        device.evaluate("Store.sync('A')")
        after=device.evaluate("Store.load('A')")
        assert after['pending']==0 and after['answers'][aid]['__score']==24
        assert not {'__status','__review','pay.note'} & after['answers'][aid].keys()
        assert 'pay.note' not in after['answers']['sandbox-demo-sync']
    assert other.evaluate("""async()=>JSON.parse(await(await Store.backup('A',false)).text())
                         .events.some(e=>e.invalid&&e.value==='另存的旧改动')""")
    patient.click('#submit')
    patient.get_by_text('作答暂未保存，请告诉医护人员。').wait_for(timeout=5000)
    patient.close()
    current=page.evaluate("id=>state.assessments.find(a=>a.id===id).generation",aid)
    assert current!=generation and page.evaluate("([id,g])=>Store.listMedia('A',id,g)",[aid,current])==[]
    history=page.evaluate("""async id=>JSON.parse(await(await Store.backup('A',false)).text())
                          .media.filter(m=>m.assessment===id)""",aid)
    assert len(history)==3 and any(m.get('text')=='模拟第一代原话' for m in history)
    page.locator('.ux-case-links button').filter(has_text='DEMO-MOCA').click()
    page.click('#media')
    page.get_by_text('已保存的本机证据（0）').wait_for()
    assert '模拟第一代原话' not in page.inner_text('dialog[open]')
    page.locator('dialog[open]').get_by_role('button',name='关闭',exact=True).click()
    second.close()
    # A second tab in this same profile replaces a 24-point draft with a signed 25.
    fresh=page.context.new_page()
    fresh.goto(base,wait_until='networkidle')
    fresh.evaluate("""async id=>{
      const r=await ADSession.request('/api/sandbox/seed',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      if(!r.ok)throw Error(await r.text());
      await Store.sync('A');
      const a=(await Store.load('A')).assessments.find(x=>x.id===id);
      await Store.putMedia('A',id,{generation:a.generation,type:'audio',text:'NEWGEN'});
      await Store.save('A',a,'pay',3);
      await Store.submit('A',id,(await Store.load('A')).versions[id],25,{by:'模拟复核'});
      await Store.sync('A');
    }""",aid)
    fresh.click('[data-view=home]')
    fresh.click(f'[data-a="{aid}"]')
    fresh.get_by_text('已复核 · 只读',exact=True).wait_for()
    fresh.click('#clinical-report')
    printed=fresh.inner_text('#ux-report-dialog')
    assert '院内已签核' in printed and '25 / 30' in printed
    fresh.close()
    assert '24 / 30' in page.inner_text('#clinical')
    page.click('#clinical-report')
    page.locator('#notice',has_text='刷新后再打印').wait_for()
    assert not page.locator('#ux-report-dialog').count()
    page.click('#media')
    page.locator('dialog[open] [role=status]',has_text='刷新').wait_for()
    assert 'NEWGEN' not in page.inner_text('dialog[open]')
    page.keyboard.press('Escape')
    page.evaluate('refresh()')
    local=page.evaluate("id=>Store.localAudit('A',id,state.assessments.find(a=>a.id===id).generation)",aid)
    assert sum(e['key']=='@assessment' for e in local['events'])==1
    assert not any(e['value']=='旧付款原话' for e in local['events'])
    page.locator('.ux-case-links button').filter(has_text='DEMO-SYNC').click()
    page.wait_for_function("active==='sandbox-demo-sync' && document.querySelector('#saved')?.textContent==='本机草稿'")
    page.evaluate("document.querySelector('#notice').textContent=''")
    review()
    assert '待裁决' in page.inner_text('#notice') and '已复核' not in page.inner_text('#saved'), (page.inner_text('#notice'),page.inner_text('#saved'),page.evaluate("Store.load('A')"))
    assert page.evaluate("async()=> (await Store.load('A')).answers['sandbox-demo-sync'].__status||'draft'")=='draft'


def check_shared_import_snapshot(page, tmp):
    first=Path(tmp)/'preview-old.csv';second=Path(tmp)/'preview-new.csv'
    first.write_text('patient_code,visit_date,scale,score\nRACE-X,2026-12-20,CDR,1\n',encoding='utf-8')
    second.write_text('patient_code,visit_date,scale,score\nRACE-Y,2026-12-20,CDR,2\nRACE-Z,2026-12-20,CDR,3\n',encoding='utf-8')
    page.evaluate("""() => {
      const original=window.fetch.bind(window); let release;
      window.__previewGate=new Promise(resolve=>release=resolve);
      window.__releasePreview=release; window.__waitingPreview=false;
      window.fetch=async (url,options={})=>{
        let body={}; try { body=JSON.parse(options.body||'{}'); } catch {}
        if (String(url).includes('/api/shared-dataset/import') && body.dry_run && !window.__waitingPreview) {
          window.__waitingPreview=true; await window.__previewGate; window.fetch=original;
        }
        return original(url,options);
      };
    }""")
    uploader=page.locator('.ux-dataset input[type=file]')
    uploader.set_input_files(str(first))
    page.locator('.ux-dataset').get_by_role('button',name='预检导入').click()
    page.wait_for_function('window.__waitingPreview===true')
    uploader.set_input_files(str(second))
    page.evaluate('window.__releasePreview()')
    page.wait_for_timeout(100)
    assert page.locator('.ux-dataset').get_by_role('button',name='确认导入').count()==0
    page.locator('.ux-dataset').get_by_role('button',name='预检导入').click()
    page.get_by_text('可导入 2 行。',exact=True).wait_for()
    page.locator('.ux-dataset').get_by_role('button',name='确认导入').click(click_count=2)
    page.get_by_text('导入完成：2 行',exact=False).wait_for()
    records=page.evaluate("fetch('/api/shared-dataset/export?format=json').then(r=>r.json())")['records']
    codes={r['patient_code'] for r in records}
    assert {'RACE-Y','RACE-Z'}.issubset(codes) and 'RACE-X' not in codes,codes


def run():
    assert MESSY_CSV.is_file(), f"Missing dataset fixture: {MESSY_CSV}"
    with TemporaryDirectory(prefix="ad-ux-e2e-") as tmp:
        db_path = Path(tmp) / "ux-e2e.sqlite3"
        with Server(("127.0.0.1", 0), db_path, demo=True) as server, sync_playwright() as pw:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            base = f"http://127.0.0.1:{server.server_port}"
            exe = os.getenv("AD_TEST_BROWSER") or next(
                (p for p in (
                    Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
                    Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
                ) if p.exists()), None)
            browser = pw.chromium.launch(executable_path=str(exe) if exe else None)
            context = browser.new_context(accept_downloads=True)
            page = context.new_page()
            console_errors, page_errors, bad_responses = [], [], []
            page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on("response", lambda res: bad_responses.append(f"{res.status} {res.url}") if res.status in (404, 500) else None)
            try:
                page.goto(base, wait_until="networkidle")
                page.locator("#main h1").wait_for()
                page.wait_for_function("'serviceWorker' in navigator", timeout=15000)
                page.evaluate("navigator.serviceWorker.ready")
                page.reload(wait_until="networkidle")
                page.wait_for_function("!!navigator.serviceWorker?.controller", timeout=15000)
                page.locator("#ux-status").get_by_text("在线", exact=True).wait_for()
                page.locator("#ux-status").get_by_text("本地缓存：就绪", exact=True).wait_for()
                assert page.locator("#ux-status").is_visible()

                page.get_by_role("button", name="3分钟快速验收").click()
                guide = page.locator("#ux-sandbox")
                for step_idx in (0, 1):
                    guide.locator(".ux-checklist li").nth(step_idx).get_by_role("button", name="开始").click()
                    guide.locator("[data-ux-status]").get_by_text("请先一键载入演示病例", exact=False).wait_for()
                    assert guide.locator(".ux-progress-text").inner_text() == "已完成 0 / 5"
                    assert guide.locator(".ux-checklist input:checked").count() == 0
                    assert len(context.pages) == 1
                guide.get_by_role("button", name="一键载入演示病例").click()
                page.locator(".ux-case-links button").first.wait_for()
                assert page.locator(".ux-case-links button").count() == 3
                guide.get_by_role("button", name="一键载入演示病例").click()
                page.wait_for_function("document.querySelectorAll('.ux-case-links button').length === 3")
                assert page.locator(".ux-case-links button").count() == 3
                guide.locator(".ux-checklist li").nth(0).get_by_role("button", name="开始").click()
                guide.get_by_text("已完成 1 / 5", exact=True).wait_for()
                assert page.evaluate("active") == "sandbox-demo-moca"
                with page.expect_popup() as guide_popup:
                    guide.locator(".ux-checklist li").nth(1).get_by_role("button", name="开始").click()
                guide_patient = guide_popup.value
                guide.get_by_text("已完成 2 / 5", exact=True).wait_for()
                guide_patient.locator("img").wait_for(state="visible")
                guide_patient.wait_for_function("document.querySelector('img').naturalWidth > 0")
                assert "s01.png" in guide_patient.url
                assert "正在准备本题材料" not in guide_patient.inner_text("#guide")
                page.select_option("#clinical select", "8")
                page.get_by_role("button", name="在受试屏展示本题图版").click()
                guide_patient.wait_for_url("**/*s02.png*")
                guide_patient.wait_for_function("document.querySelector('img').naturalWidth > 0")
                assert len(context.pages) == 2
                guide_patient.close()
                page.select_option("#clinical select", "0")
                page.locator(".ux-case-links button").filter(has_text="DEMO-MOCA").click()

                try:
                    page.locator("#clinical legend").first.wait_for(timeout=8000)
                except Exception:
                    print("Main view after opening demo case:", page.locator("#main").inner_text())
                    print("Browser errors:", page_errors, console_errors)
                    raise
                page.locator(".ux-assist progress").wait_for()
                page.get_by_role("heading", name="限时任务计时器").wait_for()
                page.locator(".ux-instructions summary").get_by_text("规范施测指导语与原卷页码").wait_for()
                page.locator(".ux-score-card").get_by_role("heading", name="分值解释").wait_for()
                assert "24" in page.locator(".ux-score-card").inner_text()
                assert "19 分" in page.locator(".ux-score-card").inner_text()
                assert "文盲/小学节点 19 分" in page.inner_text("#clinical")
                assert "教育层别未确认" not in page.inner_text("#main")
                page.locator(".ux-instructions summary").click()
                page.wait_for_function("document.querySelector('.ux-instructions')?.open === true")
                page.locator("#clinical select").select_option("7")
                page.locator(".ux-instructions").get_by_text("当前步骤：延迟回忆", exact=True).wait_for()

                page.locator("#audit-trail").click()
                audit_dialog = page.locator("#ux-audit-dialog")
                audit_dialog.get_by_text("事件溯源与防篡改审计", exact=True).wait_for()
                assert audit_dialog.locator(".ux-audit-item").count() > 0
                audit_dialog.get_by_role("button", name="关闭").click()

                page.locator("#patient-timeline").click()
                timeline_dialog = page.locator("#ux-timeline-dialog")
                timeline_dialog.get_by_text("受试者纵向随访轨迹（离线可用）", exact=True).wait_for()
                assert timeline_dialog.locator(".ux-trend-svg").count() == 1
                timeline_dialog.get_by_role("button", name="关闭").click()

                patient_page = context.new_page()
                patient_page.goto(base + "/patient.html?s=assets/s02.png", wait_until="networkidle")
                patient_page.locator("#guide").wait_for(state="visible")
                page.locator("#patient-break").click()
                patient_page.locator("#pause-screen").wait_for(state="visible")
                page.locator("#patient-break").click()
                patient_page.locator("#pause-screen").wait_for(state="hidden")
                patient_page.locator("#guide").wait_for(state="visible")
                patient_page.close()

                page.get_by_role("button", name="生成临床摘要 / 打印").click()
                report = page.locator("#ux-report-dialog")
                report.get_by_role("heading", name="认知评估记录摘要").wait_for()
                report.get_by_role("heading", name="脱敏档案").wait_for()
                report.get_by_role("heading", name="量表分项").wait_for()
                report.get_by_role("heading", name="来源依据").wait_for()
                assert "F1 p30" in report.inner_text()
                assert report.locator(".ux-report-bar").count() == 10
                assert '24 / 30' in report.inner_text()
                assert '完全按顺序' in report.inner_text() and '自由找回' in report.inner_text()
                assert '有效水果个数　9' in report.text_content() and '错误个数　2' in report.text_content()
                assert report.locator('.ux-report-bar').nth(1).locator('i').evaluate('el=>el.style.width')=='50%'
                assert '1 / 5' in report.locator('.ux-report-bar').nth(5).inner_text()
                assert "院内-DEMO-MOCA" not in report.inner_text()
                report.get_by_role("button", name="关闭").click()

                check_workbench(page,browser,base,guide)
                page.locator(".ux-case-links button").filter(has_text="DEMO-CDR").click()
                page.locator('.ux-score-card[data-scale="CDR"]').wait_for()
                assert "Global CDR 规则匹配" in page.locator(".ux-score-card").inner_text()
                page.select_option("#clinical select", "2")
                page.fill("#clinical textarea", "家庭账单无法按时处理")
                page.locator("#clinical fieldset").last.get_by_role("button", name="1 · 近事遗忘突出，妨碍日常").click()
                page.wait_for_function("writing===0")
                assert page.locator("#clinical textarea").input_value() == "家庭账单无法按时处理"
                assert "尚未保存" in page.inner_text("#clinical")
                cdr_saved = page.evaluate("Store.load('A')")["answers"]["sandbox-demo-cdr"]
                assert cdr_saved["cdr.0"] == 1 and cdr_saved["cdr.basis0"] == "近期功能变化证据"
                page.locator(".ux-case-links button").filter(has_text="DEMO-MOCA").click()
                page.locator('.ux-score-card[data-scale="MoCA-B"]').wait_for()
                page.locator(".ux-case-links button").filter(has_text="DEMO-CDR").click()
                page.locator('.ux-score-card[data-scale="CDR"]').wait_for()
                page.select_option("#clinical select", "2")
                assert page.locator("#clinical textarea").input_value() == "近期功能变化证据"
                assert "尚未保存" not in page.inner_text("#clinical")

                page.locator('#nav button[data-view="data"]').click()
                try:
                    page.locator(".ux-conflict-card").first.wait_for(timeout=8000)
                except Exception:
                    print("Conflict view:", page.locator("#main").inner_text())
                    print("Conflict API:", page.evaluate("fetch('/api/conflicts?site=A').then(r=>r.json())"))
                    print("Browser errors:", page_errors, console_errors)
                    raise
                assert page.locator(".ux-conflict-grid section").count() >= 2
                page.get_by_role("heading", name="共享数据集导入与导出").wait_for()
                page.locator(".ux-dataset").get_by_role("button", name="载入内置脏 CSV 示例").click()
                page.locator(".ux-dataset").get_by_role("button", name="预检导入").click()
                page.locator(".ux-pii-banner").wait_for()
                assert "姓名" in page.locator(".ux-pii-banner").inner_text()

                page.locator(".ux-dataset").get_by_role("button", name="载入 G01–G10 黄金集").click()
                page.locator(".ux-dataset [data-ux-status]").get_by_text("golden-g01-g10.json", exact=False).wait_for()
                page.locator(".ux-dataset").get_by_role("button", name="预检导入").click()
                page.get_by_text("可导入 10 行。", exact=True).wait_for()
                page.get_by_role("button", name="确认导入").click()
                page.get_by_text("导入完成：10 行", exact=False).wait_for()
                page.locator(".ux-quality-box").get_by_text("MoCA-B", exact=False).wait_for()

                uploader = page.locator(".ux-dataset input[type=file]")
                uploader.set_input_files(str(MESSY_CSV))
                page.locator(".ux-dataset").get_by_role("button", name="预检导入").click()
                page.get_by_text("字段映射", exact=True).wait_for()
                page.get_by_text("预检警告 ·", exact=False).wait_for()
                page.get_by_text("拒收行 ·", exact=False).wait_for()
                page.get_by_role("button", name="确认导入").click()
                page.get_by_text("导入完成：", exact=False).wait_for()
                page.locator("#dataset-imports").get_by_text("workbench", exact=False).wait_for()
                imports = page.evaluate("fetch('/api/shared-dataset/imports').then(r=>r.json())")
                imported = next((row for row in imports["rows"] if row["source_group"] == "workbench"), None)
                assert imported and imported["record_count"] == 2, imports
                with page.expect_download() as download_info:
                    page.locator(".ux-dataset").get_by_role("button", name="下载标准 JSON 包").click()
                download = download_info.value
                export_path = Path(tmp) / download.suggested_filename
                download.save_as(export_path)
                exported = json.loads(export_path.read_text(encoding="utf-8"))
                assert exported.get("schema") == "ad-shared-dataset/1.0.0"
                assert isinstance(exported.get("records"), list) and exported["records"]
                check_shared_import_snapshot(page,tmp)

                page.locator("#unified-summary").get_by_text("份公共答卷", exact=False).wait_for()
                with page.expect_download() as unified_dl:
                    page.locator("#unified-json").click()
                unified_path = Path(tmp) / unified_dl.value.suggested_filename
                unified_dl.value.save_as(unified_path)
                unified_exported = json.loads(unified_path.read_text(encoding="utf-8"))
                assert unified_exported.get("schema") == "ad-unified-results/1.0.0"
                assert unified_exported["summary"]["response_count"] >= 1
                assert unified_exported["summary"]["result_count"] >= 1
                page.locator("#unified-verify").click()
                page.locator("#unified-verify-result .ux-verify-ok").get_by_text("9 类异常检查均为 0 行", exact=False).wait_for()
                page.locator("#access-audit").get_by_text("最近访问审计", exact=False).wait_for()
                page.locator("#refresh-access-audit").click()
                page.locator("#access-audit table tbody tr").first.wait_for()

                page.locator('#nav button[data-view="guide"]').click()
                page.locator(".ux-signoff-board").get_by_text("AMB-01", exact=True).wait_for()
                assert page.locator(".ux-signoff-board tbody tr").count() == 12
                page.locator(".ux-signoff-board").get_by_role("button", name="CDR", exact=True).click()
                assert page.locator(".ux-signoff-board tbody tr").count() == 1

                # Verify MediaUI speech-assist control and extended v1.0.0 26-scale dynamic form end-to-end
                page.locator('#nav button[data-view="home"]').click()
                page.locator("#new-p").wait_for()
                page.locator('#people .item', has_text='DEMO-MOCA').get_by_role('button', name='新建评估').click()
                page.locator('dialog select[name=kind]').select_option('mmse')
                page.locator('dialog input[type=checkbox]').first.check()
                page.locator('dialog [type=submit]').click()
                page.locator('.ux-score-card[data-scale="mmse"]').wait_for()
                page.locator('#clinical fieldset').first.locator('button').first.click()
                page.wait_for_function("writing===0")
                page.locator('#clinical .ux-v1-ext').count()
                page.locator('#media').click()
                page.locator('dialog[open]').get_by_role('button', name='语音辅助转写（zh-CN）').wait_for()
                page.locator('dialog[open]').get_by_role('button', name='关闭').click()
                page.locator('#nav button[data-view="data"]').click()
                page.locator('#sync').click()
                page.wait_for_function("document.querySelector('#sync-state')?.textContent.includes('待传 0')")
                page.locator('#unified-verify').click()
                page.locator('#unified-verify-result .ux-verify-ok').get_by_text('9 类异常检查均为 0 行', exact=False).wait_for()

                assert not page_errors, page_errors
                assert not console_errors, console_errors
                assert not bad_responses, bad_responses
                print("PASS: online/cache status; quick acceptance and sandbox seed; MoCA-B & CDR scale-aware score cards; audit trail modal; longitudinal SVG timeline; patient break screen; deidentified clinical report; readable conflict cards; PII strip banner & G01-G10 golden dataset + quality summary; messy CSV dry-run/import; standard JSON export; 12-item AMB sign-off board; extended v1.0.0 mmse dynamic form & speech-assist UI; zero browser errors or HTTP 404/500")
            finally:
                context.close()
                browser.close()
                server.shutdown()
                thread.join(timeout=5)


if __name__ == "__main__":
    run()
