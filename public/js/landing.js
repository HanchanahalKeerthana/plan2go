// Landing page: if the visitor is logged in, swap the sign-up buttons for a Dashboard link.
(function () {
  fetch('/api/auth/me', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (r) {
    if (!r.user) return;
    var a = document.querySelector('.p2g-nav__actions');
    if (a) a.innerHTML = '<a class="nav-link" href="notifications.html">Notifications</a><a class="btn-p2g btn-p2g--primary" href="dashboard.html">Dashboard</a>';
    document.querySelectorAll('a[href="register.html"]').forEach(function (l) { l.setAttribute('href', 'trip-planner.html'); });
  }).catch(function () {});
})();
