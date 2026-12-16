(function () {
  var P2G = window.P2G, ui = P2G.ui, esc = P2G.fmt.esc;
  var PREFS = ['Mountains', 'Beaches', 'Forests', 'Deserts', 'Heritage', 'Adventure', 'Food', 'Photography', 'Budget travel', 'Relaxed pace', 'Road trips', 'Wildlife'];
  var f = document.getElementById('profileForm'), pf = document.getElementById('pwForm'), file = document.getElementById('photoFile');
  document.getElementById('prefs').innerHTML = PREFS.map(function (p, i) { return '<input type="checkbox" id="pf' + i + '" value="' + p + '"><label for="pf' + i + '">' + p + '</label>'; }).join('');
  function load() {
    return P2G.api.get('/api/profile').then(function (r) {
      var p = r.profile;
      f.username.value = p.username; document.getElementById('email').value = p.email; f.date_of_birth.value = p.date_of_birth || '';
      f.gender.value = p.gender || ''; f.home_city.value = p.home_city || ''; f.bio.value = p.bio || '';
      document.querySelectorAll('#prefs input').forEach(function (c) { c.checked = (p.preferences || []).indexOf(c.value) > -1; });
      document.getElementById('avatarBox').innerHTML = ui.avatar(p, 'lg');
      document.getElementById('photoDel').hidden = !p.photo;
    });
  }
  function blocked() {
    var box = document.getElementById('blocked');
    return P2G.api.get('/api/blocks').then(function (r) {
      var list = r.blocks || r.users || [];
      box.innerHTML = list.length ? list.map(function (u) { return '<div class="place-row" style="grid-template-columns:48px 1fr auto">' + ui.avatar(u) + '<div><h4>' + esc(u.username) + '</h4></div><button class="btn-p2g btn-p2g--line" data-unblock="' + u.id + '">Unblock</button></div>'; }).join('') : '<p class="muted">You have not blocked anyone.</p>';
    });
  }
  P2G.ready.then(function () {
    if (P2G.qs('welcome')) document.getElementById('welcome').innerHTML = '<div class="form-alert form-alert--ok">Welcome to Plan 2 Go. Add your date of birth and interests so companion matching works for you.</div>';
    return Promise.all([load(), blocked()]);
  }).catch(ui.error);
  f.addEventListener('submit', function (e) {
    e.preventDefault(); ui.clearErrors(f);
    var btn = f.querySelector('button[type=submit]'); ui.busy(btn, true, 'Saving');
    P2G.api.put('/api/profile', { username: f.username.value.trim(), date_of_birth: f.date_of_birth.value || null, gender: f.gender.value, home_city: f.home_city.value.trim(),
      bio: f.bio.value.trim(), preferences: Array.prototype.map.call(document.querySelectorAll('#prefs input:checked'), function (c) { return c.value; }) })
      .then(function () { ui.busy(btn, false); ui.toast('Profile saved'); }, function (err) { ui.busy(btn, false); ui.showErrors(f, err); });
  });
  pf.addEventListener('submit', function (e) {
    e.preventDefault(); ui.clearErrors(pf);
    if (pf.new_password.value !== pf.confirm_password.value) { ui.showErrors(pf, { errors: { confirm_password: 'The two passwords do not match.' } }); return; }
    var btn = pf.querySelector('button[type=submit]'); ui.busy(btn, true, 'Changing');
    P2G.api.post('/api/auth/change-password', { current_password: pf.current_password.value, new_password: pf.new_password.value, confirm_password: pf.confirm_password.value })
      .then(function () { ui.busy(btn, false); pf.reset(); ui.toast('Password changed'); }, function (err) { ui.busy(btn, false); ui.showErrors(pf, err); });
  });
  document.getElementById('photoBtn').addEventListener('click', function () { file.click(); });
  file.addEventListener('change', function () {
    if (!file.files[0]) return;
    var fd = new FormData(); fd.append('photo', file.files[0]);
    P2G.api.upload('POST', '/api/profile/photo', fd).then(function () { ui.toast('Photo updated'); return load(); }, ui.error); file.value = '';
  });
  document.getElementById('photoDel').addEventListener('click', function () { P2G.api.del('/api/profile/photo').then(function () { ui.toast('Photo removed'); return load(); }, ui.error); });
  document.getElementById('blocked').addEventListener('click', function (e) {
    var b = e.target.closest('[data-unblock]'); if (!b) return;
    P2G.api.del('/api/blocks/' + b.dataset.unblock).then(function () { ui.toast('Unblocked'); return blocked(); }, ui.error);
  });
})();
