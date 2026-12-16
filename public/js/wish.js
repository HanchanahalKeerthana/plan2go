// Heart-button helper shared by discover, place and wishlist.
(function () {
  var P2G = window.P2G;
  P2G.toggleWish = function (btn, placeId, onDone) {
    if (!P2G.state.user) return P2G.toLogin();
    var on = btn.classList.contains('on');
    var p = on ? P2G.api.del('/api/wishlist/' + placeId) : P2G.api.post('/api/wishlist', { place_id: placeId });
    p.then(function () {
      btn.classList.toggle('on', !on); btn.setAttribute('aria-pressed', String(!on));
      btn.setAttribute('aria-label', on ? 'Save to wishlist' : 'Remove from wishlist');
      P2G.ui.toast(on ? 'Removed from wishlist' : 'Saved to wishlist'); if (onDone) onDone(!on);
    }, P2G.ui.error);
  };
  P2G.wishBtn = function (p, cls) {
    return '<button type="button" class="' + (cls || 'icon-btn') + (p.in_wishlist ? ' on' : '') + '" data-wish="' + p.id + '" aria-pressed="' + !!p.in_wishlist + '" aria-label="' + (p.in_wishlist ? 'Remove from wishlist' : 'Save to wishlist') + '">' + P2G.ui.icon('heart') + '</button>';
  };
})();
