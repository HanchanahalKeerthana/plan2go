// Shared community post card (used on community, discover and place pages).
(function () {
  var P2G = window.P2G, F = P2G.fmt, ui = P2G.ui, esc = F.esc;

  P2G.postCard = function (p) {
    var imgs = p.images || [];
    var h = '<article class="post-card" id="post-' + p.id + '" data-post="' + p.id + '">' +
      '<div class="post-card__head">' + ui.avatar(p.author, 'sm') + '<div><strong>' + esc(p.author.username) + '</strong><small class="muted">' + F.ago(p.created_at) + (p.is_seed ? ' · sample post' : '') + '</small></div></div>' +
      '<div class="post-card__img" data-main>' + ui.postPh(imgs[0], p.place.destination ? 'mountains' : 'community', p.caption || 'Community photo') + '</div>';
    if (imgs.length > 1) h += '<div class="post-card__strip">' + imgs.map(function (src, i) { return '<button type="button" data-img="' + i + '" aria-label="Show photo ' + (i + 1) + '"' + (i === 0 ? ' aria-current="true"' : '') + '>' + ui.postPh(src, 'community', '') + '</button>'; }).join('') + '</div>';
    h += '<div class="post-card__body"><div class="post-card__actions"><button type="button" class="like-btn' + (p.liked ? ' on' : '') + '" data-like aria-pressed="' + !!p.liked + '" aria-label="Like">' + ui.icon('heart') + '<span data-n>' + p.likes + '</span></button>' +
      '<span style="flex:1"></span>' +
      (p.mine ? '<a class="icon-btn icon-btn--plain" href="create-post.html?id=' + p.id + '" aria-label="Edit post" title="Edit">' + ui.icon('edit') + '</a><button type="button" class="icon-btn icon-btn--plain" data-del aria-label="Delete post" title="Delete">' + ui.icon('trash') + '</button>'
        : '<button type="button" class="icon-btn icon-btn--plain" data-report aria-label="Report post" title="Report">' + ui.icon('flag') + '</button>') + '</div>' +
      '<a class="post-card__place" href="place.html?id=' + p.place.id + '">' + ui.icon('pin') + esc(p.place.name) + (p.place.destination ? ', ' + esc(p.place.destination.name) : '') + '</a>' +
      (p.caption ? '<p style="margin:.5rem 0 0">' + esc(p.caption) + '</p>' : '') + '</div></article>';
    return h;
  };

  /** Wire like / delete / report / gallery inside a container. onChange(post-removed) optional. */
  P2G.bindPosts = function (root, byId, onRemoved) {
    root.addEventListener('click', function (e) {
      var card = e.target.closest('.post-card[data-post]'); if (!card) return;
      var id = card.dataset.post, post = byId[id];
      var th = e.target.closest('[data-img]');
      if (th && post) {
        card.querySelector('[data-main]').innerHTML = ui.postPh(post.images[+th.dataset.img], 'community', post.caption || '');
        card.querySelectorAll('[data-img]').forEach(function (b) { b.removeAttribute('aria-current'); }); th.setAttribute('aria-current', 'true'); return;
      }
      var like = e.target.closest('[data-like]');
      if (like) {
        if (!P2G.state.user) return P2G.toLogin();
        P2G.api.post('/api/posts/' + id + '/like').then(function (r) {
          like.classList.toggle('on', r.liked); like.setAttribute('aria-pressed', r.liked); like.querySelector('[data-n]').textContent = r.likes;
          if (post) { post.liked = r.liked; post.likes = r.likes; }
        }, ui.error); return;
      }
      if (e.target.closest('[data-del]')) {
        ui.confirm({ title: 'Delete this post?', body: 'The post and its photos will be removed for everyone.', okText: 'Delete post', danger: true }).then(function (ok) {
          if (!ok) return;
          P2G.api.del('/api/posts/' + id).then(function () { card.remove(); ui.toast('Post deleted'); if (onRemoved) onRemoved(id); }, ui.error);
        }); return;
      }
      if (e.target.closest('[data-report]')) {
        if (!P2G.state.user) return P2G.toLogin();
        P2G.report({ post_id: +id, title: 'Report this post' });
      }
    });
  };

  var REASONS = [['spam', 'Spam'], ['harassment', 'Harassment'], ['inappropriate', 'Inappropriate content'], ['fake-profile', 'Fake profile'], ['unsafe', 'Unsafe behaviour'], ['other', 'Something else']];
  /** Opens the report dialog. target: {user_id|post_id, title} */
  P2G.report = function (target) {
    return ui.prompt({
      title: target.title || 'Report', okText: 'Send report',
      html: '<label class="form-label" for="rpReason">Reason</label><select class="form-select mb-3" id="rpReason">' + REASONS.map(function (r) { return '<option value="' + r[0] + '">' + r[1] + '</option>'; }).join('') + '</select>' +
        '<label class="form-label" for="rpDetails">Details (optional)</label><textarea class="form-control" id="rpDetails" maxlength="500"></textarea><div class="field-hint">Reports are reviewed by an administrator. The person is not told who reported them.</div>',
      collect: function (el) { return { reason: el.querySelector('#rpReason').value, details: el.querySelector('#rpDetails').value.trim() }; }
    }).then(function (r) {
      if (!r) return;
      var body = { reason: r.reason, details: r.details }; if (target.user_id) body.user_id = target.user_id; if (target.post_id) body.post_id = target.post_id;
      return P2G.api.post('/api/reports', body).then(function () { ui.toast('Report sent. Thank you.'); }, ui.error);
    });
  };
})();
