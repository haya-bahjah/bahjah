// bahjah.com/link -- confirm from your phone that a television signing in is
// yours. See link.html's header for why this page is deliberately unstyled,
// and apps/server/src/modules/auth/deviceCode.ts for why the confirmation is
// a tap rather than something a scan does on its own.
//
// Unstyled is not the same as unfinished: the states below are all of them,
// including the ones a redesign tends to forget -- a code that expired while
// the person was finding their phone, and a code somebody else sent them.
(function () {
  'use strict';

  var TEXT = {
    en: {
      title: 'Sign in a TV',
      loading: 'Checking…',
      signinBody: 'Sign in to Bahjah on this phone first, then come back to confirm your TV.',
      signinLink: 'Sign in',
      askBody: 'Enter the code shown on your TV.',
      askSubmit: 'Continue',
      confirmBody: 'A Bahjah TV app is asking to sign in as you.',
      confirmWarn: 'Only continue if this code is on a TV in front of you. If someone sent you this code, decline.',
      approve: 'Yes, sign in this TV',
      decline: "No, I didn't ask for this",
      approved: 'Done. Your TV is signing in now — you can put your phone down.',
      declined: 'Declined. That TV was not signed in.',
      notFound: 'That code is not valid, or it has expired. Start again on your TV.',
      used: 'That code has already been used. Start again on your TV.',
      failed: 'Something went wrong. Check your connection and try again.',
      empty: 'Enter the code shown on your TV.',
    },
    ar: {
      title: 'تسجيل الدخول على التلفزيون',
      loading: 'جارٍ التحقق…',
      signinBody: 'سجّل الدخول إلى بهجة على هذا الجوال أولًا، ثم عد لتأكيد التلفزيون.',
      signinLink: 'تسجيل الدخول',
      askBody: 'أدخل الرمز الظاهر على التلفزيون.',
      askSubmit: 'متابعة',
      confirmBody: 'يطلب تطبيق بهجة على التلفزيون تسجيل الدخول باسمك.',
      confirmWarn: 'تابع فقط إذا كان هذا الرمز ظاهرًا على تلفزيون أمامك. إذا أرسله لك شخص آخر، فارفض الطلب.',
      approve: 'نعم، سجّل الدخول على هذا التلفزيون',
      decline: 'لا، لم أطلب هذا',
      approved: 'تم. التلفزيون يسجّل الدخول الآن — يمكنك ترك الجوال.',
      declined: 'تم الرفض. لم يتم تسجيل الدخول على ذلك التلفزيون.',
      notFound: 'هذا الرمز غير صالح أو انتهت صلاحيته. ابدأ من جديد على التلفزيون.',
      used: 'تم استخدام هذا الرمز من قبل. ابدأ من جديد على التلفزيون.',
      failed: 'حدث خطأ ما. تحقق من الاتصال وحاول مرة أخرى.',
      empty: 'أدخل الرمز الظاهر على التلفزيون.',
    },
  };

  var lang = document.documentElement.getAttribute('lang') === 'ar' ? 'ar' : 'en';
  var t = TEXT[lang];

  function el(id) { return document.getElementById(id); }

  function show(which) {
    ['loading', 'signin', 'ask', 'confirm', 'result'].forEach(function (name) {
      var node = el(name);
      if (node) node.hidden = name !== which;
    });
  }

  function finish(message) {
    el('result-text').textContent = message;
    show('result');
  }

  function translate() {
    var nodes = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute('data-i18n');
      if (t[key]) nodes[i].textContent = t[key];
    }
    document.title = 'Bahjah — ' + t.title;
    var input = el('code-input');
    if (input) input.setAttribute('placeholder', 'ABCD-EFGH');
  }

  function codeFromUrl() {
    var m = /[?&]code=([^&]+)/.exec(location.search);
    return m ? decodeURIComponent(m[1]) : '';
  }

  // The server normalizes too; this is only so what the person sees matches
  // what is sent.
  function normalize(raw) {
    return String(raw || '').replace(/[^A-Za-z]/g, '').toUpperCase();
  }

  function pretty(code) {
    return code.length === 8 ? code.slice(0, 4) + '-' + code.slice(4) : code;
  }

  function api(path, options) {
    var opts = options || {};
    var headers = { 'Content-Type': 'application/json' };
    var token = BahjahSession.getToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch('/api/auth/device/' + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data };
      });
    });
  }

  var currentCode = '';

  function offerConfirmation(code) {
    currentCode = code;
    el('confirm-code').textContent = pretty(code);
    show('confirm');
  }

  function check(code) {
    show('loading');
    return api('pending?code=' + encodeURIComponent(code)).then(function (res) {
      if (res.ok && res.data.status === 'pending') {
        offerConfirmation(code);
        return;
      }
      if (res.status === 404) { finish(t.notFound); return; }
      // Approved or declined already -- either way this code is spent.
      if (res.ok) { finish(t.used); return; }
      finish(t.failed);
    }).catch(function () {
      finish(t.failed);
    });
  }

  function decide(path, successText) {
    show('loading');
    api(path, { method: 'POST', body: { code: currentCode } }).then(function (res) {
      if (res.ok) { finish(successText); return; }
      if (res.status === 404) { finish(t.notFound); return; }
      if (res.status === 409) { finish(t.used); return; }
      finish(t.failed);
    }).catch(function () {
      finish(t.failed);
    });
  }

  function wire() {
    el('approve').addEventListener('click', function () { decide('approve', t.approved); });
    el('decline').addEventListener('click', function () { decide('deny', t.declined); });
    el('code-submit').addEventListener('click', function () {
      var typed = normalize(el('code-input').value);
      if (!typed) { el('code-input').focus(); return; }
      check(typed);
    });
    el('code-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') el('code-submit').click();
    });
  }

  // No try/finally around this: link.html hands visibility back in a script
  // tag of its own, which still runs if anything here throws.
  (function start() {
    translate();
    wire();

    var code = normalize(codeFromUrl());

    if (!BahjahSession.getToken()) {
      // Signing in sends them back here with the code intact, so the trip
      // through auth.html is invisible.
      var back = location.pathname + (code ? '?code=' + encodeURIComponent(pretty(code)) : '');
      el('signin-link').setAttribute('href', 'auth.html?next=' + encodeURIComponent(back));
      show('signin');
    } else if (code) {
      check(code);
    } else {
      show('ask');
      el('code-input').focus();
    }
  })();
})();
