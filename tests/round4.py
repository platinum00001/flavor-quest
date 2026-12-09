"""Round 4: guest play still works at 390x844, sign-in sheet (Google / Facebook / guest), friendly message for providers not enabled.
Usage: python3 tests/round4.py [BASE_URL] [SHOTS_DIR] [offline]   (offline = block Supabase + CDN, guest must still work)"""
import asyncio, sys, os
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8931/flavor-quest/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else '/workspace/flavor-quest-shots/round4/'
OFFLINE = len(sys.argv) > 3 and sys.argv[3] == 'offline'
DISH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dish.jpg')
os.makedirs(SHOTS, exist_ok=True)
errors = []
def check(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: errors.append(m)
async def snap(pg, name):
    await pg.wait_for_timeout(500)
    await pg.screenshot(path=SHOTS + name)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page()
        if OFFLINE:
            await pg.route(lambda u: 'supabase.co' in u or 'jsdelivr.net' in u, lambda r: r.abort())
        cons, posts = [], []
        pg.on('console', lambda m: cons.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: cons.append(str(e)))
        pg.on('request', lambda r: posts.append(r.url) if r.method in ('POST', 'PUT') and 'localhost' not in r.url else None)
        await pg.goto(BASE); await pg.wait_for_selector('#onbNext')
        await pg.evaluate('document.fonts.ready')
        pre = '' if OFFLINE else 'live-'
        if not OFFLINE:
            await pg.wait_for_function('window.FQCloud && window.FQCloud.ready', timeout=15000)
            await pg.wait_for_timeout(1500)
        txt = await pg.inner_text('.onb')
        check('Google' in txt and 'Facebook' in txt and 'Email me a sign-in link' in txt and 'Play as guest' in txt, 'welcome shows Google, Facebook and guest buttons')
        await snap(pg, ('7-offline-' if OFFLINE else '1-') + 'signin-welcome.png')
        if not OFFLINE:
            for prov, nm, shot in (('google', 'Google', '2-google-not-enabled.png'), ('facebook', 'Facebook', '3-facebook-not-enabled.png')):
                await pg.click(f'#onbAuth-{prov}'); await pg.wait_for_selector('#sheet:not([hidden]) #dsOk', timeout=10000)
                t = await pg.inner_text('#sheet')
                check(f'{nm} sign-in is almost ready' in t and 'guest' in t and pg.url.startswith(BASE), f'{nm} not enabled -> friendly sheet, no navigation away')
                await snap(pg, shot)
                await pg.click('#dsOk'); await pg.wait_for_selector('#sheet', state='hidden')
        # guest onboarding
        await pg.click('#onbNext'); await pg.wait_for_selector('#avCamera')
        await pg.click('[data-av=lobster]') if await pg.query_selector('[data-av=lobster]') else None
        await pg.click('#onbNext'); await pg.fill('#onbName', 'Guest Tester'); await pg.click('#onbNext')
        await pg.click('[data-fl=umami]'); await pg.click('#onbNext')
        await pg.wait_for_selector('.mapcard'); await pg.wait_for_timeout(1200)
        st = await pg.evaluate('[FlavorQuest.state.profile.name, FlavorQuest.state.profile.startFlavor, FlavorQuest.cloudUser]')
        check(st[0] == 'Guest Tester' and st[2] is None, f'guest onboarding completes, no account {st}')
        await snap(pg, ('8-offline-' if OFFLINE else '4-') + 'guest-home.png')
        # log a dish as a guest
        await pg.click('.rcard.featured'); await pg.wait_for_selector('#sheet:not([hidden]) .combo')
        await pg.click('#sheet [data-logdish]'); await pg.wait_for_selector('#lgDish')
        await pg.set_input_files('#lgPhoto', DISH); await pg.wait_for_selector('.photo-slot img')
        await pg.click('#lgSave'); await pg.wait_for_selector('#sheet:not([hidden]) .celebrate')
        n = await pg.evaluate('FlavorQuest.state.dishes.length')
        check(n == 1, 'guest can log a dish (saved locally)')
        await snap(pg, ('9-offline-' if OFFLINE else '5-') + 'guest-dish-logged.png')
        await pg.evaluate('document.getElementById("sheetClose") && document.getElementById("sheetClose").click()')
        for tab in ('tree', 'journal', 'rewards', 'home'):
            await pg.click(f'.bottomnav [data-tab={tab}]'); await pg.wait_for_timeout(300)
        # settings account card
        await pg.click('#meBtn'); await pg.wait_for_selector('#stAuth-google')
        t = await pg.inner_text('#sheet')
        check('Save your quest to an account' in t and 'Guest mode' in t, 'settings shows account card + guest note')
        await snap(pg, ('10-offline-' if OFFLINE else '6-') + 'settings-account.png')
        if not OFFLINE:
            await pg.click('#stAuth-facebook'); await pg.wait_for_selector('#sheet #dsOk', timeout=10000)
            check('Facebook sign-in is almost ready' in await pg.inner_text('#sheet'), 'settings Facebook button -> friendly message')
            await pg.click('#dsOk')
        else:
            await pg.click('#stAuth-google'); await pg.wait_for_timeout(1500)
            check(pg.url.startswith(BASE), 'offline: sign-in tap does not break the page')
        await pg.reload(); await pg.wait_for_selector('.mapcard'); await pg.wait_for_timeout(1000)
        n = await pg.evaluate('FlavorQuest.state.dishes.length')
        check(n == 1, 'guest progress persists after reload')
        check(not posts, f'guest made no cloud writes: {posts}')
        check(not [c for c in cons if 'ERR_FAILED' not in c and 'Failed to load resource' not in c], 'no console errors: ' + '; '.join(cons))
        await b.close()
    print('ERRORS:', errors) if errors else print('ALL PASS')
asyncio.run(main())
