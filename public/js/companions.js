(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc, view = document.getElementById('view'), searches = [], current = null, matches = [];
  function head() {
    return '<div class="row-between mb-3"><div class="p2g-tabs" id="stabs" role="tablist" aria-label="Your searches" style="margin:0">' + searches.map(function (s) { return '<button type="button" role="tab" data-s="' + s.id + '" aria-selected="' + (s.id === current) + '">' + esc(s.destinations.join(', ')) + ' · ' + F.short(s.start_date) + '</button>'; }).join('') + '</div></div>';
  }
  function card(m) {
    var u = m.user, c = m.compatibility, b = c.breakdown, s = m.search, k = m.connection;
    function bar(l, v, max) { return '<div class="bar-mini"><span>' + l + '</span><i><b style="width:' + Math.round(v / max * 100) + '%"></b></i><span>' + v + '</span></div>'; }
    var action;
    if (k && k.status === 'accepted') action = '<a class="btn-p2g btn-p2g--forest" href="connections.html?c=' + k.id + '">Open chat</a>';
    else if (k && k.direction === 'incoming') action = '<a class="btn-p2g btn-p2g--forest" href="connections.html">Respond to request</a>';
    else if (k) action = '<span class="chip" style="background:var(--beige);color:var(--forest)">Request sent</span>';
    else action = '<button class="btn-p2g btn-p2g--forest" data-req="' + s.id + '">Send request</button>';
    return '<article class="traveller"><div class="traveller__photo">' + ui.ph('person', u.photo || 'assets/images/profiles/default-avatar.jpg', u.username) + '<span class="traveller__score">' + c.score + '% match</span></div><div class="traveller__body"><h3>' + esc(u.username) + (u.age ? ', ' + u.age : '') + '</h3>' +
      '<dl class="traveller__facts"><div><dt>From</dt><dd>' + esc(u.home_city || 'Not shared') + '</dd></div><div><dt>Going to</dt><dd>' + s.destinations.map(esc).join(', ') + '</dd></div><div><dt>Dates</dt><dd>' + F.range(s.start_date, s.end_date) + ' (' + F.plural(c.overlap_days, 'day') + ' overlap)</dd></div>' +
      (s.travel_style ? '<div><dt>Style</dt><dd>' + F.cap(s.travel_style) + '</dd></div>' : '') + (c.shared_interests.length ? '<div><dt>In common</dt><dd>' + c.shared_interests.map(esc).join(', ') + '</dd></div>' : '') + '</dl>' +
      (u.bio ? '<p class="small-note" style="margin:0">' + esc(u.bio) + '</p>' : '') +
      '<details><summary class="small-note">Why this match</summary>' + bar('Destinations', b.destinations, 40) + bar('Dates', b.dates, 30) + bar('Interests', b.interests, 20) + bar('Style', b.style, 10) + '</details>' +
      '<div class="traveller__foot">' + action + '<button class="icon-btn icon-btn--plain" data-block="' + u.id + '" data-name="' + esc(u.username) + '" aria-label="Block ' + esc(u.username) + '">' + ui.icon('ban') + '</button><button class="icon-btn icon-btn--plain" data-report="' + u.id + '" aria-label="Report ' + esc(u.username) + '">' + ui.icon('flag') + '</button></div></div></article>';
  }
  function loadMatches() {
    var box = document.getElementById('matches'); ui.loading(box, 'Finding travellers');
    P2G.api.get('/api/companion-searches/' + current + '/matches').then(function (r) {
      matches = r.matches;
      box.innerHTML = matches.length ? '<div class="traveller-grid">' + matches.map(card).join('') + '</div>' : ui.empty('No matches yet', 'We will notify you when someone with overlapping dates adds a search for the same destination.');
    }, function (e) { box.innerHTML = ui.empty('Could not load matches', e.message); });
  }
  function draw() { view.innerHTML = head() + '<div id="matches"></div>'; loadMatches(); }
  view.addEventListener('click', function (e) {
    var t = e.target.closest('[data-s]'), rq = e.target.closest('[data-req]'), bl = e.target.closest('[data-block]'), rp = e.target.closest('[data-report]');
    if (t) { current = +t.dataset.s; document.querySelectorAll('#stabs button').forEach(function (x) { x.setAttribute('aria-selected', x === t); }); loadMatches(); }
    else if (rq) { rq.disabled = true; P2G.api.post('/api/connections', { sender_search_id: current, receiver_search_id: +rq.dataset.req }).then(function () { ui.toast('Request sent'); loadMatches(); }, function (err) { rq.disabled = false; ui.error(err); }); }
    else if (bl) ui.confirm({ title: 'Block ' + bl.dataset.name + '?', body: 'You will no longer see each other in matches, and any chat is closed.', okText: 'Block', danger: true }).then(function (ok) { if (ok) P2G.api.post('/api/blocks', { user_id: +bl.dataset.block }).then(function () { ui.toast('Blocked'); loadMatches(); }, ui.error); });
    else if (rp) P2G.report({ user_id: +rp.dataset.report, title: 'Report this traveller' });
  });
  P2G.ready.then(function () {
    if (!P2G.state.user) { view.innerHTML = ui.empty('Log in to find companions', 'Create an account, add your date of birth and a travel search to see matches.', '<a class="btn-p2g btn-p2g--forest" href="login.html?next=companions.html">Log in</a> <a class="btn-p2g btn-p2g--line" href="register.html">Create account</a>'); return; }
    return P2G.api.get('/api/companion-searches').then(function (r) {
      if (!r.age_known) { view.innerHTML = ui.empty('Add your date of birth first', 'Companion matching is for travellers aged 18 and over.', '<a class="btn-p2g btn-p2g--forest" href="profile.html">Open profile</a>'); return; }
      if (!r.eligible) { view.innerHTML = ui.empty('Companion features are for ages 18 and over', 'You can still plan trips and use the community.'); return; }
      searches = r.searches.filter(function (s) { return s.status === 'active'; });
      if (!searches.length) { view.innerHTML = ui.empty('No active searches', 'Add where and when you are travelling to see matching travellers.', '<a class="btn-p2g btn-p2g--forest" href="companion-search.html">Create a search</a>'); return; }
      var want = +P2G.qs('search'); current = searches.some(function (s) { return s.id === want; }) ? want : searches[0].id; draw();
    }, function (e) { view.innerHTML = ui.empty('Could not load', e.message); });
  });
})();
