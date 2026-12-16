(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc, panel = document.getElementById('panel'), tab = 'reports', rstatus = 'open';
  function stats() {
    P2G.api.get('/api/admin/stats').then(function (s) {
      var L = [['users', 'Users'], ['suspended', 'Suspended'], ['posts', 'Posts'], ['trips', 'Trips'], ['active_searches', 'Active searches'], ['open_reports', 'Open reports']];
      document.getElementById('stats').innerHTML = L.map(function (l) { return '<div class="stat"><b>' + s[l[0]] + '</b><span>' + l[1] + '</span></div>'; }).join('');
    }, ui.error);
  }
  function reports() {
    ui.loading(panel);
    P2G.api.get('/api/admin/reports?status=' + rstatus).then(function (r) {
      var h = '<div class="p2g-tabs" id="rs">' + ['open', 'resolved', 'dismissed'].map(function (s) { return '<button type="button" data-rs="' + s + '" aria-selected="' + (s === rstatus) + '">' + F.cap(s) + '</button>'; }).join('') + '</div>';
      h += r.reports.length ? '<div class="table-wrap"><table class="p2g-table"><thead><tr><th>Reported</th><th>Reason</th><th>By</th><th>When</th><th>Actions</th></tr></thead><tbody>' + r.reports.map(function (x) {
        return '<tr><td>' + (x.post_id ? 'Post #' + x.post_id + (x.place_name ? ' at ' + esc(x.place_name) : '') + '<br><small class="muted">' + esc((x.caption || '').slice(0, 80)) + '</small>' : 'User ' + esc(x.target || '') + (x.target_suspended ? ' (suspended)' : '')) + '</td><td>' + esc(x.reason) + (x.details ? '<br><small class="muted">' + esc(x.details) + '</small>' : '') + '</td><td>' + esc(x.reporter) + '</td><td>' + F.ago(x.created_at) + '</td><td>' +
          (x.status === 'open' ? '<div class="cluster"><button class="btn-p2g btn-p2g--line" data-r="dismiss" data-id="' + x.id + '">Dismiss</button>' + (x.post_id ? '<button class="btn-p2g btn-p2g--line" data-r="remove_post" data-id="' + x.id + '">Remove post</button>' : '') + (x.target_id ? '<button class="btn-p2g btn-p2g--line" data-r="suspend_user" data-id="' + x.id + '">Suspend user</button>' : '') + '</div>' : esc(x.resolution || x.status)) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : ui.empty('No ' + rstatus + ' reports', 'Nothing needs attention here.');
      panel.innerHTML = h;
    }, function (e) { panel.innerHTML = ui.empty('Could not load reports', e.message); });
  }
  function users(q) {
    P2G.api.get('/api/admin/users?q=' + encodeURIComponent(q || '')).then(function (r) {
      var h = '<div class="search-bar mb-3"><label class="visually-hidden" for="uq">Search users</label><input class="form-control" id="uq" placeholder="Search username or email" value="' + esc(q || '') + '"></div>';
      h += '<div class="table-wrap"><table class="p2g-table"><thead><tr><th>User</th><th>Role</th><th>Joined</th><th>Status</th><th></th></tr></thead><tbody>' + r.users.map(function (u) {
        return '<tr><td><strong>' + esc(u.username) + '</strong><br><small class="muted">' + esc(u.email) + '</small></td><td>' + esc(u.role) + '</td><td>' + F.date(String(u.created_at).slice(0, 10)) + '</td><td>' + (u.is_suspended ? 'Suspended' : 'Active') + '</td><td>' + (u.role === 'admin' ? '' : '<button class="btn-p2g btn-p2g--line" data-su="' + u.id + '" data-s="' + (u.is_suspended ? 0 : 1) + '">' + (u.is_suspended ? 'Restore' : 'Suspend') + '</button>') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
      panel.innerHTML = h; var i = document.getElementById('uq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length);
    }, function (e) { panel.innerHTML = ui.empty('Could not load users', e.message); });
  }
  function posts(q) {
    P2G.api.get('/api/admin/posts?q=' + encodeURIComponent(q || '')).then(function (r) {
      var h = '<div class="search-bar mb-3"><label class="visually-hidden" for="pq">Search posts</label><input class="form-control" id="pq" placeholder="Search captions or places" value="' + esc(q || '') + '"></div>';
      h += '<div class="table-wrap"><table class="p2g-table"><thead><tr><th>Post</th><th>Author</th><th>Place</th><th>Posted</th><th></th></tr></thead><tbody>' + r.posts.map(function (p) {
        return '<tr><td>#' + p.id + '<br><small class="muted">' + esc((p.caption || '').slice(0, 90)) + '</small></td><td>' + esc(p.username || p.author) + '</td><td>' + esc(p.place_name || '') + '</td><td>' + F.ago(p.created_at) + '</td><td><button class="btn-p2g btn-p2g--line" data-dp="' + p.id + '">Delete</button></td></tr>';
      }).join('') + '</tbody></table></div>' + (r.posts.length ? '' : ui.empty('No posts', ''));
      panel.innerHTML = h; var i = document.getElementById('pq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length);
    }, function (e) { panel.innerHTML = ui.empty('Could not load posts', e.message); });
  }
  function show() { if (tab === 'reports') reports(); else if (tab === 'users') users(''); else posts(''); }
  document.getElementById('tabs').addEventListener('click', function (e) { var b = e.target.closest('[data-t]'); if (!b) return; tab = b.dataset.t; document.querySelectorAll('#tabs button').forEach(function (x) { x.setAttribute('aria-selected', x === b); }); show(); });
  var timer;
  panel.addEventListener('input', function (e) { clearTimeout(timer); var v = e.target.value; if (e.target.id === 'uq') timer = setTimeout(function () { users(v); }, 300); else if (e.target.id === 'pq') timer = setTimeout(function () { posts(v); }, 300); });
  panel.addEventListener('click', function (e) {
    var rs = e.target.closest('[data-rs]'), r = e.target.closest('[data-r]'), su = e.target.closest('[data-su]'), dp = e.target.closest('[data-dp]');
    if (rs) { rstatus = rs.dataset.rs; reports(); }
    else if (r) ui.prompt({ title: 'Confirm action', okText: 'Confirm', html: '<p>Action: <strong>' + esc(r.dataset.r.replace('_', ' ')) + '</strong></p><label class="form-label" for="aNote">Note (optional)</label><textarea class="form-control" id="aNote" maxlength="300"></textarea>', collect: function (el) { return { note: el.querySelector('#aNote').value.trim() }; } }).then(function (res) {
      if (!res) return; P2G.api.post('/api/admin/reports/' + r.dataset.id + '/resolve', { action: r.dataset.r, note: res.note }).then(function () { ui.toast('Report updated'); reports(); stats(); }, ui.error); });
    else if (su) P2G.api.post('/api/admin/users/' + su.dataset.su + '/suspend', { suspended: su.dataset.s === '1' }).then(function () { ui.toast('User updated'); users(document.getElementById('uq').value); stats(); }, ui.error);
    else if (dp) ui.confirm({ title: 'Delete post #' + dp.dataset.dp + '?', body: 'This removes the post and its photos.', okText: 'Delete', danger: true }).then(function (ok) { if (ok) P2G.api.del('/api/admin/posts/' + dp.dataset.dp).then(function () { ui.toast('Post deleted'); posts(document.getElementById('pq').value); stats(); }, ui.error); });
  });
  P2G.ready.then(function () { if (P2G.state.user && P2G.state.user.role === 'admin') { stats(); show(); } });
})();
