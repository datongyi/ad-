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
                guide.get_by_role("button", name="一键载入演示病例").click()
                page.locator(".ux-case-links button").first.wait_for()
                assert page.locator(".ux-case-links button").count() == 3
                guide.get_by_role("button", name="一键载入演示病例").click()
                page.wait_for_function("document.querySelectorAll('.ux-case-links button').length === 3")
                assert page.locator(".ux-case-links button").count() == 3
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
                page.locator(".ux-instructions summary").click()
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
                assert report.locator(".ux-report-bar").count() > 0
                assert "院内-DEMO-MOCA" not in report.inner_text()
                report.get_by_role("button", name="关闭").click()

                page.locator(".ux-case-links button").filter(has_text="DEMO-CDR").click()
                page.locator('.ux-score-card[data-scale="CDR"]').wait_for()
                assert "Global CDR 规则匹配" in page.locator(".ux-score-card").inner_text()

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
                page.locator(".ux-signoff-board").get_by_text("D-CDR-01", exact=True).wait_for()
                page.locator(".ux-signoff-board").get_by_role("button", name="CDR", exact=True).click()
                assert page.locator(".ux-signoff-board tbody tr").count() == 1

                assert not page_errors, page_errors
                assert not console_errors, console_errors
                assert not bad_responses, bad_responses
                print("PASS: online/cache status; quick acceptance and sandbox seed; MoCA-B & CDR scale-aware score cards; audit trail modal; longitudinal SVG timeline; patient break screen; deidentified clinical report; readable conflict cards; PII strip banner & G01-G10 golden dataset + quality summary; messy CSV dry-run/import; standard JSON export; guide sign-off board; zero browser errors or HTTP 404/500")
            finally:
                context.close()
                browser.close()
                server.shutdown()
                thread.join(timeout=5)


if __name__ == "__main__":
    run()
