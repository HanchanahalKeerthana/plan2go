(function () {
  var P2G = window.P2G, ui = P2G.ui, feed = document.getElementById('feed'), more = document.getElementById('more');
  var filter = 'all', offset = 0, LIMIT = 10, byId = {};
  P2G.bindPosts(feed, byId, function () { if (!feed.querySelector('.post-card')) empty(); });
  function empty() { feed.innerHTML = ui.empty(filter === 'mine' ? 'You have not posted yet' : 'No posts yet', 'Share a photo from a place you have visited.', '<a class="btn-p2g btn-p2g--forest" href="create-post.html">Share a place</a>'); }
  function load(reset) {
    if (reset) { offset = 0; feed.innerHTML = ''; Object.keys(byId).forEach(function (k) { delete byId[k]; }); ui.loading(feed); }
    var url = '/api/posts?limit=' + LIMIT + '&offset=' + offset + (filter === 'mine' ? '&mine=1' : '');
    P2G.api.get(url).then(function (r) {
      if (reset) feed.innerHTML = '';
      r.posts.forEach(function (p) { byId[p.id] = p; });
      feed.insertAdjacentHTML('beforeend', r.posts.map(P2G.postCard).join(''));
      offset += r.posts.length; more.hidden = !r.has_more;
      if (!feed.querySelector('.post-card')) empty();
      if (location.hash && reset) { var t = document.querySelector(location.hash); if (t) t.scrollIntoView(); }
    }, function (e) { feed.innerHTML = ui.empty('Could not load posts', e.message); });
  }
  more.addEventListener('click', function () { load(false); });
  document.getElementById('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-f]'); if (!b) return;
    if (b.dataset.f === 'mine' && !P2G.state.user) return P2G.toLogin();
    filter = b.dataset.f; document.querySelectorAll('#tabs button').forEach(function (x) { x.setAttribute('aria-selected', x === b); }); load(true);
  });
  P2G.ready.then(function () { load(true); });
})();
