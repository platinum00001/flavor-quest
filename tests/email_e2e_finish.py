"""Email sign-in e2e, step 2: open the emailed link (arg 1) in the same browser profile, or pass --code 123456 EMAIL.
Usage: python3 tests/email_e2e_finish.py LINK [BASE] [PROFILE_DIR]"""
import asyncio, sys, urllib.parse
from playwright.async_api import async_playwright
LINK = sys.argv[1]
BASE = sys.argv[2] if len(sys.argv) > 2 else 'http://localhost:8931/flavor-quest/'
PROF = sys.argv[3] if len(sys.argv) > 3 else '/tmp/fq-e2e-profile'
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(PROF, executable_path='/usr/bin/google-chrome', viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = ctx.pages[0] if ctx.pages else await ctx.new_page()
        # Follow the Supabase verify redirect by hand so we can see where it lands.
        r = await ctx.request.get(LINK, max_redirects=0)
        loc = r.headers.get('location', '')
        print('verify status', r.status, 'redirects to', loc[:140])
        u = urllib.parse.urlparse(loc)
        target = BASE + ('?' + u.query if u.query else '') + ('#' + u.fragment if u.fragment else '')
        errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(target)
        await pg.wait_for_function('window.FQCloud && window.FQCloud.ready', timeout=20000)
        await pg.wait_for_timeout(4000)
        info = await pg.evaluate('(() => ({ user: FQCloud.user && { id: FQCloud.user.id, email: FQCloud.user.email, provider: FQCloud.user.app_metadata.provider }, cloudUser: FlavorQuest.cloudUser && FlavorQuest.cloudUser.id, dishes: FlavorQuest.state.dishes.length, name: FlavorQuest.state.profile && FlavorQuest.state.profile.name, synced: FlavorQuest.state.dishes.map(d => !!d.synced), photoPath: FlavorQuest.state.dishes.map(d => d.photoPath), url: location.href }))()')
        print('STATE', info)
        await pg.screenshot(path='/tmp/e2e-signed-in-home.png')
        await pg.click('#meBtn'); await pg.wait_for_selector('#stSignOut'); await pg.wait_for_timeout(500)
        print('SETTINGS:', (await pg.inner_text('.account-card')).replace('\n', ' | '))
        await pg.screenshot(path='/tmp/e2e-signed-in-settings.png')
        print('console errors:', errs)
        await ctx.close()
asyncio.run(main())
