(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc, side = document.getElementById('side'), thread = document.getElementById('thread'), layout = document.getElementById('layout');
  var data = null, active = null, lastId = 0, timer = null;

  function who(c) { var u = c.user; return '<strong>' + esc(u.username) + (u.age ? ', ' + u.age : '') + '</strong>'; }
  function trip(c) { return c.their_search ? esc(c.their_search.destinations.join(', ')) + ' · ' + F.range(c.their_search.start_date, c.their_search.end_date) : ''; }
  function drawSide() {
    var h = '';
    if (data.incoming.length) h += '<h2 class="section-title" style="font-size:1.2rem">Requests for you</h2>' + data.incoming.map(function (c) {
      return '<div class="panel mb-2"><div class="cluster">' + ui.avatar(c.user, 'sm') + '<div>' + who(c) + '<br><small class="muted">' + trip(c) + '</small></div></div>' + (c.user.bio ? '<p class="small-note mt-2 mb-0">' + esc(c.user.bio) + '</p>' : '') +
        '<div class="cluster mt-2"><button class="btn-p2g btn-p2g--forest" data-act="accept" data-id="' + c.id + '">Accept</button><button class="btn-p2g btn-p2g--line" data-act="decline" data-id="' + c.id + '">Decline</button></div></div>'; }).join('');
    h += '<h2 class="section-title mt-3" style="font-size:1.2rem">Chats</h2>';
    h += data.accepted.length ? data.accepted.map(function (c) {
      return '<button type="button" class="chat-item w-100 border-0 text-start' + (active === c.id ? ' active' : '') + '" data-open="' + c.id + '">' + ui.avatar(c.user) + '<div><strong>' + esc(c.user.username) + '</strong><small>' + (c.last_message ? (c.last_message.mine ? 'You: ' : '') + esc(c.last_message.body) : trip(c)) + '</small></div>' + (c.unread ? '<span class="count">' + c.unread + '</span>' : '') + '</button>'; }).join('') : '<p class="muted small-note">No accepted connections yet.</p>';
    if (data.outgoing.length) h += '<h2 class="section-title mt-3" style="font-size:1.2rem">Waiting for a reply</h2>' + data.outgoing.map(function (c) {
      return '<div class="chat-item" style="grid-template-columns:48px 1fr auto">' + ui.avatar(c.user) + '<div><strong>' + esc(c.user.username) + '</strong><small>' + trip(c) + '</small></div><button class="btn-p2g btn-p2g--line" data-act="cancel" data-id="' + c.id + '">Cancel</button></div>'; }).join('');
    side.className = 'chat-list'; side.innerHTML = h;
  }
  function load() { return P2G.api.get('/api/connections').then(function (r) { data = r; drawSide(); }, function (e) { side.innerHTML = ui.empty('Could not load connections', e.message); }); }

  function bubble(m) { return '<div class="bubble ' + (m.mine ? 'mine' : 'theirs') + '">' + esc(m.body).replace(/\n/g, '<br>') + '<time>' + F.time(m.created_at) + '</time></div>'; }
  function openThread(id) {
    var c = data.accepted.filter(function (x) { return x.id === id; })[0]; if (!c) return;
    active = id; lastId = 0; clearInterval(timer); layout.classList.add('has-thread'); drawSide();
    thread.innerHTML = '<div class="chat-thread__head"><div class="cluster"><button type="button" class="icon-btn icon-btn--plain d-lg-none" id="backBtn" aria-label="Back to list">' + ui.icon('up').replace('M6 14l6-6 6 6', 'M14 6l-6 6 6 6') + '</button>' + ui.avatar(c.user, 'sm') + '<div>' + who(c) + '<br><small class="muted">' + trip(c) + '</small></div></div>' +
      '<div class="cluster"><button class="icon-btn icon-btn--plain" data-report="' + c.user.id + '" aria-label="Report">' + ui.icon('flag') + '</button><button class="icon-btn icon-btn--plain" data-block="' + c.user.id + '" aria-label="Block">' + ui.icon('ban') + '</button><button class="btn-p2g btn-p2g--line" data-act="disconnect" data-id="' + c.id + '">Disconnect</button></div></div>' +
      '<div class="chat-thread__body" id="msgs" aria-live="polite"></div><form class="chat-compose" id="compose"><label class="visually-hidden" for="msg">Message</label><textarea class="form-control" id="msg" maxlength="1000" placeholder="Write a message" rows="1"></textarea><button class="btn-p2g btn-p2g--forest" type="submit">Send</button></form>';
    poll(true); timer = setInterval(function () { if (!document.hidden) poll(false); }, 4000);
    history.replaceState(null, '', '?c=' + id);
  }
  function poll(first) {
    var id = active; if (!id) return;
    P2G.api.get('/api/connections/' + id + '/messages' + (lastId ? '?after=' + lastId : '')).then(function (r) {
      if (id !== active) return; var box = document.getElementById('msgs'); if (!box) return;
      if (first && !r.messages.length) box.innerHTML = '<p class="muted small-note" style="margin:auto">Say hello. Messages here are private between you two.</p>';
      if (r.messages.length) {
        if (!lastId) box.innerHTML = ''; var stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 40 || !lastId;
        box.insertAdjacentHTML('beforeend', r.messages.map(bubble).join('')); lastId = r.messages[r.messages.length - 1].id; if (stick) box.scrollTop = box.scrollHeight;
      }
    }, function (e) { if (e.status === 403 || e.status === 404) { clearInterval(timer); active = null; thread.innerHTML = ui.empty('This chat is no longer available', e.message); load(); } });
  }

  thread.addEventListener('submit', function (e) {
    if (e.target.id !== 'compose') return; e.preventDefault();
    var ta = document.getElementById('msg'), body = ta.value.trim(); if (!body) return;
    var btn = e.target.querySelector('button'); btn.disabled = true;
    P2G.api.post('/api/connections/' + active + '/messages', { body: body }).then(function () { ta.value = ''; btn.disabled = false; poll(false); ta.focus(); }, function (err) { btn.disabled = false; ui.error(err); });
  });
  thread.addEventListener('keydown', function (e) { if (e.target.id === 'msg' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); document.getElementById('compose').requestSubmit(); } });

  function act(id, action) {
    return P2G.api.put('/api/connections/' + id, { action: action }).then(function () { return load(); });
  }
  document.addEventListener('click', function (e) {
    var op = e.target.closest('[data-open]'), a = e.target.closest('[data-act]'), bl = e.target.closest('[data-block]'), rp = e.target.closest('[data-report]');
    if (e.target.closest('#backBtn')) { layout.classList.remove('has-thread'); return; }
    if (op) { openThread(+op.dataset.open); return; }
    if (a) {
      var id = +a.dataset.id, kind = a.dataset.act;
      if (kind === 'disconnect') ui.confirm({ title: 'Disconnect?', body: 'The chat will close for both of you.', okText: 'Disconnect', danger: true }).then(function (ok) { if (ok) act(id, 'disconnect').then(function () { clearInterval(timer); active = null; thread.innerHTML = '<div class="empty" style="margin:auto;border:0">Disconnected.</div>'; layout.classList.remove('has-thread'); }, ui.error); });
      else act(id, kind).then(function () { ui.toast(kind === 'accept' ? 'Request accepted. You can chat now.' : 'Done'); }, ui.error);
    } else if (bl) ui.confirm({ title: 'Block this traveller?', body: 'The chat closes and you will not see each other in matches.', okText: 'Block', danger: true }).then(function (ok) { if (ok) P2G.api.post('/api/blocks', { user_id: +bl.dataset.block }).then(function () { clearInterval(timer); active = null; thread.innerHTML = '<div class="empty" style="margin:auto;border:0">Blocked.</div>'; layout.classList.remove('has-thread'); return load(); }, ui.error); });
    else if (rp) P2G.report({ user_id: +rp.dataset.report, title: 'Report this traveller' });
  });
  P2G.ready.then(load).then(function () { var c = +P2G.qs('c'); if (c) openThread(c); });
})();
