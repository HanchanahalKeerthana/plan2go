(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc, view = document.getElementById('view');
  var id = P2G.qs('id'), data = null;

  function flat() { var a = []; data.days.forEach(function (d) { d.places.forEach(function (p) { a.push(p); }); }); return a; }
  function payload() { return flat().map(function (p) { return { place_id: p.id, visit_day: p.visit_day, sequence_no: p.sequence_no }; }); }

  function costs(e) {
    if (!e) return '';
    var pct = Math.min(100, Math.round((e.travel_and_activities / (e.budget || 1)) * 100));
    return '<div class="panel mt-3"><h3 class="section-title" style="font-size:1.2rem">Estimated costs</h3><p class="small-note">Approximate. Based on ' + (e.distance_basis === 'road' ? 'road distance' : 'straight-line distance (may be lower than real driving)') + '.</p>' +
      '<div class="cost-row"><span>Transport (' + F.plural(e.assumptions.vehicles, 'vehicle') + ')</span><span>' + F.inr(e.transport) + '</span></div>' +
      '<div class="cost-row"><span>Entry fees</span><span>' + F.inr(e.activities) + '</span></div>' +
      '<div class="cost-row total"><span>Travel and activities</span><span>' + F.inr(e.travel_and_activities) + '</span></div>' +
      '<div class="budget-bar' + (e.budget_status === 'over' ? ' over' : '') + '" role="img" aria-label="' + pct + ' percent of budget used by travel and activities"><i style="width:' + pct + '%"></i></div>' +
      '<div class="cost-row"><span>Your budget</span><span>' + F.inr(e.budget) + '</span></div>' +
      (e.budget_status === 'over' ? '<p class="form-alert form-alert--warn mt-2" style="margin-bottom:0">About ' + F.inr(e.over_by) + ' over budget on travel and activities.</p>' : '<p class="form-alert form-alert--ok mt-2" style="margin-bottom:0">Travel and activities fit within your budget.</p>') +
      '<hr><div class="cost-row"><span>Stay (' + F.plural(e.assumptions.nights, 'night') + ', ' + F.plural(e.assumptions.rooms, 'room') + ')</span><span>' + F.inr(e.stay) + '</span></div>' +
      '<div class="cost-row"><span>Food</span><span>' + F.inr(e.food) + '</span></div>' +
      '<div class="cost-row total"><span>Estimated total</span><span>' + F.inr(e.total) + '</span></div>' +
      '<details class="mt-2"><summary class="small-note">Assumptions</summary><p class="small-note">' + F.inr(e.assumptions.transport_per_km_per_vehicle) + ' per km per vehicle (' + e.assumptions.seats_per_vehicle + ' seats), ' + F.inr(e.assumptions.stay_per_room_per_night) + ' per room per night (' + e.assumptions.guests_per_room + ' guests), ' + F.inr(e.assumptions.food_per_person_per_day) + ' per person per day for food. These are planning figures, not quotes.</p></details></div>';
  }

  function render() {
    var t = data.trip, r = data.route, road = r.basis === 'road', stops = flat(), idx = 0;
    var h = '<a href="my-trips.html" class="muted">&larr; My trips</a><div class="page-head mt-2"><div><h1>' + esc(t.title) + '</h1><p>' + esc(t.start.name) + ' to ' + t.destinations.map(function (d) { return esc(d.name); }).join(', ') + '<br>' + F.range(t.start_date, t.end_date) + ' · ' + F.plural(t.travellers, 'traveller') + ' · ' + (t.status === 'saved' ? 'Saved' : 'Draft') + '</p></div>' +
      '<div class="page-head__actions"><button class="btn-p2g btn-p2g--line" id="editBtn" type="button">Edit details</button><button class="btn-p2g btn-p2g--line" id="recalcBtn" type="button">Recalculate route</button>' +
      '<button class="btn-p2g btn-p2g--forest" id="saveBtn" type="button">' + (t.status === 'saved' ? 'Saved. Move to drafts' : 'Save trip') + '</button><button class="icon-btn icon-btn--plain" id="delBtn" type="button" aria-label="Delete trip">' + ui.icon('trash') + '</button></div></div><div class="route-rule"></div>';
    h += data.warnings.map(function (w) { return '<div class="form-alert form-alert--warn">' + esc(w.message) + '</div>'; }).join('');
    h += '<div class="cluster mb-3"><span class="' + (road ? 'badge-road' : 'badge-line') + '"><i class="dot"></i>' + (road ? 'Road distances' : 'Straight-line estimates') + '</span>' +
      '<span class="muted">Total ' + F.km(r.total_distance_m) + ' · ' + (r.total_duration_s === null ? 'driving time unavailable' : 'about ' + F.duration(r.total_duration_s) + ' driving') + '</span></div>';
    h += '<div class="itin-layout"><div>';
    var legIdx = 0;
    data.days.forEach(function (d) {
      h += '<section class="day-block"><div class="day-block__head"><h3 style="color:' + P2G.dayColor(d.day) + '">Day ' + d.day + ' <small class="muted" style="font-size:1rem">' + F.short(d.date) + '</small></h3><span class="day-block__meta">' + (d.places.length ? F.km(d.distance_m) + ' · ' + (d.duration_s === null ? 'time unavailable' : F.duration(d.duration_s)) : 'No stops') + '</span></div>';
      if (!d.places.length) h += '<div class="empty" style="padding:1rem">Nothing planned. Move a place here or add one.</div>';
      d.places.forEach(function (p, i) {
        var leg = r.legs[legIdx] || null; legIdx++;
        h += '<div class="stop__leg">' + (leg ? (esc(leg.from) + ' to ' + esc(leg.to) + ': ' + F.km(leg.distance_m) + (leg.duration_s === null ? '' : ', ' + F.duration(leg.duration_s)) + (road ? '' : ' (straight line)')) : '') + '</div>' +
          '<div class="stop"><span class="stop__n" style="background:' + P2G.dayColor(d.day) + '">' + (++idx) + '</span><div><h4><a href="place.html?id=' + p.id + '" style="color:inherit">' + esc(p.name) + '</a></h4><p>' + F.cap(p.category) + ' · ' + (p.entry_fee ? F.inr(p.entry_fee) : 'Free') + ' · ' + p.visit_hours + ' h</p></div>' +
          '<div class="stop__actions">' + (i > 0 ? '<button class="icon-btn icon-btn--plain" data-move="up" data-id="' + p.id + '" aria-label="Move ' + esc(p.name) + ' earlier">' + ui.icon('up') + '</button>' : '') +
          (i < d.places.length - 1 ? '<button class="icon-btn icon-btn--plain" data-move="down" data-id="' + p.id + '" aria-label="Move ' + esc(p.name) + ' later">' + ui.icon('down') + '</button>' : '') +
          '<label class="visually-hidden" for="dy' + p.id + '">Day for ' + esc(p.name) + '</label><select class="form-select" id="dy' + p.id + '" data-day="' + p.id + '" style="width:auto;min-height:34px;padding:.1rem .5rem;font-size:.8rem">' + data.days.map(function (x) { return '<option value="' + x.day + '"' + (x.day === d.day ? ' selected' : '') + '>Day ' + x.day + '</option>'; }).join('') + '</select>' +
          '<button class="icon-btn icon-btn--plain" data-remove="' + p.id + '" aria-label="Remove ' + esc(p.name) + '">' + ui.icon('x') + '</button></div></div>';
      });
      h += '</section>';
    });
    h += '<div class="panel"><h3 class="section-title" style="font-size:1.2rem">Add a place</h3><div class="search-bar"><label class="visually-hidden" for="addQ">Search places</label><input class="form-control" id="addQ" placeholder="Search places by name"></div><div id="addRes" class="place-list mt-2"></div>' +
      '<div class="mt-3"><button class="btn-p2g btn-p2g--line" id="autoBtn" type="button">Rearrange all places by distance</button></div></div>';
    h += '</div><div class="route-card" id="mapCol"><div id="map"></div>' + costs(data.estimate) + '</div></div>';
    view.innerHTML = h;
    P2G.routeMap(document.getElementById('map'), { geometry: r.geometry, stops: data.stops, start: t.start, basis: r.basis, tiles: (P2G.state.config || {}).tiles, label: 'Route map for ' + t.title });
    document.title = t.title + ' | Plan 2 Go';
  }

  function apply(promise, msg) { return promise.then(function (r) { data = r; render(); if (msg) ui.toast(msg); }, function (e) { ui.error(e); }); }
  function farRetry(fn) {
    return fn(false).catch(function (e) {
      if (e.code === 'FAR_PLACE' && e.data && e.data.far) {
        return ui.confirm({ title: 'This place is far away', okText: 'Add anyway', html: '<p>' + e.data.far.map(function (x) { return esc(x.name) + ' is about ' + x.km + ' km from your route'; }).join('<br>') + '. It may add a lot of travel time.</p>' }).then(function (ok) { if (!ok) throw null; return fn(true); });
      }
      throw e;
    });
  }
  function save(list) { return farRetry(function (ack) { return P2G.api.put('/api/trips/' + id + '/places', { places: list, ack_far_place_ids: ack ? list.map(function (x) { return x.place_id; }) : [] }); }); }

  view.addEventListener('click', function (e) {
    var mv = e.target.closest('[data-move]'), rm = e.target.closest('[data-remove]');
    if (mv) {
      var list = payload(), pid = +mv.dataset.id, me = list.filter(function (x) { return x.place_id === pid; })[0];
      var same = list.filter(function (x) { return x.visit_day === me.visit_day; }).sort(function (a, b) { return a.sequence_no - b.sequence_no; });
      var i = same.indexOf(me), j = mv.dataset.move === 'up' ? i - 1 : i + 1, o = same[j]; if (!o) return;
      var s = me.sequence_no; me.sequence_no = o.sequence_no; o.sequence_no = s;
      apply(save(list), 'Order updated'); return;
    }
    if (rm) { apply(P2G.api.del('/api/trips/' + id + '/places/' + rm.dataset.remove), 'Place removed'); return; }
    var b = e.target.closest('button'); if (!b) return;
    if (b.id === 'recalcBtn') { ui.busy(b, true, 'Recalculating'); apply(P2G.api.post('/api/trips/' + id + '/recalculate', { refresh: true }), 'Route recalculated'); }
    else if (b.id === 'saveBtn') { P2G.api.post('/api/trips/' + id + '/save', { status: data.trip.status === 'saved' ? 'draft' : 'saved' }).then(function (r) { data.trip.status = r.status; render(); ui.toast(r.status === 'saved' ? 'Trip saved' : 'Moved to drafts'); }, ui.error); }
    else if (b.id === 'delBtn') ui.confirm({ title: 'Delete this trip?', body: 'The itinerary and its route will be removed. This cannot be undone.', okText: 'Delete trip', danger: true }).then(function (ok) { if (ok) P2G.api.del('/api/trips/' + id).then(function () { location.href = 'my-trips.html'; }, ui.error); });
    else if (b.id === 'autoBtn') apply(P2G.api.put('/api/trips/' + id + '/places', { auto_arrange: true, place_ids: flat().map(function (p) { return p.id; }) }), 'Places rearranged');
    else if (b.id === 'editBtn') editDetails();
    else if (b.dataset.add) {
      var pid2 = +b.dataset.add; apply(farRetry(function (ack) { return P2G.api.post('/api/trips/' + id + '/places', { place_id: pid2, ack_far: ack }); }), 'Place added');
    }
  });
  view.addEventListener('change', function (e) {
    var s = e.target.closest('[data-day]'); if (!s) return;
    var list = payload(), pid = +s.dataset.day, me = list.filter(function (x) { return x.place_id === pid; })[0];
    me.visit_day = +s.value; me.sequence_no = 999; apply(save(list), 'Moved to day ' + s.value);
  });
  var timer;
  view.addEventListener('input', function (e) {
    if (e.target.id !== 'addQ') return; clearTimeout(timer); var q = e.target.value.trim(), box = document.getElementById('addRes');
    if (q.length < 2) { box.innerHTML = ''; return; }
    timer = setTimeout(function () {
      P2G.api.get('/api/places?q=' + encodeURIComponent(q) + '&limit=6').then(function (r) {
        var have = {}; flat().forEach(function (p) { have[p.id] = 1; });
        box.innerHTML = r.places.filter(function (p) { return !have[p.id]; }).map(function (p) { return '<div class="place-row" style="grid-template-columns:1fr auto"><div><h4>' + esc(p.name) + '</h4><p>' + esc(p.destination ? p.destination.name : '') + '</p></div><button class="btn-p2g btn-p2g--line" data-add="' + p.id + '">Add</button></div>'; }).join('') || '<p class="muted small-note">No matching places to add.</p>';
      }, function () {});
    }, 250);
  });

  function editDetails() {
    var t = data.trip;
    ui.prompt({ title: 'Edit trip details', okText: 'Save changes', html: '<div class="mb-3"><label class="form-label" for="eT">Trip name</label><input class="form-control" id="eT" maxlength="100" value="' + esc(t.title) + '"></div>' +
      '<div class="row g-2"><div class="col-6"><label class="form-label" for="eS">Start date</label><input class="form-control" id="eS" type="date" value="' + t.start_date + '"></div><div class="col-6"><label class="form-label" for="eE">End date</label><input class="form-control" id="eE" type="date" value="' + t.end_date + '"></div>' +
      '<div class="col-6"><label class="form-label" for="eN">Travellers</label><input class="form-control" id="eN" type="number" min="1" value="' + t.travellers + '"></div><div class="col-6"><label class="form-label" for="eB">Budget (INR)</label><input class="form-control" id="eB" type="number" min="1" value="' + t.budget + '"></div></div><div id="eErr" class="mt-2"></div>',
      collect: function (el) {
        var body = { title: el.querySelector('#eT').value.trim(), start: t.start, destinations: t.destinations, start_date: el.querySelector('#eS').value, end_date: el.querySelector('#eE').value, travellers: +el.querySelector('#eN').value, budget: +el.querySelector('#eB').value };
        P2G.api.put('/api/trips/' + id, body).then(function (r) { data = r; render(); ui.toast('Trip updated'); bootstrap.Modal.getInstance(el).hide(); }, function (err) {
          el.querySelector('#eErr').innerHTML = '<div class="form-alert form-alert--error">' + esc(err.errors ? Object.keys(err.errors).map(function (k) { return err.errors[k]; }).join(' ') : err.message) + '</div>';
        });
        return false;
      } });
  }

  P2G.ready.then(function () { return P2G.api.get('/api/trips/' + encodeURIComponent(id || '0')); }).then(function (r) { data = r; render(); },
    function (e) { view.innerHTML = ui.empty(e.status === 404 ? 'Trip not found' : 'Could not load this trip', e.message, '<a class="btn-p2g btn-p2g--forest" href="my-trips.html">My trips</a>'); });
})();
