/* Flavor Quest live layer (Supabase, read-mostly).
   - Active challenge + seasonal event banner on the main board
   - Verified chef badge on dishes, chef profile section with "Book on chefbookings.org"
   - Local vendor profiles (next market appearance) with one Inquire form -> rpc submit_vendor_lead
   Uses only the browser-safe publishable key. Everything degrades silently if Supabase is unreachable.
   Chef profiles are display-only: booking happens on chefbookings.org, never inside Flavor Quest. */
(function () {
  'use strict';
  const SB_URL = 'https://jyiswqofjzbnyxflfygz.supabase.co';
  const SB_KEY = 'sb_publishable_eS0xFsFn07onoMfkAmGUJQ_mq9oSI8Z';
  const TASTES = ['sweet', 'sour', 'salty', 'bitter', 'umami'];
  const ORDER_TYPES = ['catering', 'market order', 'delivery', 'other'];
  const HDRS = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json' };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => (typeof u === 'string' && /^https:\/\//i.test(u)) ? u : '';
  const norm = s => String(s || '').trim().toLowerCase();
  const nyToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const fmtDate = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); } catch (e) { return d; } };

  async function get(path) {
    const r = await fetch(SB_URL + '/rest/v1/' + path, { headers: HDRS });
    if (!r.ok) throw new Error('GET ' + path + ' ' + r.status);
    return r.json();
  }
  async function rpc(fn, body) {
    const r = await fetch(SB_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers: HDRS, body: JSON.stringify(body || {}) });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw new Error((data && (data.message || data.hint)) || ('RPC ' + fn + ' ' + r.status));
    return data;
  }

  const live = { event: null, challenges: [], chefs: [], chefById: {}, dishChef: {}, vendors: [], vendorByChef: {}, ready: false };

  async function load() {
    const settle = p => p.catch(() => null);
    const [ev, ch, chefs, dishes, vendors] = await Promise.all([
      settle(rpc('get_active_event')),
      settle(rpc('get_active_challenges')),
      settle(get('chefs?select=id,name,bio,restaurant_id,verified,badge_icon,curated_dishes,social_links,chefbookings_url&order=name')),
      settle(get('dish_flavor_profiles?select=id,dish_name,restaurant_id,chef_id&chef_id=not.is.null')),
      // contact_* columns are intentionally not readable by the public
      settle(get('vendors?select=id,business_name,business_type,website_url,next_appearance,service_area,specialties,is_claimed,chef_id&order=business_name'))
    ]);
    live.event = Array.isArray(ev) && ev.length ? ev[0] : null;
    live.challenges = Array.isArray(ch) ? ch : [];
    live.chefs = Array.isArray(chefs) ? chefs : [];
    live.chefs.forEach(c => { live.chefById[c.id] = c; });
    (Array.isArray(dishes) ? dishes : []).forEach(d => { live.dishChef[(d.restaurant_id || '') + '|' + norm(d.dish_name)] = d.chef_id; });
    live.vendors = Array.isArray(vendors) ? vendors : [];
    live.vendors.forEach(v => { if (v.chef_id) live.vendorByChef[v.chef_id] = v; });
    live.ready = true;
    decorate();
  }

  // ----- local challenge progress (the site keeps dish logs on this device) -----
  // Mirrors public.check_challenge_progress: distinct (restaurant, dish) logged in the window whose
  // dominant taste (first of the five tastes in the dish's flavor tags) equals the target.
  function localProgress(c) {
    let st = null;
    try { st = JSON.parse(localStorage.getItem('flavorQuest.v1') || 'null'); } catch (e) { /* ignore */ }
    const dishes = (st && st.dishes) || [];
    const seen = new Set();
    dishes.forEach(d => {
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(d.ts || 0));
      if (day < c.start_date || day > c.end_date) return;
      const dom = (d.flavors || []).map(norm).find(f => TASTES.includes(f));
      if (dom === c.flavor_target) seen.add((d.restaurantId || '') + '|' + norm(d.dish || d.name));
    });
    return seen.size;
  }
  function rewardText(c) {
    if (c.reward_type === 'point_multiplier') {
      const m = /^([\d.]+)x:(\d+)h$/i.exec(c.reward_value || '');
      return m ? `${m[1]}× points for ${m[2]} hours` : (c.reward_value || 'Point multiplier');
    }
    if (c.reward_type === 'badge') return 'Badge: ' + (c.reward_value || '');
    if (c.reward_type === 'icon_unlock') return 'Icon unlock: ' + (c.reward_value || '');
    return c.reward_value || '';
  }

  function bannerHTML() {
    let h = '';
    live.challenges.forEach(c => {
      const n = Math.min(localProgress(c), c.target_count);
      const done = n >= c.target_count;
      h += `<div class="card fq-challenge" data-challenge="${esc(c.id)}">
        <div class="spread"><b>🎯 ${esc(c.name)}</b><span class="pill gold">Ends ${esc(fmtDate(c.end_date))}</span></div>
        <p style="margin:6px 0">${esc(c.description || '')}</p>
        <div class="meter"><i style="width:${Math.round(100 * n / c.target_count)}%"></i></div>
        <small>${done ? '✅ Challenge complete!' : `${n}/${c.target_count} ${esc(c.flavor_target)} dishes`} · Reward: ${esc(rewardText(c))}</small></div>`;
    });
    if (live.event) {
      const w = live.event.flavor_weights || {};
      const tastes = Object.keys(w).filter(k => Number(w[k]) !== 1).map(k => `${esc(k)} ×${esc(w[k])}`).join(', ');
      h += `<div class="card flat fq-event"><b>🍂 ${esc(live.event.name)}</b> <small>${esc(fmtDate(live.event.start_date))} – ${esc(fmtDate(live.event.end_date))}</small>
        <p style="margin:4px 0 0">${esc(live.event.bonus_description || '')}${tastes ? ` <small>(${tastes})</small>` : ''}</p></div>`;
    }
    if (live.vendors.length) {
      h += `<div class="card flat fq-vendors"><h3 style="margin:0 0 6px">🧺 Local food vendors</h3>${live.vendors.map(vendorCardHTML).join('')}</div>`;
    }
    return h;
  }

  function vendorCardHTML(v) {
    const chef = v.chef_id && live.chefById[v.chef_id];
    const book = chef && safeUrl(chef.chefbookings_url);
    return `<div class="fq-vendor">
      <div><b>${esc(v.business_name)}</b> <span class="pill">${esc(String(v.business_type).replace('_', ' '))}</span>${v.is_claimed ? ' <span class="pill green">Claimed</span>' : ''}</div>
      ${(v.specialties || []).length ? `<small>${v.specialties.map(esc).join(' · ')}</small><br>` : ''}
      ${(v.service_area || []).length ? `<small>📍 ${v.service_area.map(esc).join(', ')}</small><br>` : ''}
      ${v.next_appearance ? `<small>🗓️ Next: ${esc(v.next_appearance)}</small><br>` : ''}
      <div class="row wrap" style="gap:8px;margin-top:6px">
        <button class="btn small" data-fq-inquire-vendor="${esc(v.id)}">Inquire</button>
        ${safeUrl(v.website_url) ? `<a class="btn small ghost" href="${esc(safeUrl(v.website_url))}" target="_blank" rel="noopener">Website</a>` : ''}
        ${book ? `<a class="btn small ghost" href="${esc(book)}" target="_blank" rel="noopener">Book on chefbookings.org</a>` : ''}
      </div></div>`;
  }

  function chefBadgeHTML(c) {
    return `<button class="fq-chef-badge${c.verified ? ' verified' : ''}" data-fq-chef="${esc(c.id)}" title="${c.verified ? 'Verified chef' : 'Chef'}: ${esc(c.name)}">${esc(c.badge_icon || '👨‍🍳')} ${esc(c.name)}${c.verified ? ' ✔' : ''}</button>`;
  }

  function chefsSectionHTML(rid) {
    const list = live.chefs.filter(c => c.restaurant_id === rid);
    if (!list.length) return '';
    return `<div class="card flat fq-chefs"><h3 style="margin:0 0 6px">Chefs</h3>${list.map(c => `<div class="fq-chef-row">${chefBadgeHTML(c)}
      ${c.bio ? `<small>${esc(c.bio.length > 140 ? c.bio.slice(0, 140) + '…' : c.bio)}</small>` : ''}</div>`).join('')}</div>`;
  }

  // ----- sheets (reuse the app's bottom sheet) -----
  function openSheet(html, onMount) {
    const body = document.getElementById('sheetBody'); if (!body) return;
    body.innerHTML = html;
    document.getElementById('sheet').hidden = false; document.getElementById('sheetBackdrop').hidden = false;
    document.getElementById('sheet').scrollTop = 0; document.body.style.overflow = 'hidden';
    if (onMount) onMount(body);
  }

  function openChef(id) {
    const c = live.chefById[id]; if (!c) return;
    const book = safeUrl(c.chefbookings_url);
    const links = c.social_links && typeof c.social_links === 'object' ? Object.keys(c.social_links).map(k => [k, safeUrl(c.social_links[k])]).filter(x => x[1]) : [];
    const curated = Array.isArray(c.curated_dishes) ? c.curated_dishes : [];
    const vendor = live.vendorByChef[c.id];
    openSheet(`<div class="row wrap" style="gap:6px;margin-bottom:6px">${c.verified ? '<span class="pill green">✔ Verified chef</span>' : '<span class="pill gray">Chef</span>'}</div>
      <h2>${esc(c.badge_icon || '👨‍🍳')} ${esc(c.name)}</h2>
      ${c.bio ? `<p>${esc(c.bio)}</p>` : ''}
      ${vendor && vendor.next_appearance ? `<p class="muted">🗓️ Next: ${esc(vendor.next_appearance)}</p>` : ''}
      ${links.length ? `<p class="row wrap" style="gap:12px">${links.map(([k, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(k)}</a>`).join('')}</p>` : ''}
      ${curated.length ? `<h3>Curated dishes</h3><p class="muted">${curated.map(esc).join(', ')}</p>` : ''}
      <div class="row wrap" style="gap:8px;margin-top:12px">
        ${book ? `<a class="btn coral" href="${esc(book)}" target="_blank" rel="noopener">Book on chefbookings.org</a>` : ''}
        <button class="btn ghost" data-fq-inquire-chef="${esc(c.id)}">Inquire</button>
      </div>
      <p class="hint">Bookings happen on chefbookings.org. Inquiries go to the Flavor Quest team, who follow up with you.</p>`, bind);
  }

  // One inquiry form for vendors and chefs -> submit_vendor_lead
  function openInquiry(target) {
    openSheet(`<h2>Inquire: ${esc(target.label)}</h2>
      <form class="fq-lead" novalidate>
        <label>Your name<input name="name" required maxlength="120" autocomplete="name"></label>
        <label>Email<input name="email" type="email" required maxlength="254" autocomplete="email"></label>
        <label>Phone (optional)<input name="phone" type="tel" maxlength="40" autocomplete="tel"></label>
        <label>Type<select name="type">${ORDER_TYPES.map(t => `<option value="${t}"${t === target.defaultType ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Preferred date (optional)<input name="date" type="date" min="${nyToday()}"></label>
        <label>Quantity or headcount (optional)<input name="qty" maxlength="60"></label>
        <label>Message (optional)<textarea name="msg" maxlength="2000" rows="3"></textarea></label>
        <p class="fq-lead-err" role="alert" hidden></p>
        <button class="btn coral block" type="submit">Send inquiry</button>
        <p class="hint">Your details go only to the Flavor Quest team${target.claimed ? ' and this vendor' : ''}. Nothing is posted publicly.</p>
      </form>`, body => {
      const f = body.querySelector('form.fq-lead');
      f.onsubmit = async e => {
        e.preventDefault();
        const err = f.querySelector('.fq-lead-err'); err.hidden = true;
        const fd = new FormData(f);
        const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
        try {
          await rpc('submit_vendor_lead', {
            p_inquirer_name: fd.get('name'), p_inquirer_email: fd.get('email'), p_order_type: fd.get('type'),
            p_vendor_id: target.vendorId || null, p_vendor_name: target.vendorId ? null : target.vendorName,
            p_inquirer_phone: fd.get('phone') || null, p_preferred_date: fd.get('date') || null,
            p_quantity_or_headcount: fd.get('qty') || null, p_message: fd.get('msg') || null,
            p_source: 'flavorquest_profile'
          });
          body.innerHTML = `<h2>Thanks! ✅</h2><p>Your inquiry about <b>${esc(target.label)}</b> was received. The Flavor Quest team will follow up by email.</p>`;
        } catch (ex) {
          err.textContent = ex.message || 'Could not send. Please try again.'; err.hidden = false; btn.disabled = false;
        }
      };
    });
  }
  function inquireVendor(id) {
    const v = live.vendors.find(x => x.id === id); if (!v) return;
    openInquiry({ label: v.business_name, vendorId: v.id, claimed: v.is_claimed, defaultType: v.business_type === 'market_stall' || v.business_type === 'food_vendor' ? 'market order' : 'catering' });
  }
  function inquireChef(id) {
    const c = live.chefById[id]; if (!c) return;
    const v = live.vendorByChef[c.id];
    // Chef mapped to a vendor -> vendor_id (routes to the vendor if claimed); otherwise store the chef's name for the admin queue.
    openInquiry(v ? { label: c.name, vendorId: v.id, claimed: v.is_claimed, defaultType: 'catering' }
                  : { label: c.name, vendorName: c.name, claimed: false, defaultType: 'catering' });
  }

  function bind(root) {
    root.querySelectorAll('[data-fq-chef]').forEach(b => b.onclick = e => { e.stopPropagation(); openChef(b.dataset.fqChef); });
    root.querySelectorAll('[data-fq-inquire-vendor]').forEach(b => b.onclick = () => inquireVendor(b.dataset.fqInquireVendor));
    root.querySelectorAll('[data-fq-inquire-chef]').forEach(b => b.onclick = () => inquireChef(b.dataset.fqInquireChef));
  }

  function decorate() {
    if (!live.ready) return;
    const banner = document.getElementById('fqBoardBanner');
    if (banner && !banner.dataset.fqDone) { banner.dataset.fqDone = '1'; banner.innerHTML = bannerHTML(); bind(banner); }
    document.querySelectorAll('.fq-chef-slot:not([data-fq-done])').forEach(s => {
      s.dataset.fqDone = '1';
      const cid = live.dishChef[(s.dataset.chefRid || '') + '|' + norm(s.dataset.chefDish)];
      const c = cid && live.chefById[cid];
      if (c && c.verified) { s.innerHTML = ' ' + chefBadgeHTML(c); bind(s); }
    });
    document.querySelectorAll('.fq-chefs-slot:not([data-fq-done])').forEach(s => {
      s.dataset.fqDone = '1'; s.innerHTML = chefsSectionHTML(s.dataset.rid); bind(s);
    });
  }

  new MutationObserver(() => decorate()).observe(document.getElementById('app') ? document.body : document.documentElement, { childList: true, subtree: true });
  window.FQLive = { reload: load, state: live };
  load().catch(() => { /* offline: the game still works from localStorage */ });
})();
