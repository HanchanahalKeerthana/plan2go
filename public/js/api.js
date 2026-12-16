// Plan 2 Go shared helpers: API client, formatting and small UI components. Vanilla JavaScript only.
(function () {
  var P2G = window.P2G = { state: { user: null, config: {}, unread: 0, unread_messages: 0 } };

  // ---------------------------------------------------------------- API
  function ApiError(status, data) {
    this.status = status; this.data = data || {};
    this.message = this.data.error || 'Something went wrong. Please try again.';
    this.code = this.data.code; this.errors = this.data.errors || null;
  }
  ApiError.prototype = Object.create(Error.prototype);

  function request(method, path, body, isForm) {
    var opts = { method: method, headers: { 'X-Requested-With': 'plan2go' }, credentials: 'same-origin' };
    if (body !== undefined && body !== null) {
      if (isForm) opts.body = body;
      else { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    }
    return fetch(path, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          if (res.status === 401 && P2G.authRequired && data.code === 'AUTH_REQUIRED') { P2G.toLogin(); }
          throw new ApiError(res.status, data);
        }
        return data;
      });
    }, function () { throw new ApiError(0, { error: 'You appear to be offline. Check your connection and try again.' }); });
  }
  P2G.api = {
    get: function (p) { return request('GET', p); },
    post: function (p, b) { return request('POST', p, b === undefined ? {} : b); },
    put: function (p, b) { return request('PUT', p, b); },
    del: function (p) { return request('DELETE', p); },
    upload: function (method, p, form) { return request(method, p, form, true); }
  };
  P2G.toLogin = function () {
    location.href = 'login.html?next=' + encodeURIComponent(location.pathname.replace(/^\//, '') + location.search);
  };
  P2G.qs = function (name) { return new URLSearchParams(location.search).get(name); };

  // ---------------------------------------------------------------- formatting
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function parts(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null; }
  var fmt = P2G.fmt = {
    esc: esc,
    date: function (iso) { var p = parts(iso); return p ? p.d + ' ' + MONTHS[p.m] + ' ' + p.y : ''; },
    short: function (iso) { var p = parts(iso); return p ? p.d + ' ' + MONTHS[p.m] : ''; },
    range: function (a, b) {
      var pa = parts(a), pb = parts(b); if (!pa || !pb) return '';
      if (a === b) return fmt.date(a);
      if (pa.y === pb.y) return fmt.short(a) + ' to ' + fmt.short(b) + ' ' + pb.y;
      return fmt.date(a) + ' to ' + fmt.date(b);
    },
    km: function (m) { if (m === null || m === undefined) return '-'; var k = m / 1000; return (k >= 100 ? Math.round(k) : Math.round(k * 10) / 10).toLocaleString('en-IN') + ' km'; },
    duration: function (s) {
      if (s === null || s === undefined) return null;
      var min = Math.round(s / 60); if (min < 1) return 'under 1 min';
      var h = Math.floor(min / 60), r = min % 60;
      return h ? h + ' h' + (r ? ' ' + r + ' min' : '') : r + ' min';
    },
    inr: function (n) { return '₹' + Math.round(n || 0).toLocaleString('en-IN'); },
    time: function (ts) { var d = new Date(ts); return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); },
    ago: function (ts) {
      var s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000);
      if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago';
      if (s < 86400) return Math.floor(s / 3600) + ' h ago'; if (s < 604800) return Math.floor(s / 86400) + ' d ago';
      return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    },
    plural: function (n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); },
    cap: function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
  };

  // ---------------------------------------------------------------- UI helpers
  var ui = P2G.ui = {};
  var ICONS = {
    heart: '<path d="M12 20s-7-4.4-9-9.1C1.7 7.6 3.6 4.5 6.8 4.5c2 0 3.6 1.1 5.2 3 1.6-1.9 3.2-3 5.2-3 3.2 0 5.1 3.1 3.8 6.4C19 15.6 12 20 12 20z"/>',
    pin: '<path d="M12 21s-6.500-5.800-6.500-11a6.500 6.500 0 0 1 13 0c0 5.200-6.500 11-6.500 11z"/><circle cx="12" cy="10" r="2.400"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15L6 16z"/><path d="M10 21h4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    up: '<path d="M6 14l6-6 6 6"/>', down: '<path d="M6 10l6 6 6-6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    chat: '<path d="M4 5h16v11H9l-5 4V5z"/>', users: '<circle cx="9" cy="8" r="3.200"/><path d="M3 19c0-3.500 2.700-5.500 6-5.500s6 2 6 5.500"/><path d="M16 5a3 3 0 0 1 0 6M18 14c2 .6 3.200 2.300 3.200 5"/>',
    route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7"/>',
    send: '<path d="M4 12l16-8-6 16-3-6-7-2z"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>', flag: '<path d="M6 21V4h11l-2 4 2 4H6"/>', ban: '<circle cx="12" cy="12" r="8"/><path d="M6.500 6.500l11 11"/>'
  };
  ui.icon = function (name) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>'; };

  // Category -> CSS placeholder scene
  var THEMES = {
    mountains: 'mountain', mountain: 'mountain', viewpoint: 'mountain', adventure: 'mountain', community: 'mountain', sightseeing: 'mountain',
    beaches: 'beach', beach: 'beach', forests: 'forest', nature: 'forest', wildlife: 'forest', garden: 'forest', lake: 'forest',
    deserts: 'desert', desert: 'desert', heritage: 'city', temple: 'city', museum: 'city', city: 'city'
  };
  ui.theme = function (cat) { return THEMES[cat] || 'mountain'; };

  // A photograph slot with a designed placeholder underneath. If the file is missing, js/img-fallback.js hides the <img>.
  ui.ph = function (theme, src, label, cls) {
    return '<div class="ph ph--' + esc(theme) + ' ' + (cls || '') + '" role="img" aria-label="' + esc(label || '') + '"><img class="ph__img" src="' + esc(src) + '" alt="" loading="lazy"></div>';
  };
  // IMAGE LOCATION: destination photographs  -> public/assets/images/destinations/<destination-slug>.jpg  (for example hampi.jpg)
  ui.destPh = function (slug, category, label, cls) { return ui.ph(ui.theme(category), 'assets/images/destinations/' + (slug || 'none') + '.jpg', label, cls); };
  // IMAGE LOCATION: trip photographs -> public/assets/images/trips/trip-1.jpg, trip-2.jpg, trip-3.jpg (rotated by trip id)
  ui.tripPh = function (id, cat, label, cls) { return ui.ph(ui.theme(cat), 'assets/images/trips/trip-' + (((id || 1) % 3) + 1) + '.jpg', label, cls); };
  // IMAGE LOCATION: profile photographs -> uploaded to uploads/profiles/, default public/assets/images/profiles/default-avatar.jpg
  ui.avatar = function (user, size) {
    return '<span class="avatar' + (size ? ' avatar--' + size : '') + '">' + ui.ph('person', (user && user.photo) || 'assets/images/profiles/default-avatar.jpg', (user && user.username) || 'Traveller') + '</span>';
  };
  // IMAGE LOCATION: community photographs -> uploaded to uploads/posts/ (sample posts use public/assets/images/community/post-1.jpg ...)
  ui.postPh = function (src, cat, label, cls) { return ui.ph(ui.theme(cat || 'community'), src, label, cls); };

  ui.toast = function (msg, type) {
    var wrap = document.querySelector('.toast-wrap');
    if (!wrap) { wrap = document.createElement('div'); wrap.className = 'toast-wrap'; wrap.setAttribute('role', 'status'); wrap.setAttribute('aria-live', 'polite'); document.body.appendChild(wrap); }
    var t = document.createElement('div'); t.className = 'p2g-toast' + (type === 'error' ? ' p2g-toast--error' : ''); t.textContent = msg;
    wrap.appendChild(t); setTimeout(function () { t.remove(); }, type === 'error' ? 6500 : 3500);
  };
  ui.error = function (e) { ui.toast(e && e.message ? e.message : 'Something went wrong.', 'error'); };

  ui.loading = function (el, text) { el.innerHTML = '<div class="loading"><div class="spinner"></div>' + esc(text || 'Loading') + '</div>'; };
  ui.empty = function (title, text, ctaHtml) { return '<div class="empty"><h3>' + esc(title) + '</h3><p>' + esc(text || '') + '</p>' + (ctaHtml || '') + '</div>'; };
  ui.busy = function (btn, on, text) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.innerHTML; btn.disabled = true; if (text) btn.textContent = text; }
    else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
  };

  // Field errors: <input name="x"> + automatic <div class="field-error" data-for="x">
  ui.clearErrors = function (form) {
    form.querySelectorAll('.field-error').forEach(function (n) { n.remove(); });
    form.querySelectorAll('.is-invalid').forEach(function (n) { n.classList.remove('is-invalid'); n.removeAttribute('aria-invalid'); });
    var a = form.querySelector('.form-alert'); if (a) a.remove();
  };
  ui.showErrors = function (form, err) {
    ui.clearErrors(form);
    var errors = (err && err.errors) || {}, first = null;
    Object.keys(errors).forEach(function (name) {
      var input = form.querySelector('[name="' + name + '"]');
      if (!input) return;
      input.classList.add('is-invalid'); input.setAttribute('aria-invalid', 'true');
      var d = document.createElement('div'); d.className = 'field-error'; d.setAttribute('data-for', name); d.textContent = errors[name];
      (input.closest('.picker') || input.closest('.check-chips') || input).insertAdjacentElement('afterend', d);
      first = first || input;
    });
    if (!Object.keys(errors).length || !first) {
      var a = document.createElement('div'); a.className = 'form-alert form-alert--error'; a.setAttribute('role', 'alert'); a.textContent = (err && err.message) || 'Something went wrong.';
      form.insertBefore(a, form.firstChild);
    } else first.focus();
  };

  // Confirm dialog (Bootstrap modal). -> Promise<boolean>
  ui.confirm = function (o) {
    return new Promise(function (resolve) {
      var id = 'p2gConfirm';
      var old = document.getElementById(id); if (old) old.remove();
      var el = document.createElement('div'); el.className = 'modal fade'; el.id = id; el.tabIndex = -1; el.setAttribute('aria-hidden', 'true');
      el.innerHTML = '<div class="modal-dialog modal-dialog-centered"><div class="modal-content"><div class="modal-header"><h2 class="modal-title fs-4">' + esc(o.title) + '</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button></div>' +
        '<div class="modal-body">' + (o.html || '<p>' + esc(o.body || '') + '</p>') + '</div><div class="modal-footer"><button type="button" class="btn-p2g btn-p2g--line" data-bs-dismiss="modal">' + esc(o.cancelText || 'Cancel') + '</button><button type="button" class="btn-p2g ' + (o.danger ? 'btn-p2g--primary' : 'btn-p2g--forest') + '" data-ok>' + esc(o.okText || 'Confirm') + '</button></div></div></div>';
      document.body.appendChild(el);
      var modal = new bootstrap.Modal(el), answered = false;
      el.querySelector('[data-ok]').addEventListener('click', function () { answered = true; modal.hide(); });
      el.addEventListener('hidden.bs.modal', function () { el.remove(); resolve(answered); });
      modal.show();
    });
  };

  // Text prompt in a modal (used for notes). -> Promise<string|null>
  ui.prompt = function (o) {
    return new Promise(function (resolve) {
      var old = document.getElementById('p2gPrompt'); if (old) old.remove();
      var el = document.createElement('div'); el.className = 'modal fade'; el.id = 'p2gPrompt'; el.tabIndex = -1;
      el.innerHTML = '<div class="modal-dialog modal-dialog-centered"><div class="modal-content"><div class="modal-header"><h2 class="modal-title fs-4">' + esc(o.title) + '</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button></div>' +
        '<div class="modal-body">' + (o.html || '') + '</div><div class="modal-footer"><button type="button" class="btn-p2g btn-p2g--line" data-bs-dismiss="modal">Cancel</button><button type="button" class="btn-p2g btn-p2g--forest" data-ok>' + esc(o.okText || 'Save') + '</button></div></div></div>';
      document.body.appendChild(el);
      var modal = new bootstrap.Modal(el), result = null;
      el.querySelector('[data-ok]').addEventListener('click', function () { result = o.collect ? o.collect(el) : true; if (result !== undefined && result !== false) modal.hide(); });
      el.addEventListener('hidden.bs.modal', function () { el.remove(); resolve(result === false ? null : result); });
      modal.show();
    });
  };

  // ---------------------------------------------------------------- location picker
  // Attaches search-as-you-type to an <input>. Choosing a suggestion stores it; typing again clears it.
  ui.picker = function (input, opts) {
    opts = opts || {};
    var wrap = input.parentElement; wrap.classList.add('picker');
    var list = document.createElement('div'); list.className = 'picker__list'; list.setAttribute('role', 'listbox'); list.hidden = true;
    var chosenEl = document.createElement('div'); chosenEl.className = 'picker__chosen'; chosenEl.hidden = true;
    wrap.appendChild(list); wrap.appendChild(chosenEl);
    input.setAttribute('autocomplete', 'off'); input.setAttribute('role', 'combobox'); input.setAttribute('aria-expanded', 'false');
    var chosen = null, timer = null, seq = 0, items = [];

    function setChosen(r) {
      chosen = r;
      chosenEl.hidden = !r;
      chosenEl.textContent = r ? '✓ ' + (r.kind === 'geocoded' ? 'Found online' : 'Known place') + (r.subtitle ? ': ' + r.subtitle : '') : '';
      if (opts.onChange) opts.onChange(r);
    }
    function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); }
    function render(res, online) {
      items = res.results;
      var h = '';
      items.forEach(function (r, i) {
        h += '<button type="button" class="picker__item" role="option" data-i="' + i + '"><span>' + esc(r.name) + '</span><small>' + esc(r.kind === 'geocoded' ? 'Online result' : (r.subtitle || fmt.cap(r.kind))) + '</small></button>';
      });
      if (!items.length) h += '<div class="picker__note">No matches in Plan 2 Go yet.</div>';
      if (online && online.message) h += '<div class="picker__note">' + esc(online.message) + '</div>';
      else if (!items.length && online && online.source === 'none') h += '<div class="picker__note">Keep typing to search more places.</div>';
      list.innerHTML = h; list.hidden = false; input.setAttribute('aria-expanded', 'true');
    }
    input.addEventListener('input', function () {
      if (chosen) setChosen(null);
      clearTimeout(timer);
      var q = input.value.trim();
      if (q.length < 2) { close(); return; }
      timer = setTimeout(function () {
        var my = ++seq;
        P2G.api.get('/api/locations/search?q=' + encodeURIComponent(q)).then(function (res) { if (my === seq) render(res, res.online); }, function () { /* ignore */ });
      }, 300);
    });
    list.addEventListener('click', function (e) {
      var b = e.target.closest('.picker__item'); if (!b) return;
      var r = items[+b.dataset.i]; input.value = r.name; setChosen(r); close();
    });
    document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) close(); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    return {
      get: function () { return chosen; },
      set: function (r) { chosen = null; input.value = r ? r.name : ''; if (r) setChosen(r); },
      clear: function () { input.value = ''; setChosen(null); close(); }
    };
  };

  // Tiny helper so pages can wait for the session check
  P2G.ready = new Promise(function (resolve) { P2G._resolve = resolve; });
})();
