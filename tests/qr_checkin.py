"""QR check-in: redeem flow, promo on restaurant page, reuse/missing errors, dashboard sign-in + QR render.
Usage: python3 tests/qr_checkin.py BASE_URL TOKEN [SHOTS_DIR]
TOKEN must be a fresh token from generate_qr_token (it is consumed by this test)."""
import asyncio, sys, os
from playwright.async_api import async_playwright
BASE, TOKEN = sys.argv[1], sys.argv[2]
SHOTS = sys.argv[3] if len(sys.argv) > 3 else '/workspace/flavor-quest-shots/qr/'
os.makedirs(SHOTS, exist_ok=True)
errors = []
def check(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: errors.append(m)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page()
        cons = []
        pg.on('pageerror', lambda e: cons.append(str(e)))
        # pre-seed a profile so the app skips onboarding
        await pg.goto(BASE)
        await pg.evaluate("""localStorage.setItem('flavorQuest.v1', JSON.stringify({version:1, profile:{name:'Tester', avatar:'lobster', startFlavor:'sweet', created:Date.now()}, dishes:[], checkins:[], customRestaurants:[], contrib:[], created:Date.now()}))""")
        await pg.goto(BASE + 'checkin/?token=' + TOKEN)
        await pg.wait_for_selector('text=Checked in at', timeout=15000)
        await pg.screenshot(path=SHOTS + '1-checkin-success.png')
        check('token=' not in pg.url, 'token removed from address bar')
        await pg.wait_for_url(lambda u: 'checkin' not in u, timeout=10000)
        await pg.wait_for_selector('text=ACTIVE PROMO', timeout=10000)
        await pg.wait_for_timeout(800)
        await pg.screenshot(path=SHOTS + '2-restaurant-promo.png')
        txt = await pg.inner_text('body')
        check('5% off' in txt, 'promo label shown on restaurant page')
        check('Cape Island' in txt, 'restaurant page opened')
        # reuse
        await pg.goto(BASE + 'checkin/?token=' + TOKEN)
        await pg.wait_for_selector('text=Already used', timeout=15000)
        await pg.screenshot(path=SHOTS + '3-already-used.png')
        check(True, 'reused token shows Already used')
        await pg.goto(BASE + 'checkin/?token=' + '0' * 32)
        await pg.wait_for_selector('text=Code not found', timeout=15000)
        check(True, 'unknown token shows Code not found')
        await pg.goto(BASE + 'checkin/')
        await pg.wait_for_selector('text=No check-in code', timeout=5000)
        check(True, 'missing token shows No check-in code')
        # dashboard (signed out) renders sign-in, and QR drawing works
        await pg.goto(BASE + 'business.html')
        await pg.wait_for_selector('#signin:not([hidden])', timeout=10000)
        await pg.screenshot(path=SHOTS + '4-dashboard-signin.png')
        n = await pg.evaluate("(function(){var q=qrcode(0,'M');q.addData(location.origin+'/checkin/?token=abc');q.make();return q.getModuleCount();})()")
        check(n > 20, f'qrcode lib available on dashboard ({n} modules)')
        check(not cons, f'no page errors {cons}')
        await b.close()
    print('ERRORS:', errors if errors else 'none')
    sys.exit(1 if errors else 0)
asyncio.run(main())
