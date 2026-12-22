"""The authenticated shell must work without relying on demo login or demo storage."""
import os
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import sync_playwright

from server import Server, db
from result_checks import verify_database


def run():
    with TemporaryDirectory() as tmp, Server(('127.0.0.1', 0), Path(tmp) / 'roles.db') as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        exe = os.getenv('AD_TEST_BROWSER') or next((path for path in (
            r'C:\Program Files\Google\Chrome\Application\chrome.exe',
            r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe') if Path(path).exists()), None)
        browser = pw.chromium.launch(executable_path=exe)
        page = browser.new_page()
        page.set_default_timeout(9000)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('response', lambda r: errors.append(f'{r.status} {r.url}') if r.status >= 400 else None)
        page.goto(f'http://127.0.0.1:{server.server_port}/')

        def login(account):
            page.select_option('#account-login select', account)
            page.fill('#account-login input', server.sessions.accounts[account][1])
            page.click('#account-login button')
            page.locator('#account-control').wait_for()

        def logout():
            page.click('#account-control')
            page.locator('#account-login').wait_for()

        try:
            login('clinician-A')
            page.click('#new-p')
            page.fill('[name=code]', 'ROLE-TEST')
            page.click('dialog [type=submit]')
            page.get_by_role('button', name='新建评估', exact=True).click()
            page.locator('dialog input[type=checkbox]').first.check()
            page.click('dialog [type=submit]')
            for i in range(9):
                page.locator('#clinical fieldset button').first.click()
                page.wait_for_function('old=>document.querySelector("#clinical h3").textContent!==old',
                                       arg='自评 ' + str(i + 1) + ' / 9')
            page.get_by_role('button', name='提交复核', exact=True).click()
            page.get_by_role('button', name='已提交复核', exact=True).wait_for()
            logout()
            login('reviewer-A')
            page.locator('[data-a]').first.click()
            assert not page.locator('#new-p').is_visible()
            page.click('#review')
            assert page.input_value('[name=by]') == 'reviewer-A'
            page.click('dialog [type=submit]')
            page.get_by_text('已复核 · 只读', exact=True).wait_for()
            page.locator('[data-view=data]').click()
            page.wait_for_function("document.querySelector('#unified-summary')?.textContent.startsWith('本院已投影：')")
            page.click('#sync')
            page.locator('#notice', has_text='待传 0 条。同步完毕。').wait_for()
            logout()
            login('researcher')
            page.get_by_role('heading', name='研究汇总').wait_for()
            assert not page.locator('#nav').is_visible()
            assert 'ROLE-TEST' not in page.locator('body').inner_text()
            logout()
            login('clinician-B')
            page.locator('#new-p').wait_for()
            assert page.locator('#site').is_disabled()
            assert page.input_value('#site') == 'B'
            assert 'ROLE-TEST' not in page.locator('body').inner_text()
            assert not errors, errors
            with closing(db(server.path)) as c:
                assert c.execute('SELECT status FROM assessments').fetchone()[0] == 'signed'
                assert c.execute('SELECT COUNT(*) FROM signatures').fetchone()[0] == 1
            verify_database(server.path)
            print('PASS: clinician submit, reviewer sign, researcher aggregate-only, site B isolated')
        finally:
            browser.close()
            server.shutdown()


if __name__ == '__main__':
    run()
