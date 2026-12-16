// Draws a trip route as inline SVG from the geometry returned by the routing service.
// Road routes are drawn with the real road geometry; straight-line fallbacks are dashed and labelled as estimates.
// Optional map tiles: set MAP_TILE_URL in .env (see README). Without tiles the map is a clean route drawing.
(function () {
  var P2G = window.P2G, esc = P2G.fmt.esc;
  var DAY_COLORS = ['#12332B', '#C4673F', '#3F7A6A', '#8A5A2B', '#35607F', '#7B4A78', '#5E6B2E', '#A33B3B'];
  P2G.dayColor = function (d) { return DAY_COLORS[(d - 1) % DAY_COLORS.length]; };

  var mercX = function (lng) { return (lng + 180) / 360; };
  var mercY = function (lat) { var s = Math.sin(lat * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };

  function build(opts) {
    var geom = (opts.geometry || []).map(function (c) { return [mercX(c[0]), mercY(c[1])]; });
    var stops = (opts.stops || []).map(function (s) { return { s: s, x: mercX(s.lng), y: mercY(s.lat) }; });
    var start = opts.start ? { x: mercX(opts.start.lng), y: mercY(opts.start.lat) } : null;
    var pts = geom.concat(stops.map(function (p) { return [p.x, p.y]; }));
    if (start) pts.push([start.x, start.y]);
    if (!pts.length) return '';
    var minX = Math.min.apply(null, pts.map(function (p) { return p[0]; })), maxX = Math.max.apply(null, pts.map(function (p) { return p[0]; }));
    var minY = Math.min.apply(null, pts.map(function (p) { return p[1]; })), maxY = Math.max.apply(null, pts.map(function (p) { return p[1]; }));
    var w = Math.max(maxX - minX, 1e-5), h = Math.max(maxY - minY, 1e-5);
    var W = 800, H = Math.max(380, Math.min(620, Math.round(W * (h / w) * 0.9 + 140)));
    var pad = 56, s = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h);
    var ox = (W - w * s) / 2 - minX * s, oy = (H - h * s) / 2 - minY * s;
    var X = function (x) { return +(x * s + ox).toFixed(1); }, Y = function (y) { return +(y * s + oy).toFixed(1); };

    var out = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.label || 'Route map') + '" xmlns="http://www.w3.org/2000/svg">';
    out += '<defs><pattern id="rm-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="rgba(18,51,43,.07)" stroke-width="1"/></pattern></defs>';
    out += '<rect width="' + W + '" height="' + H + '" fill="url(#rm-grid)"/>';

    // optional tile background (only when a provider is configured on the server)
    if (opts.tiles && opts.tiles.url) {
      var z = Math.max(3, Math.min(15, Math.round(Math.log(s / 256) / Math.LN2)));
      var n = Math.pow(2, z), tile = s / n;
      var x0 = Math.floor(((0 - ox) / s) * n), x1 = Math.floor(((W - ox) / s) * n), y0 = Math.floor(((0 - oy) / s) * n), y1 = Math.floor(((H - oy) / s) * n);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 80) {
        for (var tx = x0; tx <= x1; tx++) for (var ty = y0; ty <= y1; ty++) {
          if (ty < 0 || ty >= n) continue;
          var url = opts.tiles.url.replace('{z}', z).replace('{x}', ((tx % n) + n) % n).replace('{y}', ty);
          out += '<image href="' + esc(url) + '" x="' + (tx / n * s + ox).toFixed(1) + '" y="' + (ty / n * s + oy).toFixed(1) + '" width="' + (tile + 0.6).toFixed(1) + '" height="' + (tile + 0.6).toFixed(1) + '"/>';
        }
        out += '<rect width="' + W + '" height="' + H + '" fill="rgba(246,241,231,.18)"/>';
      }
    }

    var d = geom.map(function (p, i) { return (i ? 'L' : 'M') + X(p[0]) + ' ' + Y(p[1]); }).join('');
    var road = opts.basis === 'road';
    out += '<path d="' + d + '" fill="none" stroke="#fff" stroke-width="' + (road ? 9 : 7) + '" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>';
    out += '<path d="' + d + '" fill="none" stroke="' + (road ? '#12332B' : '#A94A25') + '" stroke-width="' + (road ? 4 : 3) + '" stroke-linecap="round" stroke-linejoin="round"' + (road ? '' : ' stroke-dasharray="3 9"') + '/>';

    if (start) {
      out += '<g><title>' + esc(opts.start.name) + ' (start)</title><circle cx="' + X(start.x) + '" cy="' + Y(start.y) + '" r="11" fill="#F6F1E7" stroke="#12332B" stroke-width="3.5"/><circle cx="' + X(start.x) + '" cy="' + Y(start.y) + '" r="4" fill="#12332B"/></g>';
    }
    var label = stops.length <= 14;
    stops.forEach(function (p, i) {
      var cx = X(p.x), cy = Y(p.y), color = P2G.dayColor(p.s.day || 1);
      out += '<g><title>' + esc(p.s.name) + (p.s.day ? ' (day ' + p.s.day + ')' : '') + '</title><circle cx="' + cx + '" cy="' + cy + '" r="13" fill="' + color + '" stroke="#fff" stroke-width="3"/><text x="' + cx + '" y="' + (cy + 4.5) + '" text-anchor="middle" font-size="13" font-weight="600" fill="#fff" font-family="Instrument Sans,sans-serif">' + (i + 1) + '</text>';
      if (label) out += '<text x="' + (cx + 18) + '" y="' + (cy + 5) + '" font-size="14" fill="#1C1F1E" font-family="Instrument Sans,sans-serif" stroke="#F6F1E7" stroke-width="4" paint-order="stroke" stroke-linejoin="round">' + esc(p.s.name.length > 24 ? p.s.name.slice(0, 23) + '…' : p.s.name) + '</text>';
      out += '</g>';
    });
    if (start && label) out += '<text x="' + (X(start.x) + 18) + '" y="' + (Y(start.y) + 5) + '" font-size="14" font-weight="600" fill="#1C1F1E" font-family="Instrument Sans,sans-serif" stroke="#F6F1E7" stroke-width="4" paint-order="stroke">' + esc(opts.start.name.length > 24 ? opts.start.name.slice(0, 23) + '…' : opts.start.name) + '</text>';
    out += '</svg>';
    return out;
  }

  /** Renders the map plus a legend that says whether distances are road-based or straight-line estimates. */
  P2G.routeMap = function (el, opts) {
    var road = opts.basis === 'road';
    var legend = '<div class="route-legend">' +
      (road ? '<span><i></i>Road route (real road geometry)</span>' : '<span><i class="dash"></i>Straight-line estimate (not a road route)</span>') +
      '<span>Start: ring &nbsp; Stops: numbered by day colour</span>' +
      (opts.tiles && opts.tiles.attribution ? '<span>' + esc(opts.tiles.attribution) + '</span>' : '') + '</div>';
    el.innerHTML = '<div class="route-svg-wrap">' + build(opts) + legend + '</div>';
  };
})();
