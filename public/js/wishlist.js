(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc, box = document.getElementById('list');
  function render(places) {
    box.innerHTML = places.length ? '<div class="place-list">' + places.map(function (p) {
      var d = p.destination;
      return '<div class="place-row" data-row="' + p.id + '">' + ui.destPh(d && d.slug, p.category, p.name) + '<div><h4><a href="place.html?id=' + p.id + '" style="color:inherit">' + esc(p.name) + '</a></h4><p>' + esc(d ? d.name : '') + ' · ' + F.cap(p.category) + ' · saved ' + F.ago(p.saved_at) + '</p></div>' +
        '<div class="cluster"><a class="btn-p2g btn-p2g--line" href="trip-planner.html?place=' + p.id + '">Add to trip</a><button type="button" class="icon-btn icon-btn--plain" data-remove="' + p.id + '" aria-label="Remove ' + esc(p.name) + ' from wishlist">' + ui.icon('trash') + '</button></div></div>';
    }).join('') + '</div>' : ui.empty('Your wishlist is empty', 'Tap the heart on any place to save it here.', '<a class="btn-p2g btn-p2g--forest" href="discover.html">Discover places</a>');
  }
  var data = [];
  P2G.ready.then(function () { return P2G.api.get('/api/wishlist'); }).then(function (r) { data = r.places; render(data); }, function (e) { box.innerHTML = ui.empty('Could not load your wishlist', e.message); });
  box.addEventListener('click', function (e) {
    var b = e.target.closest('[data-remove]'); if (!b) return;
    P2G.api.del('/api/wishlist/' + b.dataset.remove).then(function () { data = data.filter(function (p) { return p.id !== +b.dataset.remove; }); render(data); ui.toast('Removed from wishlist'); }, ui.error);
  });
})();
