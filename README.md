# Flavor Quest – Cape Cod 🍽️🌊

A mobile-first, gamified website for foodies exploring Cape Cod restaurants. Pick an avatar, log the dishes you eat, climb the **flavor tree**, discover textures for **bonus rounds**, check in with QR codes, and earn badges and rewards.

**Live:** https://platinum00001.github.io/flavor-quest/

Plain HTML, CSS and vanilla JS. No build step, no server, no accounts. Progress is saved in the browser (localStorage). All paths are relative, so it works under `/flavor-quest/` on GitHub Pages or from any static host.

## How the game works

### Flavor tree
- **Level 1 – Core flavors:** Sweet, Sour, Salty, Bitter, Umami. All five are open from the start, so players can begin with any of them.
- **Level 2 – Pairs (10):** unlocks when **either** of its two core flavors is complete.
- **Level 3 – Trios (10):** unlocks when **any** of its three sub-pairs is complete.
- **Level 4 – Quads (5):** unlocks when **any** of its sub-trios is complete.
- **Level 5 – Flavor Master:** unlocks when **any** quad is complete.

**Completing a node:** log **3 dishes** from **at least 2 different restaurants** that are tagged with *exactly* that node's flavor set. You can change these numbers in `CONFIG` at the top of `js/app.js`.

A dish only counts toward its node if that node is **unlocked** when the dish is logged. Dishes for a locked node still go into the journal, and the game shows which node needs to be finished first to unlock it.

### Logging a dish
Pick the restaurant (or add a new one), the town, the dish name, its flavors and textures, a dish photo (downscaled to about 480px JPEG), and an optional receipt photo. Adding a receipt marks the dish **receipt verified** for bonus XP.

### Texture bonus rounds
Crunchy, Creamy, Chewy, Crispy, Tender, Flaky, Juicy, Fizzy, Silky and Spicy-hot. The first time a player finds each texture, they get XP and a badge. Logging the same texture on **5 different flavor combos** triggers that texture's **Bonus Round**, with a big XP reward and confetti.

### XP (defaults in `CONFIG.XP`)
| Action | XP |
|---|---|
| Dish logged | 10 |
| Dish photo | 5 |
| Receipt verified | 15 |
| New texture | 20 |
| Node complete | 50 / 75 / 100 / 150 / 500 (levels 1–5) |
| Bonus round | 200 |
| QR check-in | 25 (once per restaurant per day) |

XP, badges and unlocks are all recalculated from the dish log, so deleting a dish or importing a save always stays consistent.

### Saves
Settings (tap your avatar at the top) let you edit your name and avatar, **export** progress as JSON, **import** a save, or **reset**. Saves stay in that one browser on that one device, so export to move to another phone.

## Restaurants & dishes (Falmouth + Woods Hole)
`data/restaurants.json` lists **38 Falmouth & Woods Hole restaurants** with **188 dishes**, each tagged with flavors and textures. The list was researched in Nov 2026 from restaurant websites, menus, and local guides.
- A dish **without** `"suggested"` was found on the restaurant's own menu or site, or in a published review (144 dishes).
- `"suggested": true` marks a **likely** dish that hasn't been checked against the menu (44 dishes). The app labels these "💡 likely".
- `participating: false` means the restaurant hasn't joined Flavor Quest. Only Cape Island Café is participating, and its gift certificate is the only (example) offer.

Restaurant pages group dishes **by flavor combo**. Each dish has **Log** (pre-fills the log form) and **✎ confirm/fix** buttons. Each node in the tree has a **"Where to find this"** list of known dishes with that exact combo.

## Flavors near me (location)
Open it from the Map tab ("📍 Find flavors near me") or from any node ("Find … near me").
- **Use my location** first shows a short explainer. Then the browser asks permission **once, only on tap**. The location isn't saved or sent to us. Players can also pick an area (Falmouth Village, Woods Hole, Heights/Harbor, Teaticket, North/West Falmouth).
- Restaurants are sorted by distance. The **flavor combo filter** (dropdowns) shows nearby places with dishes that match exactly (counts for that node) or that contain those flavors.
- **New spots nearby:** the app asks OpenStreetMap's free Overpass API for restaurants, cafés, fast food, and ice cream within `CONFIG.NEARBY_RADIUS_M` (3 km). It hides places already on the list and offers **"Help us tag it"**. Three Overpass mirrors are tried in turn, and results are cached for the session.

## Suggest & confirm (player contributions)
"Help us tag it" / "Add a dish" / ✎ opens a sheet:
1. Choose a dish from that restaurant's list, a Cape Cod classic, or type one.
2. The app **suggests flavors and textures** from keywords in the dish name (and the cuisine), e.g. "Cranberry scone" → Sweet + Sour, flaky. The player confirms or changes them with dropdowns.
3. **Confirm & save** adds it to that player's app right away (stored in `state.contrib`; new spots show up as restaurants).
4. **📧 Send to Flavor Quest** opens a pre-filled email to `CONFIG.SUBMIT_EMAILS` (capeislandcafe@gmail.com, capeislandllc@gmail.com) with a one-line JSON record (`{"fq":1,...}`).

### Merging submissions: `admin.html`
Open [`admin.html`](https://platinum00001.github.io/flavor-quest/admin.html) (not linked from the app, `noindex`). It loads the current `restaurants.json`. Paste the emails (any line containing `{"fq":1,…}` is picked up), then click **Merge**. New restaurants get a slug id and the nearest village. New dishes stay `"suggested": true` unless you tick "mark verified", and existing dishes are flagged `playerConfirmed`. Download the result, replace `data/restaurants.json` in the repo, and commit. Everything runs in the browser.

## Adding restaurants and gift certificate offers
Edit `data/restaurants.json`:

```json
{
  "id": "my-restaurant",              // unique, URL-safe (used in the QR URL)
  "name": "My Restaurant",
  "town": "Falmouth",                 // must match a map town (see list below) to light it up
  "village": "Falmouth Village",      // grouping on the home screen
  "address": "123 Main St, Falmouth, MA",
  "lat": 41.5527, "lng": -70.6172,    // needed for "near me" sorting
  "cuisine": "Seafood",
  "website": "https://example.com",
  "hours": "Daily 11 AM–9 PM",
  "participating": true,
  "featured": false,
  "placeholder": false,               // true = shown as a sample, not a real business
  "description": "Short blurb.",
  "giftCertificate": {                // or null for no offer
    "value": 25,
    "price": 20,
    "label": "Limited offer",
    "checkoutUrl": ""                 // Square/Stripe checkout link; empty = "Coming soon"
  },
  "dishes": [
    { "name": "Lobster Roll", "flavors": ["sweet", "salty"], "textures": ["tender"] },
    { "name": "House Special", "flavors": ["salty", "umami"], "textures": [], "suggested": true }
  ]
}
```

Map towns: Bourne, Sandwich, Falmouth, Mashpee, Barnstable/Hyannis, Yarmouth, Dennis, Brewster, Harwich, Chatham, Orleans, Eastham, Wellfleet, Truro, Provincetown.

The Cape Island Café gift certificate is an **example** offer with no checkout link yet. (The v1 "Sample Restaurant" placeholders were replaced by the real Falmouth/Woods Hole list. None of those restaurants are participating or offering deals.)

## QR check-in
Check-in URL format:

```
https://platinum00001.github.io/flavor-quest/?r=<restaurant-id>
```

For example, `?r=cape-island-cafe`. Scanning the code checks the player in (+25 XP, once per restaurant per day) and opens that restaurant's page. If someone scans before creating a profile, the check-in is applied right after onboarding.

**Printable codes:** open [`qr.html`](https://platinum00001.github.io/flavor-quest/qr.html) to get printable cards for participating restaurants (tick "Show all restaurants" for every one). The QR library (`js/qrcode.js`, qrcode-generator by Kazuhiko Arase, MIT) is vendored, so there is no CDN dependency.

## Rewards
The Rewards tab shows milestone rewards (first core, first pair = 10% off, and so on), the gift certificates, the badge cabinet, and texture bonus progress. Milestone perks are **placeholders (coming soon)** until restaurant partnerships are set up.

## Files
```
index.html          app shell
css/style.css       styles
js/app.js           game logic (CONFIG at top)
js/qrcode.js        vendored QR generator
data/restaurants.json
qr.html             printable QR check-in cards
admin.html          merge emailed player submissions into restaurants.json
manifest.json, icons/   add-to-home-screen
```

## Run locally
```
python3 -m http.server 8000
# open http://localhost:8000/
```
(The page needs to be served over HTTP so it can load `data/restaurants.json`.)

## Tests
`tests/round2.py` (Playwright, 390×844, geolocation mocked to Falmouth Village and Woods Hole, Overpass mocked) runs onboarding, the restaurant list, logging a known dish, where-to-find, near-me sorting and filtering, new-spot discovery, suggest & confirm, reload persistence, QR check-in, admin merge, and qr.html:
```
python3 tests/round2.py http://localhost:8000/ /tmp/shots/
```

## Round 3 (Nov 26, 2026): Syren Harbour theme, photo avatars, Flavor Cast
- **Theme:** colors sampled from the animated Syren Harbour logo (navy `#141825`, steel `#909ead`, sky `#c0cdd4`, cloud `#efeff3`, bronze `#c4927b`, palm `#41514e`), Playfair Display headings, rope and ribbon accents. Flavor colors were retuned to match (sweet `#b8506f`, sour `#d6a933` with navy text, salty `#3f7aa6`, bitter `#4f7d4f`, umami `#9a5a3a`).
- **Photo avatar** (`js/avatar-studio.js`): take a photo (`capture=user`) or upload one, drag and zoom to crop, then "Make it an avatar" for an illustrated Syren-style oval badge with the player's name on the ribbon. Everything runs in a canvas on the phone, and only 256px data URLs are stored in localStorage. Nothing is uploaded.
- **Flavor Cast avatars:** Adaeze, Raven, Marisol, Valentina and Noor (`assets/avatars/*-256.webp` / `*-512.webp`, JPG copies too).
- **Syren Harbour** (71 Water St, Woods Hole) added as the featured story start, with 17 dishes from its menu. The five Chapter 1 orders are tagged with `hero`.
- Tests: `python3 tests/round3.py [BASE] [SHOTS] [FACE_IMAGE]` and `tests/round2.py`.


## Accounts and cloud save (Supabase)

Guests can play with no account (progress saves in this browser). Players who sign in with Google or Facebook get their progress, dish photos and receipts saved to Supabase and synced across phones.

- Supabase project: `flavor-quest` (ref `jyiswqofjzbnyxflfygz`, us-east-1). Only the public publishable key is in `js/cloud.js`; Row Level Security protects every table.
- Schema: `supabase/migrations/`. Private Storage buckets: `food-photos`, `receipts`, `avatars` (files live under `<user id>/`).
- Admin: set `app_metadata.role = "admin"` on your user (SQL editor: `update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}' where email = 'you@example.com';`) to review player submissions in `admin.html`.

### Switch on Google and Facebook login
Redirect (callback) URL for both providers: `https://jyiswqofjzbnyxflfygz.supabase.co/auth/v1/callback`

1. Supabase dashboard > Authentication > URL Configuration: Site URL `https://platinum00001.github.io/flavor-quest/`; add the same URL (and `http://localhost:8931/flavor-quest/` for testing) under Redirect URLs.
2. **Google**: Google Cloud Console > APIs & Services > Credentials > Create OAuth client ID (Web application). Authorized redirect URI = the callback URL above. Copy the Client ID and Secret into Supabase > Authentication > Providers > Google, toggle Enable, Save.
3. **Facebook**: developers.facebook.com > Create App (Consumer / Facebook Login). Facebook Login > Settings > Valid OAuth Redirect URIs = the callback URL above. Copy App ID and App Secret into Supabase > Authentication > Providers > Facebook, toggle Enable, Save. Switch the app to Live mode when ready for the public.
4. Nothing else changes in the app: the sign-in buttons detect enabled providers automatically. Until a provider is on, tapping it shows a friendly "almost ready" message and guest play continues.

Tests: `python3 tests/round4.py` (guest play at 390x844, sign-in sheet, provider-not-enabled message; add `offline` as the 3rd argument to block Supabase).


### Email sign-in (works today, no Google or Facebook console needed)
The welcome screen and Settings lead with **Email me a sign-in link**: passwordless, using `signInWithOtp` (PKCE) with `emailRedirectTo` set to the live site. Google and Facebook are secondary buttons and show an "almost ready" message until they are switched on. Guest play is unchanged. After sign-in the guest save, progress, photos, receipts and tips follow the same sync path as OAuth.

Things to know:
- **Rate limit:** Supabase's built-in email sender is for testing. It has a very low hourly cap on auth emails (a few per hour for the whole project). The app shows a friendly message when it is hit. **Before a big launch add a custom SMTP sender** (for example Resend: Supabase dashboard > Authentication > Emails > SMTP Settings), then raise the email rate limit under Authentication > Rate Limits.
- **No code in the default emails:** the default "Confirm signup" (sent to brand-new players) and "Magic Link" templates contain only a link, not {{ .Token }}. The app already supports typing the 6-digit code (`verifyOtp`, useful when the link opens in a different browser). To turn it on: Supabase dashboard > Authentication > Email Templates, add the line `<p>Or enter this code: <b>{{ .Token }}</b></p>` to both the **Confirm signup** and **Magic Link** templates, then set `SHOW_EMAIL_CODE = true` in `js/app.js` (preview now with `?emailcode=1`). Optionally change the Confirm signup subject to "Your Flavor Quest sign-in link".
- **Same browser:** PKCE links only complete in the browser that asked for them. Until the code is switched on, the app tells players to open the link in the same browser.
- Real end-to-end check: `python3 tests/email_e2e_send.py <email>` then `python3 tests/email_e2e_finish.py <link from the email>`. UI states with mocked Supabase: `python3 tests/round5.py`.


## Round 6 (Dec 17, 2026): Tier-Up

All of this lives in `js/tierup.js` (plus the Round 6 block at the end of `css/style.css`). Its progress is stored in `state.tier` inside the normal save, so guest localStorage and the Supabase `progress` row both carry it. There is no schema change. Bonus XP is a ledger of one-time ids, so two devices merge by union.

- **Bottom nav:** Map · Quests · ＋Log · Flavors · Passport, with an active pill and safe-area padding. The Journal opens from the Passport.
- **Header:** a streak flame (🔥 days in a row with any activity) and a sound toggle (🔊/🔇, remembered on the device).
- **Quests tab:**
  - Rank card (Deckhand → Bosun → First Mate → Captain → Harbour Admiral, by level).
  - 3 daily quests, seeded by date: one eating quest, one Texture Rush quest and one explore quest. A chest gives +50 XP when all 3 are claimed.
  - Chapter 1 card and the audio player. The player uses only `audio/chapter-1-syren-harbour.mp3` and `audio/chapter-1-syren-harbour-spicy.mp3`.
  - Texture Rush and 5 heroine quest cards. Each heroine has 3 bond stages with XP rewards.
- **Chapter 1 interactive story:** a tap-through visual-novel scene with heroine portraits and each heroine's order. The player picks who they're having first. Finishing it gives +100 XP once.
- **Texture Rush:** a 30-second mini-game that uses real dish textures from `data/restaurants.json`.
  - Combos raise the multiplier: every 3 in a row adds one, up to x5.
  - A miss costs 2 seconds.
  - XP is awarded for the first 3 rounds each day.
- **Flavor Constellation (Flavors tab):** an SVG map of all 31 nodes and 75 unlock paths.
  - Open paths animate and completed paths glow.
  - Tap a node to inspect it. The classic node list stays below.
- **Passport:** every logged dish becomes a stamp with a rarity: Common to Legendary, decided by flavor count, receipt and textures. There is also a harbour stamp grid of the restaurants visited.
- **Near me:** a Syren Harbour spotlight, quick area chips and flavor chips. The chips stay in sync with the dropdowns.
- **Juice:** synthesized Web Audio sound effects (no files, and nothing plays before the first tap), particle bursts, and celebration modals. Modals appear for node completion, rank and level ups, heroine bonds and the daily chest.
- **Tests:** `python3 tests/round6.py` at 390x844. It saves screenshots to `/workspace/flavor-quest-shots/round6/`.
