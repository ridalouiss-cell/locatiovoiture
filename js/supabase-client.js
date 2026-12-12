/* js/supabase-client.js
   Creates the browser Supabase client from the CDN UMD build (@supabase/
   supabase-js exposes `window.supabase`) using js/supabase-config.js.

   Result: window.sbClient - a configured client, or null when the config
   still holds placeholders (in which case the data layer uses its localStorage
   fallback driver). */
(function () {
  'use strict';
  var cfg = window.SUPABASE_CONFIG || {};
  // Treat any obvious placeholder as "not configured" so the site stays on the
  // local demo fallback instead of firing requests with an invalid key.
  function isPlaceholder(v) {
    v = String(v || '').toLowerCase();
    return !v || v.indexOf('your-') !== -1 || v.indexOf('your_') !== -1 ||
           v.indexOf('-here') !== -1 || v.indexOf('project-ref') !== -1;
  }
  var configured = !isPlaceholder(cfg.url) && !isPlaceholder(cfg.anonKey);

  if (!configured) {
    window.sbClient = null;
    console.info(
      '[AYM] Supabase not configured, using local demo data. ' +
        'Fill in js/supabase-config.js to go live.'
    );
    return;
  }

  if (!window.supabase || !window.supabase.createClient) {
    window.sbClient = null;
    console.warn('[AYM] supabase-js CDN script did not load; using local demo data.');
    return;
  }

  // Safari on iPhone freezes a page in the background, so the login token can
  // expire before supabase-js gets to renew it. The first requests after the
  // page wakes up then fail with 401 and the dashboard shows "no access".
  // On a 401 from the data or storage API, renew the session once and replay
  // the request with the new token. If renewal fails, the original 401 is
  // returned and the dashboard's sign-out handling takes over.
  var client = null, renewing = null;
  function renewSession() {
    if (!renewing) {
      renewing = client.auth.refreshSession().then(
        function (r) { renewing = null; return r && r.data && r.data.session; },
        function () { renewing = null; return null; }
      );
    }
    return renewing;
  }
  function fetchWithRenewal(input, init) {
    return fetch(input, init).then(function (res) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (res.status !== 401 || !client || !/\/(rest|storage)\/v1\//.test(url)) return res;
      return renewSession().then(function (session) {
        if (!session) return res;
        var headers = new Headers((init && init.headers) || undefined);
        headers.set('Authorization', 'Bearer ' + session.access_token);
        return fetch(input, Object.assign({}, init, { headers: headers }));
      });
    });
  }

  client = window.supabase.createClient(cfg.url, cfg.anonKey, {
    global: { fetch: fetchWithRenewal },
  });
  window.sbClient = client;
})();
