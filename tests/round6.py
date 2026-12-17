"""Round 6 (Tier-Up): constellation, Chapter 1 story + audio, daily quests/XP/streak, Texture Rush, passport stamps,
near-me chips, dish log, selfie avatar, sign-in sheet, cloud-merge of the tier save. 390x844 headless Chrome.
Usage: python3 tests/round6.py [BASE_URL] [SHOTS_DIR]"""
import asyncio, sys, os, json
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8931/flavor-quest/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else '/workspace/flavor-quest-shots/round6/'
HERE = os.path.dirname(os.path.abspath(__file__))
DISH = os.path.join(HERE, 'dish.jpg')
os.makedirs(SHOTS, exist_ok=True)
errors = []
def check(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: errors.append(m)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page()
        cons, writes = [], []
        pg.on('console', lambda m: cons.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: cons.append('PAGEERROR ' + str(e)))
        bad = []
        pg.on('response', lambda r: bad.append((r.status, r.url)) if r.status >= 400 else None)
        pg.on('request', lambda r: writes.append(r.url) if r.method in ('POST', 'PUT', 'PATCH') and 'localhost' not in r.url and 'overpass' not in r.url else None)

        async def overflow(where):
            w = await pg.evaluate('Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)')
            check(w <= 390, f'no horizontal overflow on {where} (scrollWidth {w})')
        async def snap(name):
            await pg.wait_for_timeout(450); await pg.screenshot(path=SHOTS + name)
        async def dismiss():
            for _ in range(6):
                ok = await pg.query_selector('.fq-modal .fqm-ok')
                if not ok: break
                await ok.click(); await pg.wait_for_timeout(350)
        async def tab(t):
            await dismiss(); await pg.click(f'.bottomnav [data-tab={t}]'); await pg.wait_for_timeout(350)

        await pg.goto(BASE); await pg.wait_for_selector('#onbNext')
        await pg.wait_for_function('window.FQCloud && window.FQCloud.ready'); await pg.evaluate('document.fonts.ready'); await pg.wait_for_timeout(600)
        check(await pg.evaluate('!!window.FQTier && typeof FQTier.renderQuest === "function"'), 'tierup.js loaded')
        await overflow('welcome'); await snap('01-welcome.png')
        # sign-in sheet (Google/Facebook still "almost ready")
        await pg.click('#onbAuth-google'); await pg.wait_for_selector('#sheet:not([hidden]) #dsOk', timeout=10000)
        check('almost ready' in await pg.inner_text('#sheet'), 'Google -> almost-ready sheet still works')
        await pg.click('#dsOk'); await pg.wait_for_selector('#sheet', state='hidden')
        check(await pg.query_selector('#onbEmailSend') is not None, 'email sign-in button present')

        # onboarding with selfie avatar
        await pg.click('#onbNext'); await pg.wait_for_selector('#avCamera')
        await pg.set_input_files('#avUpload', DISH); await pg.wait_for_selector('.studio #avCropDone')
        await pg.click('#avCropDone'); await pg.wait_for_selector('#avMakeArt')
        await pg.click('#avMakeArt'); await pg.wait_for_selector('#avPickArt:not([disabled]) .badge img', timeout=30000)
        await pg.click('#avSave'); await pg.wait_for_selector('.studio', state='detached')
        check(await pg.evaluate('document.querySelector("[data-av=photo]").classList.contains("sel")'), 'selfie -> stylized photo avatar selected')
        await pg.click('#onbNext'); await pg.fill('#onbName', 'Harbour Tester'); await pg.click('#onbNext')
        await pg.click('[data-fl=salty]'); await pg.click('#onbNext')
        await pg.wait_for_selector('.mapcard'); await pg.wait_for_timeout(700)

        # home: today strip + header streak/mute
        check(await pg.query_selector('.todaystrip') is not None, 'home shows the Today strip (rank, quests, streak)')
        check(await pg.query_selector('#streakPill') is not None and await pg.query_selector('#sfxBtn') is not None, 'header has streak pill + sound toggle')
        nav = await pg.evaluate('[...document.querySelectorAll(".bottomnav button")].map(b=>b.dataset.tab)')
        check(nav == ['home', 'quest', 'log', 'tree', 'rewards'], f'bottom nav {nav}')
        act = await pg.evaluate('getComputedStyle(document.querySelector(".bottomnav button.active"), "::before").opacity')
        check(act == '1', 'active tab shows the pill')
        await pg.wait_for_timeout(3600); await overflow('home'); await snap('02-home-hub.png')
        # sound toggle
        before = await pg.evaluate('FQTier.muted')
        await pg.click('#sfxBtn')
        after = await pg.evaluate('[FQTier.muted, localStorage.getItem("fq.muted"), document.querySelector("#sfxBtn").textContent]')
        check(after[0] != before and after[1] == ('1' if after[0] else '0'), f'sound toggle flips + persists {after}')
        await pg.click('#sfxBtn')
        check(await pg.evaluate('FQTier.muted') == before, 'sound toggle back')

        # constellation
        await tab('tree'); await pg.wait_for_selector('#constellation svg')
        n_nodes = await pg.evaluate('document.querySelectorAll("#constellation .cn").length')
        n_edges = await pg.evaluate('document.querySelectorAll("#constellation .ce").length')
        check(n_nodes == 31 and n_edges == 75, f'constellation has 31 nodes / 75 paths ({n_nodes}/{n_edges})')
        check(await pg.query_selector('.tree [data-node="salty+umami"]') is not None, 'classic node list still under the constellation')
        for k in ('sweet+salty', 'salty+bitter+umami', 'sweet+sour+salty+bitter+umami'):
            await pg.click(f'#constellation .cn[data-cnode="{k}"]'); await pg.wait_for_timeout(150)
        ptxt = await pg.inner_text('#cstPanel')
        check('Flavor Master' in ptxt, 'tap-to-inspect panel shows the tapped combo')
        hl = await pg.evaluate('document.querySelectorAll("#constellation .ce.hl").length')
        check(hl >= 1, f'inspected node highlights its paths ({hl})')
        check(await pg.evaluate('FlavorQuest.state.tier.daily.acts.inspect') >= 3, 'inspect daily action counted')
        await pg.click('#constellation .cn[data-cnode="salty"]'); await pg.wait_for_timeout(200)
        await pg.evaluate('document.querySelector("#constellation").scrollIntoView()')
        await overflow('constellation'); await snap('03-flavor-constellation.png')

        # quests view + audio
        await tab('quest'); await pg.wait_for_selector('#dailyQuests')
        nq = await pg.evaluate('document.querySelectorAll("#dailyQuests .quest").length')
        check(nq == 3, f'{nq} daily quests')
        nh = await pg.evaluate('document.querySelectorAll(".hcard").length')
        check(nh == 5, f'{nh} heroine quest cards')
        LIVE = 'localhost' not in BASE
        audio_on = await pg.evaluate('FQTier.audioOn')
        await overflow('quests'); await snap('04-quests-hub.png')
        if audio_on:
            src = await pg.evaluate('[...document.querySelectorAll("#ch1Player [data-ver]")].map(b=>b.textContent)')
            check(len(src) == 2, f'Chapter 1 audio player with versions {src}')
            await pg.click('#acPlay'); await pg.wait_for_timeout(2500)
            st = await pg.evaluate('(() => { const c = document.querySelector("#ch1Player"); return [c.classList.contains("playing"), document.querySelector("#acCur").textContent]; })()')
            check(st[0] and st[1] != '0:00', f'Chapter 1 audio plays ({st})')
            used = await pg.evaluate('performance.getEntriesByType("resource").map(e=>e.name).filter(n=>n.includes("/audio/"))')
            check(used and all('chapter-1-syren-harbour' in u for u in used) and not any('intro-storyline' in u for u in used), f'only Syren Harbour Chapter 1 audio is used {used}')
            await pg.click('#acPlay'); await pg.wait_for_timeout(200)
            await pg.evaluate('document.querySelector("#ch1Player").scrollIntoView({block:"center"})'); await snap('05-chapter1-audio.png')
            await pg.click('#ch1Player [data-ver=spicy]'); await pg.wait_for_timeout(200)
            check(await pg.evaluate('localStorage.getItem("fq.ch1ver")') == 'spicy', 'version switch remembered')
            await pg.click('#ch1Player [data-ver=classic]')
        else:
            await pg.click('#acPlay'); await pg.wait_for_timeout(600)
            used = await pg.evaluate('performance.getEntriesByType("resource").map(e=>e.name).filter(n=>n.includes("/audio/"))')
            check('Coming soon' in await pg.inner_text('#ch1Player') and not used, f'live: unpublished Chapter 1 audio shows "Coming soon" and requests nothing {used}')
        check(LIVE or audio_on, 'local build plays the Chapter 1 audio')

        # interactive story
        xp0 = await pg.evaluate('FlavorQuest.derive().xp')
        await pg.click('#playStory'); await pg.wait_for_selector('.vn.in')
        shot_taken = False
        for i in range(70):
            if await pg.query_selector('.vn-choice'):
                await pg.click('.vn-choice [data-pick=sour]'); await pg.wait_for_timeout(200)
                await snap('06b-story-choice.png')
            if not shot_taken and await pg.query_selector('.vn-portrait.f-sweet') and await pg.query_selector('.vn-order'):
                await pg.click('#vnHint'); await pg.wait_for_timeout(100)  # finish typing
                await snap('06-chapter1-heroine-story.png'); shot_taken = True
            if not await pg.query_selector('.vn.in'): break
            await pg.click('#vnHint'); await pg.wait_for_timeout(60)
            if not await pg.query_selector('.vn.in'): break
            await pg.click('#vnHint'); await pg.wait_for_timeout(90)
        check(shot_taken, 'story shows heroine portraits + her order')
        await pg.wait_for_selector('.fq-modal .fqm-ok', timeout=5000)
        check('chapter 1 complete' in (await pg.inner_text('.fq-modal')).lower(), 'finishing Chapter 1 shows the celebration modal')
        await snap('07-chapter1-complete.png')
        await dismiss(); await pg.wait_for_timeout(500)
        t = await pg.evaluate('FlavorQuest.state.tier')
        check(t['ledger'].get('story:ch1') == 100 and t['story']['pick'] == 'sour' and t['story']['done'] == 1, 'story reward + pick saved in the save file')
        xp1 = await pg.evaluate('FlavorQuest.derive().xp')
        check(xp1 - xp0 == 100, f'XP +100 from the story ({xp0} -> {xp1})')

        # Texture Rush
        await tab('quest'); await pg.click('#playRush'); await pg.wait_for_selector('#rxStart')
        await snap('08-texture-rush-intro.png')
        await pg.click('#rxStart'); await pg.wait_for_selector('.rush-opt', timeout=5000)
        for i in range(7):
            right = await pg.evaluate('window.__fqRush.cur.right')
            await pg.click(f'.rush-opt[data-tx="{right}"]'); await pg.wait_for_timeout(330)
        g = await pg.evaluate('({s: __fqRush.score, c: __fqRush.combo})')
        check(g['c'] == 7 and g['s'] == 10 + 10 + 20 + 20 + 20 + 30 + 30, f'combo multiplier scoring {g}')
        await snap('09-texture-rush-combo.png')
        wrong = await pg.evaluate('(() => { const r = __fqRush.cur.d.tx; return [...document.querySelectorAll(".rush-opt")].map(b=>b.dataset.tx).find(t => !r.includes(t)); })()')
        await pg.click(f'.rush-opt[data-tx="{wrong}"]'); await pg.wait_for_timeout(600)
        check(await pg.evaluate('__fqRush.combo') == 0, 'a miss resets the combo')
        await pg.evaluate('__fqRush.timeLeft = 0.05'); await pg.wait_for_selector('.rush-end', timeout=4000)
        check('XP' in await pg.inner_text('.rush-end'), 'end screen awards XP')
        await snap('10-texture-rush-results.png')
        await pg.click('#rxDone'); await pg.wait_for_timeout(400); await dismiss()
        t = await pg.evaluate('FlavorQuest.state.tier')
        check(t['mini']['best'] >= 140 and any(k.startswith('m:') for k in t['ledger']), f"rush best + XP saved ({t['mini']})")

        # claim a daily quest that is ready (rush/story/inspect)
        await tab('quest')
        claim = await pg.query_selector('[data-claim]')
        if claim:
            x0 = await pg.evaluate('FlavorQuest.derive().xp'); await claim.click(); await pg.wait_for_timeout(500)
            x1 = await pg.evaluate('FlavorQuest.derive().xp')
            check(x1 > x0, f'claiming a daily quest adds XP ({x0} -> {x1})')
        else:
            check(False, 'a daily quest should be claimable after rush + story + inspect')
        await dismiss()

        # log a dish with photo + receipt
        await tab('home'); await pg.click('.rcard.featured'); await pg.wait_for_selector('#sheet:not([hidden]) [data-logdish]')
        await pg.click('#sheet [data-logdish]'); await pg.wait_for_selector('#lgDish')
        await pg.set_input_files('#lgPhoto', DISH); await pg.wait_for_selector('.photo-slot img')
        await pg.set_input_files('#lgReceipt', DISH); await pg.wait_for_timeout(500)
        await pg.click('#lgSave'); await pg.wait_for_selector('#sheet:not([hidden]) .celebrate')
        d = await pg.evaluate('FlavorQuest.state.dishes[0]')
        check(d and d['photo'].startswith('data:') and d['verified'], 'dish logged with photo + receipt')
        await pg.evaluate('document.getElementById("sheetClose").click()'); await dismiss()

        # passport
        await tab('rewards'); await pg.wait_for_selector('#passport')
        ns = await pg.evaluate('document.querySelectorAll("#passport .stamp:not(.ghost)").length')
        got = await pg.evaluate('document.querySelectorAll("#passport .hstamp.got").length')
        rar = await pg.evaluate('FQTier.rarityOf(FlavorQuest.state.dishes[0]).name')
        check(ns == 1 and got >= 1, f'passport: {ns} stamp ({rar}), {got} harbour stamp')
        check(await pg.query_selector('.hero .badge img') is not None, 'passport hero still shows the photo badge')
        await pg.wait_for_timeout(3600); await pg.evaluate('window.scrollTo(0, document.querySelector("#passport").previousElementSibling.getBoundingClientRect().top + scrollY - 70)')
        await overflow('passport'); await snap('11-passport-stamps.png')
        await pg.click('#passport [data-go=journal]'); await pg.wait_for_selector('.jitem')
        check(await pg.evaluate('location.hash') == '#/journal', 'journal reachable from the passport')

        # near me: spotlight + chips
        await tab('home'); await pg.click('button[data-go=nearby]'); await pg.wait_for_selector('.spotlight')
        await pg.click('[data-area=woodshole]'); await pg.wait_for_selector('.rlist .rcard')
        await pg.click('[data-qf=salty]'); await pg.wait_for_timeout(250); await pg.click('[data-qf=umami]'); await pg.wait_for_timeout(350)
        near = await pg.evaluate('document.querySelectorAll(".nearcard").length')
        sel = await pg.evaluate('[document.querySelector("#nbF0").value, document.querySelector("#nbF1").value]')
        check(near >= 3 and sel == ['salty', 'umami'], f'area + flavor chips filter nearby ({near} places, dropdowns {sel})')
        await overflow('near me'); await pg.wait_for_timeout(3600); await pg.evaluate('window.scrollTo(0,0)'); await snap('12-near-me-chips.png')

        # persistence + merge
        await pg.reload(); await pg.wait_for_selector('#topbar:not([hidden])'); await pg.wait_for_timeout(600)
        t2 = await pg.evaluate('FlavorQuest.state.tier')
        check(t2['ledger'].get('story:ch1') == 100 and t2['mini']['best'] >= 140, 'tier progress survives reload (localStorage)')
        m = await pg.evaluate('''(() => { const s = FlavorQuest.state; const a = JSON.parse(JSON.stringify(s)), r = JSON.parse(JSON.stringify(s));
            r.tier.ledger['q:2099-01-01:eat1'] = 30; r.updatedAt = (a.updatedAt||0) + 5; a.tier.ledger['m:2099-01-01:1'] = 12;
            const out = FlavorQuest.mergeSaves(a, r); return [out.tier.ledger['q:2099-01-01:eat1'], out.tier.ledger['m:2099-01-01:1'], out.tier.ledger['story:ch1']]; })()''')
        check(m == [30, 12, 100], f'cloud merge unions XP ledgers from two devices {m}')
        cp = await pg.evaluate('!!FlavorQuest.cloudCopy().tier')
        check(cp, 'tier slice is included in the cloud save payload')
        check(not writes, f'guest made no cloud writes {writes}')
        real = [c for c in cons if 'Failed to load resource' not in c]
        check(not real, 'no console errors / page errors: ' + '; '.join(cons))
        third = [x for x in bad if 'overpass' in x[1]]
        ours = [x for x in bad if 'overpass' not in x[1]]
        if third: print('NOTE third-party OpenStreetMap (Overpass) server errors, not ours:', third)
        check(not ours, f'no failed requests to our site or Supabase {ours}')
        check(len(cons) - len(third) == 0, f'zero console errors from Flavor Quest ({len(cons)} total, {len(third)} from Overpass)')
        await b.close()
    print('ERRORS:', errors) if errors else print('ALL PASS')
    sys.exit(1 if errors else 0)
asyncio.run(main())
