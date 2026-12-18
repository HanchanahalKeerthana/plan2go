(function () {
  var P2G = window.P2G, ui = P2G.ui, esc = P2G.fmt.esc, f = document.getElementById('postForm'), files = [], editId = P2G.qs('id'), pick;
  var input = document.getElementById('files'), prev = document.getElementById('prev');
  pick = ui.picker(f.location);
  function locBody() {
    var r = pick.get(); if (!r) return null;
    return r.kind === 'place' ? { place_id: r.id } : { name: r.name, lat: r.lat, lng: r.lng };
  }
  function drawPrev() {
    prev.innerHTML = '';
    files.forEach(function (file, i) {
      var d = document.createElement('div'), im = document.createElement('img'), b = document.createElement('button');
      im.src = URL.createObjectURL(file); im.alt = 'Selected photo ' + (i + 1);
      b.type = 'button'; b.className = 'icon-btn'; b.setAttribute('aria-label', 'Remove photo ' + (i + 1)); b.innerHTML = ui.icon('x'); b.addEventListener('click', function () { files.splice(i, 1); drawPrev(); });
      d.appendChild(im); d.appendChild(b); prev.appendChild(d);
    });
  }
  document.getElementById('pick').addEventListener('click', function () { input.click(); });
  
input.addEventListener('change', function () {
    var MAX_BYTES = 700 * 1024;
    var allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    var rejected = false;

    Array.prototype.forEach.call(input.files, function (x) {
      if (files.length >= 4) {
        rejected = true;
        return;
      }

      if (!allowedTypes.includes(x.type) || x.size > MAX_BYTES) {
        rejected = true;
        return;
      }

      files.push(x);
    });

    if (rejected) {
      ui.toast('Only JPG, PNG or WebP photos up to 700 KB each are allowed. Maximum 4 photos.');
    }

    input.value = '';
    drawPrev();
});

  if (editId) {
    document.getElementById('h').textContent = 'Edit post'; document.getElementById('go').textContent = 'Save changes'; document.getElementById('imgBlock').hidden = true;
    P2G.ready.then(function () { return P2G.api.get('/api/posts/' + encodeURIComponent(editId)); }).then(function (r) {
      f.caption.value = r.post.caption || ''; f.location.value = r.post.place.name;
      document.getElementById('imgBlock').insertAdjacentHTML('afterend', '<p class="small-note">Photos cannot be changed after posting. You can edit the caption or place.</p>');
    }, function (e) { f.innerHTML = ui.empty('Could not load this post', e.message); });
  } else P2G.ready.then(function () {
    var pid = P2G.qs('place'); if (pid) P2G.api.get('/api/places/' + encodeURIComponent(pid)).then(function (r) { pick.set({ kind: 'place', id: r.place.id, name: r.place.name, subtitle: r.place.destination ? r.place.destination.name : '' }); }, function () {});
  });
  f.addEventListener('submit', function (e) {
    e.preventDefault(); ui.clearErrors(f);
    var btn = document.getElementById('go'), loc = locBody(), errors = {};
    if (!editId && !files.length) errors.images = 'Add at least one photo.';
    if (!loc && !editId) errors.location = 'Choose the place from the suggestions.';
    if (Object.keys(errors).length) { ui.showErrors(f, { errors: errors }); if (errors.images) { var a = document.createElement('div'); a.className = 'field-error'; a.textContent = errors.images; prev.after(a); } return; }
    ui.busy(btn, true, editId ? 'Saving' : 'Publishing');
    var req;
    if (editId) req = P2G.api.put('/api/posts/' + editId, { caption: f.caption.value.trim(), location: loc || undefined });
    else { var fd = new FormData(); files.forEach(function (x) { fd.append('images', x); }); fd.append('caption', f.caption.value.trim()); fd.append('location', JSON.stringify(loc)); req = P2G.api.upload('POST', '/api/posts', fd); }
    req.then(function (r) { location.href = 'community.html#post-' + r.post.id; }, function (err) {
      ui.busy(btn, false); ui.showErrors(f, err);
      if (err.errors && err.errors.images) { var a = document.createElement('div'); a.className = 'field-error'; a.textContent = err.errors.images; prev.after(a); }
    });
  });
})();
