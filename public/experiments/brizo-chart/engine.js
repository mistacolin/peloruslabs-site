// Brizo spot engine (throwaway prototype). No UI in here: give it an area pack and a position, get back one
// "place" in the same shape the rose prototype draws. A port of the Python spikes:
//   shelter  -> spikes/rose-prototype/build_data.py rule_by_dir (the unfitted windbreak rule)
//   fetch    -> spikes/waves-fetch/fetch.py Mask.fetch and wave.py FetchRose.effective
// SI units. Directions are degrees true, the direction the wind blows FROM.
//
// The page supplies loadPixels(url) -> Promise<{ w, h, data }> (RGBA bytes), so this file never touches the DOM.

const XS = [0, 5, 10, 20, 30], RS = [0.45, 0.35, 0.5, 0.8, 1.0];   // windbreak rule: distance in barrier heights -> wind factor
const OPEN_M = 3000;   // mean effective fetch a forecast cell needs to count as "open water"
const NEAR_KM = 8;     // how far to look for one before settling for the most open cell nearby
const RAY_STEP_DEG = 5, SPREAD_DEG = 45, FETCH_STEP_M = 30, FETCH_MAX_M = 60000;

// WGS84 -> UTM (Krueger series). The zone comes from the area pack.
function utm(lat, lon, zone = 10) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, n = f / (2 - f), A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
  const al = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240];
  const ph = lat * Math.PI / 180, lam = (lon - (zone * 6 - 183)) * Math.PI / 180, e = Math.sqrt(f * (2 - f));
  const t = Math.sinh(Math.atanh(Math.sin(ph)) - e * Math.atanh(e * Math.sin(ph)));
  const xi = Math.atan2(t, Math.cos(lam)), eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
  let x = eta, y = xi;
  for (let j = 1; j <= 3; j++) { x += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); y += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); }
  return [500000 + k0 * A * x, k0 * A * y];
}
// UTM -> WGS84 (inverse Krueger series), returns [lat, lon]
function utmInv(x, y, zone = 10) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, n = f / (2 - f), A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
  const be = [n / 2 - 2 * n * n / 3 + 37 * n ** 3 / 96, n * n / 48 + n ** 3 / 15, 17 * n ** 3 / 480];
  const de = [2 * n - 2 * n * n / 3 - 2 * n ** 3, 7 * n * n / 3 - 8 * n ** 3 / 5, 56 * n ** 3 / 15];
  const xi = y / (k0 * A), eta = (x - 500000) / (k0 * A); let xi1 = xi, eta1 = eta;
  for (let j = 1; j <= 3; j++) { xi1 -= be[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); eta1 -= be[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); }
  const chi = Math.asin(Math.sin(xi1) / Math.cosh(eta1)); let ph = chi;
  for (let j = 1; j <= 3; j++) ph += de[j - 1] * Math.sin(2 * j * chi);
  return [ph * 180 / Math.PI, zone * 6 - 183 + Math.atan2(Math.sinh(eta1), Math.cos(xi1)) * 180 / Math.PI];
}
const interp1 = (x, xs, ys) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[ys.length - 1]; };
const percentile = (v, q) => { const s = [...v].sort((a, b) => a - b), p = (s.length - 1) * q, i = Math.floor(p); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (p - i); };
const pyRound = x => { const r = Math.round(x); return Math.abs(x % 1) === 0.5 && r % 2 ? r - 1 : r; };   // Python rounds halves to even
export const haversineKm = (la1, lo1, la2, lo2) => { const r = Math.PI / 180, a = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(a)); };

// Terrain tiles store 0 for water and whole metres for land, so "land" is any cell above 0. Which cells count as land
// is decided when the pack is built (area.json land_check.land_rule); the first pack used ground above 1.0 m only.
export class Area {
  constructor(base, loadPixels) { this.base = base; this.loadPixels = loadPixels; this.tiles = new Map(); }
  async init() {
    const j = u => fetch(this.base + u).then(r => { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); });
    [this.meta, this.fc] = await Promise.all([j("area.json"), j("forecast.json")]);
    [this.coarse, this.fine] = await Promise.all([this.loadPixels(this.base + "mask_coarse.png"), this.loadPixels(this.base + "mask_fine.png")]);
    // one byte per mask pixel: the coarse mask is large, and only one channel is ever read
    const slim = p => { const d = new Uint8Array(p.w * p.h); for (let i = 0; i < d.length; i++) d[i] = p.data[i * 4]; return { w: p.w, h: p.h, data: d }; };
    this.coarse = slim(this.coarse); this.fine = slim(this.fine);
    this.zone = this.meta.zone || 10;
    this.have = new Set(this.meta.tiles || []);
    this.cells = this.fc.cells.filter(c => c.exposed_fetch_m);
    // A model "water" cell is 3 km wide and its centre can sit on real land, or deep inside a bay. Mark each one, so the
    // exposed reading can prefer a cell whose centre is on the water and that is open to a fair distance.
    for (const c of this.cells) { c.on_land = this.land(c.lat, c.lon); c.open_m = c.exposed_fetch_m.reduce((a, b) => a + b, 0) / c.exposed_fetch_m.length; }
    return this;
  }
  // ---- coastline (fetch.py Mask.land) ----
  land(lat, lon) {
    const c = this.meta.mask.coarse, f = this.meta.mask.fine;
    if (lat >= f.s && lat < f.n && lon >= f.w && lon < f.e) {
      const r = Math.trunc((f.n - lat) / (f.n - f.s) * this.fine.h), q = Math.trunc((lon - f.w) / (f.e - f.w) * this.fine.w);
      return this.fine.data[r * this.fine.w + q] > 127;
    }
    if (lat < c.n && lat >= c.s && lon >= c.w && lon < c.e) {
      const r = Math.trunc((c.n - lat) / (c.n - c.s) * this.coarse.h), q = Math.trunc((lon - c.w) / (c.e - c.w) * this.coarse.w);
      return this.coarse.data[r * this.coarse.w + q] > 127;
    }
    // off the grid counts as land, except where the area says its west edge is open ocean
    return !(this.meta.mask.open_west && lon < c.w && lat < c.n && lat >= c.s);
  }
  // open-water distance every 5 degrees, then the cosine-squared weighted mean every 10 (FetchRose.effective)
  fetchRays(lat, lon) {
    const rays = [], kx = 111320 * Math.cos(lat * Math.PI / 180);
    for (let b = 0; b < 360; b += RAY_STEP_DEG) {
      const cb = Math.cos(b * Math.PI / 180), sb = Math.sin(b * Math.PI / 180); let hit = FETCH_MAX_M;
      for (let d = FETCH_STEP_M; d <= FETCH_MAX_M; d += FETCH_STEP_M) if (this.land(lat + d * cb / 111320, lon + d * sb / kx)) { hit = d; break; }
      rays.push(hit);
    }
    return rays;
  }
  effectiveFetch(rays) {
    const n = SPREAD_DEG / RAY_STEP_DEG, N = rays.length, out = [];
    for (let deg = 0; deg < 360; deg += 10) { let s = 0, ws = 0;
      for (let o = -n; o <= n; o++) { const w = Math.cos(o * RAY_STEP_DEG * Math.PI / 180) ** 2; s += rays[((deg / RAY_STEP_DEG + o) % N + N) % N] * w; ws += w; }
      out.push(Math.round(s / ws)); }
    return out;
  }
  // ---- terrain + tree height ----
  async tile(tx, ty) {
    const k = `${tx}_${ty}`;
    if (!this.tiles.has(k)) this.tiles.set(k, this.have.has(k) ? this.loadPixels(`${this.base}terrain/${k}.png`) : Promise.resolve(null));
    return this.tiles.get(k);
  }
  // 10 m cells around a point, as height(c, r) and trees(c, r) in metres
  async surfaces(lat, lon) {
    const m = this.meta, [x, y] = utm(lat, lon, this.zone), c0 = Math.floor((x - m.x0) / m.cell_m), r0 = Math.floor((m.y0 - y) / m.cell_m), half = m.ray_m / m.cell_m + 2;
    const need = [];
    for (let ty = Math.floor((r0 - half) / m.tile); ty <= Math.floor((r0 + half) / m.tile); ty++)
      for (let tx = Math.floor((c0 - half) / m.tile); tx <= Math.floor((c0 + half) / m.tile); tx++) need.push([tx, ty]);
    const got = new Map(await Promise.all(need.map(async ([tx, ty]) => [`${tx}_${ty}`, await this.tile(tx, ty)])));
    const px = (c, r) => { const t = got.get(`${Math.floor(c / m.tile)}_${Math.floor(r / m.tile)}`); return t ? [t.data, (((r % m.tile) * m.tile) + (c % m.tile)) * 4] : null; };
    return { c0, r0, cell: m.cell_m,
      height: (c, r) => { const p = px(c, r); return p ? p[0][p[1]] * 256 + p[0][p[1] + 1] : 0; },
      trees: (c, r) => { const p = px(c, r); return p ? p[0][p[1] + 2] : 0; } };
  }
  // ---- for drawing the reasoning ----
  // corners of one terrain tile as [lon, lat]: top-left, top-right, bottom-right, bottom-left
  tileCorners(tx, ty) { const m = this.meta, sp = m.tile * m.cell_m, l = m.x0 + tx * sp, t = m.y0 - ty * sp;
    return [[l, t], [l + sp, t], [l + sp, t - sp], [l, t - sp]].map(([x, y]) => { const [la, lo] = utmInv(x, y, this.zone); return [lo, la]; }); }
  // tiles that touch a lon/lat box
  tilesIn(w, s, e, n) { const m = this.meta, sp = m.tile * m.cell_m, P = [[s, w], [s, e], [n, w], [n, e]].map(([la, lo]) => utm(la, lo, this.zone));
    const xs = P.map(q => q[0]), ys = P.map(q => q[1]), out = [];
    for (let ty = Math.floor((m.y0 - Math.max(...ys)) / sp); ty <= Math.floor((m.y0 - Math.min(...ys)) / sp); ty++)
      for (let tx = Math.floor((Math.min(...xs) - m.x0) / sp); tx <= Math.floor((Math.max(...xs) - m.x0) / sp); tx++) if (this.have.has(`${tx}_${ty}`)) out.push([tx, ty]);
    return out; }
  // ground height and tree height (m) at a point, or null off the grid
  async landAt(lat, lon) { const m = this.meta, [x, y] = utm(lat, lon, this.zone), c = Math.floor((x - m.x0) / m.cell_m), r = Math.floor((m.y0 - y) / m.cell_m);
    const t = await this.tile(Math.floor(c / m.tile), Math.floor(r / m.tile)); if (!t) return null;
    const i = ((r % m.tile) * m.tile + (c % m.tile)) * 4; return { terrain: t.data[i] * 256 + t.data[i + 1], trees: t.data[i + 2] }; }
  // the point d metres from a spot along a bearing, as [lon, lat]
  along(lat, lon, bearing, d) { const [x, y] = utm(lat, lon, this.zone), a = bearing * Math.PI / 180, [la, lo] = utmInv(x + d * Math.sin(a), y + d * Math.cos(a), this.zone); return [lo, la]; }
  // per 10 degrees: how much of the outside wind gets in (1 = open water that way). Returns the working, for drawing later.
  shelter(s) {
    const RES = s.cell, fac = [], why = [];
    for (let k = 0; k < 36; k++) {
      const a = k * 10 * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a); let dist = null;
      const at = d => [s.c0 + pyRound(d * sa / RES), s.r0 - pyRound(d * ca / RES)];
      for (let d = RES; d < this.meta.ray_m - 450; d += RES) { const [c, r] = at(d); if (s.height(c, r) > 0) { dist = d; break; } }
      if (dist === null) { fac.push(1); why.push(null); continue; }
      const tt = [], cn = [];
      for (let d = dist; d < dist + 400; d += RES) { const [c, r] = at(d), h = s.height(c, r); if (h > 0) { tt.push(h); cn.push(s.trees(c, r)); } }
      const top = Math.max(...tt), tree = percentile(cn, 0.75);
      fac.push(interp1(dist / (top + tree), XS, RS)); why.push({ dist, terrain: top, trees: tree });
    }
    return { factor: fac.map((_, k) => +((fac[(k + 35) % 36] + fac[k] + fac[(k + 1) % 36]) / 3).toFixed(3)), why };
  }
  // nearest forecast cell passing a test (default: any usable cell)
  nearestCell(lat, lon, ok = () => true) {
    const k = Math.cos(lat * Math.PI / 180); let best = null, bd = Infinity;
    for (const c of this.cells) { if (!ok(c)) continue; const d = (c.lat - lat) ** 2 + ((c.lon - lon) * k) ** 2; if (d < bd) { bd = d; best = c; } }
    return best;
  }
  // Where "exposed" is read by default. Within NEAR_KM: the nearest cell that is on the water and open (mean fetch of
  // OPEN_M or more), else the most open cell on the water. Failing that, the nearest on the water, then the nearest
  // of any. An assumption, tunable, and the user can drag the dot to overrule it.
  exposedCell(lat, lon) {
    const near = c => !c.on_land && haversineKm(lat, lon, c.lat, c.lon) <= NEAR_KM;
    const open = this.nearestCell(lat, lon, c => near(c) && c.open_m >= OPEN_M); if (open) return open;
    const best = this.cells.filter(near).sort((a, b) => b.open_m - a.open_m)[0];
    return best || this.nearestCell(lat, lon, c => !c.on_land) || this.nearestCell(lat, lon);
  }
  inTapArea(lat, lon) { const [w, s, e, n] = this.meta.tap_bbox; return lon >= w && lon <= e && lat >= s && lat <= n; }
  // The answer for one spot. Throws { reason } when there is nothing honest to say.
  // cell: read exposed wind from this forecast cell instead of the automatic choice (the user moved the dot).
  async spot(lat, lon, cell = null) {
    if (!this.inTapArea(lat, lon)) throw { reason: "outside" };
    const s = await this.surfaces(lat, lon);
    if (this.land(lat, lon) || s.height(s.c0, s.r0) > 0) throw { reason: "land" };
    const sh = this.shelter(s), rays = this.fetchRays(lat, lon), picked = !!cell; cell = cell || this.exposedCell(lat, lon);
    return { lat, lon, water_cell_km: +haversineKm(lat, lon, cell.lat, cell.lon).toFixed(1), exposed: { lat: cell.lat, lon: cell.lon, picked, on_land: cell.on_land, open_m: Math.round(cell.open_m), ring: cell.ring, land_share: cell.land_share, nbr_land: cell.nbr_land },
      shelter: sh.factor, shelter_why: sh.why, fetch_rays_m: rays, fetch_m: this.effectiveFetch(rays), exposed_fetch_m: cell.exposed_fetch_m,
      hours: this.fc.times.map((t, i) => ({ t, ws: cell.ws[i], wd: cell.wd[i], gust: cell.gust[i] })) };
  }
}
export { utm, utmInv };
