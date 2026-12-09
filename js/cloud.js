/* Flavor Quest cloud layer: Supabase auth (Google / Facebook), progress sync, Storage uploads, submissions.
   Public client config only (publishable key). Row Level Security protects every table. */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm';

const SUPABASE_URL = 'https://jyiswqofjzbnyxflfygz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_eS0xFsFn07onoMfkAmGUJQ_mq9oSI8Z';
const SITE_URL = 'https://platinum00001.github.io/flavor-quest/';
const PROVIDER_NAMES = { google: 'Google', facebook: 'Facebook' };

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'flavorQuest.auth' }
});

const listeners = new Set();
let user = null;
let providers = null;

function redirectUrl() {
  // Live site in production; the current page when testing locally.
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return location.origin + location.pathname;
  return SITE_URL;
}
async function loadProviders() {
  if (providers) return providers;
  try {
    const r = await fetch(SUPABASE_URL + '/auth/v1/settings', { headers: { apikey: SUPABASE_KEY } });
    const j = await r.json();
    providers = j.external || {};
  } catch (e) { providers = null; }
  return providers || {};
}
function dataUrlToBlob(dataUrl) {
  const [head, b64] = dataUrl.split(',');
  const mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
  const bin = atob(b64); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}
const extFor = t => t === 'image/png' ? 'png' : t === 'image/webp' ? 'webp' : 'jpg';

function friendlyAuthError(e, verifying) {
  const msg = String((e && e.message) || e || ''), code = (e && (e.code || '')) + '', status = e && e.status;
  if (status === 429 || /rate.?limit|too many|security purposes|after \d+ seconds/i.test(msg + code)) return verifying ? 'Too many tries. Wait a minute and try again.' : 'We are sending a lot of sign-in emails right now. Wait a few minutes and try again, or play as a guest for now.';
  if (/not authorized|not_authorized/i.test(msg + code)) return 'Email sign-in is not open to everyone yet. Play as a guest for now. Your progress will come with you once it opens.';
  if (/invalid.*email|validate email|email_address_invalid/i.test(msg + code)) return 'That email address does not look right. Check it and try again.';
  if (/expired|invalid|otp/i.test(msg + code)) return 'That code did not work or has expired. Ask for a new one.';
  if (/signups? not allowed|signup_disabled/i.test(msg + code)) return 'New sign-ups are paused right now. Play as a guest for now.';
  if (/fetch|network|failed to/i.test(msg)) return 'Could not reach the sign-in service. Check your connection and try again.';
  return msg || 'Something went wrong. Try again.';
}

const FQCloud = {
  ok: true,
  client: sb,
  get user() { return user; },
  providerName: p => PROVIDER_NAMES[p] || p,
  onChange(cb) { listeners.add(cb); return () => listeners.delete(cb); },
  async providerEnabled(p) { const ps = await loadProviders(); return !!ps[p]; },
  /** Starts OAuth. Resolves {ok:false, reason} instead of navigating when the provider is not switched on yet. */
  async signIn(provider) {
    const ps = await loadProviders();
    if (ps && ps[provider] === false) return { ok: false, reason: 'provider_disabled' };
    const { data, error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: redirectUrl(), skipBrowserRedirect: true } });
    if (error) return { ok: false, reason: error.message };
    location.assign(data.url);
    return { ok: true };
  },
  /** Passwordless email sign-in: sends a magic link (and a 6-digit code if the email template includes {{ .Token }}). */
  async emailStart(email) {
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectUrl(), shouldCreateUser: true } });
    return error ? { ok: false, reason: friendlyAuthError(error) } : { ok: true };
  },
  /** Completes sign-in from the code typed from the email (works even when the link opens in another browser). */
  async emailVerify(email, token) {
    const { data, error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
    return error || !data.session ? { ok: false, reason: friendlyAuthError(error || { message: 'no session' }, true) } : { ok: true };
  },
  async signOut() { await sb.auth.signOut(); },
  meta() {
    const m = (user && user.user_metadata) || {};
    return { name: m.full_name || m.name || '', avatar: m.avatar_url || m.picture || '', email: user ? user.email : '', provider: user && user.app_metadata ? user.app_metadata.provider : '' };
  },
  async pullSave() {
    if (!user) return null;
    const { data, error } = await sb.from('progress').select('save, updated_at').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    return data;
  },
  async pushSave(save) {
    if (!user) return;
    const { error } = await sb.from('progress').upsert({ user_id: user.id, save, updated_at: new Date().toISOString() });
    if (error) throw error;
  },
  async upsertProfile(p) {
    if (!user) return;
    const { error } = await sb.from('profiles').upsert(Object.assign({ id: user.id, updated_at: new Date().toISOString() }, p));
    if (error) throw error;
  },
  /** Uploads a data: URL to <bucket>/<user id>/<name>.<ext>. Returns the storage path. */
  async upload(bucket, name, dataUrl) {
    if (!user || !dataUrl || !dataUrl.startsWith('data:')) return null;
    const blob = dataUrlToBlob(dataUrl);
    const path = `${user.id}/${name}.${extFor(blob.type)}`;
    const { error } = await sb.storage.from(bucket).upload(path, blob, { upsert: true, contentType: blob.type, cacheControl: '3600' });
    if (error) throw error;
    return path;
  },
  async signedUrls(bucket, paths, seconds) {
    if (!user || !paths.length) return {};
    const { data, error } = await sb.storage.from(bucket).createSignedUrls(paths, seconds || 60 * 60 * 24 * 7);
    if (error) throw error;
    const out = {}; (data || []).forEach(x => { if (x.signedUrl) out[x.path] = x.signedUrl; });
    return out;
  },
  async upsertDish(d) {
    if (!user) return;
    const row = { user_id: user.id, client_id: d.id, restaurant_id: d.restaurantId || null, restaurant_name: d.restaurantName || null, town: d.town || null,
      dish: d.dish, flavors: d.flavors || [], textures: d.textures || [], photo_url: d.photoPath || null, receipt_url: d.receiptPath || null,
      verified: !!d.verified, eaten_at: d.ts ? new Date(d.ts).toISOString() : null };
    const { error } = await sb.from('dish_logs').upsert(row, { onConflict: 'user_id,client_id' });
    if (error) throw error;
  },
  async deleteDish(clientId) {
    if (!user) return;
    const { error } = await sb.from('dish_logs').delete().eq('user_id', user.id).eq('client_id', clientId);
    if (error) throw error;
  },
  async submit(c, playerName) {
    if (!user) return null;
    const { data, error } = await sb.from('submissions').insert({ user_id: user.id, player_name: playerName || null, restaurant: c.restaurant, dish: c.dish, is_new_spot: !!c.isNewSpot }).select('id').single();
    if (error) throw error;
    return data.id;
  }
};

// Surface OAuth errors that come back in the URL (?error=...&error_description=...)
const qs = new URLSearchParams(location.search);
const hs = new URLSearchParams(location.hash.replace(/^#\/?[^?&=]*[?&]?/, ''));
let urlErr = qs.get('error_description') || hs.get('error_description');
if (urlErr) {
  FQCloud.urlError = urlErr.replace(/\+/g, ' ');
  ['error', 'error_code', 'error_description'].forEach(k => qs.delete(k));
  history.replaceState(null, '', location.pathname + (qs.toString() ? '?' + qs : '') + (location.hash && !/error/.test(location.hash) ? location.hash : ''));
}

sb.auth.onAuthStateChange((event, session) => {
  const prev = user ? user.id : null;
  user = session ? session.user : null;
  if ((user ? user.id : null) !== prev || event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
    setTimeout(() => listeners.forEach(cb => { try { cb(user, event); } catch (e) { console.error(e); } }), 0);
  }
});

try {
  const init = await sb.auth.initialize(); // finishes the magic-link exchange when the page was opened from an email link
  if (init && init.error && !urlErr) FQCloud.urlError = 'The sign-in link expired or was opened in a different browser than the one you asked from. Request a new link and open it in the same browser.';
  const { data } = await sb.auth.getSession();
  user = data.session ? data.session.user : null;
  if (!user && qs.has('code')) { qs.delete('code'); history.replaceState(null, '', location.pathname + (qs.toString() ? '?' + qs : '') + location.hash); }
} catch (e) { user = null; }
window.FQCloud = FQCloud;
FQCloud.ready = true;
window.dispatchEvent(new CustomEvent('fq-cloud-ready'));
loadProviders();
