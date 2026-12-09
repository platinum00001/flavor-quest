"""Email sign-in e2e, step 1: guest plays, then requests a sign-in email. Usage: python3 tests/email_e2e_send.py EMAIL [BASE] [PROFILE_DIR]
Step 2 (tests/email_e2e_finish.py) opens the emailed link in the SAME browser profile (PKCE needs it) or types the code."""
import asyncio, sys, os, shutil
from playwright.async_api import async_playwright
EMAIL = sys.argv[1]
BASE = sys.argv[2] if len(sys.argv) > 2 else 'http://localhost:8931/flavor-quest/'
PROF = sys.argv[3] if len(sys.argv) > 3 else '/tmp/fq-e2e-profile'
DISH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dish.jpg')
shutil.rmtree(PROF, ignore_errors=True)
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(PROF, executable_path='/usr/bin/google-chrome', viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = ctx.pages[0] if ctx.pages else await ctx.new_page()
        await pg.goto(BASE); await pg.wait_for_selector('#onbNext')
        await pg.wait_for_function('window.FQCloud && window.FQCloud.ready')
        await pg.click('#onbNext'); await pg.wait_for_selector('#avCamera'); await pg.click('#onbNext')
        await pg.fill('#onbName', 'Email Tester'); await pg.click('#onbNext'); await pg.click('[data-fl=umami]'); await pg.click('#onbNext')
        await pg.wait_for_selector('.mapcard'); await pg.wait_for_timeout(1000)
        await pg.click('.rcard.featured'); await pg.wait_for_selector('#sheet:not([hidden]) .combo')
        await pg.click('#sheet [data-logdish]'); await pg.wait_for_selector('#lgDish')
        await pg.set_input_files('#lgPhoto', DISH); await pg.wait_for_selector('.photo-slot img')
        await pg.click('#lgSave'); await pg.wait_for_selector('#sheet:not([hidden]) .celebrate'); await pg.click('#sheetClose')
        print('guest dishes:', await pg.evaluate('FlavorQuest.state.dishes.length'))
        await pg.click('#meBtn'); await pg.wait_for_selector('#stEmail')
        await pg.fill('#stEmail', EMAIL); await pg.click('#stEmailSend')
        await pg.wait_for_selector('.email-auth .email-ok, .email-auth .email-err', timeout=20000)
        print('RESULT:', (await pg.inner_text('.email-auth')).replace('\n', ' | '))
        await pg.screenshot(path='/tmp/e2e-after-send.png')
        await ctx.close()
asyncio.run(main())
