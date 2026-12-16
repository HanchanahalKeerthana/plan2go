(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc, box = document.getElementById('list'), all = [], filter = 'all';
  function today() { return new Date().toISOString().slice(0, 10); }
  function render() {
    var t = today(), list = all.filter(function (x) { return filter === 'all' || (filter === 'upcoming' && x.end_date >= t) || (filter === 'past' && x.end_date < t) || (filter === 'draft' && x.status === 'draft'); });
    box.innerHTML = list.length ? '<div class="tile-grid tile-grid--lg">' + list.map(function (x) {
      var d = x.destinations[0];
      return '<article class="tile tile--wide" data-trip="' + x.id + '"><a href="itinerary.html?id=' + x.id + '" style="position:absolute;inset:0;z-index:2" aria-label="Open ' + esc(x.title) + '"></a>' + (d && d.slug ? ui.destPh(d.slug, 'mountains', x.title) : ui.tripPh(x.id, 'mountains', x.title)) +
        '<div class="tile__top"><span class="chip">' + (x.status === 'saved' ? 'Saved' : 'Draft') + '</span>' + (x.budget_status === 'over' ? '<span class="chip">Over budget</span>' : '') + '</div>' +
        '<div class="tile__text"><h3>' + esc(x.title) + '</h3><p>' + F.range(x.start_date, x.end_date) + ' · ' + F.plural(x.place_count, 'place') + (x.distance_m ? ' · ' + F.km(x.distance_m) + (x.basis === 'road' ? '' : ' est.') : '') + '</p></div></article>';
    }).join('') + '</div>' : ui.empty(all.length ? 'No trips in this view' : 'No trips yet', all.length ? 'Try another filter.' : 'Plan your first trip and it will be saved here.', '<a class="btn-p2g btn-p2g--forest" href="trip-planner.html">Plan a trip</a>');
  }
  document.getElementById('tabs').addEventListener('click', function (e) { var b = e.target.closest('[data-f]'); if (!b) return; filter = b.dataset.f; document.querySelectorAll('#tabs button').forEach(function (x) { x.setAttribute('aria-selected', x === b); }); render(); });
  P2G.ready.then(function () { return P2G.api.get('/api/trips'); }).then(function (r) { all = r.trips; render(); }, function (e) { box.innerHTML = ui.empty('Could not load your trips', e.message); });
})();
