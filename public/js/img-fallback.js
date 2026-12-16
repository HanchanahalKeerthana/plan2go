// Hides any photograph that fails to load so the CSS placeholder shows instead of a broken-image icon.
(function () {
  var SELECTOR = 'img.ph__img, img.hero__img';

  function hide(img) { img.classList.add('is-missing'); }

  // Image error events do not bubble, so listen in the capture phase.
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG' && t.matches(SELECTOR)) hide(t);
  }, true);

  // Catch images that already failed before this script ran.
  function sweep() {
    document.querySelectorAll(SELECTOR).forEach(function (img) {
      if (img.complete && img.naturalWidth === 0) hide(img);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sweep); else sweep();
  window.addEventListener('load', sweep);
})();
