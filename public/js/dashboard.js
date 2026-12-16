(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc, root = document.getElementById('dash');
  function tripCard(t, big) {
    var dest = t.destinations.map(function (d) { return d.name; }).join(', ') || 'Your trip';
    var slug = t.destinations[0] && t.destinations[0].slug;
    return '<a class="' + (big ? 'hero-trip' : 'mini-trip') + '" href="itinerary.html?id=' + t.id + '" style="text-decoration:none;color:inherit">' +
      (big ? (slug ? ui.destPh(slug, 'mountains', dest) : ui.tripPh(t.id, 'mountains', dest)) : '') +
      '<div class="' + (big ? 'hero-trip__panel glass' : '') + '"><h' + (big ? 2 : 3) + '>' + esc(t.title) + '</h' + (big ? 2 : 3) + '><p>' + esc(dest) + '<br>' + F.range(t.start_date, t.end_date) + ' · ' + F.plural(t.place_count, 'place') +
      (t.distance_m ? ' · ' + F.km(t.distance_m) + (t.basis === 'road' ? ' by road' : ' (straight-line estimate)') : '') + '</p>' + (big ? '<span class="btn-p2g btn-p2g--light">Open itinerary</span>' : '') + '</div></a>';
  }
  P2G.ready.then(function () { return P2G.api.get('/api/dashboard'); }).then(function (d) {
    document.getElementById('hello').textContent = 'Welcome back, ' + d.user.username;
    var h = '';
    if (!d.user.profile_complete) h += '<div class="form-alert form-alert--warn">Add your date of birth to unlock companion matching. <a href="profile.html">Complete your profile</a></div>';
    // upcoming
    h += '<section class="mb-5"><h2 class="section-title">Upcoming trips</h2>';
    if (!d.upcoming_trips.length) h += ui.empty('No upcoming trips', 'Pick a start point and a few destinations and we will build a day-wise route.', '<a class="btn-p2g btn-p2g--forest" href="trip-planner.html">Plan a trip</a>');
    else {
      h += tripCard(d.upcoming_trips[0], true);
      if (d.upcoming_trips.length > 1) h += '<div class="row g-3 mt-1">' + d.upcoming_trips.slice(1).map(function (t) { return '<div class="col-md-6">' + tripCard(t) + '</div>'; }).join('') + '</div>';
    }
    h += '</section>';
    // companions
    var c = d.companions;
    h += '<section class="mb-5"><h2 class="section-title">Companions</h2>' + (c.eligible ? '<div class="stat-row"><a class="stat" href="companions.html"><b>' + c.new_matches + '</b><span>New ' + (c.new_matches === 1 ? 'match' : 'matches') + '</span></a><a class="stat" href="connections.html"><b>' + c.requests_waiting + '</b><span>' + (c.requests_waiting === 1 ? 'Request' : 'Requests') + ' waiting</span></a><a class="stat" href="companion-search.html"><b>' + c.active_searches + '</b><span>Active ' + (c.active_searches === 1 ? 'search' : 'searches') + '</span></a></div>'
      : '<div class="form-alert form-alert--warn">Companion features are for travellers aged 18 and over. <a href="profile.html">Add your date of birth</a></div>') + '</section>';
    // recent + saved
    h += '<div class="row g-4 mb-5"><div class="col-lg-6"><h2 class="section-title">Recently viewed</h2>';
    if (!d.recent_places.length) h += ui.empty('Nothing viewed yet', 'Places you open will show up here.', '<a class="btn-p2g btn-p2g--line" href="discover.html">Browse destinations</a>');
    else h += '<div class="place-list">' + d.recent_places.map(function (r) {
      var href = r.kind === 'destination' ? 'discover.html?place=' + encodeURIComponent(r.slug) : 'place.html?id=' + r.place_id;
      return '<a class="place-row" href="' + href + '" style="text-decoration:none;color:inherit">' + ui.destPh(r.slug, r.category, r.name) + '<div><h4>' + esc(r.name) + '</h4><p>' + esc(r.subtitle || '') + '</p></div></a>';
    }).join('') + '</div>';
    h += '</div><div class="col-lg-6"><div class="row-between"><h2 class="section-title">Saved places</h2><a href="wishlist.html">All ' + d.saved.total + '</a></div>';
    if (!d.saved.places.length) h += ui.empty('No saved places', 'Tap the heart on any place to keep it for later.', '<a class="btn-p2g btn-p2g--line" href="discover.html">Find places</a>');
    else h += '<div class="place-list">' + d.saved.places.map(function (p) {
      return '<a class="place-row" href="place.html?id=' + p.id + '" style="text-decoration:none;color:inherit">' + ui.destPh(p.dest_slug, p.category, p.name) + '<div><h4>' + esc(p.name) + '</h4><p>' + esc(p.dest_name || '') + '</p></div></a>';
    }).join('') + '</div>';
    h += '</div></div>';
    // inspiration + activity
    h += '<div class="row g-4"><div class="col-lg-6"><h2 class="section-title">From the community</h2>';
    if (d.inspiration) { var p = d.inspiration, im = p.images && p.images[0];
      h += '<a class="post-card" href="community.html#post-' + p.id + '" style="text-decoration:none;color:inherit;display:block">' + ui.postPh(im, 'community', p.caption, 'post-card__img') + '<div class="post-card__body"><p>' + esc(p.caption || '') + '</p><small class="muted">by ' + esc(p.author.username) + (p.place ? ' · ' + esc(p.place.name) : '') + '</small></div></a>';
    } else h += ui.empty('No posts yet', 'Share a place you have visited.', '<a class="btn-p2g btn-p2g--line" href="create-post.html">Create a post</a>');
    h += '</div><div class="col-lg-6"><div class="row-between"><h2 class="section-title">Recent activity</h2><a href="notifications.html">All notifications</a></div>';
    if (!d.notifications.length) h += ui.empty('All quiet', 'Matches, requests and messages will appear here.');
    else h += '<div class="note-list">' + d.notifications.map(function (n) { return '<a class="note' + (n.is_read ? '' : ' unread') + '" href="' + esc(n.link || 'notifications.html') + '" style="grid-template-columns:44px 1fr"><span class="note__icon">' + ui.icon(n.type === 'message' ? 'chat' : n.type === 'match' ? 'users' : n.type === 'accepted' ? 'check' : n.type === 'request' ? 'send' : 'bell') + '</span><div><p>' + esc(n.message) + '</p><time>' + F.ago(n.created_at) + '</time></div></a>'; }).join('') + '</div>';
    h += '</div></div>';
    root.innerHTML = h;
  }).catch(function (e) { root.innerHTML = ui.empty('Could not load the dashboard', e.message); });
})();
