(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc;
  var f = document.getElementById('detailsForm');
  var startPick, destPick, dests = [], selected = {}, ackFar = {}, sug = null, step = 1;

  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  f.start_date.min = today(); f.end_date.min = today();
  startPick = ui.picker(f.start); destPick = ui.picker(f.destinations, { onChange: function (r) { if (r) { addDest(r); destPick.clear(); } } });

  function addDest(r) {
    if (dests.length >= 6) return ui.toast('You can add up to 6 destinations.', 'error');
    if (dests.some(function (d) { return d.name === r.name && d.lat === r.lat; })) return;
    dests.push({ name: r.name, lat: r.lat, lng: r.lng, destination_id: r.kind === 'destination' ? r.id : null }); drawDests(); sug = null;
  }
  function drawDests() {
    document.getElementById('destChips').innerHTML = dests.map(function (d, i) {
      return '<div class="dest-chip"><span>' + (i + 1) + '. ' + esc(d.name) + '</span><span class="cluster">' +
        (i > 0 ? '<button type="button" class="icon-btn icon-btn--plain" data-up="' + i + '" aria-label="Move ' + esc(d.name) + ' earlier" style="width:34px;height:34px">' + ui.icon('up') + '</button>' : '') +
        '<button type="button" class="icon-btn icon-btn--plain" data-rm="' + i + '" aria-label="Remove ' + esc(d.name) + '" style="width:34px;height:34px">' + ui.icon('x') + '</button></span></div>';
    }).join('');
    summary();
  }
  document.getElementById('destChips').addEventListener('click', function (e) {
    var u = e.target.closest('[data-up]'), r = e.target.closest('[data-rm]');
    if (u) { var i = +u.dataset.up, t = dests[i]; dests[i] = dests[i - 1]; dests[i - 1] = t; }
    else if (r) dests.splice(+r.dataset.rm, 1); else return;
    sug = null; drawDests();
  });
  function summary() {
    var s = startPick.get(), ids = Object.keys(selected).length, h = '';
    function line(a, b) { return '<div class="summary-line"><span>' + a + '</span><strong>' + b + '</strong></div>'; }
    if (s) h += line('From', esc(s.name));
    if (dests.length) h += line('To', dests.map(function (d) { return esc(d.name); }).join(', '));
    if (f.start_date.value && f.end_date.value) h += line('Dates', F.range(f.start_date.value, f.end_date.value));
    h += line('Travellers', f.travellers.value || '-'); if (f.budget.value) h += line('Budget', F.inr(f.budget.value));
    if (step > 1) h += line('Places chosen', ids);
    document.getElementById('summary').innerHTML = h;
  }
  f.addEventListener('input', summary); f.addEventListener('change', summary);
  f.start_date.addEventListener('change', function () { f.end_date.min = f.start_date.value || today(); if (f.end_date.value && f.end_date.value < f.start_date.value) f.end_date.value = f.start_date.value; });

  function go(n) {
    step = n;
    ['s1', 's2', 's3'].forEach(function (id, i) { document.getElementById(id).hidden = i + 1 !== n; });
    document.querySelectorAll('.stepper li').forEach(function (li) { var k = +li.dataset.step; li.classList.toggle('active', k === n); li.classList.toggle('done', k < n); });
    summary(); window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function validate() {
    var errors = {};
    if (!startPick.get()) errors.start = 'Choose a starting location from the suggestions.';
    if (!dests.length) errors.destinations = 'Add at least one destination.';
    if (!f.start_date.value) errors.start_date = 'Enter a start date.';
    if (!f.end_date.value) errors.end_date = 'Enter an end date.'; else if (f.start_date.value && f.end_date.value < f.start_date.value) errors.end_date = 'The end date cannot be before the start date.';
    if (!(+f.travellers.value >= 1)) errors.travellers = 'Enter at least 1 traveller.';
    if (!(+f.budget.value > 0)) errors.budget = 'Enter a budget greater than 0.';
    return errors;
  }
  f.addEventListener('submit', function (e) {
    e.preventDefault(); ui.clearErrors(f);
    var errors = validate(); if (Object.keys(errors).length) return ui.showErrors(f, { errors: errors });
    var btn = f.querySelector('button[type=submit]'); ui.busy(btn, true, 'Finding places');
    var s = startPick.get();
    P2G.api.post('/api/trips/suggest', { start: { lat: s.lat, lng: s.lng }, destinations: dests }).then(function (r) { sug = r; ui.busy(btn, false); drawSuggestions(); go(2); },
      function (err) { ui.busy(btn, false); ui.showErrors(f, err); });
  });

  function row(p, extra) {
    var d = p.destination;
    return '<label class="place-row' + (selected[p.id] ? ' selected' : '') + '" style="cursor:pointer"><span style="display:contents">' + ui.destPh(d && d.slug, p.category, p.name) + '</span><div><h4>' + esc(p.name) + '</h4><p>' + esc(d ? d.name : '') + ' · ' + F.cap(p.category) + ' · ' + (p.entry_fee ? F.inr(p.entry_fee) : 'Free') + ' · ' + p.visit_hours + ' h' + (extra || '') + '</p></div>' +
      '<span><input type="checkbox" class="form-check-input" data-pick="' + p.id + '"' + (selected[p.id] ? ' checked' : '') + ' aria-label="Include ' + esc(p.name) + '"></span></label>';
  }
  function section(title, note, list, extraFn) {
    if (!list.length) return '';
    return '<h2 class="section-title mt-4">' + title + '</h2>' + (note ? '<p class="muted small-note">' + note + '</p>' : '') + '<div class="place-list">' + list.map(function (p) { return row(p, extraFn ? extraFn(p) : ''); }).join('') + '</div>';
  }
  var known = {};
  function drawSuggestions() {
    [].concat(sug.nearby, sug.wishlist_near, sug.wishlist_far).forEach(function (p) { known[p.id] = p; });
    var shown = {}; var nearOnly = sug.nearby.filter(function (p) { return !p.community_posts && !p.in_wishlist; });
    var h = '<h2 class="section-title">Choose places</h2><p class="muted">Tick the places you want. You can rearrange them by day on the next screen.</p>';
    var wn = sug.wishlist_near;
    h += section('From your wishlist', 'Saved places along your route.', wn, function (p) { return ' · ' + p.distance_km + ' km from your route'; });
    var wnIds = {}; wn.forEach(function (p) { wnIds[p.id] = 1; });
    h += section('Popular with travellers', 'Places other travellers have posted about.', sug.community.filter(function (p) { return !wnIds[p.id]; }), function (p) { return ' · ' + p.community_posts + ' posts'; });
    var cIds = {}; sug.community.forEach(function (p) { cIds[p.id] = 1; });
    h += section('Near your destinations', 'Within about ' + 60 + ' km of a destination.', sug.nearby.filter(function (p) { return !wnIds[p.id] && !cIds[p.id]; }), function (p) { return ' · ' + p.distance_km + ' km away'; });
    if (sug.wishlist_far.length) h += section('Far from this route', 'These saved places are more than ' + sug.far_km + ' km from your route. You will be asked to confirm before they are added.', sug.wishlist_far, function (p) { return ' · ' + p.distance_km + ' km away'; });
    if (!sug.nearby.length && !wn.length && !sug.wishlist_far.length) h += ui.empty('No known places near these destinations', 'You can still create the trip and add places later from Discover.');
    document.getElementById('suggestions').innerHTML = h;
  }
  document.getElementById('suggestions').addEventListener('change', function (e) {
    var c = e.target.closest('[data-pick]'); if (!c) return; var id = +c.dataset.pick;
    if (c.checked) selected[id] = true; else { delete selected[id]; delete ackFar[id]; }
    c.closest('.place-row').classList.toggle('selected', c.checked); summary();
  });
  document.getElementById('back2').addEventListener('click', function () { go(1); });
  document.getElementById('back3').addEventListener('click', function () { go(2); });
  document.getElementById('to3').addEventListener('click', function () {
    var far = Object.keys(selected).filter(function (id) { return known[id] && known[id].distance_km > sug.far_km && !ackFar[id]; });
    if (!far.length) return review();
    ui.confirm({ title: 'Some places are far away', okText: 'Add them anyway', html: '<p>These places are more than ' + sug.far_km + ' km from your route and may add a lot of travel time:</p><ul>' + far.map(function (id) { return '<li>' + esc(known[id].name) + ' (' + known[id].distance_km + ' km)</li>'; }).join('') + '</ul>' }).then(function (ok) {
      if (!ok) return; far.forEach(function (id) { ackFar[id] = true; }); review();
    });
  });
  function review() {
    var ids = Object.keys(selected);
    document.getElementById('review').innerHTML = '<div class="summary-line"><span>Trip</span><strong>' + esc(f.title.value.trim() || 'Trip to ' + dests[0].name) + '</strong></div>' +
      '<div class="summary-line"><span>Route</span><strong>' + esc(startPick.get().name) + ' to ' + dests.map(function (d) { return esc(d.name); }).join(', ') + '</strong></div>' +
      '<div class="summary-line"><span>Dates</span><strong>' + F.range(f.start_date.value, f.end_date.value) + '</strong></div>' +
      '<div class="summary-line"><span>Travellers</span><strong>' + f.travellers.value + '</strong></div><div class="summary-line"><span>Budget</span><strong>' + F.inr(f.budget.value) + '</strong></div>' +
      '<div class="summary-line"><span>Places</span><strong>' + (ids.length ? ids.map(function (id) { return esc(known[id] ? known[id].name : id); }).join(', ') : 'None yet. You can add some later.') + '</strong></div>';
    document.getElementById('createErr').innerHTML = ''; go(3);
  }
  document.getElementById('create').addEventListener('click', function () {
    var btn = this, s = startPick.get();
    ui.busy(btn, true, 'Building route');
    P2G.api.post('/api/trips', { title: f.title.value.trim(), start: { name: s.name, lat: s.lat, lng: s.lng }, destinations: dests, start_date: f.start_date.value, end_date: f.end_date.value,
      travellers: +f.travellers.value, budget: +f.budget.value, place_ids: Object.keys(selected).map(Number), ack_far_place_ids: Object.keys(ackFar).map(Number) })
      .then(function (r) { location.href = 'itinerary.html?id=' + (r.trip ? r.trip.id : r.id); }, function (err) {
        ui.busy(btn, false);
        var box = document.getElementById('createErr');
        if (err.code === 'FAR_PLACE' && err.data && err.data.far) { err.data.far.forEach(function (x) { ackFar[x.id] = true; }); box.innerHTML = '<div class="form-alert form-alert--warn">Some places are far from your route. Press Create itinerary again to confirm adding them.</div>'; }
        else if (err.errors && Object.keys(err.errors).length) { box.innerHTML = '<div class="form-alert form-alert--error">' + esc(Object.keys(err.errors).map(function (k) { return err.errors[k]; }).join(' ')) + '</div>'; }
        else box.innerHTML = '<div class="form-alert form-alert--error">' + esc(err.message) + '</div>';
      });
  });

  // Prefill from ?dest=<slug> or ?place=<id>
  P2G.ready.then(function () {
    var slug = P2G.qs('dest'), pid = P2G.qs('place');
    if (slug) P2G.api.get('/api/destinations/' + encodeURIComponent(slug)).then(function (r) { addDest({ kind: 'destination', id: r.destination.id, name: r.destination.name, lat: r.destination.lat, lng: r.destination.lng }); }, function () {});
    if (pid) P2G.api.get('/api/places/' + encodeURIComponent(pid)).then(function (r) {
      var p = r.place, d = p.destination;
      if (d) P2G.api.get('/api/destinations/' + encodeURIComponent(d.slug)).then(function (x) { addDest({ kind: 'destination', id: x.destination.id, name: x.destination.name, lat: x.destination.lat, lng: x.destination.lng }); });
      else addDest({ kind: 'place', id: p.id, name: p.name, lat: p.lat, lng: p.lng });
      selected[p.id] = true; known[p.id] = p; summary();
    }, function () {});
  });
})();
