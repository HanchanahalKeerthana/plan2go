(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc, view = document.getElementById('view');
  P2G.ready.then(function () { return P2G.api.get('/api/places/' + encodeURIComponent(P2G.qs('id') || '0')); }).then(function (r) {
    var p = r.place, d = p.destination; document.title = p.name + ' | Plan 2 Go';
    var h = '<a href="' + (d ? 'discover.html?place=' + encodeURIComponent(d.slug) : 'discover.html') + '" class="muted">&larr; ' + (d ? esc(d.name) : 'Discover') + '</a>' +
      '<div class="detail-hero mt-3">' + ui.destPh(d && d.slug, p.category, p.name) + '<div class="detail-hero__text"><span class="chip">' + F.cap(p.category) + '</span><h1>' + esc(p.name) + '</h1><p>' + esc(d ? d.name + (d.state ? ', ' + d.state : '') : '') + '</p></div></div>' +
      '<div class="row g-4 mt-1"><div class="col-lg-8"><p style="max-width:62ch">' + esc(p.description || '') + '</p>' +
      '<div class="stat-row"><div class="stat"><b>' + (p.entry_fee ? F.inr(p.entry_fee) : 'Free') + '</b><span>Entry per person (approx.)</span></div><div class="stat"><b>' + p.visit_hours + ' h</b><span>Suggested visit time</span></div><div class="stat"><b>' + p.community_posts + '</b><span>Community posts</span></div></div>' +
      (p.is_seed ? '<p class="small-note mt-2">Sample data for development. Fees and timings are approximate.</p>' : '') + '</div>' +
      '<div class="col-lg-4"><div class="panel"><div class="cluster">' + P2G.wishBtn(p, 'btn-p2g btn-p2g--line like-btn-lg') + '<a class="btn-p2g btn-p2g--forest" href="trip-planner.html?place=' + p.id + '">Add to a trip</a></div>' + (p.address ? '<p class="small-note mt-3">' + esc(p.address) + '</p>' : '') + '</div></div></div>';
    if (r.nearby && r.nearby.length) h += '<h2 class="section-title mt-5">Nearby</h2><div class="place-list">' + r.nearby.map(function (n) { return '<a class="place-row" href="place.html?id=' + n.id + '" style="text-decoration:none;color:inherit">' + ui.destPh(n.destination && n.destination.slug, n.category, n.name) + '<div><h4>' + esc(n.name) + '</h4><p>' + F.cap(n.category) + '</p></div></a>'; }).join('') + '</div>';
    h += '<h2 class="section-title mt-5">Shared by travellers</h2>' + (r.posts.length ? '<div class="feed" style="max-width:none;grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">' + r.posts.map(P2G.postCard).join('') + '</div>' : ui.empty('No posts for this place yet', 'Visited it? Share a photo.', '<a class="btn-p2g btn-p2g--line" href="create-post.html?place=' + p.id + '">Create a post</a>'));
    view.innerHTML = h;
    var by = {}; r.posts.forEach(function (x) { by[x.id] = x; }); P2G.bindPosts(view, by);
    view.addEventListener('click', function (e) { var b = e.target.closest('[data-wish]'); if (b) P2G.toggleWish(b, +b.dataset.wish); });
  }, function (e) { view.innerHTML = ui.empty(e.status === 404 ? 'Place not found' : 'Could not load this place', e.message, '<a class="btn-p2g btn-p2g--forest" href="discover.html">Back to Discover</a>'); });
})();
