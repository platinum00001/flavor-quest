/* Flavor Quest – Supabase connection (browser-safe publishable key only; never put a service_role key here). */
window.FQ_SUPABASE = {
  url: 'https://jyiswqofjzbnyxflfygz.supabase.co',
  key: 'sb_publishable_eS0xFsFn07onoMfkAmGUJQ_mq9oSI8Z'
};
window.fqSupabase = function () {
  if (!window.__fqSb) window.__fqSb = window.supabase.createClient(window.FQ_SUPABASE.url, window.FQ_SUPABASE.key);
  return window.__fqSb;
};
