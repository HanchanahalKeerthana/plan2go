(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc, f = document.getElementById('sf'), box = document.getElementById('list');
  var INT = ['Mountains', 'Beaches', 'Forests', 'Deserts', 'Heritage', 'Adventure', 'Food', 'Photography', 'Budget travel', 'Relaxed pace', 'Road trips', 'Wildlife'];
  var dests = [], editing = null, searches = [], pick;
  document.getElementById('ints').innerHTML = INT.map(function (p, i) { return '<input type="checkbox" id="si' + i + '" value="' + p + '"><label for="si' + i + '">' + p + '</label>'; }).join('');
  var t = new Date(); f.start_date.min = f.end_date.min = t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2);
  pick = ui.picker(f.destinations, { onChange: function (r) { if (r) { if (dests.length < 5 && dests.indexOf(r.name) < 0) dests.push(r.name); pick.clear(); chips(); } } });
  function chips() {
    document.getElementById('dchips').innerHTML = dests.map(function (d, i) { return '<span class="chip" style="background:var(--beige);color:var(--forest)">' + esc(d) + ' <button type="button" class="btn-close" style="font-size:.6rem" data-rm="' + i + '" aria-label="Remove ' + esc(d) + '"></button></span>'; }).join('');
  }
  document.getElementById('dchips').addEventListener('click', function (e) { var b = e.target.closest('[data-rm]'); if (b) { dests.splice(+b.dataset.rm, 1); chips(); } });

  function reset() { editing = null; dests = []; f.reset(); chips(); document.querySelectorAll('#ints input').forEach(function (c) { c.checked = false; }); document.getElementById('formTitle').textContent = 'New search'; document.getElementById('sbtn').textContent = 'Save search'; document.getElementById('cancelEdit').hidden = true; ui.clearErrors(f); }
  document.getElementById('cancelEdit').addEventListener('click', reset);
  function edit(s) {
    editing = s.id; dests = s.destinations.slice(); chips(); f.start_date.value = s.start_date; f.end_date.value = s.end_date; f.travel_style.value = s.travel_style || ''; f.notes.value = s.notes || '';
    document.querySelectorAll('#ints input').forEach(function (c) { c.checked = (s.interests || []).indexOf(c.value) > -1; });
    document.getElementById('formTitle').textContent = 'Edit search'; document.getElementById('sbtn').textContent = 'Save changes'; document.getElementById('cancelEdit').hidden = false; f.scrollIntoView({ behavior: 'smooth' });
  }
  function load() {
    return P2G.api.get('/api/companion-searches').then(function (r) {
      searches = r.searches;
      var gate = document.getElementById('gate');
      gate.innerHTML = !r.age_known ? '<div class="form-alert form-alert--warn">Add your date of birth to use companion search. <a href="profile.html">Open profile</a></div>' : (!r.eligible ? '<div class="form-alert form-alert--warn">Companion features are for travellers aged 18 and over.</div>' : '');
      box.innerHTML = searches.length ? searches.map(function (s) {
        return '<article class="panel mb-3"><div class="search-card"><div><h3 style="font-size:1.3rem;margin:0 0 .3rem">' + s.destinations.map(esc).join(', ') + '</h3><p class="muted mb-1">' + F.range(s.start_date, s.end_date) + (s.travel_style ? ' · ' + F.cap(s.travel_style) : '') + '</p>' +
          '<span class="chip" style="background:' + (s.status === 'active' ? 'var(--sage-soft)' : 'var(--beige)') + ';color:var(--forest)">' + ({ active: 'Active', found: 'Companion found', stopped: 'Stopped' })[s.status] + '</span>' + (s.status === 'active' ? ' <a href="companions.html?search=' + s.id + '">' + F.plural(s.match_count, 'match', 'matches') + '</a>' : '') + '</div>' +
          '<div class="cluster">' + (s.status === 'active' ? '<button class="btn-p2g btn-p2g--line" data-a="found" data-id="' + s.id + '">Found a companion</button><button class="btn-p2g btn-p2g--line" data-a="stop" data-id="' + s.id + '">Stop</button>' : '<button class="btn-p2g btn-p2g--line" data-a="reactivate" data-id="' + s.id + '">Reactivate</button>') +
          '<button class="icon-btn icon-btn--plain" data-edit="' + s.id + '" aria-label="Edit search">' + ui.icon('edit') + '</button><button class="icon-btn icon-btn--plain" data-del="' + s.id + '" aria-label="Delete search">' + ui.icon('trash') + '</button></div></div></article>';
      }).join('') : ui.empty('No searches yet', 'Create one to see travellers going to the same places.');
    }, function (e) { box.innerHTML = ui.empty('Could not load searches', e.message); });
  }
  box.addEventListener('click', function (e) {
    var a = e.target.closest('[data-a]'), ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (a) P2G.api.post('/api/companion-searches/' + a.dataset.id + '/status', { action: a.dataset.a }).then(function () { ui.toast('Search updated'); return load(); }, function (err) { ui.error(err); });
    else if (ed) edit(searches.filter(function (s) { return s.id === +ed.dataset.edit; })[0]);
    else if (del) ui.confirm({ title: 'Delete this search?', body: 'You will no longer appear in matches for it.', okText: 'Delete', danger: true }).then(function (ok) { if (ok) P2G.api.del('/api/companion-searches/' + del.dataset.del).then(function () { if (editing === +del.dataset.del) reset(); ui.toast('Search deleted'); return load(); }, ui.error); });
  });
  f.addEventListener('submit', function (e) {
    e.preventDefault(); ui.clearErrors(f);
    var body = { destinations: dests, start_date: f.start_date.value, end_date: f.end_date.value, travel_style: f.travel_style.value || null, notes: f.notes.value.trim(), interests: Array.prototype.map.call(document.querySelectorAll('#ints input:checked'), function (c) { return c.value; }) };
    var btn = document.getElementById('sbtn'); ui.busy(btn, true, 'Saving');
    (editing ? P2G.api.put('/api/companion-searches/' + editing, body) : P2G.api.post('/api/companion-searches', body)).then(function (r) {
      ui.busy(btn, false); ui.toast(r.matches_found ? 'Saved. ' + F.plural(r.matches_found, 'match', 'matches') + ' found.' : 'Search saved'); reset(); return load();
    }, function (err) { ui.busy(btn, false); ui.showErrors(f, err); if (err.code === 'SEARCH_OVERLAP') { var a = f.querySelector('.form-alert'); if (!a) { ui.showErrors(f, { message: err.message }); } else a.textContent = err.message; } else if (err.errors && err.errors.destinations) { var d = f.querySelector('[data-for=destinations]'); if (!d) { var x = document.createElement('div'); x.className = 'field-error'; x.textContent = err.errors.destinations; document.getElementById('dchips').after(x); } } });
  });
  P2G.ready.then(load);
})();
