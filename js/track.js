/*
 * True Elo · rastreamento do site (trueelo.com.br)
 *
 * - Aviso de cookies (LGPD): nada de Pixel, GA4 ou Google Ads carrega antes de "Aceitar".
 * - IDs vêm da tabela "settings" do Supabase (editáveis em trueelo.com.br/admin → Integrações).
 * - Meta: Pixel no navegador + API de Conversões no servidor (função site-track), com o mesmo
 *   event_id para não contar duas vezes, e correspondência avançada (e-mail, telefone, nome).
 * - Google: GA4 + Google Ads com conversões otimizadas (dados do lead enviados criptografados pelo Google).
 * - Guarda a origem da visita (utm_*, gclid, fbclid) por 90 dias e envia junto com o lead.
 *
 * Uso nas páginas:  TE.track('Lead', { content_name: 'Diagnóstico' }, { email, phone, name })
 */
(function () {
  var SUPABASE_URL = 'https://luoxfwuhcqlhwsxoxykf.supabase.co';
  var ANON = 'sb_publishable_DW2tm6cIGHdW9cVdSpTQvQ_rW-UvZJ3';
  var CONSENT_KEY = 'te_consent';
  var VISITOR_KEY = 'te_vid';
  var ORIGEM_KEY = 'te_origem';

  // Nome do evento na Meta → nome no GA4 e se é conversão do Google Ads
  var MAPA = {
    PageView: { ga: null },
    ViewContent: { ga: 'view_item' },
    Contact: { ga: 'contact' },
    CompleteRegistration: { ga: 'sign_up' },
    // servidor: o GA4 recebe pelo servidor (Measurement Protocol), à prova de bloqueador de anúncios
    Lead: { ga: 'generate_lead', ads: 'site_gads_lead_label', servidor: true },
    Schedule: { ga: 'schedule_call', ads: 'site_gads_schedule_label', servidor: true }
  };

  var cfg = null;
  var fila = [];
  var pronto = false;
  var userAtual = {};

  function ls(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; }
  }
  function cookie(n) {
    var m = document.cookie.match('(?:^|; )' + n + '=([^;]*)');
    return m ? decodeURIComponent(m[1]) : '';
  }
  function gaClientId() {
    var g = cookie('_ga').split('.');
    return g.length >= 4 ? g[2] + '.' + g[3] : vid;
  }
  function gaSessionId() {
    var id = (cfg && cfg.site_ga4_id || '').replace(/^G-/, '');
    var c = cookie('_ga_' + id);
    var m = c.match(/^GS1\.\d\.(\d+)/) || c.match(/s(\d{9,})/);
    return m ? m[1] : undefined;
  }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }

  // Visitante anônimo (external_id) e origem da visita
  var vid = ls(VISITOR_KEY);
  if (!vid) { vid = uuid(); ls(VISITOR_KEY, vid); }
  (function guardaOrigem() {
    var p = new URLSearchParams(location.search);
    var campos = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid'];
    var achou = {};
    campos.forEach(function (c) { if (p.get(c)) achou[c] = p.get(c).slice(0, 150); });
    if (Object.keys(achou).length) {
      achou.landing = location.pathname;
      achou.quando = Date.now();
      ls(ORIGEM_KEY, JSON.stringify(achou));
    }
    if (achou.fbclid && !cookie('_fbc')) {
      document.cookie = '_fbc=fb.1.' + Date.now() + '.' + achou.fbclid + ';path=/;max-age=7776000;SameSite=Lax';
    }
  })();
  function origem() {
    try {
      var o = JSON.parse(ls(ORIGEM_KEY) || 'null');
      if (o && Date.now() - o.quando < 90 * 864e5) { var c = Object.assign({}, o); delete c.quando; return c; }
    } catch (e) {}
    return {};
  }

  function carregaConfig() {
    return fetch(SUPABASE_URL + '/rest/v1/settings?select=key,value&key=like.site_*', {
      headers: { apikey: ANON, Authorization: 'Bearer ' + ANON }
    }).then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        var c = {};
        (rows || []).forEach(function (r) { c[r.key] = (r.value || '').trim(); });
        return c;
      }).catch(function () { return {}; });
  }

  function script(src) {
    var s = document.createElement('script'); s.async = true; s.src = src; document.head.appendChild(s);
  }

  function iniciaTags() {
    if (pronto) return;
    pronto = true;
    var pixel = (cfg.site_meta_pixel_id || '').replace(/\D/g, '');
    if (pixel) {
      /* eslint-disable */
      !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s) }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
      /* eslint-enable */
      fbq('init', pixel, { external_id: vid });
    }
    var ga = cfg.site_ga4_id, ads = cfg.site_gads_id;
    if (ga || ads) {
      script('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ga || ads));
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { dataLayer.push(arguments); };
      gtag('consent', 'default', { ad_storage: 'granted', analytics_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' });
      gtag('js', new Date());
      if (ga) gtag('config', ga, { user_id: vid });
      if (ads) gtag('config', ads, { allow_enhanced_conversions: true });
    }
    // PageView da página atual
    enviar('PageView', {}, {});
    fila.splice(0).forEach(function (f) { enviar(f[0], f[1], f[2]); });
  }

  function enviar(nome, dados, user) {
    dados = dados || {};
    user = Object.assign({}, userAtual, user || {});
    var eventId = nome + '.' + uuid();
    var temUser = user.email || user.phone || user.name;
    var mapa = MAPA[nome] || { ga: nome.toLowerCase() };

    // Meta: navegador (com correspondência avançada) + servidor
    if (window.fbq) {
      if (temUser) {
        var am = { external_id: vid };
        if (user.email) am.em = String(user.email).trim().toLowerCase();
        if (user.phone) { var d = String(user.phone).replace(/\D/g, ''); am.ph = d.length <= 11 ? '55' + d : d; }
        if (user.name) { var pt = String(user.name).trim().toLowerCase().split(/\s+/); am.fn = pt[0]; if (pt.length > 1) am.ln = pt[pt.length - 1]; }
        am.country = 'br';
        fbq('init', cfg.site_meta_pixel_id.replace(/\D/g, ''), am);
      }
      var std = ['PageView', 'ViewContent', 'Contact', 'Lead', 'CompleteRegistration', 'Schedule'];
      fbq(std.indexOf(nome) >= 0 ? 'track' : 'trackCustom', nome, dados, { eventID: eventId });
    }
    if (cfg.site_meta_pixel_id || (mapa.servidor && cfg.site_ga4_id)) {
      fetch(SUPABASE_URL + '/functions/v1/site-track', {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_name: nome, event_id: eventId, event_source_url: location.href,
          fbp: cookie('_fbp'), fbc: cookie('_fbc'), external_id: vid,
          ga_client_id: gaClientId(), ga_session_id: gaSessionId(), ga_event: mapa.servidor ? mapa.ga : undefined, origem: origem(),
          custom_data: dados, user: temUser ? user : undefined
        })
      }).catch(function () {});
    }

    // Google: GA4 + Google Ads (conversões otimizadas)
    if (window.gtag) {
      if (temUser) {
        var ud = {};
        if (user.email) ud.email = String(user.email).trim().toLowerCase();
        if (user.phone) { var d2 = String(user.phone).replace(/\D/g, ''); ud.phone_number = '+' + (d2.length <= 11 ? '55' + d2 : d2); }
        if (user.name) { var p2 = String(user.name).trim().split(/\s+/); ud.address = { first_name: p2[0], last_name: p2.length > 1 ? p2[p2.length - 1] : undefined, country: 'BR' }; }
        gtag('set', 'user_data', ud);
      }
      if (mapa.ga && cfg.site_ga4_id && !mapa.servidor) {
        var gaDados = Object.assign({ send_to: cfg.site_ga4_id }, dados, origem());
        gtag('event', mapa.ga, gaDados);
      }
      var label = mapa.ads && cfg[mapa.ads];
      if (label && cfg.site_gads_id) {
        gtag('event', 'conversion', { send_to: cfg.site_gads_id + '/' + label, value: dados.value || 1, currency: dados.currency || 'BRL', transaction_id: eventId });
      }
    }
  }

  // ---------- Aviso de cookies ----------
  function banner() {
    var css = document.createElement('style');
    css.textContent =
      '.te-cookie{position:fixed;left:16px;right:16px;bottom:16px;z-index:9999;max-width:560px;margin:0 auto;background:#0a1247;color:#f1f4fa;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:18px 20px;box-shadow:0 20px 50px rgba(0,0,0,.5);font:14px/1.5 Inter,system-ui,sans-serif;animation:teSobe .45s cubic-bezier(.22,.8,.24,1) both}' +
      '.te-cookie p{margin:0 0 14px;color:#cdd3e3}.te-cookie a{color:#fff}' +
      '.te-cookie div{display:flex;gap:10px;flex-wrap:wrap}' +
      '.te-cookie button{flex:1;min-width:130px;padding:11px 14px;border-radius:10px;border:0;font:600 14px Inter,system-ui,sans-serif;cursor:pointer}' +
      '.te-ok{background:linear-gradient(135deg,#4fc3df,#2f7fd6);color:#fff}.te-nao{background:transparent;color:#cdd3e3;border:1px solid rgba(255,255,255,.16)!important}' +
      '@keyframes teSobe{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:none}}';
    document.head.appendChild(css);
    var el = document.createElement('div');
    el.className = 'te-cookie';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Aviso de cookies');
    el.innerHTML = '<p>Usamos cookies para medir o desempenho do site e melhorar nossos anúncios. Veja a <a href="https://portal.trueelo.com.br/privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>.</p>' +
      '<div><button class="te-ok" type="button">Aceitar</button><button class="te-nao" type="button">Agora não</button></div>';
    document.body.appendChild(el);
    el.querySelector('.te-ok').onclick = function () { ls(CONSENT_KEY, 'sim'); el.remove(); if (cfg) iniciaTags(); };
    el.querySelector('.te-nao').onclick = function () { ls(CONSENT_KEY, 'nao'); el.remove(); };
  }

  // ---------- API pública ----------
  window.TE = {
    config: null,
    whenConfig: null,
    origem: origem,
    visitante: vid,
    setUser: function (u) { userAtual = Object.assign({}, userAtual, u || {}); },
    track: function (nome, dados, user) {
      if (ls(CONSENT_KEY) !== 'sim') return;
      if (!pronto) { fila.push([nome, dados, user]); return; }
      enviar(nome, dados, user);
    }
  };

  window.TE.whenConfig = carregaConfig().then(function (c) {
    cfg = c;
    window.TE.config = c;
    if (ls(CONSENT_KEY) === 'sim') iniciaTags();
    return c;
  });

  if (!ls(CONSENT_KEY)) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', banner); else banner();
  }
})();
