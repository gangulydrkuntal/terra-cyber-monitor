import {geoContains, geoBounds} from 'd3-geo';

// Spatial and statistical analysis that runs in the browser, so every result follows the filters.

const R = 6371;
const rad = d => (d * Math.PI) / 180;
export function haversine(lon1, lat1, lon2, lat2) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Standard normal CDF (Abramowitz–Stegun 7.1.26)
export function normCdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Bin geocoded incidents into a lat/lon grid. Returns Map key -> cell. */
export function grid(incidents, size) {
  const cells = new Map();
  for (const d of incidents) {
    if (d.lon == null) continue;
    const gx = Math.floor((d.lon + 180) / size), gy = Math.floor((d.lat + 90) / size);
    const k = gx + ':' + gy;
    let c = cells.get(k);
    if (!c) { c = {key: k, gx, gy, lon: -180 + (gx + 0.5) * size, lat: -90 + (gy + 0.5) * size, n: 0, items: []}; cells.set(k, c); }
    c.n++; c.items.push(d);
  }
  return cells;
}

/**
 * Getis-Ord Gi* hot spot analysis on grid cells with a fixed distance band, with
 * Benjamini–Hochberg false-discovery-rate correction (as ArcGIS "Hot Spot Analysis" does).
 * Study area = every cell with incidents plus the empty cells within the band of one,
 * so cold spots are "significantly quieter than the surroundings where attacks happen".
 */
export function getisOrd(incidents, {size = 4, bandKm = 900, pad = true, log = true} = {}) {
  const occ = grid(incidents, size);
  if (occ.size < 3) return {cells: [], moran: null};
  const reach = Math.ceil(bandKm / (111 * size)) + 1;
  const all = new Map(occ);
  if (pad) for (const c of occ.values()) {
    for (let dx = -reach; dx <= reach; dx++) for (let dy = -reach; dy <= reach; dy++) {
      const gx = c.gx + dx, gy = c.gy + dy, k = gx + ':' + gy;
      if (all.has(k) || gy < 0 || gy * size >= 180) continue;
      const lon = -180 + (((gx % (360 / size)) + 360 / size) % (360 / size) + 0.5) * size, lat = -90 + (gy + 0.5) * size;
      if (haversine(c.lon, c.lat, lon, lat) <= bandKm) all.set(k, {key: k, gx, gy, lon, lat, n: 0, items: []});
    }
  }
  const cells = [...all.values()];
  const n = cells.length;
  const x = cells.map(c => log ? Math.log1p(c.n) : c.n);  // log1p tames the heavy US/Japan skew
  const mean = x.reduce((a, b) => a + b, 0) / n;
  const S = Math.sqrt(x.reduce((a, b) => a + b * b, 0) / n - mean * mean) || 1e-9;
  // neighbours (binary weights, includes self)
  const nb = cells.map((c, i) => {
    const out = [];
    for (let j = 0; j < n; j++) if (i === j || haversine(c.lon, c.lat, cells[j].lon, cells[j].lat) <= bandKm) out.push(j);
    return out;
  });
  cells.forEach((c, i) => {
    const w = nb[i].length;
    const sx = nb[i].reduce((a, j) => a + x[j], 0);
    const den = S * Math.sqrt((n * w - w * w) / (n - 1));
    c.z = den > 0 ? (sx - mean * w) / den : 0;
    c.p = 2 * (1 - normCdf(Math.abs(c.z)));
    c.neighbours = w;
  });
  // FDR (Benjamini–Hochberg) at 90/95/99%
  const order = cells.map((c, i) => i).sort((a, b) => cells[a].p - cells[b].p);
  for (const conf of [0.1, 0.05, 0.01]) {
    let kmax = -1;
    order.forEach((idx, r) => { if (cells[idx].p <= ((r + 1) / n) * conf) kmax = r; });
    order.forEach((idx, r) => { if (r <= kmax) cells[idx].conf = Math.round((1 - conf) * 100); });
  }
  cells.forEach(c => {
    c.cls = !c.conf ? 0 : (c.z > 0 ? 1 : -1) * (c.conf === 99 ? 3 : c.conf === 95 ? 2 : 1);
  });
  // Global Moran's I on the same weights (without self)
  let num = 0, W = 0;
  const dev = x.map(v => v - mean), ss = dev.reduce((a, b) => a + b * b, 0);
  nb.forEach((js, i) => js.forEach(j => { if (j !== i) { num += dev[i] * dev[j]; W++; } }));
  const I = W && ss ? (n / W) * (num / ss) : 0;
  const EI = -1 / (n - 1);
  // normality approximation of the variance
  let S1 = 0, S2 = 0;
  nb.forEach((js, i) => { const wi = js.length - 1; S2 += (2 * wi) ** 2; S1 += 2 * wi; });
  const VI = (n * n * S1 - n * S2 + 3 * W * W) / ((n * n - 1) * W * W) - EI * EI;
  const zI = VI > 0 ? (I - EI) / Math.sqrt(VI) : 0;
  return {cells, moran: {I, EI, z: zI, p: 2 * (1 - normCdf(Math.abs(zI))), n}};
}

/** Mann–Kendall trend test on a series; returns {S, z, p, trend}. */
export function mannKendall(series) {
  const n = series.length;
  let S = 0;
  for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) S += Math.sign(series[j] - series[i]);
  const v = (n * (n - 1) * (2 * n + 5)) / 18;
  const z = S > 0 ? (S - 1) / Math.sqrt(v) : S < 0 ? (S + 1) / Math.sqrt(v) : 0;
  const p = 2 * (1 - normCdf(Math.abs(z)));
  return {S, z, p, trend: p < 0.1 ? (z > 0 ? 'up' : 'down') : 'flat'};
}

const monthKey = d => d.slice(0, 7);
export function monthsBetween(a, b) {
  const out = []; let [y, m] = a.split('-').map(Number); const [Y, M] = b.split('-').map(Number);
  while (y < Y || (y === Y && m <= M)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}

/**
 * Emerging hot spot classes, simplified from the ESRI space-time pattern mining tool:
 * a hot spot now + trend of its monthly counts (Mann–Kendall) + how long it has been hot.
 */
export function emerging(hotCells, months) {
  return hotCells.map(c => {
    const pool = new Map(months.map(m => [m, 0]));
    for (const d of c.items) { const k = monthKey(d.date); if (pool.has(k)) pool.set(k, pool.get(k) + 1); }
    const s = [...pool.values()];
    const mk = mannKendall(s);
    const active = s.filter(v => v > 0).length;
    const firstActive = s.findIndex(v => v > 0);
    let label;
    if (firstActive >= s.length - 2) label = 'New';
    else if (mk.trend === 'up') label = 'Intensifying';
    else if (mk.trend === 'down') label = 'Diminishing';
    else if (active >= s.length * 0.75) label = 'Persistent';
    else label = 'Sporadic';
    return {...c, series: s, mk, label};
  });
}

/** DBSCAN with haversine distance on geocoded incidents. */
export function dbscan(points, epsKm = 400, minPts = 5) {
  const n = points.length, labels = new Array(n).fill(undefined);
  const region = i => { const out = []; for (let j = 0; j < n; j++) if (haversine(points[i].lon, points[i].lat, points[j].lon, points[j].lat) <= epsKm) out.push(j); return out; };
  let c = 0;
  for (let i = 0; i < n; i++) {
    if (labels[i] !== undefined) continue;
    const nb = region(i);
    if (nb.length < minPts) { labels[i] = -1; continue; }
    labels[i] = c;
    const seeds = nb.filter(j => j !== i);
    while (seeds.length) {
      const q = seeds.pop();
      if (labels[q] === -1) labels[q] = c;
      if (labels[q] !== undefined) continue;
      labels[q] = c;
      const nq = region(q);
      if (nq.length >= minPts) seeds.push(...nq);
    }
    c++;
  }
  const clusters = [];
  for (let k = 0; k < c; k++) {
    const mem = points.filter((_, i) => labels[i] === k);
    const lon = mem.reduce((a, p) => a + p.lon, 0) / mem.length, lat = mem.reduce((a, p) => a + p.lat, 0) / mem.length;
    const radius = Math.max(60, ...mem.map(p => haversine(lon, lat, p.lon, p.lat)));
    const top = (f) => Object.entries(mem.reduce((a, p) => ((a[p[f]] = (a[p[f]] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]);
    clusters.push({id: k, n: mem.length, lon, lat, radiusKm: radius, hull: convexHull(mem.map(p => [p.lon, p.lat])),
      sectors: top('sectorGroup').slice(0, 3), vectors: top('vector').slice(0, 3), places: top('place').slice(0, 3)});
  }
  return {labels, clusters: clusters.sort((a, b) => b.n - a.n), noise: labels.filter(l => l === -1).length};
}

export function convexHull(pts) {
  const p = [...new Map(pts.map(q => [q.join(','), q])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...p].reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/**
 * Self-exciting (Hawkes-style) near-repeat intensity per place x sector:
 *   lambda = mu + sum_i exp(-ln2 * age_i / halfLife)
 * mu is the cell's long-run daily rate. Mirrors how predictive-policing and cyber-insurance
 * models treat bursts: each attack raises the short-term chance of another nearby/in-sector.
 */
export function hawkes(incidents, asOf, halfLife = 21) {
  const t0 = new Date(asOf).getTime(), day = 864e5;
  const cells = new Map();
  let span = 1;
  for (const d of incidents) {
    if (d.lon == null) continue;
    const age = (t0 - new Date(d.date).getTime()) / day;
    if (age < 0) continue;
    span = Math.max(span, age);
    const place = d.precision === 'city' && d.country === 'United States' ? d.place.split(', ').slice(-2)[0] : d.place;
    const k = place + '|' + d.sectorGroup;
    let c = cells.get(k);
    if (!c) { c = {place, sector: d.sectorGroup, n: 0, excite: 0, lonSum: 0, latSum: 0}; cells.set(k, c); }
    c.n++; c.excite += Math.exp(-Math.LN2 * age / halfLife); c.lonSum += d.lon; c.latSum += d.lat;
  }
  const out = [...cells.values()].map(c => {
    const mu = c.n / span;
    const lambda = mu + c.excite / halfLife;            // events per day
    return {...c, lon: c.lonSum / c.n, lat: c.latSum / c.n, mu, lambda, p30: 1 - Math.exp(-lambda * 30)};
  });
  return out.sort((a, b) => b.lambda - a.lambda);
}

/** Adjusted standardised residuals of a contingency table (which pairs co-occur more than chance). */
export function association(incidents, fa, fb, maxA = 10, maxB = 8) {
  const ca = {}, cb = {};
  incidents.forEach(d => { ca[d[fa]] = (ca[d[fa]] || 0) + 1; cb[d[fb]] = (cb[d[fb]] || 0) + 1; });
  const A = Object.entries(ca).sort((a, b) => b[1] - a[1]).slice(0, maxA).map(e => e[0]);
  const B = Object.entries(cb).sort((a, b) => b[1] - a[1]).slice(0, maxB).map(e => e[0]);
  const N = incidents.length;
  const cnt = {};
  incidents.forEach(d => { const k = d[fa] + '\u0001' + d[fb]; cnt[k] = (cnt[k] || 0) + 1; });
  const cells = [];
  A.forEach((a, i) => B.forEach((b, j) => {
    const o = cnt[a + '\u0001' + b] || 0, ra = ca[a], cb_ = cb[b];
    const e = (ra * cb_) / N;
    const r = e > 0 ? (o - e) / Math.sqrt(e * (1 - ra / N) * (1 - cb_ / N)) : 0;
    cells.push([j, i, +r.toFixed(2), o, +e.toFixed(1)]);
  }));
  return {A, B, cells};
}

/**
 * Deterministic spiral offset for incidents that share a centroid, for display only.
 * With `world` (GeoJSON countries), each spread point is kept inside the same land area as its
 * true location, so stacks on coastal countries (Japan, UK, Florida…) never spill into the sea.
 */
export function spread(incidents, world) {
  const groups = new Map();
  for (const d of incidents) {
    if (d.lon == null) continue;
    const k = d.lon + ',' + d.lat;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d);
  }
  const feats = world ? world.features : [];
  const bboxes = feats.map(f => geoBounds(f));
  const inBox = (b, x, y) => y >= b[0][1] && y <= b[1][1] && (b[0][0] <= b[1][0] ? x >= b[0][0] && x <= b[1][0] : x >= b[0][0] || x <= b[1][0]);
  const home = (x, y) => feats.find((f, i) => inBox(bboxes[i], x, y) && geoContains(f, [x, y]));
  // geoContains checks every coastline point, so only ask it about the islands or parts whose box holds the point
  const landTest = f => {
    const parts = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
      .map(coordinates => ({type: 'Polygon', coordinates})).map(p => [geoBounds(p), p]);
    return c => parts.some(([b, p]) => inBox(b, c[0], c[1]) && geoContains(p, c));
  };
  const pos = new Map();
  for (const g of groups.values()) {
    const base = g[0].precision === 'city' ? 0.05 : g[0].precision === 'state' ? 0.18 : 0.3;
    const lon0 = g[0].lon, lat0 = g[0].lat, kx = 1 / Math.max(0.3, Math.cos(rad(lat0)));
    const country = g.length > 1 ? home(lon0, lat0) : null, onLand = country && landTest(country);
    let j = 0;
    g.forEach((d, i) => {
      if (i === 0) { pos.set(d.id, [lon0, lat0]); return; }
      let p = null;
      for (let tries = 0; tries < 400 && !p; tries++) {
        j++;
        const a = j * 2.399963, r = base * Math.sqrt(j);
        const c = [lon0 + r * Math.cos(a) * kx, lat0 + r * Math.sin(a)];
        if (!onLand || onLand(c)) p = c;
      }
      pos.set(d.id, p || [lon0, lat0]);
    });
  }
  return pos;
}
