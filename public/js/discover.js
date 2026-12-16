(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc, view = document.getElementById('view');
  var CATS = [['', 'All'], ['mountains', 'Mountains'], ['beaches', 'Beaches'], ['forests', 'Forests'], ['deserts', 'Deserts'], ['heritage', 'Heritage'], ['city', 'Cities']];
  var state = { category: P2G.qs('category') || '', q: '' };

  function list() {
    view.innerHTML = '<div class="page-head"><div><h1>Discover</h1><p>Destinations across India with places worth a stop. Distances and costs are worked out when you plan a trip.</p></div></div><div class="route-rule"></div>' +
      '<div class="row-between mb-3"><div class="p2g-tabs" role="tablist" aria-label="Category" id="cats" style="margin:0">' + CATS.map(function (c) { return '<button type="button" role="tab" data-cat="' + c[0] + '" aria-selected="' + (state.category === c[0]) + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      '<form class="search-bar" id="sf" role="search"><label class="visually-hidden" for="q">Search destinations</label><input class="form-control" id="q" placeholder="Search destinations or states" value="' + esc(state.q) + '"></form></div><div id="grid"></div>';
    document.getElementById('cats').addEventListener('click', function (e) { var b = e.target.closest('[data-cat]'); if (!b) return; state.category = b.dataset.cat; history.replaceState(null, '', state.category ? '?category=' + state.category : 'discover.html'); document.querySelectorAll('#cats button').forEach(function (x) { x.setAttribute('aria-selected', x === b); }); load(); });
    var t; document.getElementById('q').addEventListener('input', function (e) { clearTimeout(t); state.q = e.target.value.trim(); t = setTimeout(load, 250); });
    document.getElementById('sf').addEventListener('submit', function (e) { e.preventDefault(); });
    load();
  }
  function load() {
    var grid = document.getElementById('grid');
    P2G.api.get('/api/destinations?category=' + encodeURIComponent(state.category) + '&q=' + encodeURIComponent(state.q)).then(function (r) {
      grid.innerHTML = r.destinations.length ? '<div class="tile-grid">' + r.destinations.map(function (d) {
        return '<a class="tile" href="discover.html?place=' + encodeURIComponent(d.slug) + '">' + ui.destPh(d.slug, d.category, d.name) + '<div class="tile__top"><span class="chip">' + F.cap(d.category) + '</span></div><div class="tile__text"><h3>' + esc(d.name) + '</h3><p>' + esc(d.state || '') + ' · ' + F.plural(d.place_count, 'place') + '</p></div></a>';
      }).join('') + '</div>' : ui.empty('No destinations match', 'Try a different category or search term.');
    }, function (e) { grid.innerHTML = ui.empty('Could not load destinations', e.message); });
  }

  function detail(slug) {
    P2G.api.get('/api/destinations/' + encodeURIComponent(slug)).then(function (r) {
      var d = r.destination; document.title = d.name + ' | Plan 2 Go';
      var h = '<a href="discover.html" class="muted">&larr; All destinations</a><div class="detail-hero mt-3">' + ui.destPh(d.slug, d.category, d.name) + '<div class="detail-hero__text"><span class="chip">' + F.cap(d.category) + '</span><h1>' + esc(d.name) + '</h1><p>' + esc(d.state || '') + '</p></div></div>' +
        '<div class="row-between my-4"><p class="muted" style="max-width:62ch;margin:0">' + esc(d.description || '') + '</p><a class="btn-p2g btn-p2g--forest" href="trip-planner.html?dest=' + encodeURIComponent(d.slug) + '">Plan a trip here</a></div>' +
        '<h2 class="section-title">Places in ' + esc(d.name) + '</h2>';
      h += r.places.length ? '<div class="place-list" id="places">' + r.places.map(function (p) {
        return '<div class="place-row">' + ui.destPh(d.slug, p.category, p.name) + '<div><h4><a href="place.html?id=' + p.id + '" style="color:inherit">' + esc(p.name) + '</a></h4><p>' + F.cap(p.category) + ' · ' + (p.entry_fee ? F.inr(p.entry_fee) + ' entry' : 'Free entry') + ' · about ' + p.visit_hours + ' h' + (p.is_seed ? ' · sample data' : '') + '</p></div>' + P2G.wishBtn(p, 'icon-btn icon-btn--plain') + '</div>';
      }).join('') + '</div>' : ui.empty('No places yet', 'Places for this destination have not been added.');
      h += '<h2 class="section-title mt-5">Shared by travellers</h2><div id="posts">' + (r.posts.length ? '<div class="feed" style="max-width:none;grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">' + r.posts.map(P2G.postCard).join('') + '</div>' : ui.empty('No community posts here yet', 'Be the first to share a photo from this destination.', '<a class="btn-p2g btn-p2g--line" href="create-post.html">Create a post</a>')) + '</div>';
      view.innerHTML = h;
      var by = {}; r.posts.forEach(function (p) { by[p.id] = p; }); P2G.bindPosts(view, by);
      view.addEventListener('click', function (e) { var b = e.target.closest('[data-wish]'); if (b) P2G.toggleWish(b, +b.dataset.wish); });
    }, function (e) { view.innerHTML = ui.empty(e.status === 404 ? 'Destination not found' : 'Could not load this destination', e.message, '<a class="btn-p2g btn-p2g--forest" href="discover.html">Back to Discover</a>'); });
  }
  P2G.ready.then(function () { var s = P2G.qs('place'); if (s) detail(s); else list(); });
})();
