(function () {
  var P2G = window.P2G, f = document.getElementById('registerForm'), rules = document.getElementById('pwRules');
  var tests = { len: function (v) { return v.length >= 8; }, up: function (v) { return /[A-Z]/.test(v); }, low: function (v) { return /[a-z]/.test(v); }, sp: function (v) { return /[^A-Za-z0-9]/.test(v); } };
  f.password.addEventListener('input', function () {
    rules.querySelectorAll('li').forEach(function (li) { li.classList.toggle('ok', tests[li.dataset.r](f.password.value)); });
  });
  f.addEventListener('submit', function (e) {
    e.preventDefault(); P2G.ui.clearErrors(f);
    if (f.password.value !== f.confirm_password.value) { P2G.ui.showErrors(f, { errors: { confirm_password: 'The two passwords do not match.' } }); return; }
    var btn = f.querySelector('button[type=submit]'); P2G.ui.busy(btn, true, 'Creating account');
    P2G.api.post('/api/auth/register', { username: f.username.value.trim(), email: f.email.value.trim(), password: f.password.value, confirm_password: f.confirm_password.value })
      .then(function () { location.href = 'profile.html?welcome=1'; }, function (err) { P2G.ui.busy(btn, false); P2G.ui.showErrors(f, err); });
  });
})();
