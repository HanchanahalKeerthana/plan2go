// Shared page shell: session check, route guard, navigation and footer. Runs on every page except the landing page.
(function () {
  var P2G = window.P2G, esc = P2G.fmt.esc, ui = P2G.ui;
  var body = document.body;
  var mode = body.dataset.auth || 'required';          // required | optional | none
  P2G.authRequired = mode === 'required';
  var page = (location.pathname.split('/').pop() || 'index.html');

  function link(href, label, extra) {
    var active = page === href.split('?')[0] ? ' active' : '';
    return '<li class="nav-item"><a class="nav-link' + active + '" href="' + href + '"' + (active ? ' aria-current="page"' : '') + '>' + label + (extra || '') + '</a></li>';
  }
  function drop(label, items, activePages) {
    var active = activePages.indexOf(page) > -1 ? ' active' : '';
    return '<li class="nav-item dropdown"><a class="nav-link dropdown-toggle' + active + '" href="#" role="button" data-bs-toggle="dropdown" aria-expanded="false">' + label + '</a><ul class="dropdown-menu">' +
      items.map(function (i) { return '<li><a class="dropdown-item" href="' + i[0] + '">' + i[1] + '</a></li>'; }).join('') + '</ul></li>';
  }
  var count = function (n) { return n > 0 ? '<span class="count" data-count>' + (n > 99 ? '99+' : n) + '</span>' : ''; };

  function renderNav() {
    var s = P2G.state, u = s.user, el = document.getElementById('p2g-nav');
    if (!el) return;
    var brand = '<a class="p2g-brand" href="' + (u ? 'dashboard.html' : 'index.html') + '" aria-label="Plan 2 Go home"><svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#C4673F"/><path d="M7 22c4-1 4-8 9-8s4 6 9 4" stroke="#F6F1E7" stroke-width="2.2" stroke-linecap="round"/><circle cx="7" cy="22" r="2.4" fill="#F6F1E7"/><circle cx="25" cy="18" r="2.4" fill="#12332B" stroke="#F6F1E7" stroke-width="1.6"/></svg>Plan 2 Go</a>';
    var links, actions;
    if (u) {
      links = link('dashboard.html', 'Dashboard') + link('discover.html', 'Discover') +
        drop('Plan', [['trip-planner.html', 'Plan a new trip'], ['my-trips.html', 'My trips'], ['wishlist.html', 'Wishlist']], ['trip-planner.html', 'my-trips.html', 'itinerary.html', 'wishlist.html']) +
        link('community.html', 'Community') +
        drop('Companions', [['companions.html', 'Find companions'], ['companion-search.html', 'My searches'], ['connections.html', 'Connections and chat']], ['companions.html', 'companion-search.html', 'connections.html']);
      actions = '<a class="nav-link" href="notifications.html" aria-label="Notifications' + (s.unread ? ', ' + s.unread + ' unread' : '') + '">Notifications' + count(s.unread) + '</a>' +
        '<div class="dropdown"><a class="nav-user dropdown-toggle" href="#" role="button" data-bs-toggle="dropdown" aria-expanded="false"><span class="avatar avatar--sm">' + '<span class="ph ph--person" style="position:absolute;inset:0"></span></span>' + esc(u.username) + '</a>' +
        '<ul class="dropdown-menu dropdown-menu-end"><li><a class="dropdown-item" href="profile.html">Profile</a></li><li><a class="dropdown-item" href="connections.html">Messages' + count(s.unread_messages) + '</a></li><li><a class="dropdown-item" href="my-trips.html">My trips</a></li>' +
        (u.role === 'admin' ? '<li><a class="dropdown-item" href="admin.html">Administration</a></li>' : '') +
        '<li><hr class="dropdown-divider"></li><li><button class="dropdown-item" type="button" id="logoutBtn">Log out</button></li></ul></div>';
    } else {
      links = link('discover.html', 'Discover') + link('community.html', 'Community') + link('companions.html', 'Companions');
      actions = '<a class="nav-link" href="login.html">Log in</a><a class="btn-p2g btn-p2g--primary" href="register.html">Start planning</a>';
    }
    el.className = 'p2g-nav';
    el.innerHTML = '<nav class="navbar navbar-expand-lg" aria-label="Main">' + brand +
      '<button class="navbar-toggler ms-auto" type="button" data-bs-toggle="collapse" data-bs-target="#mainNav" aria-controls="mainNav" aria-expanded="false" aria-label="Open menu"><span class="navbar-toggler-icon"></span></button>' +
      '<div class="collapse navbar-collapse" id="mainNav"><ul class="navbar-nav mx-auto">' + links + '</ul><div class="p2g-nav__actions">' + actions + '</div></div></nav>';
    var out = document.getElementById('logoutBtn');
    if (out) out.addEventListener('click', function () { P2G.api.post('/api/auth/logout').then(function () { location.href = 'index.html'; }); });
    // user avatar in nav uses the profile photo when one exists (set after profile load by pages that know it)
  }

  function renderFooter() {
    var f = document.getElementById('p2g-footer'); if (!f) return;
    f.innerHTML = '<footer class="app-foot"><div class="wrap"><span>Distances and costs are approximate. Plan 2 Go does not book travel or take payments.</span><span><a href="index.html">Home</a><a href="discover.html">Discover</a><a href="community.html">Community</a></span></div></footer>';
  }

  function refreshCounts() {
    if (!P2G.state.user || document.hidden) return;
    P2G.api.get('/api/auth/me').then(function (r) {
      if (!r.user) return;
      var changed = r.unread !== P2G.state.unread || r.unread_messages !== P2G.state.unread_messages;
      P2G.state.unread = r.unread; P2G.state.unread_messages = r.unread_messages;
      if (changed) { var open = document.querySelector('#mainNav.show'); renderNav(); if (open) document.getElementById('mainNav').classList.add('show'); }
    }, function () { /* ignore */ });
  }

  P2G.api.get('/api/auth/me').then(function (r) {
    P2G.state.user = r.user; P2G.state.config = r.config || {};
    P2G.state.unread = r.unread || 0; P2G.state.unread_messages = r.unread_messages || 0;
    if (mode === 'required' && !r.user) { P2G.toLogin(); return; }
    if (mode === 'none' && r.user && body.dataset.redirectAuthed) { location.href = body.dataset.redirectAuthed; return; }
    if (body.dataset.admin === 'true' && (!r.user || r.user.role !== 'admin')) {
      renderNav(); renderFooter();
      var m = document.querySelector('main'); if (m) m.innerHTML = '<div class="wrap"><div class="empty"><h1 style="font-size:2rem">Administrators only</h1><p>You do not have access to this page.</p><a class="btn-p2g btn-p2g--forest" href="' + (r.user ? 'dashboard.html' : 'login.html') + '">Go back</a></div></div>';
      return;
    }
    renderNav(); renderFooter();
    P2G._resolve(r.user);
    setInterval(refreshCounts, 30000);
    document.addEventListener('visibilitychange', refreshCounts);
  }, function (e) {
    var m = document.querySelector('main');
    renderNav(); renderFooter();
    if (m) m.innerHTML = '<div class="wrap"><div class="empty"><h1 style="font-size:2rem">We could not load this page</h1><p>' + esc(e.message) + '</p><button class="btn-p2g btn-p2g--forest" id="retryBtn" type="button">Try again</button></div></div>'; var rb = document.getElementById('retryBtn'); if (rb) rb.addEventListener('click', function () { location.reload(); });
  });
})();
