// The anchorage rose and its scrubber, lifted from spikes/rose-prototype/template.html (one-rose view).
// Presentation only: it is handed a "place" from engine.js and draws it. SI inside, knots and feet at display.
const KT = 1.94384, G = 9.81, FT = 3.28084, NS = "http://www.w3.org/2000/svg";
let TZ = "America/Los_Angeles";
export const setTZ = z => { TZ = z; };
const WIND_RANGE = [0.6, 1.15], WAVE_RANGE = [0.6, 1.0];   // rough ranges from the spike checks, not measured uncertainty
const COMPASS = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
const el = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const compass = d => COMPASS[Math.round(d / 22.5) % 16];
const nice = (v, step) => Math.ceil(v / step) * step;
const ft = m => (m * FT).toFixed(1);
const fmtT = (d, o) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, ...o }).format(d);
const localHour = d => +new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false }).format(d) % 24;
const interp = (arr, deg) => { const x = ((deg % 360) + 360) % 360 / 10, i = Math.floor(x) % 36, f = x - Math.floor(x); return arr[i] * (1 - f) + arr[(i + 1) % 36] * f; };
const xy = (deg, r) => [r * Math.sin(deg * Math.PI / 180), -r * Math.cos(deg * Math.PI / 180)];
const R0 = 20, R1 = 150, DIRS = Array.from({ length: 72 }, (_, i) => i * 5);
// How far off the forecast direction might be. ASSUMED, not measured: about 20 degrees in a breeze, wider in light air.
const spread = kt => Math.max(20, Math.min(60, 20 + (10 - kt) * 4));
const kern = (d, wd, sg) => { const x = ((d - wd + 540) % 360) - 180; return Math.exp(-.5 * x * x / (sg * sg)); };

export function makeRose(P) {
  const grow = (u10, fetch) => { const u = Math.max(u10, 0.1), us = Math.sqrt(0.001 * (1.1 + 0.035 * u)) * u, x = G * fetch / (us * us);
    return { hs: Math.min(P.hs_coef * Math.sqrt(x), P.hs_full) * us * us / G, tp: Math.min(P.tp_coef * Math.cbrt(x), P.tp_full) * us / G }; };
  const derive = p => p.hours.map(h => { const f = interp(p.shelter, h.wd), w = grow(h.ws, interp(p.fetch_m, h.wd));
    return { t: new Date(h.t.replace("Z", ":00Z")), hsx: grow(h.ws, interp(p.exposed_fetch_m, h.wd)).hs, out: h.ws * KT, gust: h.gust * KT, wd: h.wd, f, at: h.ws * KT * f, hs: w.hs, tp: w.tp, ws: h.ws }; });
  // One scale per spot, fixed across the whole forecast and at every size: the rim is the strongest exposed wind
  // (and sea state) this spot's forecast holds, with a floor so a calm forecast does not look dramatic.
  function scales(h) {
    const HFT = Math.max(1, nice(Math.max(...h.map(x => x.hsx)) * FT * 1.02, 0.5));
    S = { WMAX: Math.max(20, nice(Math.max(...h.map(x => x.out)) * 1.05, 5)), HFT, HMAX: HFT / FT };
  }
  let S = null, p = null, hi = 0, w0 = 0, w1 = 0, N = 0, timer = null, dom = null, onChange = () => {};
  const windAt = (x, d) => x.out * interp(p.shelter, d) * kern(d, x.wd, spread(x.out));
  const chopAt = (x, d) => grow(x.ws, interp(p.fetch_m, d)).hs * kern(d, x.wd, spread(x.out));

  function chip(g, deg, r, s, fs) { const [x, y] = xy(deg, r), w = s.length * fs * .64 + 6;
    g.append(el("rect", { x: x - w / 2, y: y - fs * .7, width: w, height: fs * 1.3, fill: css("--paper"), opacity: .85 }));
    g.append(el("text", { x, y: y + fs * .35, "text-anchor": "middle", "font-size": fs, fill: css("--ink-2") }, s)); }
  function zone(svg, z, c) {
    const R = v => z.r0 + (z.r1 - z.r0) * Math.min(v / z.max, 1), g = el("g"), labels = el("g");
    if (z.ticks) for (const t of z.ticks) { g.append(el("circle", { r: R(t), fill: "none", stroke: css("--rule"), "stroke-width": c ? 2 : 1 })); if (!c) chip(labels, 315, R(t), z.fmt(t), 13); }
    else { for (const r of [z.r0, z.r1]) g.append(el("circle", { r, fill: "none", stroke: css("--rule"), "stroke-width": c ? 2 : 1 })); if (!c) chip(labels, 315, z.r1, z.fmt(z.max), 13); }
    const poly = vals => vals.map((v, i) => xy(i * 5, R(v)).map(n => n.toFixed(1)).join(",")).join(" ");
    const hole = `M0,${-z.r0}A${z.r0},${z.r0} 0 1 0 0,${z.r0}A${z.r0},${z.r0} 0 1 0 0,${-z.r0}Z`, ring = vals => "M" + poly(vals).split(" ").join("L") + "Z" + hole;
    g.append(el("path", { d: ring(z.env), "fill-rule": "evenodd", fill: z.color, "fill-opacity": .14, stroke: z.color, "stroke-opacity": .3, "stroke-width": c ? 2.5 : 1, "stroke-linejoin": "round" }));
    g.append(el("path", { d: ring(z.lobe), "fill-rule": "evenodd", fill: z.color, "fill-opacity": .32, stroke: z.color, "stroke-width": c ? 6 : 2, "stroke-linejoin": "round" }));
    const cu = z.cur, lo = xy(cu.wd, R(cu.lo)), hi2 = xy(cu.wd, R(cu.hi)), tip = xy(cu.wd, R(cu.v));
    if (!c) g.append(el("line", { x1: lo[0], y1: lo[1], x2: hi2[0], y2: hi2[1], stroke: z.color, "stroke-width": 7, "stroke-opacity": .4, "stroke-linecap": "round" }));
    g.append(el("circle", { cx: tip[0], cy: tip[1], r: c ? 12 : 5.5, fill: z.color, stroke: css("--paper"), "stroke-width": c ? 4 : 2 }));
    svg.append(g); return labels;
  }
  function drawRose() {
    const svg = dom.rose, c = dom.compact(), h = p.h[hi], r0 = c ? R0 + 14 : R0, ro = R1 + (c ? 92 : 80);
    if (!p.env) p.env = { wind: DIRS.map(d => Math.max(...p.h.slice(w0, w1 + 1).map(x => windAt(x, d)))), wave: DIRS.map(d => Math.max(...p.h.slice(w0, w1 + 1).map(x => chopAt(x, d)))) };
    svg.innerHTML = ""; const half = ro + (c ? 8 : 34); svg.setAttribute("viewBox", `${-half} ${-half} ${2 * half} ${2 * half}`);
    svg.append(el("circle", { r: ro, fill: "none", stroke: css("--rule"), "stroke-width": c ? 2.5 : 1 }));
    if (c) svg.append(el("line", { x1: 0, y1: -ro + 9, x2: 0, y2: -ro - 5, stroke: css("--ink"), "stroke-width": 5, "stroke-linecap": "round" }));
    else ["N", "E", "S", "W"].forEach((t, i) => { const [x, y] = xy(i * 90, ro + 18); svg.append(el("text", { x, y: y + 6, "text-anchor": "middle", "font-size": 16, "font-weight": 600, fill: css("--ink") }, t)); });
    const ticks = (max, step) => { const o = []; for (let t = step; t <= max + 1e-9; t += step) o.push(+t.toFixed(2)); return o; };
    const wind = { color: css("--wind"), max: S.WMAX, ticks: c ? [S.WMAX / 2, S.WMAX] : ticks(S.WMAX, 10), fmt: t => t + " kt", r0, r1: R1,
      lobe: DIRS.map(d => windAt(h, d)), env: p.env.wind, cur: { wd: h.wd, v: h.at, lo: h.at * WIND_RANGE[0], hi: Math.min(h.at * WIND_RANGE[1], h.out) } };
    const wave = { color: css("--wave"), max: S.HMAX, ticks: null, fmt: t => +(t * FT).toFixed(2) + " ft", r0: R1 + 18, r1: R1 + 62,
      lobe: DIRS.map(d => chopAt(h, d)), env: p.env.wave, cur: { wd: h.wd, v: h.hs, lo: h.hs * WAVE_RANGE[0], hi: h.hs } };
    const l1 = zone(svg, wind, c), l2 = zone(svg, wave, c);
    const d = c ? 24 : 11, w = c ? 7 : 3.6;     // pointer just inside the rim, aimed at the centre
    svg.append(el("polygon", { points: [xy(h.wd, ro - d - 2), xy(h.wd - w, ro - 2), xy(h.wd + w, ro - 2)].map(q => q.map(n => n.toFixed(1)).join(",")).join(" "), fill: css("--now") }));
    svg.append(el("path", { d: "M0,-13 C5,-6 5.5,4 3.5,11 L-3.5,11 C-5.5,4 -5,-6 0,-13Z", fill: css("--ink"), transform: `rotate(${h.wd}) scale(${c ? 1.9 : 1})` }));
    svg.append(l1, l2);
    if (!c) { chip(svg, 45, wave.r1, "sea state", 13); chip(svg, 45, R1 - 8, "wind", 13); }
  }
  function drawScrub() {
    const svg = dom.scrub, W = Math.max(300, Math.round(svg.getBoundingClientRect().width) || 380), pad = 50, x = i => pad + (W - 2 * pad) * i / N, ty = 40;
    svg.innerHTML = ""; svg.setAttribute("viewBox", `0 0 ${W} 72`); svg._W = W;
    const top = v => ty - 6 - 24 * Math.min(v / S.WMAX, 1);
    svg.append(el("path", { d: p.h.map((h, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${top(h.at).toFixed(1)}`).join("") + `L${x(N)},${ty - 6}L${x(0)},${ty - 6}Z`, fill: css("--wind"), "fill-opacity": .3 }));
    svg.append(el("line", { x1: x(0), x2: x(N), y1: ty, y2: ty, stroke: css("--rule"), "stroke-width": 6, "stroke-linecap": "round" }));
    svg.append(el("line", { x1: x(w0), x2: x(w1), y1: ty, y2: ty, stroke: css("--wave"), "stroke-opacity": .6, "stroke-width": 6, "stroke-linecap": "round" }));
    p.h.forEach((h, i) => { if (localHour(h.t) === 0) svg.append(el("text", { x: x(i), y: 68, "text-anchor": "middle", "font-size": 10, fill: css("--ink-2") }, fmtT(h.t, { weekday: "short" }).toUpperCase())); });
    svg.append(el("rect", { x: x(hi) - 44, y: ty - 15, width: 88, height: 30, rx: 10, fill: css("--now") }));
    svg.append(el("text", { x: x(hi), y: ty + 4.5, "text-anchor": "middle", "font-size": 12, "font-weight": 600, fill: css("--paper") }, fmtT(p.h[hi].t, { weekday: "short", hour: "numeric" })));
    if (!svg._wired) { svg._wired = true; let d = false;
      const go = e => { const r = svg.getBoundingClientRect(); setHour(Math.round(((e.clientX - r.left) / r.width * svg._W - pad) / (svg._W - 2 * pad) * N)); };
      svg.addEventListener("pointerdown", e => { e.preventDefault(); d = true; svg.setPointerCapture(e.pointerId); stop(); go(e); });
      svg.addEventListener("pointermove", e => { if (d) go(e); });
      svg.addEventListener("pointerup", () => d = false); }
  }
  function text() {
    const h = p.h[hi], dir = compass(h.wd);
    dom.when.textContent = fmtT(h.t, { weekday: "long", month: "short", day: "numeric", hour: "numeric" }) + (hi === 0 ? "  ·  start of forecast" : `  ·  +${hi} h`);
    // Lead with the estimate at the spot. The open water figure is support, and a button: it shows where it was read.
    const open = t => `<button class="open" data-open aria-pressed="${dom.say.dataset.cell === "on"}">${t}</button>`;
    dom.say.innerHTML = h.out < 3 ? `Light air. ${open(`Open water nearby: about ${h.out.toFixed(0)} kt`)}. Nothing much reaches this spot.`
      : `About <b>${h.at.toFixed(0)} kt</b> here, from the ${dir}. ${open(`Open water nearby: ${h.out.toFixed(0)} kt, gusting ${h.gust.toFixed(0)}`)}. Sea state here near <b>${ft(h.hs)} ft</b>, against ${ft(h.hsx)} ft in open water.`;
    dom.wBig.textContent = h.at.toFixed(0);
    dom.wSub.textContent = `range ${(h.at * WIND_RANGE[0]).toFixed(0)} to ${Math.min(h.at * WIND_RANGE[1], h.out).toFixed(0)} · exposed ${h.out.toFixed(0)} ${dir}`;
    dom.hBig.textContent = ft(h.hs);
    dom.hSub.textContent = `range ${ft(h.hs * WAVE_RANGE[0])} to ${ft(h.hs)} · exposed ${ft(h.hsx)} · ${h.tp.toFixed(1)} s`;
  }
  function peaks() {
    const idx = Array.from({ length: w1 - w0 + 1 }, (_, k) => w0 + k);
    const iw = idx.reduce((a, k) => p.h[k].at > p.h[a].at ? k : a, w0), ih = idx.reduce((a, k) => p.h[k].hs > p.h[a].hs ? k : a, w0);
    const lab = k => fmtT(p.h[k].t, { weekday: "short", hour: "numeric" });
    dom.peakW.textContent = `Wind ${p.h[iw].at.toFixed(0)} kt, ${lab(iw)}`; dom.peakW.onclick = () => { stop(); setHour(iw); };
    dom.peakH.textContent = `Sea state ${ft(p.h[ih].hs)} ft, ${lab(ih)}`; dom.peakH.onclick = () => { stop(); setHour(ih); };
    dom.winlab.textContent = `${lab(w0)} to ${lab(w1)}`;
  }
  function setHour(i) { hi = Math.max(0, Math.min(N, i)); drawRose(); drawScrub(); text(); onChange(p.h[hi], hi); }
  function setWindow(hours) { w0 = 0; w1 = Math.min(N, hours); p.env = null;
    [...dom.wins.children].forEach(b => b.setAttribute("aria-pressed", +b.dataset.w === hours)); peaks(); setHour(Math.min(hi, w1)); }
  function stop() { clearInterval(timer); timer = null; dom.play.textContent = "Play"; dom.play.setAttribute("aria-pressed", "false"); }
  return {
    stop, setHour, redraw: () => p && setHour(hi),
    state: () => ({ hi, w0, w1, N, S, hour: p && p.h[hi] }),
    mount(d, cb) { dom = d; onChange = cb || onChange;
      [...dom.wins.children].forEach(b => b.onclick = () => { stop(); setWindow(+b.dataset.w); });
      dom.play.onclick = () => { if (timer) return stop(); if (hi >= w1) setHour(w0);
        dom.play.textContent = "Pause"; dom.play.setAttribute("aria-pressed", "true");
        timer = setInterval(() => { if (hi >= w1) return stop(); setHour(hi + 1); }, 300); }; },
    show(place) { stop(); const keep = p ? hi : 0; p = { ...place, h: derive(place) }; N = p.h.length - 1; scales(p.h);
      [...dom.wins.children].forEach(b => { if (+b.dataset.w > N) b.remove(); });
      hi = Math.min(keep, N); setWindow(w1 && w1 <= N ? w1 : N); return p; },
  };
}
