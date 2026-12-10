/* ==========================================================================
   The call gate: a name and a number before the phone number.

   Every Call and WhatsApp link on the site goes through here. The first time a
   visitor presses one, a small popup asks for a name and a mobile number. The
   details go to the clinic's CAPI intake (the CRM's Leads sheet, HEnquiry,
   the callers' queue) and the popup then shows the Call and WhatsApp buttons.
   If the line is busy or the visitor never presses Call, the team still has
   someone to ring back.

   Once given, the details are remembered on that device for 30 days and every
   link works directly. A visitor who already left a number with the assistant
   (assistant.js keeps 'halcyon.intake') is never asked again.

   /enquiry/ does not load this: it has its own, longer gate.

   The numbers in plain text (footer, contact page) are deliberately left
   alone. They must match the Google Business Profile for local search, and
   hiding them would cost more rankings than it gains leads.

   Loaded by tools/build.py on every page that carries the menu; the endpoint
   and numbers come from SITE there, as data- attributes on this script tag.
   ========================================================================== */
(function () {
  'use strict';

  var me = document.currentScript;
  function attr(k, d) { return (me && me.getAttribute('data-' + k)) || d; }
  var INTAKE  = attr('intake', ''),
      TEL     = attr('tel', '+917788091092'),
      TEL_TXT = attr('tel-display', '+91 77880 91092'),
      WA      = attr('wa', '917788091092'),
      KEY     = 'halcyon.gate',
      DAYS    = 30;

  /* ------------------------------------------------------------ memory */
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function unlocked() {
    var g = lsGet(KEY);
    if (g && g.ts && Date.now() - g.ts < DAYS * 864e5) return true;
    var a = lsGet('halcyon.intake');
    return !!(a && a.length);
  }

  /* ------------------------------------------------------------ which links */
  function kindOf(a) {
    if (!a || a.hasAttribute('data-nogate')) return '';
    var h = a.getAttribute('href') || '';
    if (/^tel:/i.test(h)) return 'call';
    if (/^(https?:)?\/\/(wa\.me|api\.whatsapp\.com|(www\.)?whatsapp\.com\/send)|^whatsapp:/i.test(h)) return 'whatsapp';
    return '';
  }

  /* ------------------------------------------------------------ helpers */
  function validPhone(v) {
    var d = String(v || '').replace(/\D/g, '');
    if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
    if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1);
    return /^[6-9]\d{9}$/.test(d) ? d : '';
  }
  function cookie(n) {
    var m = document.cookie.match('(^|;)\\s*' + n + '\\s*=\\s*([^;]+)');
    return m ? m.pop() : '';
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* Same form-encoded beacon as assistant.js and /enquiry/: no CORS preflight,
     no reply to read, and it survives the tap that dials closing the page. */
  function send(name, phone, channel) {
    var eid = 'G' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    if (!INTAKE) return eid;
    var fbc = cookie('_fbc');
    if (!fbc) {
      try {
        var cl = new URLSearchParams(location.search).get('fbclid');
        if (cl) fbc = 'fb.1.' + Date.now() + '.' + cl;
      } catch (e) {}
    }
    /* the ad's own tags only: the rest of a query string is other people's tracking */
    var url = location.origin + location.pathname, q = [];
    try {
      var KEEP = /^(utm_(source|medium|campaign|content|term)|ad_id|adset_id|campaign_id|ad_name|adset_name|campaign_name|placement|site_source_name|gclid)$/i;
      new URLSearchParams(location.search).forEach(function (v, k) {
        if (v && KEEP.test(k)) q.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
      });
    } catch (e) {}
    if (q.length) url += '?' + q.join('&');

    var f = {
      name: name, phone: phone, source: 'website', channel: channel + '-button',
      fbc: fbc, fbp: cookie('_fbp'),
      page_url: url, pageUrl: url, referrer: document.referrer || '',
      event_id: eid, eventId: eid,
      ua: navigator.userAgent, time: new Date().toISOString(),
      remarks: 'Pressed ' + (channel === 'whatsapp' ? 'WhatsApp' : 'Call') + ' on ' + location.pathname
    };
    var body = Object.keys(f).map(function (k) {
      return encodeURIComponent(k) + '=' + encodeURIComponent(f[k] == null ? '' : f[k]);
    }).join('&');
    var ok = false;
    try {
      if (navigator.sendBeacon) ok = navigator.sendBeacon(INTAKE, new Blob([body], { type: 'application/x-www-form-urlencoded' }));
    } catch (e) {}
    if (!ok) {
      try {
        fetch(INTAKE, { method: 'POST', mode: 'no-cors', keepalive: true,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body })['catch'](function () {});
      } catch (e) {}
    }
    return eid;
  }

  function track(event, props) {
    try {
      window.dataLayer = window.dataLayer || [];
      var o = { event: event };
      for (var k in props) o[k] = props[k];
      window.dataLayer.push(o);
    } catch (e) {}
  }

  /* ------------------------------------------------------------ the popup */
  var CSS =
    '.cg{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;' +
      'background:rgba(44,10,27,.55);font-family:"DM Sans",system-ui,-apple-system,"Segoe UI",sans-serif;color:#262626;' +
      'opacity:0;transition:opacity .18s ease}' +
    '.cg.on{opacity:1}' +
    '.cg__box{position:relative;width:100%;max-width:380px;background:#FBF8F9;border-radius:18px;padding:26px 22px 20px;' +
      'box-shadow:0 24px 60px rgba(44,10,27,.35);transform:translateY(12px);transition:transform .22s cubic-bezier(.22,.61,.36,1)}' +
    '.cg.on .cg__box{transform:none}' +
    '.cg__x{position:absolute;top:8px;right:8px;width:36px;height:36px;border:0;background:none;font-size:24px;line-height:1;color:#8A7E84;cursor:pointer;border-radius:50%}' +
    '.cg__x:hover{background:#F5EFF2}' +
    '.cg h2{font-family:"Playfair Display",Georgia,serif;font-size:22px;line-height:1.2;margin:0 28px 6px 0;color:#4C1430;font-weight:600}' +
    '.cg p{margin:0 0 16px;font-size:14.5px;line-height:1.45;color:#43383D}' +
    '.cg label{display:block;font-size:13px;font-weight:600;margin:0 0 5px;color:#43383D}' +
    '.cg__f{margin-bottom:12px}' +
    '.cg__in{display:flex;align-items:center;border:1.5px solid #E7DBE1;border-radius:11px;background:#fff;overflow:hidden}' +
    '.cg__in:focus-within{border-color:#BF3872}' +
    '.cg__in span{padding:0 0 0 13px;color:#8A7E84;font-size:16px}' +
    '.cg input{flex:1;min-width:0;border:0;outline:0;background:none;padding:12px 13px;font:inherit;font-size:16px;color:#262626}' +
    '.cg__f.bad .cg__in{border-color:#c0392b}' +
    '.cg__err{display:none;color:#c0392b;font-size:12.5px;margin-top:4px}' +
    '.cg__f.bad .cg__err{display:block}' +
    '.cg__btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;border:0;border-radius:999px;padding:14px 18px;' +
      'font:inherit;font-size:16px;font-weight:600;cursor:pointer;text-decoration:none;box-sizing:border-box}' +
    '.cg__go{background:#BF3872;color:#fff;margin-top:4px}' +
    '.cg__go:hover{background:#A32C60}' +
    '.cg__call{background:#BF3872;color:#fff;margin-bottom:10px}' +
    '.cg__call:hover{background:#A32C60}' +
    '.cg__wa{background:#25D366;color:#073b1d}' +
    '.cg__wa:hover{background:#1fbd5a}' +
    '.cg__btn svg{width:19px;height:19px;flex:none}' +
    '.cg__small{font-size:12px;color:#8A7E84;margin:12px 0 0;text-align:center}' +
    '.cg__ok{display:none}' +
    '.cg.done .cg__form{display:none}.cg.done .cg__ok{display:block}' +
    '@media (prefers-reduced-motion:reduce){.cg,.cg__box{transition:none}}';

  var ICON_CALL = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>';
  var ICON_WA = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.25-.12-1.47-.72-1.7-.8-.23-.09-.4-.13-.56.12-.17.25-.64.8-.79.97-.14.16-.29.19-.54.06a6.7 6.7 0 0 1-3.34-2.92c-.25-.43.25-.4.72-1.34.08-.16.04-.3-.02-.43l-.76-1.83c-.2-.48-.4-.41-.56-.42h-.47a.9.9 0 0 0-.66.31 2.8 2.8 0 0 0-.87 2.08 4.8 4.8 0 0 0 1 2.56 11 11 0 0 0 4.22 3.73c1.57.68 2.19.74 2.98.62.48-.07 1.47-.6 1.68-1.18.2-.58.2-1.08.14-1.18-.06-.1-.22-.16-.47-.29z"/></svg>';

  var el = null, lastFocus = null, pending = null;

  function waHref() {
    return 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Hello, I would like to book a consultation at Halcyon.');
  }

  function build() {
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    el = document.createElement('div');
    el.className = 'cg';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'cg-h');
    el.innerHTML =
      '<div class="cg__box">' +
        '<button type="button" class="cg__x" aria-label="Close">&times;</button>' +
        '<form class="cg__form" novalidate>' +
          '<h2 id="cg-h">Talk to the Halcyon team</h2>' +
          '<p>Leave your name and mobile number. If the line is busy, the team will call you back.</p>' +
          '<div class="cg__f" data-f="name"><label for="cg-name">Your name</label>' +
            '<div class="cg__in"><input id="cg-name" name="name" autocomplete="name" maxlength="60"></div>' +
            '<div class="cg__err">Please enter your name.</div></div>' +
          '<div class="cg__f" data-f="phone"><label for="cg-phone">Mobile number</label>' +
            '<div class="cg__in"><span>+91</span><input id="cg-phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="14"></div>' +
            '<div class="cg__err">Please enter a 10-digit mobile number.</div></div>' +
          '<button type="submit" class="cg__btn cg__go">Show the number</button>' +
          '<p class="cg__small">Used only to reach you about your appointment.</p>' +
        '</form>' +
        '<div class="cg__ok" aria-live="polite">' +
          '<h2 class="cg__thx">Thank you</h2>' +
          '<p>Call or WhatsApp us now. Mon–Sat, 9 am – 6 pm.</p>' +
          '<a class="cg__btn cg__call" data-nogate href="tel:' + esc(TEL) + '">' + ICON_CALL + 'Call ' + esc(TEL_TXT) + '</a>' +
          '<a class="cg__btn cg__wa" data-nogate target="_blank" rel="noopener" href="' + esc(waHref()) + '">' + ICON_WA + 'WhatsApp us</a>' +
        '</div>' +
      '</div>';
    document.body.appendChild(el);

    var form = el.querySelector('form'),
        nameI = el.querySelector('#cg-name'),
        phoneI = el.querySelector('#cg-phone');

    el.querySelector('.cg__x').addEventListener('click', close);
    el.addEventListener('click', function (e) { if (e.target === el) close(); });
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { close(); return; }
      if (e.key !== 'Tab') return;
      var f = [].filter.call(el.querySelectorAll('button,input,a[href]'), function (n) { return n.offsetParent !== null; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    [nameI, phoneI].forEach(function (i) {
      i.addEventListener('input', function () { i.closest('.cg__f').classList.remove('bad'); });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = nameI.value.trim(), phone = validPhone(phoneI.value), bad = false;
      if (name.length < 2) { nameI.closest('.cg__f').classList.add('bad'); bad = true; }
      if (!phone) { phoneI.closest('.cg__f').classList.add('bad'); bad = true; }
      if (bad) { (name.length < 2 ? nameI : phoneI).focus(); return; }

      var channel = (pending && pending.kind) || 'call';
      var eid = send(name, phone, channel);
      lsSet(KEY, { ts: Date.now() });
      track('call_gate_lead', { gate_channel: channel, event_id: eid });

      /* The button they pressed comes first; the other one sits under it. */
      var call = el.querySelector('.cg__call'), wa = el.querySelector('.cg__wa'), box = el.querySelector('.cg__ok');
      if (pending && pending.href) (channel === 'whatsapp' ? wa : call).setAttribute('href', pending.href);
      if (channel === 'whatsapp') box.insertBefore(wa, call); else box.insertBefore(call, wa);
      wa.style.marginBottom = channel === 'whatsapp' ? '10px' : '';
      call.style.marginBottom = channel === 'whatsapp' ? '0' : '';
      el.querySelector('.cg__thx').textContent = 'Thank you, ' + name.split(/\s+/)[0];
      el.classList.add('done');
      (channel === 'whatsapp' ? wa : call).focus();
    });
  }

  function open(kind, href) {
    if (!el) build();
    pending = { kind: kind, href: href };
    lastFocus = document.activeElement;
    el.classList.remove('done');
    el.style.display = 'flex';
    void el.offsetWidth;
    el.classList.add('on');
    document.documentElement.style.overflow = 'hidden';
    track('call_gate_open', { gate_channel: kind });
    setTimeout(function () { var n = el.querySelector('#cg-name'); if (n) n.focus(); }, 60);
  }

  function close() {
    if (!el) return;
    el.classList.remove('on');
    document.documentElement.style.overflow = '';
    setTimeout(function () { el.style.display = 'none'; }, 180);
    if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) {}
  }

  /* Capture phase, so this runs before any page or assistant handler on the link. */
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button > 0) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    var kind = kindOf(a);
    if (!kind || unlocked()) return;
    e.preventDefault();
    e.stopPropagation();
    open(kind, a.getAttribute('href'));
  }, true);
})();
