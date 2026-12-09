"""Round 5: email sign-in UI + guest play at 390x844. Supabase OTP calls are mocked here (the real send/verify is tests/email_e2e_*.py).
Usage: python3 tests/round5.py [BASE_URL] [SHOTS_DIR]"""
import asyncio, sys, os, json
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8931/flavor-quest/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else '/workspace/flavor-quest-shots/round5/'
DISH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dish.jpg')
os.makedirs(SHOTS, exist_ok=True)
errors = []
def check(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: errors.append(m)
async def snap(pg, name):
    await pg.wait_for_timeout(400); await pg.screenshot(path=SHOTS + name)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page()
        mode = {'otp': 'ok', 'verify': 'bad'}
        otp_calls = []
        async def otp(route):
            otp_calls.append(route.request.post_data)
            if mode['otp'] == 'ok': await route.fulfill(status=200, content_type='application/json', body='{}')
            else: await route.fulfill(status=429, content_type='application/json', body=json.dumps({'code': 429, 'error_code': 'over_email_send_rate_limit', 'msg': 'email rate limit exceeded'}))
        async def verify(route):
            await route.fulfill(status=403, content_type='application/json', body=json.dumps({'code': 403, 'error_code': 'otp_expired', 'msg': 'Token has expired or is invalid'}))
        await pg.route('**/auth/v1/otp*', otp)
        await pg.route('**/auth/v1/verify', verify)
        cons, writes = [], []
        pg.on('console', lambda m: cons.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: cons.append(str(e)))
        pg.on('request', lambda r: writes.append(r.url) if r.method in ('POST', 'PUT') and 'localhost' not in r.url and '/auth/v1/otp' not in r.url and '/auth/v1/verify' not in r.url else None)
        await pg.goto(BASE); await pg.wait_for_selector('#onbNext')
        await pg.wait_for_function('window.FQCloud && window.FQCloud.ready'); await pg.evaluate('document.fonts.ready'); await pg.wait_for_timeout(800)
        t = await pg.inner_text('.onb')
        check('Email me a sign-in link' in t and 'Google' in t and 'Facebook' in t and 'Play as guest' in t, 'welcome: email primary, Google/Facebook secondary, guest')
        order = await pg.evaluate('[...document.querySelectorAll("#onbEmailSend, #onbAuth-google, #onbAuth-facebook, #onbNext")].map(e => e.id)')
        check(order == ['onbEmailSend', 'onbAuth-google', 'onbAuth-facebook', 'onbNext'], f'button order {order}')
        pri = await pg.evaluate('getComputedStyle(document.querySelector("#onbEmailSend")).backgroundImage.includes("gradient")')
        check(pri, 'email button uses the primary (coral) style')
        await snap(pg, '1-welcome-email-primary.png')
        # validation
        await pg.fill('#onbEmail', 'not-an-email'); await pg.click('#onbEmailSend')
        check('valid email' in await pg.inner_text('.email-auth') and not otp_calls, 'invalid email -> inline error, nothing sent')
        await snap(pg, '2-email-invalid.png')
        # success -> check your email + cooldown
        await pg.fill('#onbEmail', 'player@example.com'); await pg.click('#onbEmailSend'); await pg.wait_for_selector('#onbResend')
        t = await pg.inner_text('.email-auth')
        body = json.loads(otp_calls[0])
        check('Check your email' in t and 'player@example.com' in t, 'sent -> Check your email state')
        check(body.get('email') == 'player@example.com' and body.get('create_user') is True and body.get('code_challenge'), f'OTP request is a PKCE signInWithOtp for the typed email')
        dis = await pg.evaluate('document.querySelector("#onbResend").classList.contains("disabled") && /Resend in \\d+s/.test(document.querySelector("#onbResend").textContent)')
        check(dis, 'resend is on a cooldown')
        check(await pg.query_selector('#onbCode') is None, 'code box hidden until the template has a code (flag off)')
        await snap(pg, '3-check-your-email.png')
        # change email
        await pg.click('#onbChange'); await pg.wait_for_selector('#onbEmailSend')
        # rate limit message
        mode['otp'] = 'limit'
        await pg.fill('#onbEmail', 'player2@example.com'); await pg.click('#onbEmailSend'); await pg.wait_for_selector('.email-auth .email-err')
        check('sending a lot of sign-in emails' in await pg.inner_text('.email-auth'), 'rate limit (429) -> friendly message')
        await snap(pg, '4-email-rate-limited.png')
        # code UI preview
        mode['otp'] = 'ok'
        await pg.goto(BASE + '?emailcode=1'); await pg.wait_for_selector('#onbEmailSend')
        await pg.wait_for_function('window.FQCloud && window.FQCloud.ready')
        await pg.fill('#onbEmail', 'player@example.com'); await pg.click('#onbEmailSend'); await pg.wait_for_selector('#onbCode')
        await pg.fill('#onbCode', '123456'); await pg.click('#onbCodeGo'); await pg.wait_for_selector('.email-auth .email-err')
        check('did not work or has expired' in await pg.inner_text('.email-auth'), 'wrong/expired code -> friendly error (code UI preview)')
        await snap(pg, '5-code-entry-preview.png')
        # Google / Facebook still show the friendly sheet
        await pg.goto(BASE); await pg.wait_for_selector('#onbNext'); await pg.wait_for_function('window.FQCloud && window.FQCloud.ready'); await pg.wait_for_timeout(1500)
        await pg.evaluate('sessionStorage.clear()'); await pg.reload(); await pg.wait_for_selector('#onbNext'); await pg.wait_for_function('window.FQCloud && window.FQCloud.ready'); await pg.wait_for_timeout(1500)
        for prov, nm in (('google', 'Google'), ('facebook', 'Facebook')):
            await pg.click(f'#onbAuth-{prov}'); await pg.wait_for_selector('#sheet:not([hidden]) #dsOk', timeout=10000)
            check(f'{nm} sign-in is almost ready' in await pg.inner_text('#sheet'), f'{nm} -> friendly almost-ready sheet')
            if prov == 'google': await snap(pg, '6-google-almost-ready.png')
            await pg.click('#dsOk'); await pg.wait_for_selector('#sheet', state='hidden')
        # guest play
        await pg.click('#onbNext'); await pg.wait_for_selector('#avCamera'); await pg.click('#onbNext')
        await pg.fill('#onbName', 'Guest Tester'); await pg.click('#onbNext'); await pg.click('[data-fl=umami]'); await pg.click('#onbNext')
        await pg.wait_for_selector('.mapcard'); await pg.wait_for_timeout(1000)
        check(await pg.evaluate('FlavorQuest.cloudUser === null && FlavorQuest.state.profile.name === "Guest Tester"'), 'guest onboarding completes without an account')
        await pg.click('.rcard.featured'); await pg.wait_for_selector('#sheet:not([hidden]) .combo')
        await pg.click('#sheet [data-logdish]'); await pg.wait_for_selector('#lgDish')
        await pg.set_input_files('#lgPhoto', DISH); await pg.wait_for_selector('.photo-slot img')
        await pg.click('#lgSave'); await pg.wait_for_selector('#sheet:not([hidden]) .celebrate'); await snap(pg, '7-guest-dish-logged.png')
        await pg.evaluate('document.getElementById("sheetClose").click()')
        for tab in ('tree', 'journal', 'rewards', 'home'):
            await pg.click(f'.bottomnav [data-tab={tab}]'); await pg.wait_for_timeout(250)
        await pg.click('#meBtn'); await pg.wait_for_selector('#stEmailSend')
        check('Save your quest to an account' in await pg.inner_text('#sheet') and await pg.query_selector('#stAuth-google') is not None, 'settings account card has email + Google/Facebook')
        await snap(pg, '8-settings-account-card.png')
        await pg.click('#sheetClose')
        await pg.reload(); await pg.wait_for_selector('.mapcard')
        check(await pg.evaluate('FlavorQuest.state.dishes.length') == 1, 'guest progress persists after reload')
        check(not writes, f'guest made no cloud writes {writes}')
        check(not [c for c in cons if 'Failed to load resource' not in c], 'no console errors: ' + '; '.join(cons))
        await b.close()
    print('ERRORS:', errors) if errors else print('ALL PASS')
asyncio.run(main())
