(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc, box = document.getElementById('list'), items = [];
  var ICON = { match: 'users', request: 'send', accepted: 'check', message: 'chat', system: 'bell' };
  function render() {
    box.innerHTML = items.length ? '<div class="note-list">' + items.map(function (n) {
      return '<div class="note' + (n.is_read ? '' : ' unread') + '"><span class="note__icon">' + ui.icon(ICON[n.type] || 'bell') + '</span><div><p style="margin:0">' + esc(n.message) + '</p><small class="muted">' + F.ago(n.created_at) + '</small></div>' +
        '<div class="cluster">' + (n.link ? '<a class="btn-p2g btn-p2g--line" href="' + esc(n.link) + '" data-read="' + n.id + '">Open</a>' : '') + (n.is_read ? '' : '<button class="btn-p2g btn-p2g--line" data-mark="' + n.id + '">Mark read</button>') + '</div></div>';
    }).join('') + '</div>' : ui.empty('Nothing new', 'Matches, requests and messages will appear here.');
  }
  function load() { return P2G.api.get('/api/notifications?limit=60').then(function (r) { items = r.notifications; render(); }, function (e) { box.innerHTML = ui.empty('Could not load notifications', e.message); }); }
  box.addEventListener('click', function (e) {
    var m = e.target.closest('[data-mark]'), o = e.target.closest('[data-read]');
    if (m) P2G.api.post('/api/notifications/' + m.dataset.mark + '/read').then(function () { items.forEach(function (n) { if (n.id === +m.dataset.mark) n.is_read = true; }); render(); }, ui.error);
    else if (o) { P2G.api.post('/api/notifications/' + o.dataset.read + '/read'); }
  });
  document.getElementById('readAll').addEventListener('click', function () { P2G.api.post('/api/notifications/read-all').then(function () { items.forEach(function (n) { n.is_read = true; }); render(); ui.toast('All marked as read'); }, ui.error); });
  P2G.ready.then(load);
})();
