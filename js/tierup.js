/* Flavor Quest – Round 6 "Tier-Up" layer.
   Daily quests, streaks, ranks, Chapter 1 interactive story + audio, heroine quests, Flavor Constellation,
   Texture Rush mini-game, Flavor Passport stamps, Web Audio SFX and celebration effects.
   Everything is stored in state.tier inside the normal save, so guest localStorage and the Supabase
   progress row both carry it with no schema change. app.js calls FQTier.init(api) before boot. */
(function () {
  'use strict';
  let A = null;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const pad = n => String(n).padStart(2, '0');
  const dayOf = ts => { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const todayStr = () => dayOf(Date.now());
  const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return dayOf(new Date(y, m - 1, d + n, 12).getTime()); };
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmtTime = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + pad(s % 60); };
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------- Save slice ----------
  function blankTier() { return { v: 1, ledger: {}, days: [], story: { beat: 0, done: 0, pick: '' }, daily: { date: '', acts: {} }, mini: { best: 0, plays: 0 }, lastLevel: 0 }; }
  function tier() {
    const s = A.state;
    if (!s.tier || typeof s.tier !== 'object') s.tier = blankTier();
    const t = s.tier, b = blankTier();
    Object.keys(b).forEach(k => { if (t[k] == null) t[k] = b[k]; });
    if (t.daily.date !== todayStr()) t.daily = { date: todayStr(), acts: {} };
    return t;
  }
  function bonusXp(state) {
    const l = state && state.tier && state.tier.ledger;
    return l ? Object.values(l).reduce((a, b) => a + (+b || 0), 0) : 0;
  }
  function merge(a, b) {
    if (!a) return b; if (!b) return a;
    const out = Object.assign(blankTier(), a, b);
    out.ledger = Object.assign({}, a.ledger || {}, b.ledger || {});
    out.days = [...new Set([...(a.days || []), ...(b.days || [])])].sort().slice(-400);
    const sa = a.story || {}, sb = b.story || {};
    out.story = { beat: Math.max(sa.beat || 0, sb.beat || 0), done: Math.max(sa.done || 0, sb.done || 0), pick: sb.pick || sa.pick || '' };
    out.mini = { best: Math.max((a.mini || {}).best || 0, (b.mini || {}).best || 0), plays: Math.max((a.mini || {}).plays || 0, (b.mini || {}).plays || 0) };
    const da = a.daily || {}, db = b.daily || {};
    if (da.date && da.date === db.date) {
      const acts = Object.assign({}, da.acts || {});
      Object.entries(db.acts || {}).forEach(([k, v]) => { acts[k] = typeof v === 'number' ? Math.max(v, acts[k] || 0) : v || acts[k]; });
      out.daily = { date: da.date, acts };
    } else out.daily = (da.date || '') > (db.date || '') ? da : db;
    out.lastLevel = Math.max(a.lastLevel || 0, b.lastLevel || 0);
    return out;
  }
  function grant(id, xp) {
    const t = tier();
    if (t.ledger[id] != null) return false;
    t.ledger[id] = xp;
    markDay();
    A.save();
    return true;
  }
  function markDay() { const t = tier(), d = todayStr(); if (!t.days.includes(d)) { t.days.push(d); if (t.days.length > 400) t.days = t.days.slice(-400); } }
  function act(name, val) {
    const t = tier();
    if (typeof val === 'number') t.daily.acts[name] = Math.max(val, t.daily.acts[name] || 0);
    else t.daily.acts[name] = (t.daily.acts[name] || 0) + 1;
    markDay();
    A.save();
    questNudge();
  }

  // ---------- Streak ----------
  function streak() {
    const t = tier();
    const days = new Set(t.days.concat((A.state.dishes || []).map(d => dayOf(d.ts))).concat((A.state.checkins || []).map(c => c.date)));
    const td = todayStr();
    let cur = days.has(td) ? td : addDays(td, -1), n = 0;
    while (days.has(cur)) { n++; cur = addDays(cur, -1); }
    const sorted = [...days].sort();
    let best = 0, run = 0, prev = '';
    sorted.forEach(d => { run = prev && addDays(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; });
    return { n, best: Math.max(best, n), today: days.has(td) };
  }

  // ---------- Ranks ----------
  const RANKS = [
    { min: 1, name: 'Deckhand', crest: '⚓' }, { min: 3, name: 'Bosun', crest: '🪢' }, { min: 5, name: 'First Mate', crest: '🧭' },
    { min: 7, name: 'Captain', crest: '🎖️' }, { min: 9, name: 'Harbour Admiral', crest: '👑' }
  ];
  const rankFor = n => RANKS.filter(r => n >= r.min).pop();
  const nextRank = n => RANKS.find(r => r.min > n);

  // ---------- Sound (Web Audio, synthesized, no files) ----------
  const SFX = { ctx: null, muted: (() => { try { return localStorage.getItem('fq.muted') === '1'; } catch (e) { return false; } })(), noise: null };
  // Only touch Web Audio after a real tap/keypress (no autoplay warnings, iOS-friendly unlock)
  let gestured = false;
  ['pointerdown', 'touchstart', 'keydown'].forEach(ev => window.addEventListener(ev, () => { gestured = true; }, { capture: true, passive: true }));
  function ac() {
    if (!gestured) return null;
    if (!SFX.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { SFX.ctx = new C(); } catch (e) { return null; } }
    if (SFX.ctx.state === 'suspended') SFX.ctx.resume().catch(() => {});
    return SFX.ctx;
  }
  function tone(c, f, t0, dur, type, vol, f2) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function noise(c, t0, dur, vol, from, to) {
    if (!SFX.noise) { const b = c.createBuffer(1, c.sampleRate * 0.6, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; SFX.noise = b; }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = SFX.noise; f.type = 'bandpass'; f.frequency.setValueAtTime(from, t0); f.frequency.exponentialRampToValueAtTime(to, t0 + dur); f.Q.value = 0.8;
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(c.destination); s.start(t0); s.stop(t0 + dur + 0.05);
  }
  function sfx(name, n) {
    if (SFX.muted) return;
    const c = ac(); if (!c) return;
    const t = c.currentTime + 0.01;
    try {
      if (name === 'tap') tone(c, 880, t, 0.06, 'sine', 0.04);
      else if (name === 'chime') [1318.5, 1568, 2093].forEach((f, i) => { tone(c, f, t + i * 0.08, 0.9, 'sine', 0.07); tone(c, f * 2, t + i * 0.08, 0.4, 'sine', 0.015); });
      else if (name === 'stamp') { tone(c, 220, t, 0.14, 'triangle', 0.2, 90); noise(c, t, 0.08, 0.25, 2400, 600); tone(c, 1046.5, t + 0.1, 0.35, 'sine', 0.05); }
      else if (name === 'pop') { tone(c, 620, t, 0.12, 'sine', 0.12, 1240); }
      else if (name === 'fanfare') { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(c, f, t + i * 0.11, 0.35, 'triangle', 0.09)); [523.25, 659.25, 783.99, 1046.5].forEach(f => tone(c, f, t + 0.48, 1.2, 'sine', 0.05)); noise(c, t + 0.44, 0.6, 0.06, 6000, 9000); }
      else if (name === 'good') { const f = 660 * Math.pow(2, Math.min(n || 0, 12) / 12); tone(c, f, t, 0.18, 'sine', 0.1); tone(c, f * 1.5, t + 0.05, 0.18, 'sine', 0.05); }
      else if (name === 'bad') { tone(c, 196, t, 0.22, 'square', 0.05, 130); }
      else if (name === 'tick') tone(c, 1200, t, 0.04, 'square', 0.025);
      else if (name === 'whoosh') noise(c, t, 0.35, 0.12, 400, 3000);
      else if (name === 'go') { tone(c, 784, t, 0.12, 'triangle', 0.1); tone(c, 1568, t + 0.1, 0.3, 'triangle', 0.08); }
    } catch (e) { /* audio is optional */ }
  }
  function setMuted(m, quiet) {
    SFX.muted = m; try { localStorage.setItem('fq.muted', m ? '1' : '0'); } catch (e) { /* private mode */ }
    const b = $('#sfxBtn'); if (b) { b.textContent = m ? '🔇' : '🔊'; b.setAttribute('aria-pressed', String(!m)); b.setAttribute('aria-label', m ? 'Sound off. Tap to turn sound on' : 'Sound on. Tap to mute'); }
    if (!m && !quiet) sfx('chime');
  }

  // ---------- Particles + celebration modal ----------
  let fx = null;
  function burst(x, y, count, colors) {
    if (reduceMotion()) count = Math.min(count || 60, 18);
    if (!fx) {
      const cv = document.createElement('canvas'); cv.className = 'fx-canvas'; cv.setAttribute('aria-hidden', 'true'); document.body.appendChild(cv);
      fx = { cv, ctx: cv.getContext('2d'), parts: [], raf: 0 };
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2), W = window.innerWidth, H = window.innerHeight;
    if (fx.cv.width !== W * dpr || fx.cv.height !== H * dpr) { fx.cv.width = W * dpr; fx.cv.height = H * dpr; fx.cv.style.width = W + 'px'; fx.cv.style.height = H + 'px'; }
    x = x == null ? W / 2 : x; y = y == null ? H * 0.42 : y;
    const cols = colors || A.FLAVORS.map(f => f.color).concat(['#d8b46a', '#f4f4f9', '#c4927b', '#ffd36b']);
    for (let i = 0; i < (count || 80); i++) {
      const a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 7;
      fx.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 3, r: 2 + Math.random() * 4, c: cols[i % cols.length], life: 1, decay: 0.008 + Math.random() * 0.012, shape: i % 3, rot: Math.random() * 6, vr: Math.random() * 0.3 - 0.15 });
    }
    if (!fx.raf) fx.raf = requestAnimationFrame(stepFx);
  }
  function stepFx() {
    const { ctx, cv } = fx, dpr = cv.width / window.innerWidth;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    fx.parts = fx.parts.filter(p => p.life > 0);
    fx.parts.forEach(p => {
      p.vy += 0.18; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life -= p.decay;
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.4)); ctx.fillStyle = p.c;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      if (p.shape === 0) { ctx.beginPath(); ctx.arc(0, 0, p.r, 0, 7); ctx.fill(); }
      else if (p.shape === 1) ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
      else { ctx.beginPath(); for (let k = 0; k < 10; k++) { const rr = k % 2 ? p.r * 0.45 : p.r * 1.3, aa = k * Math.PI / 5; ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr); } ctx.closePath(); ctx.fill(); }
      ctx.restore();
    });
    ctx.globalAlpha = 1;
    if (fx.parts.length) fx.raf = requestAnimationFrame(stepFx); else { fx.raf = 0; ctx.clearRect(0, 0, cv.width, cv.height); }
  }
  function burstFrom(el, n) { if (!el) return burst(null, null, n); const r = el.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, n); }
  const modalQueue = [];
  function celebrate(o) {
    modalQueue.push(o);
    if (modalQueue.length === 1) showModal();
  }
  function showModal() {
    const o = modalQueue[0]; if (!o) return;
    const m = document.createElement('div');
    m.className = 'fq-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', o.title);
    m.innerHTML = `<div class="fqm-card ${o.tone || ''}"><div class="fqm-rays" aria-hidden="true"></div>
      ${o.img ? `<img class="fqm-img" src="${o.img}" alt="">` : `<div class="fqm-icon">${o.icon || '⭐'}</div>`}
      <small class="fqm-kicker">${A.esc(o.kicker || '')}</small><h2>${A.esc(o.title)}</h2>
      ${o.text ? `<p>${o.text}</p>` : ''}${o.xp ? `<div class="fqm-xp">+${o.xp} XP</div>` : ''}
      <button class="btn coral block fqm-ok">${A.esc(o.cta || 'Awesome!')}</button></div>`;
    document.body.appendChild(m);
    requestAnimationFrame(() => m.classList.add('in'));
    sfx(o.sound || 'fanfare');
    setTimeout(() => burstFrom($('.fqm-card', m), o.particles || 110), 120);
    const close = () => { m.classList.remove('in'); m.classList.add('out'); setTimeout(() => { m.remove(); modalQueue.shift(); if (o.then) o.then(); showModal(); }, 240); };
    $('.fqm-ok', m).onclick = close;
    m.onclick = e => { if (e.target === m) close(); };
  }

  // ---------- Daily quests ----------
  const QUESTS = {
    eat1: { icon: '🍽️', title: 'Log a dish today', xp: 30, check: c => c.dishes.length >= 1, prog: c => [Math.min(1, c.dishes.length), 1] },
    photo: { icon: '📸', title: 'Snap a photo of your plate', xp: 25, check: c => c.dishes.some(d => d.photo || d.photoPath), prog: c => [c.dishes.some(d => d.photo || d.photoPath) ? 1 : 0, 1] },
    combo: { icon: '🤝', title: 'Log a dish with 2+ flavors', xp: 30, check: c => c.dishes.some(d => (d.flavors || []).length >= 2), prog: c => [c.dishes.some(d => (d.flavors || []).length >= 2) ? 1 : 0, 1] },
    texture: { icon: '🥨', title: 'Tag a texture on a dish', xp: 25, check: c => c.dishes.some(d => (d.textures || []).length), prog: c => [c.dishes.some(d => (d.textures || []).length) ? 1 : 0, 1] },
    receipt: { icon: '🧾', title: 'Log a receipt-verified dish', xp: 35, check: c => c.dishes.some(d => d.verified), prog: c => [c.dishes.some(d => d.verified) ? 1 : 0, 1] },
    rush: { icon: '⚡', title: 'Play a round of Texture Rush', xp: 25, check: c => (c.acts.rush || 0) >= 1, prog: c => [Math.min(1, c.acts.rush || 0), 1], go: 'rush' },
    rush150: { icon: '🔥', title: 'Score 150+ in Texture Rush', xp: 40, check: c => (c.acts.rushBest || 0) >= 150, prog: c => [Math.min(150, c.acts.rushBest || 0), 150], go: 'rush' },
    story: { icon: '🎧', title: 'Play Chapter 1 (listen or read)', xp: 15, check: c => (c.acts.story || 0) >= 1, prog: c => [Math.min(1, c.acts.story || 0), 1], go: 'story' },
    inspect: { icon: '✨', title: 'Inspect 3 combos in the Constellation', xp: 15, check: c => (c.acts.inspect || 0) >= 3, prog: c => [Math.min(3, c.acts.inspect || 0), 3], go: 'tree' }
  };
  const QGROUPS = [['eat1', 'photo', 'combo', 'texture', 'receipt'], ['rush', 'rush150'], ['story', 'inspect']];
  const ALL_BONUS = 50;
  function dailyIds(date) { const r = rng(hash('fq-daily-' + date)); return QGROUPS.map(g => g[Math.floor(r() * g.length)]); }
  function questCtx() {
    const t = tier(), td = todayStr();
    return { dishes: (A.state.dishes || []).filter(d => dayOf(d.ts) === td), acts: t.daily.acts, td };
  }
  function dailyQuests() {
    const c = questCtx(), t = tier();
    return dailyIds(c.td).map(id => {
      const q = QUESTS[id], [a, b] = q.prog(c), done = q.check(c), lid = 'q:' + c.td + ':' + id;
      return Object.assign({ id, lid, done, claimed: t.ledger[lid] != null, have: a, need: b }, q);
    });
  }
  let lastNudge = '';
  function questNudge() {
    const ready = dailyQuests().filter(q => q.done && !q.claimed).map(q => q.id).join(',');
    if (ready && ready !== lastNudge) { A.toast('🎯', 'Daily quest complete! Claim it in <b>Quests</b>.', 'gold'); sfx('chime'); }
    lastNudge = ready;
  }
  function claimQuest(q, el) {
    if (!q.done || q.claimed) return;
    if (!grant(q.lid, q.xp)) return;
    sfx('stamp'); burstFrom(el, 60);
    A.toast(q.icon, `<b>${A.esc(q.title)}</b> · +${q.xp} XP`, 'gold');
    const all = dailyQuests(), bid = 'q:' + todayStr() + ':all';
    if (all.every(x => x.claimed) && grant(bid, ALL_BONUS)) {
      celebrate({ icon: '🧰', kicker: 'Daily chest unlocked', title: 'All 3 quests done!', text: 'The harbour crew is impressed. New quests arrive at midnight.', xp: ALL_BONUS });
    }
    A.render();
  }

  // ---------- Heroine quests ----------
  function heroineStages(h) {
    const d = A.derived, f = h.flavor, name = h.name, Fn = A.F[f].name;
    const withF = (A.state.dishes || []).filter(x => (x.flavors || []).includes(f)).length;
    const p = d.prog[f], core = p ? Math.min(A.CONFIG.DISHES_PER_NODE, p.dishes.length) : 0;
    const pairs = A.NODES.filter(n => n.level === 2 && n.ids.includes(f));
    const pairDone = pairs.filter(n => d.completed[n.key]).length;
    return [
      { n: 1, title: `Order what ${name} ordered`, text: `Log any dish with ${Fn} in it.`, have: Math.min(1, withF), need: 1, xp: 40 },
      { n: 2, title: `Earn ${name}'s trust`, text: `Complete the ${Fn} core: ${A.CONFIG.DISHES_PER_NODE} dishes from ${A.CONFIG.RESTAURANTS_PER_NODE}+ spots.`, have: d.completed[f] ? A.CONFIG.DISHES_PER_NODE : core, need: A.CONFIG.DISHES_PER_NODE, xp: 120 },
      { n: 3, title: `${name}'s pairing`, text: `Complete any pair with ${Fn} (e.g. ${A.nodeShort(pairs[0])}).`, have: Math.min(1, pairDone), need: 1, xp: 200 }
    ].map(s => Object.assign(s, { lid: 'h:' + f + ':' + s.n, done: s.have >= s.need, claimed: tier().ledger['h:' + f + ':' + s.n] != null }));
  }
  function heroineState(h) {
    const st = heroineStages(h);
    const cur = st.find(s => !s.claimed) || null;
    return { st, cur, bond: st.filter(s => s.claimed).length };
  }
  function claimHeroine(h, s, el) {
    if (!s.done || s.claimed || !grant(s.lid, s.xp)) return;
    burstFrom(el, 50);
    const lines = { 1: 'Not bad, new friend. Not bad at all.', 2: 'Okay. You get it. Sit with me next time.', 3: 'Look at you, pairing like a local. We make a good team.' };
    celebrate({ img: h.img512, kicker: h.full + ' · Bond ' + s.n + '/3', title: s.title, text: '“' + lines[s.n] + '”', xp: s.xp, tone: 'f-' + h.flavor, then: () => A.render() });
  }

  // ---------- Chapter 1 audio ----------
  const AUDIO = {
    classic: { src: 'audio/chapter-1-syren-harbour.mp3', label: 'Classic', dur: 185 },
    spicy: { src: 'audio/chapter-1-syren-harbour-spicy.mp3', label: 'After Dark · PG-13', dur: 183 }
  };
  // The Chapter 1 MP3s stay out of the public repo (audio/ is in .git/info/exclude) until Cape approves them.
  // To publish: set AUDIO_PUBLISHED = true and git add -f audio/chapter-1-syren-harbour*.mp3. Local test servers always play them.
  const AUDIO_PUBLISHED = false;
  const AUDIO_ON = AUDIO_PUBLISHED || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const player = { el: null, ver: (() => { try { return localStorage.getItem('fq.ch1ver') || 'classic'; } catch (e) { return 'classic'; } })(), counted: false };
  function audioEl() {
    if (!player.el) {
      const a = new Audio(); a.preload = 'none'; a.src = AUDIO[player.ver].src;
      ['timeupdate', 'play', 'pause', 'ended', 'loadedmetadata', 'waiting', 'playing'].forEach(ev => a.addEventListener(ev, syncPlayer));
      a.addEventListener('play', () => { if (!player.counted) { player.counted = true; act('story'); } });
      a.addEventListener('error', () => { const s = $('.ac-status'); if (s) s.textContent = 'Audio could not load. Check your connection.'; });
      player.el = a;
    }
    return player.el;
  }
  function audioCardHTML() {
    const v = player.ver;
    if (!AUDIO_ON) return '<div class="card audio-card soon" id="ch1Player"><div class="ac-head"><img src="assets/avatars/lineup-1200.webp" alt="" class="ac-art" loading="lazy"><div class="ac-meta"><small class="ac-kick">🎧 Chapter 1 · Audio drama</small><b>By the Harbor</b><small class="ac-status">Coming soon. Play the story above to read it now.</small></div></div>'
      + '<div class="ac-ctrl"><button class="ac-play" id="acPlay" aria-label="Chapter 1 audio coming soon"><span>▶</span></button></div><div class="spread ac-times"><small>Narrated, with a voice for each heroine</small><span class="pill gold">Coming soon</span></div></div>';
    return `<div class="card audio-card" id="ch1Player">
      <div class="ac-head"><img src="assets/avatars/lineup-1200.webp" alt="" class="ac-art" loading="lazy"><div class="ac-meta"><small class="ac-kick">🎧 Chapter 1 · Audio drama</small><b>By the Harbor</b><small class="ac-status">Syren Harbour, 71 Water St, Woods Hole</small></div></div>
      <div class="seg" role="tablist" aria-label="Version">${Object.entries(AUDIO).map(([k, o]) => `<button role="tab" data-ver="${k}" class="${k === v ? 'on' : ''}" aria-selected="${k === v}">${o.label}</button>`).join('')}</div>
      <div class="ac-ctrl"><button class="ac-btn" id="acBack" aria-label="Back 15 seconds">↺15</button><button class="ac-play" id="acPlay" aria-label="Play Chapter 1"><span>▶</span></button><button class="ac-btn" id="acFwd" aria-label="Forward 15 seconds">15↻</button></div>
      <div class="ac-bar" id="acBar" role="slider" aria-label="Seek" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0"><i></i><b></b></div>
      <div class="spread ac-times"><small id="acCur">0:00</small><small id="acDur">${fmtTime(AUDIO[v].dur)}</small></div>
    </div>`;
  }
  function bindPlayer(root) {
    const card = $('#ch1Player', root); if (!card) return;
    if (!AUDIO_ON) { $('#acPlay', card).onclick = () => { sfx('tap'); A.toast('🎧', 'The Chapter 1 audio drama is coming soon. Tap <b>Play the story</b> to read it now.'); }; return; }
    $$('[data-ver]', card).forEach(b => b.onclick = () => {
      if (b.dataset.ver === player.ver) return;
      sfx('tap');
      const a = audioEl(), was = !a.paused;
      player.ver = b.dataset.ver; try { localStorage.setItem('fq.ch1ver', player.ver); } catch (e) { /* ignore */ }
      a.pause(); a.src = AUDIO[player.ver].src; if (was) a.play().catch(() => {});
      $$('[data-ver]', card).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', String(x === b)); });
      syncPlayer();
    });
    $('#acPlay', card).onclick = () => { const a = audioEl(); if (a.paused) a.play().catch(() => { const s = $('.ac-status'); if (s) s.textContent = 'Tap play again to start the audio.'; }); else a.pause(); };
    $('#acBack', card).onclick = () => { const a = audioEl(); a.currentTime = Math.max(0, (a.currentTime || 0) - 15); syncPlayer(); };
    $('#acFwd', card).onclick = () => { const a = audioEl(); a.currentTime = Math.min((a.duration || AUDIO[player.ver].dur) - 1, (a.currentTime || 0) + 15); syncPlayer(); };
    const bar = $('#acBar', card);
    const seek = e => { const r = bar.getBoundingClientRect(), x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left; const a = audioEl(); const dur = a.duration || AUDIO[player.ver].dur; a.currentTime = Math.max(0, Math.min(1, x / r.width)) * dur; syncPlayer(); };
    bar.onclick = seek;
    bar.onkeydown = e => { const a = audioEl(); if (e.key === 'ArrowRight') a.currentTime += 5; if (e.key === 'ArrowLeft') a.currentTime = Math.max(0, a.currentTime - 5); syncPlayer(); };
    syncPlayer();
  }
  function syncPlayer() {
    const card = $('#ch1Player'); if (!card || !AUDIO_ON) return;
    const a = player.el, dur = (a && isFinite(a.duration) && a.duration) || AUDIO[player.ver].dur, cur = a ? a.currentTime || 0 : 0;
    const playing = a && !a.paused && !a.ended;
    const pb = $('#acPlay', card); pb.classList.toggle('playing', !!playing); pb.innerHTML = playing ? '<span>❚❚</span>' : '<span>▶</span>'; pb.setAttribute('aria-label', playing ? 'Pause Chapter 1' : 'Play Chapter 1');
    card.classList.toggle('playing', !!playing);
    const pct = Math.min(100, 100 * cur / dur);
    $('#acBar i', card).style.width = pct + '%'; $('#acBar b', card).style.left = pct + '%'; $('#acBar', card).setAttribute('aria-valuenow', String(Math.round(pct)));
    $('#acCur', card).textContent = fmtTime(cur); $('#acDur', card).textContent = fmtTime(dur);
  }

  // ---------- Chapter 1 interactive story ----------
  const NARR = { name: 'Narrator', icon: '⚓' };
  const BEATS = [
    ['n', 'Welcome back, traveler. Step off onto Water Street in Woods Hole. Feel the salt in the air? The ferry horn is sounding across the harbor.'],
    ['n', 'Right there at number 71: rope-framed windows, a mermaid on the sign, warm light spilling onto the sidewalk. Syren Harbour. And you’re not walking in alone.'],
    ['n', 'The first one through the door is all smiles, in rose pink with a silk wrap in her hair. Everybody turns to look. That’s Sweet.'],
    ['sweet', 'Hi, hello, table for five, and one for our new friend here! Come on in. Life’s short. Taste it sweet.'],
    ['n', 'Right behind her: a black paisley bandana, a lemon-yellow jacket, and a look that says she’s already judging the menu. That’s Sour.'],
    ['sour', 'Nobody’s sitting by the door. I want to see the kitchen.'],
    ['n', 'Then a laugh you can hear over the whole room. Ocean-blue sleeves rolled up, curls full of sea breeze, a gold shell charm on her wrist. Salty.'],
    ['salty', 'Nossa, smell that fryer! Somebody back there knows what they’re doing.'],
    ['n', 'Next, quieter, a tall woman in deep green velvet. Silver hair, dark red lips. She takes the corner seat without a word. Bitter.'],
    ['bitter', 'Corner. Good. I like to see everyone.'],
    ['n', 'And last, with no hurry at all, a long caramel braid and a tailored suit the color of toasted bread. Somehow she gets the best seat. Umami.'],
    ['umami', 'Slow down, everyone. We just got here. Let it linger.'],
    ['n', 'One menu. Five flavors. Watch how each one orders.'],
    ['sweet', 'I’ll have the Haka style Jerk Chicken. Rice and peas, sweet plantain, and tamarind sauce. That tamarind is pure sticky gold.', 'order'],
    ['sour', 'Mojo Criollo Shrimp. Citrus orange, lime and garlic. If it doesn’t make me squint, I’m sending it back. Kidding. Mostly.', 'order'],
    ['salty', 'Shrimp Milanesa for me. Fried crisp, arugula on top. Crunch first, questions later.', 'order'],
    ['bitter', 'The Espresso Martini Nitro Mocktail. Dark, cold, smooth. Give it a second sip.', 'order'],
    ['umami', 'The Porchetta Pernil. Garlic green beans, yucca mofongo, sweet plantain. Slow-roasted, savory, deep. That’s a plate you remember.', 'order'],
    ['n', 'Did you catch that? Sweet plantain turned up twice. The arugula has a bitter edge Valentina would love. On the Cape, flavors don’t stay in their lanes. That’s how the pairs begin.'],
    ['sweet', 'So, new friend, which one of us are you having first?', 'choice'],
    ['n', 'Here’s your quest. Order the dish, taste it, snap a photo, and keep that receipt. If it crunches, crisps or melts, mark the texture for a bonus round. Welcome to Syren Harbour. Chapter one starts now.']
  ];
  const heroOf = f => A.HEROINES.find(h => h.flavor === f);
  let story = null;
  function openStory(from) {
    const t = tier();
    act('story');
    let i = from != null ? from : (t.story.beat >= BEATS.length - 1 ? 0 : t.story.beat || 0);
    const ov = document.createElement('div');
    ov.className = 'vn'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Chapter 1 story');
    ov.innerHTML = `<div class="vn-bg" aria-hidden="true"><img src="assets/avatars/lineup-1200.webp" alt=""></div>
      <div class="vn-top"><span class="vn-ch">Chapter 1 · By the Harbor</span><button class="vn-skip" id="vnClose" aria-label="Close story">✕</button></div>
      <div class="vn-dots" id="vnDots"></div>
      <div class="vn-stage" id="vnStage"></div>
      <div class="vn-box" id="vnBox" tabindex="0"><div class="vn-name" id="vnName"></div><p class="vn-text" id="vnText" aria-live="polite"></p><div class="vn-extra" id="vnExtra"></div><small class="vn-hint" id="vnHint">Tap to continue ›</small></div>`;
    document.body.appendChild(ov); document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => ov.classList.add('in'));
    story = { ov, i, typing: 0, full: '' };
    const close = () => { cancelAnimationFrame(story.typing); ov.classList.remove('in'); setTimeout(() => { ov.remove(); document.body.style.overflow = ''; A.render(); }, 250); story = null; };
    $('#vnClose', ov).onclick = e => { e.stopPropagation(); close(); };
    const advance = () => {
      if (!story) return;
      const txt = $('#vnText', ov);
      if (txt.textContent.length < story.full.length) { cancelAnimationFrame(story.typing); txt.textContent = story.full; return; }
      if (BEATS[story.i][2] === 'choice' && !tier().story.pick) return;
      if (story.i >= BEATS.length - 1) return finish();
      story.i++; showBeat();
    };
    $('#vnBox', ov).onclick = advance; $('#vnStage', ov).onclick = advance;
    $('#vnBox', ov).onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); advance(); } };
    const finish = () => {
      const t2 = tier(); t2.story.beat = BEATS.length - 1; t2.story.done = 1; A.save();
      const first = grant('story:ch1', 100);
      close();
      const h = heroOf(t2.story.pick || A.state.profile.startFlavor) || A.HEROINES[0];
      celebrate({ img: h.img512, kicker: 'Chapter 1 complete', title: 'The table is set', text: `${A.esc(h.name)} is waiting on your first bite. Your heroine quests are open.`, xp: first ? 100 : 0, cta: 'Open my quests', then: () => A.go('quest') });
    };
    function showBeat() {
      const [who, line, kind] = BEATS[story.i];
      const t2 = tier(); if (story.i > (t2.story.beat || 0)) { t2.story.beat = story.i; A.save(true); }
      const h = who === 'n' ? null : heroOf(who);
      $('#vnDots', ov).innerHTML = BEATS.map((_, k) => `<i class="${k < story.i ? 'done' : k === story.i ? 'on' : ''}"></i>`).join('');
      const stage = $('#vnStage', ov);
      stage.innerHTML = h ? `<img class="vn-portrait f-${h.flavor}" src="${h.img512}" alt="${A.esc(h.full)}">` : `<div class="vn-narr">${NARR.icon}</div>`;
      const nm = $('#vnName', ov);
      nm.innerHTML = h ? `<span style="${A.fcss(h.flavor)}">${A.F[h.flavor].icon} ${A.esc(h.name)}</span><small>${A.esc(h.role)}</small>` : `<span class="narr">${NARR.name}</span>`;
      const ex = $('#vnExtra', ov); ex.innerHTML = '';
      if (kind === 'order' && h) ex.innerHTML = `<div class="vn-order"><span>🍽️ Her order</span><b>${A.esc(h.dish)}</b></div>`;
      if (kind === 'choice') {
        const pick = tier().story.pick;
        ex.innerHTML = `<div class="vn-choice">${A.HEROINES.map(x => `<button data-pick="${x.flavor}" class="${pick === x.flavor ? 'on' : ''}" style="--fc:${A.F[x.flavor].color}"><img src="${x.img}" alt=""><span>${A.esc(x.name)}</span><small>${A.F[x.flavor].name}</small></button>`).join('')}</div>`;
        $$('[data-pick]', ex).forEach(b => b.onclick = e => { e.stopPropagation(); tier().story.pick = b.dataset.pick; A.save(); sfx('pop'); burstFrom(b, 30); $$('[data-pick]', ex).forEach(x => x.classList.toggle('on', x === b)); $('#vnHint', ov).textContent = 'Tap to continue ›'; });
      }
      $('#vnHint', ov).textContent = kind === 'choice' && !tier().story.pick ? 'Choose who you are having first' : story.i === BEATS.length - 1 ? 'Tap to finish Chapter 1 ›' : 'Tap to continue ›';
      sfx(h ? 'pop' : 'whoosh');
      const txt = $('#vnText', ov); story.full = line; txt.textContent = '';
      if (reduceMotion()) { txt.textContent = line; return; }
      let k = 0, last = 0;
      const step = ts => { if (!story) return; if (ts - last > 16) { k = Math.min(line.length, k + 2); txt.textContent = line.slice(0, k); last = ts; } if (k < line.length) story.typing = requestAnimationFrame(step); };
      story.typing = requestAnimationFrame(step);
    }
    showBeat();
  }

  // ---------- Texture Rush mini-game ----------
  const CURATED = [
    ['Fried clam strips', ['crispy', 'crunchy']], ['New England clam chowder', ['creamy']], ['Lobster roll', ['tender']], ['Butter croissant', ['flaky']],
    ['Saltwater taffy', ['chewy']], ['Watermelon slice', ['juicy']], ['Cranberry seltzer', ['fizzy']], ['Vanilla panna cotta', ['silky']],
    ['Linguiça with hot peppers', ['spicy-hot']], ['Cape Cod kettle chips', ['crunchy', 'crispy']], ['Soft-serve twist', ['creamy']], ['Raw oysters', ['silky', 'juicy']],
    ['Portuguese sweet bread', ['chewy']], ['Fish and chips', ['crispy', 'flaky']], ['Jalapeño poppers', ['spicy-hot', 'crispy']], ['Peach cobbler', ['juicy']],
    ['Creme brûlée', ['silky', 'creamy']], ['Ginger beer', ['fizzy']], ['Slow-braised short rib', ['tender']], ['Baklava', ['flaky', 'crunchy']]
  ];
  function rushPool() {
    const out = [];
    A.allRestaurants().forEach(r => (r.dishes || []).forEach(d => { const tx = (d.textures || []).filter(t => A.T[t]); if (tx.length && d.name) out.push({ name: d.name, where: r.name, tx, flavors: d.flavors || [] }); }));
    CURATED.forEach(([n, tx]) => out.push({ name: n, where: 'Cape classic', tx, flavors: [] }));
    return out;
  }
  function openRush() {
    const t = tier();
    const ov = document.createElement('div');
    ov.className = 'rush'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Texture Rush');
    document.body.appendChild(ov); document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => ov.classList.add('in'));
    const G = { score: 0, combo: 0, maxCombo: 0, right: 0, wrong: 0, timeLeft: 30, running: false, raf: 0, last: 0, cur: null, deck: [], lock: false };
    window.__fqRush = G;
    const close = () => { G.running = false; cancelAnimationFrame(G.raf); ov.classList.remove('in'); setTimeout(() => { ov.remove(); document.body.style.overflow = ''; A.render(); }, 220); };
    const intro = () => {
      ov.innerHTML = `<div class="rush-top"><b>⚡ Texture Rush</b><button class="vn-skip" id="rxClose" aria-label="Close">✕</button></div>
        <div class="rush-intro"><div class="rush-logo">${A.TEXTURES.slice(0, 6).map(x => `<span>${x.icon}</span>`).join('')}</div>
        <h2>Match the texture</h2><p>A real dish from a Falmouth or Woods Hole menu pops up. Tap the texture it has. You have <b>30 seconds</b>.</p>
        <ul class="rush-rules"><li>✅ Right answers build a <b>combo</b>: every 3 in a row adds a multiplier, up to <b>x5</b>.</li><li>❌ A miss resets the combo and costs 2 seconds.</li><li>⭐ Earn XP for your first 3 rounds each day.</li></ul>
        <div class="rush-best">Best score: <b>${t.mini.best || 0}</b></div>
        <button class="btn coral block" id="rxStart">Start the rush</button></div>`;
      $('#rxClose', ov).onclick = close; $('#rxStart', ov).onclick = countdown;
    };
    const countdown = () => {
      let n = 3;
      ov.innerHTML = '<div class="rush-count" id="rxCount" aria-live="assertive">3</div>';
      sfx('tick');
      const tickIt = () => { n--; const el = $('#rxCount', ov); if (!el) return; if (n > 0) { el.textContent = String(n); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); sfx('tick'); setTimeout(tickIt, 520); } else { el.textContent = 'GO!'; sfx('go'); setTimeout(start, 380); } };
      setTimeout(tickIt, 520);
    };
    const start = () => {
      const pool = rushPool(), r = rng(Date.now() & 0xffffffff);
      G.deck = pool.map(x => [r(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
      Object.assign(G, { score: 0, combo: 0, maxCombo: 0, right: 0, wrong: 0, timeLeft: 30, running: true, last: performance.now() });
      ov.innerHTML = `<div class="rush-top"><b>⚡ Texture Rush</b><span class="rush-score" id="rxScore">0</span></div>
        <div class="rush-timer"><i id="rxTime"></i></div>
        <div class="rush-hud"><span id="rxMult" class="rush-mult">x1</span><span id="rxCombo" class="rush-combo">Combo 0</span><span id="rxSec">30s</span></div>
        <div class="rush-card" id="rxCard"></div>
        <div class="rush-opts" id="rxOpts"></div>
        <div class="rush-float" id="rxFloat" aria-hidden="true"></div>`;
      next();
      G.raf = requestAnimationFrame(loop);
    };
    const mult = () => Math.min(5, 1 + Math.floor(G.combo / 3));
    const next = () => {
      const d = G.deck.length ? G.deck.shift() : rushPool()[Math.floor(Math.random() * 20)];
      const r = Math.random;
      const right = d.tx[Math.floor(r() * d.tx.length)];
      const wrongs = A.TEXTURES.map(x => x.id).filter(x => !d.tx.includes(x)).sort(() => r() - 0.5).slice(0, 3);
      const opts = wrongs.concat(right).sort(() => r() - 0.5);
      G.cur = { d, right, opts }; G.lock = false;
      const card = $('#rxCard', ov);
      card.className = 'rush-card enter';
      card.innerHTML = `<small>${A.esc(d.where)}</small><b>${A.esc(d.name)}</b><span class="rush-flav">${(d.flavors || []).map(f => `<i style="background:${A.F[f] ? A.F[f].color : '#999'}"></i>`).join('')}</span>`;
      $('#rxOpts', ov).innerHTML = opts.map(o => `<button class="rush-opt" data-tx="${o}"><span>${A.T[o].icon}</span>${A.T[o].name}</button>`).join('');
      $$('.rush-opt', ov).forEach(b => b.onclick = () => answer(b));
    };
    const floatTxt = (txt, cls) => { const f = $('#rxFloat', ov); if (!f) return; const s = document.createElement('span'); s.className = cls; s.textContent = txt; f.appendChild(s); setTimeout(() => s.remove(), 800); };
    const answer = b => {
      if (!G.running || G.lock) return;
      G.lock = true;
      const ok = G.cur.d.tx.includes(b.dataset.tx);
      if (ok) {
        G.combo++; G.right++; G.maxCombo = Math.max(G.maxCombo, G.combo);
        const m = mult(), pts = 10 * m; G.score += pts;
        b.classList.add('right'); sfx('good', G.combo); floatTxt('+' + pts + (m > 1 ? '  x' + m : ''), 'up');
        if (G.combo % 3 === 0 && m <= 5) { burstFrom(b, 24); const mm = $('#rxMult', ov); mm.classList.remove('pulse'); void mm.offsetWidth; mm.classList.add('pulse'); }
      } else {
        G.combo = 0; G.wrong++; G.timeLeft = Math.max(0, G.timeLeft - 2);
        b.classList.add('wrong'); sfx('bad'); floatTxt('-2s', 'down');
        const rb = $('.rush-opt[data-tx="' + G.cur.right + '"]', ov); if (rb) rb.classList.add('reveal');
        $('#rxCard', ov).classList.add('shake');
        if (navigator.vibrate) try { navigator.vibrate(40); } catch (e) { /* ignore */ }
      }
      hud();
      setTimeout(() => { if (G.running) next(); }, ok ? 260 : 520);
    };
    const hud = () => {
      const s = $('#rxScore', ov); if (!s) return;
      s.textContent = String(G.score); $('#rxMult', ov).textContent = 'x' + mult(); $('#rxMult', ov).dataset.m = String(mult());
      $('#rxCombo', ov).textContent = 'Combo ' + G.combo;
    };
    const loop = now => {
      if (!G.running) return;
      const dt = (now - G.last) / 1000; G.last = now; G.timeLeft = Math.max(0, G.timeLeft - dt);
      const ti = $('#rxTime', ov); if (ti) { ti.style.width = (100 * G.timeLeft / 30) + '%'; ti.classList.toggle('low', G.timeLeft < 6); }
      const sec = $('#rxSec', ov); if (sec) sec.textContent = Math.ceil(G.timeLeft) + 's';
      if (G.timeLeft <= 0) return end();
      G.raf = requestAnimationFrame(loop);
    };
    const end = () => {
      G.running = false;
      const t2 = tier(), td = todayStr();
      const prevBest = t2.mini.best || 0, newBest = G.score > prevBest;
      t2.mini.best = Math.max(prevBest, G.score); t2.mini.plays = (t2.mini.plays || 0) + 1;
      t2.daily.acts.rush = (t2.daily.acts.rush || 0) + 1; t2.daily.acts.rushBest = Math.max(t2.daily.acts.rushBest || 0, G.score);
      let xp = 0, slot = 0;
      for (let k = 1; k <= 3; k++) if (t2.ledger['m:' + td + ':' + k] == null) { slot = k; break; }
      if (slot && G.score > 0) { xp = Math.min(50, 5 + Math.floor(G.score / 8)); t2.ledger['m:' + td + ':' + slot] = xp; }
      markDay(); A.save();
      ov.innerHTML = `<div class="rush-top"><b>⚡ Texture Rush</b><button class="vn-skip" id="rxClose" aria-label="Close">✕</button></div>
        <div class="rush-end"><small>${newBest ? '🏆 New best!' : 'Time!'}</small><div class="rush-big" id="rxFinal">${G.score}</div>
        <div class="rush-stats"><div><b>${G.right}</b><small>Correct</small></div><div><b>${G.maxCombo}</b><small>Best combo</small></div><div><b>${t2.mini.best}</b><small>Best score</small></div></div>
        ${xp ? `<div class="fqm-xp">+${xp} XP</div>` : `<p class="hint" style="color:var(--sky)">${G.score ? 'Daily XP cap reached. Keep playing for a high score!' : 'No points this time. Try again!'}</p>`}
        <div class="row" style="margin-top:14px"><button class="btn coral" style="flex:1" id="rxAgain">Play again</button><button class="btn light" style="flex:1" id="rxDone">Done</button></div></div>`;
      sfx(newBest || xp ? 'fanfare' : 'chime');
      if (G.score) setTimeout(() => burstFrom($('#rxFinal', ov), newBest ? 140 : 70), 100);
      $('#rxClose', ov).onclick = close; $('#rxDone', ov).onclick = close; $('#rxAgain', ov).onclick = countdown;
      questNudge();
    };
    intro();
  }

  // ---------- Flavor Constellation ----------
  const RAD = { 1: 148, 2: 112, 3: 78, 4: 44, 5: 0 }, NR = { 1: 19, 2: 12.5, 3: 11, 4: 10, 5: 17 };
  let POS = null, selKey = '';
  function positions() {
    if (POS) return POS;
    POS = {};
    const ang = {}; A.FIDS.forEach((id, i) => { ang[id] = (-90 + 72 * i) * Math.PI / 180; });
    A.NODES.forEach(n => {
      let x = 0, y = 0; n.ids.forEach(id => { x += Math.cos(ang[id]); y += Math.sin(ang[id]); });
      const a = n.level === 5 ? 0 : Math.atan2(y, x), r = RAD[n.level];
      POS[n.key] = { x: +(Math.cos(a) * r).toFixed(2), y: +(Math.sin(a) * r).toFixed(2) };
    });
    return POS;
  }
  function pie(ids, r) {
    if (ids.length === 1) return `<circle r="${r}" fill="${A.F[ids[0]].color}"/>`;
    const step = Math.PI * 2 / ids.length;
    return ids.map((id, i) => { const a0 = -Math.PI / 2 + i * step, a1 = a0 + step; return `<path d="M0 0L${(Math.cos(a0) * r).toFixed(2)} ${(Math.sin(a0) * r).toFixed(2)}A${r} ${r} 0 0 1 ${(Math.cos(a1) * r).toFixed(2)} ${(Math.sin(a1) * r).toFixed(2)}Z" fill="${A.F[id].color}"/>`; }).join('');
  }
  function constellationHTML() {
    const P = positions(), d = A.derived;
    const r = rng(7);
    const stars = Array.from({ length: 46 }, (_, i) => `<circle class="st" cx="${(r() * 360 - 180).toFixed(1)}" cy="${(r() * 360 - 180).toFixed(1)}" r="${(0.4 + r() * 1.1).toFixed(2)}" style="animation-delay:${(r() * 4).toFixed(2)}s"/>`).join('');
    const edges = [];
    A.NODES.forEach(n => A.superKeys(n).forEach(k => {
      const a = P[n.key], b = P[k];
      const cls = d.completed[n.key] && d.completed[k] ? 'lit' : d.completed[n.key] ? 'open' : '';
      edges.push(`<line class="ce ${cls}" data-from="${n.key}" data-to="${k}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`);
    }));
    const order = A.NODES.slice().sort((a, b) => b.level - a.level);
    const nodes = order.map(n => {
      const s = A.nodeState(n.key), p = P[n.key], R = NR[n.level];
      const prog = d.prog[n.key] ? Math.min(1, d.prog[n.key].dishes.length / A.CONFIG.DISHES_PER_NODE) : 0;
      const C = 2 * Math.PI * (R + 4);
      const ic = n.level === 1 ? A.F[n.ids[0]].icon : n.level === 5 ? '👑' : '';
      return `<g class="cn s-${s} l${n.level}${n.key === selKey ? ' sel' : ''}" data-cnode="${n.key}" transform="translate(${p.x} ${p.y})" role="button" tabindex="0" aria-label="${A.esc(A.nodeName(n))}: ${s}" style="--d:${(5 - n.level) * 0.08 + 0.1}s">
        <circle class="halo" r="${R + 9}"/>
        ${s === 'progress' ? `<circle class="ring" r="${R + 4}" stroke-dasharray="${(C * prog).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90)"/>` : ''}
        <g class="core-g">${pie(n.ids, R)}<circle class="rim" r="${R}"/></g>
        ${ic ? `<text class="ic" y="${n.level === 1 ? 6 : 5}" font-size="${n.level === 1 ? 17 : 15}">${ic}</text>` : ''}
        ${s === 'complete' && n.level < 5 ? `<text class="star" x="${R * 0.72}" y="${-R * 0.62}">★</text>` : ''}
        ${s === 'locked' && n.level > 1 ? '<circle class="lockdot" r="2.6"/>' : ''}
      </g>`;
    }).join('');
    const labels = A.FIDS.map(id => { const p = P[id], k = 1.22; return `<text class="clabel" x="${(p.x * k).toFixed(1)}" y="${(p.y * k + 4).toFixed(1)}" fill="${A.F[id].color}">${A.F[id].name}</text>`; }).join('');
    const doneN = l => A.NODES.filter(n => n.level === l && d.completed[n.key]).length;
    return `<div class="card constellation" id="constellation">
      <div class="ribbon-title"><span>Flavor Constellation</span></div>
      <div class="cst-wrap"><svg viewBox="-200 -200 400 400" class="cst-svg" role="img" aria-label="Flavor constellation: 5 core flavors on the outside, pairs, trios and quads moving in, Flavor Master at the center">
        <defs><radialGradient id="cstBg" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#2c3a52"/><stop offset=".7" stop-color="#18202f"/><stop offset="1" stop-color="#11151f"/></radialGradient>
        <filter id="cstGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
        <circle r="198" fill="url(#cstBg)"/>
        <g class="stars">${stars}</g>
        ${[148, 112, 78, 44].map(rr => `<circle class="orbit" r="${rr}"/>`).join('')}
        <g class="edges">${edges.join('')}</g>
        <g class="nodes">${nodes}</g>
        ${labels}
      </svg></div>
      <div class="cst-legend">${[1, 2, 3, 4, 5].map(l => `<span><b>${doneN(l)}/${A.NODES.filter(n => n.level === l).length}</b>${A.LEVEL_NAMES[l]}</span>`).join('')}</div>
      <div class="cst-panel" id="cstPanel" aria-live="polite"></div>
    </div>`;
  }
  function inspectNode(key, root, fromTap) {
    selKey = key;
    const n = A.NODE[key], d = A.derived, s = A.nodeState(key), p = d.prog[key];
    const c = p ? p.dishes.length : 0, rc = p ? p.restaurants.size : 0;
    $$('.cn', root).forEach(g => g.classList.toggle('sel', g.dataset.cnode === key));
    const rel = new Set([key].concat(A.subKeys(n), A.superKeys(n)));
    $$('.ce', root).forEach(l => l.classList.toggle('hl', (l.dataset.from === key || l.dataset.to === key) && rel.has(l.dataset.from) && rel.has(l.dataset.to)));
    const st = { locked: '🔒 Locked', unlocked: '🔓 Open: start logging', progress: '🍴 In progress', complete: '⭐ Complete' }[s];
    const panel = $('#cstPanel', root);
    panel.innerHTML = `<div class="cp-head"><span class="cp-orb" style="background:${n.level === 1 ? A.F[n.ids[0]].color : 'conic-gradient(' + n.ids.map((id, i) => A.F[id].color + ' ' + (i * 360 / n.ids.length) + 'deg ' + ((i + 1) * 360 / n.ids.length) + 'deg').join(',') + ')'}"></span>
      <div><small>Level ${n.level} · ${A.LEVEL_SINGULAR[n.level]}</small><b>${A.esc(A.nodeName(n))}</b><small class="cp-st s-${s}">${st}</small></div></div>
      ${s !== 'locked' ? `<div class="meter"><i style="width:${s === 'complete' ? 100 : Math.min(100, 100 * c / A.CONFIG.DISHES_PER_NODE)}%"></i></div><small class="muted">${s === 'complete' ? 'Done! +' + A.CONFIG.XP.node[n.level] + ' XP earned' : Math.min(c, A.CONFIG.DISHES_PER_NODE) + '/' + A.CONFIG.DISHES_PER_NODE + ' dishes · ' + Math.min(rc, A.CONFIG.RESTAURANTS_PER_NODE) + '/' + A.CONFIG.RESTAURANTS_PER_NODE + ' restaurants · +' + A.CONFIG.XP.node[n.level] + ' XP'}</small>`
        : `<small class="muted">Unlock by completing any of: ${A.subKeys(n).map(k => A.esc(A.nodeShort(A.NODE[k]))).join(', ')}</small>`}
      <div class="row" style="margin-top:10px"><button class="btn small" data-node="${key}" style="flex:1">Where to find it</button>${s === 'unlocked' || s === 'progress' ? `<button class="btn small coral" data-logfor="${key}" style="flex:1">＋ Log one</button>` : ''}</div>`;
    A.bindCommon(panel);
    if (fromTap) {
      sfx(s === 'locked' ? 'tick' : 'pop');
      const t = tier(); const seen = t.daily.acts.seen || []; if (!seen.includes(key)) { seen.push(key); t.daily.acts.seen = seen.slice(-40); act('inspect', seen.length); }
    }
  }
  function bindConstellation(root) {
    const box = $('#constellation', root); if (!box) return;
    $$('.cn', box).forEach(g => {
      g.addEventListener('click', () => inspectNode(g.dataset.cnode, box, true));
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inspectNode(g.dataset.cnode, box, true); } });
    });
    const goal = selKey && A.NODE[selKey] ? selKey : A.nextGoal().key;
    inspectNode(goal, box, false);
  }

  // ---------- Passport ----------
  const RARITY = [
    { id: 'common', name: 'Common', c: '#909ead' }, { id: 'uncommon', name: 'Uncommon', c: '#4f7d4f' }, { id: 'rare', name: 'Rare', c: '#3f7aa6' },
    { id: 'epic', name: 'Epic', c: '#8a4f9e' }, { id: 'legendary', name: 'Legendary', c: '#c99a3e' }
  ];
  function rarityOf(d) { let r = Math.max(0, Math.min(4, (d.flavors || []).length - 1)); if (d.verified) r++; if ((d.textures || []).length >= 2) r++; return RARITY[Math.min(4, r)]; }
  function stampHTML(d) {
    const ra = rarityOf(d), f0 = (d.flavors || [])[0];
    return `<button class="stamp r-${ra.id}" data-dish="${A.esc(d.id)}" style="--rc:${ra.c}" aria-label="${A.esc(d.dish)} stamp, ${ra.name}">
      <span class="stamp-in"><span class="stamp-img">${d.photo && !/^https?:/.test(d.photo) || (d.photo && d.photo.startsWith('https')) ? `<img src="${d.photo}" alt="" loading="lazy">` : `<span class="stamp-ic">${f0 ? A.F[f0].icon : '🍽️'}</span>`}</span>
      <span class="stamp-band">${(d.flavors || []).map(f => `<i style="background:${A.F[f].color}"></i>`).join('')}</span>
      <b>${A.esc(d.dish)}</b><small>${A.esc(d.restaurantName || '')}</small>
      <span class="stamp-r">${ra.name}</span><span class="postmark">${new Date(d.ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></span></button>`;
  }
  let passAll = false;
  function passportHTML() {
    const list = (A.state.dishes || []).slice().sort((a, b) => b.ts - a.ts);
    const counts = RARITY.map(r => list.filter(d => rarityOf(d).id === r.id).length);
    const rs = A.allRestaurants().filter(r => !r.custom);
    const visited = new Set(list.map(d => d.restaurantId).concat((A.state.checkins || []).map(c => c.rid)));
    const shown = passAll ? list : list.slice(0, 6);
    return `<div class="section-title"><h2>Flavor Passport</h2><small>${list.length} stamp${list.length === 1 ? '' : 's'}</small></div>
      <div class="card passport" id="passport">
        <div class="rarity-row">${RARITY.map((r, i) => `<span class="rar" style="--rc:${r.c}"><b>${counts[i]}</b>${r.name}</span>`).join('')}</div>
        ${list.length ? `<div class="stamps">${shown.map(stampHTML).join('')}</div>
          ${list.length > 6 ? `<button class="btn ghost small block" id="passMore" style="margin-top:10px">${passAll ? 'Show fewer' : 'Show all ' + list.length + ' stamps'}</button>` : ''}`
          : `<div class="stamps">${[0, 1, 2].map(() => '<div class="stamp ghost"><span class="stamp-in"><span class="stamp-img"><span class="stamp-ic">?</span></span><b>Your next stamp</b><small>Log a dish</small></span></div>').join('')}</div>
          <p class="hint" style="text-align:center">Every dish you log becomes a collectible stamp. More flavors, a receipt and 2+ textures make it rarer.</p>`}
        <h3 style="margin:16px 0 8px">⚓ Harbour stamps <small class="muted">${rs.filter(r => visited.has(r.id)).length}/${rs.length} places</small></h3>
        <div class="hstamps">${rs.map(r => `<button class="hstamp ${visited.has(r.id) ? 'got' : ''} ${r.storyStart ? 'story' : ''}" data-rest="${A.esc(r.id)}" title="${A.esc(r.name)}"><span>${r.storyStart ? '🧜‍♀️' : A.cuisineIcon(r)}</span><small>${A.esc(r.name)}</small></button>`).join('')}</div>
        <button class="btn light block" data-go="journal" style="margin-top:12px">📔 Open my Flavor Journal</button>
      </div>`;
  }

  // ---------- Views ----------
  function rankCardHTML() {
    const L = A.derived.level, rk = rankFor(L.n), nx = nextRank(L.n), sk = streak();
    return `<div class="card rankcard"><div class="rk-crest">${rk.crest}</div><div class="rk-meta"><small>Rank</small><b>${rk.name}</b><small>Lv ${L.n} · ${A.esc(L.title)}${nx ? ' · ' + nx.name + ' at Lv ' + nx.min : ''}</small></div>
      <div class="rk-streak ${sk.today ? 'hot' : ''}"><span>🔥</span><b>${sk.n}</b><small>day${sk.n === 1 ? '' : 's'}</small></div></div>`;
  }
  function questsCardHTML() {
    const qs = dailyQuests(), all = qs.every(q => q.claimed);
    const now = new Date(), mid = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), left = Math.max(0, mid - now);
    return `<div class="card quests" id="dailyQuests"><div class="spread"><h3 style="margin:0">🎯 Daily quests</h3><small class="muted">New in ${Math.floor(left / 3600000)}h ${Math.floor(left / 60000) % 60}m</small></div>
      ${qs.map(q => `<div class="quest ${q.claimed ? 'claimed' : q.done ? 'ready' : ''}" data-q="${q.id}"><span class="q-ic">${q.icon}</span>
        <span class="q-main"><b>${A.esc(q.title)}</b><span class="meter"><i style="width:${Math.round(100 * Math.min(q.have, q.need) / q.need)}%"></i></span><small>${Math.min(q.have, q.need)}/${q.need} · +${q.xp} XP</small></span>
        ${q.claimed ? '<span class="q-done">✓</span>' : q.done ? `<button class="btn small coral q-claim" data-claim="${q.id}">Claim</button>` : q.go ? `<button class="btn small ghost" data-qgo="${q.go}">Go</button>` : `<button class="btn small ghost" data-go="log">Log</button>`}</div>`).join('')}
      <div class="chest ${all ? 'open' : ''}"><span>${all ? '🧰' : '🔒'}</span><small>${all ? 'Daily chest claimed · +' + ALL_BONUS + ' XP' : 'Finish all 3 for a bonus chest: +' + ALL_BONUS + ' XP'}</small></div></div>`;
  }
  function heroinesHTML() {
    const pick = tier().story.pick;
    const sh = A.allRestaurants().find(r => r.storyStart);
    return `<div class="section-title"><h2>Heroine quests</h2><small>Flavor Cast</small></div>
      <div class="heroines">${A.HEROINES.map(h => {
        const hs = heroineState(h), s = hs.cur;
        return `<div class="hcard f-${h.flavor} ${pick === h.flavor ? 'picked' : ''}" style="--fc:${A.F[h.flavor].color}">
          <img class="h-por" src="${h.img}" alt="${A.esc(h.full)}" loading="lazy">
          <div class="h-main"><div class="spread"><b>${A.esc(h.name)} <small style="${A.fcss(h.flavor)}" class="h-tag">${A.F[h.flavor].icon} ${A.F[h.flavor].name}</small></b><span class="hearts" aria-label="Bond ${hs.bond} of 3">${[0, 1, 2].map(i => i < hs.bond ? '♥' : '♡').join('')}</span></div>
          ${s ? `<small class="h-q">${pick === h.flavor && hs.bond === 0 ? '⭐ Your first pick · ' : ''}${A.esc(s.title)}</small><small class="muted">${A.esc(s.text)}</small>
            <div class="meter"><i style="width:${Math.round(100 * Math.min(s.have, s.need) / s.need)}%"></i></div>
            <div class="row" style="gap:6px;margin-top:6px">${s.done ? `<button class="btn small coral" data-hclaim="${h.flavor}">Claim +${s.xp} XP</button>` : `<button class="btn small ghost" data-logfor="${h.flavor}">Log ${A.F[h.flavor].name}</button>${sh && s.n === 1 ? `<button class="btn small light" data-rest="${A.esc(sh.id)}">Her order</button>` : ''}`}</div>`
            : '<small class="h-q">♥ Full bond! She saves you a seat.</small>'}
          </div></div>`;
      }).join('')}</div>`;
  }
  function renderQuest(v) {
    const t = tier(), mini = t.mini;
    const plays = [1, 2, 3].filter(k => t.ledger['m:' + todayStr() + ':' + k] != null).length;
    const beat = t.story.done ? BEATS.length : t.story.beat || 0;
    v.innerHTML = `<h1>Quests</h1>
      ${rankCardHTML()}
      ${questsCardHTML()}
      <div class="card story ch1">
        <div class="ribbon-title"><span>Chapter 1 · Syren Harbour</span></div>
        <div class="ch1-hero"><img class="lineup" src="assets/avatars/lineup-1200.webp" alt="The Flavor Cast" loading="lazy"><span class="ch1-badge">${t.story.done ? '✓ Complete' : beat ? 'Scene ' + (beat + 1) + '/' + BEATS.length : 'New'}</span></div>
        <p>Five strangers walk into Syren Harbour, 71 Water St, Woods Hole. Each one is a flavor. Meet them, hear their orders, and pick who you’re having first.</p>
        <div class="meter"><i style="width:${Math.round(100 * beat / BEATS.length)}%"></i></div>
        <button class="btn coral block" id="playStory" style="margin-top:10px">${t.story.done ? '↺ Replay the story' : beat ? '▶ Continue the story' : '▶ Play the story'}${t.ledger['story:ch1'] == null ? ' · +100 XP' : ''}</button>
      </div>
      ${audioCardHTML()}
      <div class="card rushcard" id="rushCard"><div class="rush-art" aria-hidden="true">${A.TEXTURES.slice(0, 5).map(x => `<span>${x.icon}</span>`).join('')}</div>
        <div><small class="ac-kick">⚡ Bonus mini-game</small><h3 style="margin:2px 0">Texture Rush</h3><small class="muted">30 seconds · combos up to x5 · best ${mini.best || 0}</small><br><small class="muted">XP rounds today: ${plays}/3</small></div>
        <button class="btn coral" id="playRush">Play</button></div>
      ${heroinesHTML()}`;
    A.bindCommon(v);
    bindQuestButtons(v);
    $('#playStory', v).onclick = () => openStory();
    $('#playRush', v).onclick = () => openRush();
    bindPlayer(v);
  }
  function bindQuestButtons(v) {
    $$('[data-claim]', v).forEach(b => b.onclick = () => { const q = dailyQuests().find(x => x.id === b.dataset.claim); if (q) claimQuest(q, b); });
    $$('[data-qgo]', v).forEach(b => b.onclick = () => { const g = b.dataset.qgo; if (g === 'rush') openRush(); else if (g === 'story') openStory(); else A.go(g); });
    $$('[data-hclaim]', v).forEach(b => b.onclick = () => { const h = heroOf(b.dataset.hclaim); const hs = heroineState(h); if (hs.cur) claimHeroine(h, hs.cur, b); });
  }
  function homeStripHTML() {
    const qs = dailyQuests(), sk = streak(), L = A.derived.level, rk = rankFor(L.n);
    const ready = qs.filter(q => q.done && !q.claimed).length, done = qs.filter(q => q.claimed).length;
    return `<button class="card todaystrip" data-go="quest">
      <span class="ts-crest">${rk.crest}</span>
      <span class="ts-main"><b>${rk.name} · ${done}/3 quests today</b><span class="ts-dots">${qs.map(q => `<i class="${q.claimed ? 'c' : q.done ? 'r' : ''}" title="${A.esc(q.title)}">${q.icon}</i>`).join('')}</span>
      <small>${ready ? '🎁 ' + ready + ' ready to claim!' : sk.today ? 'Streak safe for today. Nice.' : sk.n ? 'Play today to keep your ' + sk.n + '-day streak' : 'Start a streak today'}</small></span>
      <span class="ts-streak ${sk.today ? 'hot' : ''}">🔥<b>${sk.n}</b></span></button>`;
  }
  function afterRender(tab, v) {
    if (!A.state.profile) return;
    if (tab === 'home') {
      const hero = $('.hero', v); if (hero) hero.insertAdjacentHTML('afterend', homeStripHTML());
      const st = $('.card.story', v);
      if (st) { st.insertAdjacentHTML('beforeend', '<div class="row" style="margin-top:8px"><button class="btn light small" id="homeStory" style="flex:1">▶ Play Chapter 1</button><button class="btn light small" id="homeRush" style="flex:1">⚡ Texture Rush</button></div>'); $('#homeStory', st).onclick = () => openStory(); $('#homeRush', st).onclick = () => openRush(); }
      A.bindCommon($('.todaystrip', v).parentNode === v ? v : v);
    } else if (tab === 'tree') {
      const tree = $('.tree', v);
      if (tree) { tree.insertAdjacentHTML('beforebegin', constellationHTML() + '<div class="section-title"><h2>All nodes</h2><small>tap any</small></div>'); bindConstellation(v); }
    } else if (tab === 'rewards') {
      const hero = $('.hero', v);
      if (hero) {
        const L = A.derived.level, rk = rankFor(L.n);
        const h2 = $('h2', hero); if (h2) h2.insertAdjacentHTML('beforebegin', `<span class="rank-chip">${rk.crest} ${rk.name}</span>`);
        hero.insertAdjacentHTML('afterend', passportHTML());
        const more = $('#passMore', v); if (more) more.onclick = () => { passAll = !passAll; A.render(); };
        A.bindCommon($('#passport', v));
      }
    }
    checkRankUp();
  }
  function checkRankUp() {
    const t = tier(), n = A.derived.level.n;
    if (!t.lastLevel) { t.lastLevel = n; A.save(true); return; }
    if (n > t.lastLevel) {
      const before = t.lastLevel; t.lastLevel = n; A.save(true);
      const rk = rankFor(n), promoted = rankFor(before).name !== rk.name;
      celebrate({ icon: promoted ? rk.crest : '⬆️', kicker: promoted ? 'Rank up!' : 'Level up!', title: promoted ? rk.name : 'Level ' + n + ' · ' + A.derived.level.title, text: promoted ? 'You are now Level ' + n + ', ' + A.esc(A.derived.level.title) + '. The harbour crew salutes you.' : 'New title unlocked. Keep tasting!', tone: 'gold' });
    }
  }
  function chrome() {
    const bar = $('#topbar'); if (!bar) return;
    if (!$('#sfxBtn')) {
      bar.insertAdjacentHTML('beforeend', '<button class="streak-pill" id="streakPill" aria-label="Daily streak"></button><button class="sfx-btn" id="sfxBtn"></button>');
      $('#sfxBtn').onclick = () => setMuted(!SFX.muted);
      $('#streakPill').onclick = () => A.go('quest');
      setMuted(SFX.muted, true);
    }
    if (!A.state.profile) return;
    const sk = streak();
    const sp = $('#streakPill'); sp.innerHTML = '🔥<b>' + sk.n + '</b>'; sp.classList.toggle('hot', sk.today); sp.setAttribute('aria-label', sk.n + '-day streak. Open quests');
  }
  function onDish(dish, before, after, info) {
    markDay(); A.save(true);
    sfx('stamp');
    if (info.newNodes.length || info.newBonus.length) setTimeout(() => sfx('fanfare'), 350);
    info.newNodes.forEach(k => {
      const n = A.NODE[k];
      celebrate({ icon: n.level === 5 ? '👑' : '⭐', kicker: A.LEVEL_SINGULAR[n.level] + ' complete', title: A.nodeName(n), text: 'A new path lights up in your Flavor Constellation.', xp: A.CONFIG.XP.node[n.level], tone: n.level >= 4 ? 'gold' : '' });
    });
    if (info.newlyUnlocked.length && !info.newNodes.length) setTimeout(() => A.toast('✨', 'New path open in your constellation: <b>' + info.newlyUnlocked.map(x => A.esc(A.nodeShort(x))).join(', ') + '</b>'), 900);
    setTimeout(questNudge, 1400);
    const ready = A.HEROINES.filter(h => { const s = heroineState(h).cur; return s && s.done; });
    if (ready.length) setTimeout(() => A.toast('💌', ready.map(h => A.esc(h.name)).join(', ') + ' noticed. Claim your heroine reward in <b>Quests</b>.'), 2200);
  }
  function onActivity(kind) { markDay(); A.save(true); if (kind === 'checkin') { sfx('stamp'); questNudge(); } }

  // Gentle tap sound on nav + buttons (only after the first user gesture)
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.bottomnav button'); if (b) sfx('tap'); }, true);

  window.FQTier = {
    init(api) { A = api; },
    bonusXp, merge, renderQuest, afterRender, chrome, onDish, onActivity,
    openStory, openRush, sfx, burst, celebrate, streak, dailyQuests, rarityOf,
    get muted() { return SFX.muted; }, setMuted, positions, audioOn: AUDIO_ON
  };
})();
