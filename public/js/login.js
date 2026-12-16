(function () {
  var P2G = window.P2G, f = document.getElementById('loginForm');
  P2G.ready.then(function () {
    var cfg = P2G.state.config || {};
    if (cfg.google === true) { var g = document.getElementById('googleBtn'); g.hidden = false; g.disabled = false; }
    var d = document.querySelector('.divider-or'); if (d && !(cfg.google === true)) d.hidden = true;
  });
  f.addEventListener('submit', function (e) {
    e.preventDefault(); P2G.ui.clearErrors(f);
    var btn = f.querySelector('button[type=submit]'); P2G.ui.busy(btn, true, 'Logging in');
    P2G.api.post('/api/auth/login', { email: f.email.value.trim(), password: f.password.value }).then(function () {
      var next = P2G.qs('next'); location.href = next && /^[a-z0-9-]+\.html/.test(next) ? next : 'dashboard.html';
    }, function (err) { P2G.ui.busy(btn, false); P2G.ui.showErrors(f, err); });
  });
})();
