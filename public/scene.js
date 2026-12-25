// خيمتنا: مشهد الخيمة. محرك رسم صغير بـ WebGL2 بدون أي مكتبة خارجية.
// Scene.init(canvas) ثم Scene.set({eid, gifts, level}) ، Scene.pick(x,y) ، Scene.thumb(kind,color)
(() => {
'use strict';
const COLORS = ['#c8232c', '#e07b1a', '#128a86', '#b52d72', '#3c51c4', '#2f7d3b'];
const { sin, cos, PI, abs, max, min, pow, hypot, floor } = Math;

// ---------- matrices (column-major)
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const norm = v => { const l = hypot(...v) || 1; return v.map(x => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const look = (e, t) => { const z = norm(sub(e, t)), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]); };
const persp = (f, a, n, r) => { const t = 1 / Math.tan(f / 2); return new Float32Array([t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0]); };
const ortho = (s, n, f) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]);
const lin = h => [1, 3, 5].map(i => pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hashOf = s => { let h = 7; for (const c of String(s)) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return h; };

// ---------- materials: 0 matte, 1 brass, 2 glowing, 3 sadu, 4 sand, 5 name card, 6 tent stripes, 7 glazed, 8 leaf
class Mesh {
  constructor() { this.d = []; this.g = []; this.st = [[1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]]; }
  // affine: columns x,y,z,t
  at(x, y, z, o, fn) {
    const { ry = 0, rx = 0, rz = 0, s = 1 } = o || {}, m = this.st.at(-1);
    const cy = cos(ry), sy = sin(ry), cx = cos(rx), sx = sin(rx), cz = cos(rz), sz = sin(rz);
    const R = [cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz, -cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz, sy * cx, -sx, cy * cx].map(v => v * s);
    const ap = (a, b, c) => [0, 1, 2].map(i => m[i] * a + m[3 + i] * b + m[6 + i] * c);
    const t = ap(x, y, z).map((v, i) => v + m[9 + i]);
    this.st.push([...ap(R[0], R[1], R[2]), ...ap(R[3], R[4], R[5]), ...ap(R[6], R[7], R[8]), ...t]);
    fn(); this.st.pop();
  }
  p(v) { const m = this.st.at(-1); return [0, 1, 2].map(i => m[i] * v[0] + m[3 + i] * v[1] + m[6 + i] * v[2] + m[9 + i]); }
  n(v) { const m = this.st.at(-1); return norm([0, 1, 2].map(i => m[i] * v[0] + m[3 + i] * v[1] + m[6 + i] * v[2])); }
  v(p, n, c, mat, uv) { this.d.push(...this.p(p), ...this.n(n), c[0], c[1], c[2], uv ? uv[0] : 0, uv ? uv[1] : 0, mat); }
  tri(a, b, c, col, mat = 0, uv) { const n = norm(cross(sub(b, a), sub(c, a))); [a, b, c].forEach((p, i) => this.v(p, n, col, mat, uv && uv[i])); }
  quad(a, b, c, d, col, mat = 0, uv) { this.tri(a, b, c, col, mat, uv && [uv[0], uv[1], uv[2]]); this.tri(a, c, d, col, mat, uv && [uv[0], uv[2], uv[3]]); }
  // smooth surface from fn(u,v) -> point
  grid(fn, nu, nv, col, mat = 0, uvf) {
    const e = 1e-3, P = [], N = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = fn(u, v);
      const du = sub(fn(min(1, u + e), v), fn(max(0, u - e), v)), dv = sub(fn(u, min(1, v + e)), fn(u, max(0, v - e)));
      let n = cross(du, dv); n = hypot(...n) < 1e-12 ? [0, 1, 0] : norm(n); P.push(p); N.push(n);
    }
    const c = typeof col == 'function' ? col : () => col, w = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const k = (j + b) * w + i + a, u = (i + a) / nu, v = (j + b) / nv; this.v(P[k], N[k], c(u, v), mat, uvf ? uvf(u, v, P[k]) : [u, v]);
    }
  }
  lathe(pr, col, mat = 0, seg = 18) { // profile [[r,y],...] bottom to top
    const nrm = pr.slice(1).map((q, i) => norm([q[1] - pr[i][1], -(q[0] - pr[i][0]), 0]));
    const at = (i, side) => { const a = nrm[i - 1], b = nrm[i], me = side ? b : a, ot = side ? a : b; return ot && dot(me, ot) > .72 ? norm([me[0] + ot[0], me[1] + ot[1], 0]) : me; };
    for (let i = 0; i < pr.length - 1; i++) { const n0 = at(i, 1), n1 = at(i + 1, 0);
      for (let k = 0; k < seg; k++) { const A = k / seg * 2 * PI, B = (k + 1) / seg * 2 * PI;
        const V = (q, n, t) => this.v([q[0] * cos(t), q[1], q[0] * sin(t)], [n[0] * cos(t), n[1], n[0] * sin(t)], col, mat, [t, q[1]]);
        const a = pr[i], b = pr[i + 1]; V(a, n0, A); V(b, n1, A); V(b, n1, B); V(a, n0, A); V(b, n1, B); V(a, n0, B); } }
  }
  ball(r, col, mat = 0, seg = 10, sy = 1) { this.lathe(Array.from({ length: seg / 2 + 1 }, (_, i) => { const a = -PI / 2 + i / (seg / 2) * PI; return [r * cos(a), r * sin(a) * sy]; }), col, mat, seg); }
  box(w, h, d, col, mat = 0, r = .04, uvs) { // soft-edged, sits on y=0
    const H = [w / 2, h / 2, d / 2]; r = min(r, ...H.map(x => x * .9));
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) { const a = (ax + 1) % 3, b = (ax + 2) % 3, G = [];
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const q = [0, 0, 0]; q[ax] = s * H[ax]; q[a] = [-H[a], -H[a] + r, H[a] - r, H[a]][i]; q[b] = [-H[b], -H[b] + r, H[b] - r, H[b]][j];
        const inn = q.map((x, k) => max(-H[k] + r, min(H[k] - r, x))), n = norm(sub(q, inn)); G.push([inn.map((x, k) => x + n[k] * r + (k == 1 ? H[1] : 0)), n, uvs ? [(ax == 0 ? q[2] : q[0]) * uvs, (ax == 1 ? q[2] : q[1] + H[1]) * uvs] : [0, 0]]); }
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) for (const k of [0, 1, 5, 0, 5, 4]) { const g = G[j * 4 + i + k]; this.v(g[0], g[1], col, mat, g[2]); } }
  }
  tube(pts, r, col, mat = 0, seg = 6) { const R = typeof r == 'function' ? r : () => r;
    this.grid((u, v) => { const f = v * (pts.length - 1), i = min(pts.length - 2, floor(f)), t = f - i, p = pts[i].map((x, k) => x + (pts[i + 1][k] - x) * t), d = norm(sub(pts[i + 1], pts[i])), x = norm(cross(abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0], d)), y = cross(d, x), a = u * 2 * PI; return p.map((q, k) => q + (x[k] * cos(a) + y[k] * sin(a)) * R(v)); }, seg, pts.length - 1, col, mat); }
  glow(x, y, z, size, col, fl = 0) { this.g.push(...this.p([x, y, z]), size, ...col, fl); }
}

const BRASS = lin('#d9a441'), GOLD = lin('#f2c45c'), CREAM = lin('#fff1d8'), WOOD = lin('#6b3d24'), DARK = lin('#2a1512'), WHITE = lin('#fffaf0'), WARM = [1, .55, .18];

// ---------- gifts: every one is about .6 wide and stands on y=0
const plate = (m, c, r = .3) => { m.lathe([[0, .01], [r * .55, .01], [r, .055], [r, .075], [r * .6, .035], [0, .035]], WHITE, 7, 24); m.lathe([[r * .93, .066], [r * 1.005, .078], [r * .94, .078]], c, 7, 24); };
const lantern = (m, c, s = 1) => {
  m.at(0, 0, 0, { s }, () => {
    m.lathe([[0, 0], [.17, 0], [.19, .03], [.15, .07], [.13, .09]], BRASS, 1, 6);
    m.lathe([[.13, .09], [.2, .24], [.17, .43], [.12, .46]], c.map(x => x * 1.1 + .02), 2, 6);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 2 * PI; m.tube([[.133, .09], [.205, .24], [.175, .43], [.12, .47]].map(([r, y]) => [r * cos(a), y, r * sin(a)]), .011, BRASS, 1, 4); }
    m.lathe([[.21, .235], [.215, .25], [.205, .262]], BRASS, 1, 6);
    m.lathe([[.17, .45], [.17, .475], [.1, .54], [.085, .6], [.03, .66], [0, .7]], BRASS, 1, 12);
    m.at(0, .73, 0, {}, () => m.tube(Array.from({ length: 11 }, (_, i) => [.045 * cos(i / 10 * 2 * PI), .045 * sin(i / 10 * 2 * PI), 0]), .009, BRASS, 1, 4));
    m.glow(0, .27, .02, 1.5, [c[0] * .4 + .3, c[1] * .4 + .15, c[2] * .4 + .05], 1);
  });
};
const cup = (m, c) => { m.lathe([[0, .005], [.035, .005], [.04, .02], [.062, .1], [.056, .1], [.036, .03]], WHITE, 7, 14); m.lathe([[.0555, .066], [.0605, .088]], c, 7, 14); m.lathe([[.053, .084], [0, .084]].reverse(), lin('#8a5a20'), 7, 12); };
const dallah = (m, c, s = 1) => m.at(0, 0, 0, { s }, () => {
  m.lathe([[0, 0], [.15, 0], [.16, .02], [.19, .1], [.18, .19], [.11, .29], [.095, .36], [.13, .42], [.135, .44]], BRASS, 1, 20);
  m.lathe([[.183, .06], [.196, .1], [.19, .165]], c, 7, 20);
  m.lathe([[.14, .44], [.12, .49], [.05, .58], [.02, .62], [.035, .66], [0, .7]], GOLD, 1, 16);
  m.grid((u, v) => { const a = (u - .5) * 1.5, t = v; const x = -.11 - t * .24, w = .065 * (1 - t * .85); return [x + abs(a) * .03, .3 + t * .2 + abs(a) * .045 * (1 - t), sin(a) * w * 1.4]; }, 6, 5, BRASS, 1);
  m.tube([[.11, .42, 0], [.23, .43, 0], [.27, .36, 0], [.25, .24, 0], [.185, .14, 0]], .018, BRASS, 1, 6);
});
const GIFTS = {
  fanous: (m, c) => lantern(m, c, 1.05),
  sambosa: (m, c, r) => { plate(m, c, .33); const g = lin('#d98a2b'), g2 = lin('#b9641a');
    for (let i = 0; i < 9; i++) { const top = i > 5, a = i * 1.05 + (top ? i : 0), q = top ? .075 : .17; m.at(q * cos(a), top ? .205 : .13, q * sin(a), { ry: -a + PI / 2, rx: top ? .5 : .75 }, () => { const R = .15, C = [0, 1, 2].map(k => [R * sin(k * 2.094), 0, R * cos(k * 2.094)]), h = .055; for (let k = 0; k < 3; k++) { const A = C[k], B = C[(k + 1) % 3], u = A.map(x => x * .5), w = B.map(x => x * .5); u[1] = w[1] = h; m.quad(A, B, w, u, k == 1 ? g2 : g); m.tri(u, w, [0, h * 1.15, 0], lin('#e6a043')); const d = [A[0] * .5, -h * .6, A[2] * .5], e = [B[0] * .5, -h * .6, B[2] * .5]; m.quad(B, A, d, e, g2); } }); } },
  luqaimat: (m, c, r) => { m.lathe([[0, 0], [.13, 0], [.14, .03], [.27, .14], [.29, .18], [.265, .18], [.12, .06]], c, 7, 24); m.lathe([[.27, .175], [.292, .183], [.275, .19]], GOLD, 1, 24);
    const g = [lin('#c9761d'), lin('#d98c2e'), lin('#b8620f')]; let k = 0; for (const [n, q, y] of [[10, .195, .17], [6, .115, .23], [4, .06, .3], [1, 0, .37]]) for (let i = 0; i < n; i++) { const a = i / n * 2 * PI + y * 9; m.at(q * cos(a), y + r() * .012, q * sin(a), {}, () => m.ball(.06, g[k++ % 3], 7, 10)); }
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, q = r() * .17; m.at(q * cos(a), .45 - q * 1.05, q * sin(a), {}, () => m.ball(.007, CREAM, 0, 4)); } },
  kunafa: (m, c, r) => { m.lathe([[0, 0], [.3, 0], [.335, .05], [.32, .055], [.29, .03]], BRASS, 1, 28); m.lathe([[.295, .03], [.3, .085], [.285, .1], [0, .105]], lin('#e2701a'), 0, 28); m.lathe([[.27, .1], [.262, .106]], c, 7, 28);
    for (let i = 0; i < 90; i++) { const a = r() * 6.28, q = i < 50 ? r() * .1 : .2 + r() * .04; m.at(q * cos(a), .108, q * sin(a), { ry: a }, () => m.box(.022, .012, .014, lin(i % 3 ? '#6f9a34' : '#9ec04e'), 0, .003)); } },
  dallah: (m, c) => dallah(m, c, 1),
  finjan: (m, c, r) => { m.lathe([[0, 0], [.31, 0], [.345, .035], [.33, .04], [.3, .015], [0, .015]], BRASS, 1, 28); for (let i = 0; i < 6; i++) { const a = i / 5 * 2 * PI + .3, q = i < 5 ? .205 : 0; m.at(q * cos(a), .015, q * sin(a), { s: 1.25 }, () => cup(m, c)); } }
};

// ---------- the camp
const roofY = (x, z) => { const u = min(1, abs(x) / 4.7); return 2.25 + 2.75 * pow(1 - u, 1.3) - .1 * abs(sin(z * 1.35)) * (1 - u * .6); };
const saduUV = s => (u, v, p) => [p[0] * s, p[1] * s];
function sand(x, z) { const d = hypot(x, z); return max(0, d - 8) * .04 * (1 + sin(x * .21 + 1.3) * .8 + sin(z * .3 + x * .11) * .6) * (z < 3 ? 1 : .15) + .02 * sin(x * 2.1) * cos(z * 1.7) - .02; }
function cushion(m, x, z, ry, w, back) { m.at(x, 0, z, { ry }, () => { m.box(w, .2, .85, lin('#74131d'), 0, .07); m.at(0, .1, .43, {}, () => m.quad([-w / 2 + .06, -.05, 0], [w / 2 - .06, -.05, 0], [w / 2 - .06, .05, 0], [-w / 2 + .06, .05, 0], GOLD));
  for (let i = 0; i < back; i++) m.at(-w / 2 + (i + .5) * w / back, .2, -.33, { rx: -.16 }, () => m.box(w / back - .07, .5, .2, WHITE, 3, .07, 3.2)); }); }
function palm(m, x, z, h, lean, lit) { const y0 = sand(x, z), top = [x + lean, y0 + h, z]; const pts = Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [x + lean * t * t, y0 - .1 + (h + .1) * t, z]; });
  m.tube(pts, v => .2 - .07 * v + .02 * (floor(v * 12) % 2), lin('#7a5638'), 0, 9);
  for (let i = 0; i < 17; i++) { const a = i * 2.4, el = .75 - (i % 6) * .27, L = 2 + (i % 3) * .25, P = []; for (let k = 0; k <= 9; k++) { const t = k / 9, r = L * t * cos(el * .6); P.push([top[0] + cos(a) * r, top[1] + L * t * sin(el) - t * t * 1.35, top[2] + sin(a) * r]); }
    m.tube(P, .018, lin('#74813a'), 8, 3); const s = [-sin(a), 0, cos(a)];
    for (let k = 1; k < 9; k++) for (let h2 = 0; h2 < 2; h2++) for (const e of [-1, 1]) { const f = k + h2 * .5, i0 = floor(f), t = f - i0, q = P[i0].map((v, j) => v + (P[min(9, i0 + 1)][j] - v) * t), l = .52 * sin(PI * (.12 + f / 10)), fw = [cos(a), 0, sin(a)]; const tip = [0, 1, 2].map(j => q[j] + s[j] * e * l + fw[j] * l * .55 - (j == 1 ? .16 : 0)); m.tri(q, [0, 1, 2].map(j => q[j] + fw[j] * .1), tip, lin(k % 2 ? '#4f7434' : '#3d6430'), 8); } }
  for (const e of [-1, 1]) m.at(top[0] + e * .22, top[1] - .3, z + .14, {}, () => { for (let i = 0; i < 16; i++) m.at((i % 4 - 1.5) * .06, -floor(i / 4) * .1, (i * 7 % 3) * .05, {}, () => m.ball(.055, lin('#8a4216'), 7, 6)); });
  if (lit) for (let i = 0; i < 26; i++) { const t = i / 26, a = i * .9; m.at(x + lean * t * t + .2 * cos(a), y0 + h * t, z + .2 * sin(a), {}, () => { m.ball(.03, [1, .8, .4], 2, 5); m.glow(0, 0, 0, .35, WARM, i % 3); }); } }
function cat(m) { const f = lin('#d98f45'), w = CREAM; m.at(-2.95, 0, 3.75, { ry: .9, s: 1.15 }, () => {
  m.at(0, .2, 0, { rx: .15 }, () => m.ball(.19, f, 0, 14, 1.25)); m.at(0, .16, .1, {}, () => m.ball(.13, w, 0, 12, 1.2)); m.at(0, .5, .07, {}, () => { m.ball(.145, f, 0, 14, .92); m.at(0, -.035, .1, {}, () => m.ball(.065, w, 0, 10, .75)); m.at(0, -.015, .165, {}, () => m.ball(.014, lin('#c65a5a'), 0, 6));
    for (const e of [-1, 1]) { m.at(e * .055, .025, .125, {}, () => m.ball(.021, DARK, 7, 8)); m.at(e * .085, .1, 0, { rz: -e * .25 }, () => m.lathe([[.05, 0], [0, .11]], f, 0, 4)); } });
  for (const e of [-1, 1]) m.at(e * .07, .05, .19, {}, () => m.ball(.055, w, 0, 8, .8)); m.tube([[.12, .04, -.12], [.3, .05, -.1], [.36, .06, .08], [.28, .07, .2]], .04, f, 0, 7); }); }
function fire(m, lit) { m.at(3.35, 0, 4.25, {}, () => { for (let i = 0; i < 11; i++) { const a = i / 11 * 2 * PI; m.at(.46 * cos(a), .03, .46 * sin(a), { ry: a }, () => m.box(.2, .15, .17, lin(i % 2 ? '#7f6a5a' : '#96806c'), 0, .06)); } m.lathe([[.42, .02], [0, .04]], lin('#3a2a24'), 0, 16);
  for (let i = 0; i < 5; i++) { const a = i * 1.26; m.tube([[.3 * cos(a), .06, .3 * sin(a)], [-.04 * cos(a), .27, -.04 * sin(a)]], .04, WOOD, 0, 7); }
  if (lit) { for (let i = 0; i < 7; i++) { const a = i * .9, q = i ? .11 : 0, h = i ? .34 + (i % 3) * .08 : .62; m.at(q * cos(a), .1, q * sin(a), {}, () => m.lathe([[.02, 0], [.085, h * .25], [.05, h * .65], [0, h]], i ? [1, .3, .04] : [1, .62, .15], 2, 8)); } m.glow(0, .4, 0, 4.2, [1, .4, .1], 2); m.glow(0, .3, 0, 1.6, [1, .6, .25], 1); }
  m.at(-.62, .02, .25, { ry: 2.6 }, () => dallah(m, lin('#8e1a24'), .85)); }); }
const HANG = []; for (const e of [-1, 1]) for (let i = 0; i < 6; i++) { const t = (i + .75) / 6.4; HANG.push([e * 4.35 * t, 4.95 - 1.75 * t - .62 * sin(PI * t), .15 + 2.75 * t]); }
const SLOTS = big => { const o = []; for (let i = -4; i <= 4; i++) for (let j = -2; j <= (big ? 5 : 3); j++) { const x = i * .72 + (j & 1 ? .16 : -.16), z = j * .8 + .5; if (abs(x) < (big ? 3.1 : 2.75)) o.push([x, z, hypot(x * .9, z - 1.2)]); } return o.sort((a, b) => a[2] - b[2]); };

function buildCamp(eid, level) {
  const m = new Mesh(), roof = new Mesh(), RED = lin('#a31d2a');
  m.grid((u, v) => { const x = (u - .5) * 70, z = -44 + v * 72; return [x, sand(x, z), z]; }, 70, 60, lin('#d9b183'), 4, (u, v, p) => [p[0], p[2]]);
  // rug
  const x1 = level > 3 ? 3.45 : 3.05, z1 = level > 3 ? 5 : 3.5;
  m.at(0, .02, 0, {}, () => { m.grid((u, v) => [(u - .5) * 2 * x1, .012 * sin(u * 9) * sin(v * 7), -2.5 + v * (z1 + 2.5)], 24, 24, WHITE, 3, (u, v, p) => [p[0] * 1.35, p[2] * 1.35]);
    for (let i = 0; i < 74; i++) { const x = -x1 + (i + .5) / 74 * 2 * x1; m.quad([x - .02, 0, z1], [x + .02, 0, z1], [x + .025, -.012, z1 + .17], [x - .025, -.012, z1 + .17], CREAM); } });
  // tent back, sides, roof
  m.grid((u, v) => { const x = (u - .5) * 9.4; return [x, v * roofY(x, -3.4), -3.4 + .05 * sin(x * 5)]; }, 60, 10, WHITE, 6, (u, v, p) => [p[0], p[1]]);
  for (const e of [-1, 1]) m.grid((u, v) => { const z = -3.4 + u * 5.8, h = z < .2 ? 2.25 : 2.25 - pow((z - .2) / 2.2, 1.4) * 1.5; return [e * (4.7 + .06 * sin(z * 5) + max(0, z) * .16), v * h, z]; }, 44, 6, WHITE, 6, (u, v, p) => [p[2] + 20, p[1]]);
  roof.grid((u, v) => { const x = (u - .5) * 10.2, z = -3.5 + v * 3.7; return [x, roofY(x, z) - max(0, abs(x) - 4.7) * .7, z]; }, 72, 14, RED, 6, (u, v, p) => [40 + (u - .5) * 10.2, 30 + p[2]]);
  for (let i = 0; i < 34; i++) { const a = -5.1 + i * .3, b = a + .3, y = x => roofY(x, .2) - max(0, abs(x) - 4.7) * .7; roof.tri([a, y(a), .2], [(a + b) / 2, (y(a) + y(b)) / 2 - .3, .23], [b, y(b), .2], i % 2 ? CREAM : RED); }
  m.tube([[0, -.1, -3.2], [0, 4.98, -3.2]], .06, WOOD); m.tube([[0, 4.96, -3.4], [0, 4.96, .25]], .05, WOOD);
  for (const e of [-1, 1]) { m.tube([[e * 4.4, -.1, 2.95], [e * 4.4, 3.3, 2.95]], .055, WOOD); m.at(e * 4.4, 3.3, 2.95, {}, () => m.ball(.09, GOLD, 1)); m.tube([[e * 5.1, 2.0, -.2], [e * 7, .05, 1]], .012, CREAM, 0, 3); m.tube([[e * 5.1, 2.0, -3.2], [e * 7, .05, -4.2]], .012, CREAM, 0, 3); }
  // light strings, front lines
  for (const e of [-1, 1]) { const L = t => [e * 4.4 * t, 4.95 - 1.7 * t - .62 * sin(PI * t), .15 + 2.8 * t]; m.tube(Array.from({ length: 15 }, (_, i) => L(i / 14)), .012, DARK, 0, 3);
    for (let i = 0; i < 24; i++) { const p = L((i + .3) / 24); m.at(p[0], p[1] - .06, p[2], {}, () => { m.ball(.035, [1, .78, .42], 2, 6); if (!eid) m.glow(0, 0, 0, .42, WARM, i % 3); }); }
    if (eid) for (let i = 0; i < 13; i++) { const p = L((i + .5) / 13), q = L((i + 1.2) / 13); m.tri(p, q, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - .34, p[2]], lin(COLORS[i % 6])); } }
  // crescent on the back wall
  m.at(.12, 3.45, -3.05, {}, () => { const R = .62; m.grid((u, v) => { const a = .62 + u * (2 * PI - 1.24), t = .155 * pow(sin(PI * u), .7), b = v * 2 * PI; return [cos(a - .5) * (R + t * cos(b) - t), sin(a - .5) * (R + t * cos(b) - t), .06 * sin(b)]; }, 36, 8, [.95, .5, .1], 2); m.glow(0, 0, .1, 2.6, [.8, .45, .13], 0);
  });
  // seating
  cushion(m, 0, -2.75, 0, 6.2, 6); cushion(m, -3.95, .1, PI / 2, 4.6, 4); cushion(m, 3.95, .1, -PI / 2, 4.6, 4);
  for (const e of [-1, 1]) { m.at(e * 3.85, .0, -2.8, {}, () => { m.box(.6, .42, .6, WOOD, 0, .03); m.at(0, .42, 0, {}, () => lantern(m, lin(e < 0 ? '#128a86' : '#e07b1a'), 1.5)); }); m.at(e * 5.3, sand(5.3, 3.2), 3.3, {}, () => lantern(m, lin('#e07b1a'), 1.3)); }
  // clay jars
  for (const [x, z, s] of [[-5.9, 1.9, 1.15], [-6.5, 2.5, .8], [-5.75, 2.75, .6]]) m.at(x, sand(x, z) - .02, z, { s }, () => m.lathe([[0, 0], [.2, 0], [.36, .28], [.38, .5], [.27, .74], [.16, .84], [.21, .93], [.17, .93], [.12, .8]], lin('#b0623a'), 0, 20));
  palm(m, -4.3, -5.4, 6.9, -.6, level > 2); palm(m, 4.6, -6, 7.6, .5, level > 2); palm(m, 8.8, -1.5, 4.6, .5, level > 2); palm(m, -9.2, -6.5, 6.6, -.4, 0);
  fire(m, level > 0); if (level > 1) cat(m);
  return { m, roof };
}

// ---------- shaders
const COMMON = `#version 300 es
precision highp float;precision highp sampler2DShadow;`;
const VS = COMMON + `
layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec3 c;layout(location=3)in vec3 u;
uniform mat4 VP,LP;uniform vec3 off;out vec3 P,N,C,U;out vec4 S;
void main(){P=p+off;N=n;C=c;U=u;S=LP*vec4(P+n*.03,1.);gl_Position=VP*vec4(P,1.);}`;
const FS = COMMON + `
in vec3 P,N,C,U;in vec4 S;out vec4 o;
uniform sampler2DShadow sh;uniform sampler2D tag;uniform vec3 eye,L,Lc,sky,gnd,fog;uniform vec4 pl[6];uniform vec3 pc[6];uniform float tm,thumb,day;
float h(vec2 p){return fract(sin(dot(p,vec2(12.99,78.23)))*43758.5);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float st(float e,float x){float w=fwidth(x)+1e-4;return smoothstep(e-w,e+w,x);}
const vec3 R=vec3(.27,.012,.022),K=vec3(.018,.01,.012),W=vec3(.66,.54,.38),O=vec3(.72,.20,.03);
vec3 sadu(vec2 p){float b=floor(p.y),f=fract(p.y),k=mod(b,6.),x=p.x*2.,t=abs(fract(x)-.5)*2.;vec3 c;
 if(k<1.)c=mix(R,W,st(.42,f)*(1.-st(.58,f)));
 else if(k<2.)c=mix(K,W,st(t,f));
 else if(k<3.){float d=abs(fract(x*.5)-.5)*2.+abs(f-.5)*2.;c=mix(W,mix(R,K,1.-st(.35,d)),1.-st(.8,d));c=mix(K,c,1.-st(1.15,d));}
 else if(k<4.)c=mix(W,K,st(t,f));
 else if(k<5.)c=mix(R,O,st(.3,f)*(1.-st(.7,f))*st(.5,fract(x*2.)));
 else {float d=abs(fract(x)-.5)*2.+abs(f-.5)*2.;c=mix(R,W,1.-st(.55,d));c=mix(c,K,1.-st(.25,d));}
 return mix(c,vec3(.33,.13,.08),smoothstep(.35,1.2,fwidth(p.y)));}
vec3 tent(vec2 p){if(p.y>20.){float s=fract((p.x-40.)*.55+.25);vec3 c=mix(R*1.25,W,st(.6,s));return mix(c,K,st(.56,s)*(1.-st(.63,s)));}
 float y=p.y;if(y<.55)return sadu(vec2(p.x*1.5,y*5.4));if(y>2.05&&y<2.6)return sadu(vec2(p.x*1.5,(y-2.05)*7.2+1.));
 if(y>=2.6){vec3 t=vec3(.015,.10,.12);float d=abs(fract(p.x*1.4)-.5)+abs(fract(y*1.4)-.5);return mix(vec3(.45,.22,.05),t,st(.1,d));}
 float x=fract(p.x/1.1+.5)-.5;x*=1.1;float q=y-.55,a=max(abs(x)-.42,q-1.);float ar=q>.9?length(vec2(x,q-.9))-.42:abs(x)-.42;vec3 c=R*1.1;
 c=mix(c,W,1.-st(.0,ar));c=mix(c,vec3(.012,.11,.12),1.-st(-.05,ar));float d=abs(x)+abs(q-.72);c=mix(c,W,(1.-st(.24,d)));c=mix(c,O,(1.-st(.18,d)));c=mix(c,K,1.-st(.08,d));return c;}
void main(){int m=int(U.z+.5);vec3 V=normalize(eye-P),n=normalize(N);if(dot(n,V)<0.)n=-n;vec3 a=C;float sp=0.,gl=1.;
 if(m==5){vec4 t=texture(tag,U.xy);a=pow(t.rgb,vec3(2.2));}
 if(m==3)a=sadu(U.xy)*(.86+.28*ns(P.xz*38.+P.y*31.));
 if(m==6)a=tent(U.xy)*(.88+.24*ns(U.xy*30.));
 if(m==4){float r=ns(P.xz*.7)*.5+ns(P.xz*2.6)*.25;a*=.8+.35*r;n=normalize(n+vec3(ns(P.xz*5.)-.5,0.,(sin(P.z*11.+ns(P.xz*1.4)*7.)*.12))*.5*smoothstep(24.,4.,length(P-eye)-length(eye)+8.));}
 if(m==2){vec3 g=a*mix(2.6,1.5,day)*(1.+.08*sin(tm*7.+P.x*9.));o=vec4(g,1.);}
 else{
 vec3 s=S.xyz/S.w*.5+.5;float lit=0.;if(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.){for(int i=-1;i<2;i++)for(int j=-1;j<2;j++)lit+=texture(sh,vec3(s.xy+vec2(i,j)/1700.,s.z-.0012));lit/=9.;}else lit=1.;if(thumb>.5)lit=1.;
 float nl=max(dot(n,L),0.);if(m==6||m==8)nl=max(nl,.35*abs(dot(n,L))+.2);
 vec3 li=Lc*nl*lit+mix(gnd,sky,n.y*.5+.5);vec3 H=normalize(L+V);vec3 spec=vec3(0);
 float e=m==1?46.:60.,ks=m==1?1.6:m==7?.5:0.;spec+=Lc*lit*pow(max(dot(n,H),0.),e)*ks;
 for(int i=0;i<6;i++){vec3 d=pl[i].xyz-P;float q=dot(d,d);vec3 l=d/sqrt(q);float at=pl[i].w/(1.+q*1.1);li+=pc[i]*at*(max(dot(n,l),0.)*.85+.15);spec+=pc[i]*at*ks*pow(max(dot(n,normalize(l+V)),0.),e);}
 float ao=thumb>.5?1.:mix(.62,1.,smoothstep(0.,.35,P.y+(m==3||m==4?.4:0.)));vec3 c=a*li*ao;
 if(m==1){vec3 r=reflect(-V,n);float k=smoothstep(-.3,.9,r.y+.25*sin(r.x*5.));c=a*(li*.45+mix(gnd*.6,sky*1.4+vec3(.9,.62,.32)*mix(.55,.9,day),k));}
 if(m==7){c+=(sky*.35+.05)*pow(1.-max(dot(n,V),0.),3.);}
 c+=spec;if(m==4&&day<.5)c=c;
 c=mix(c,fog,thumb>.5?0.:smoothstep(8.,46.,length(P-eye)-length(eye)));o=vec4(c,1.);}
 vec3 x=o.rgb*mix(1.,.82,day);x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);o=vec4(pow(clamp(x,0.,1.),vec3(1./2.2)),1.);}`;
const SVS = COMMON + `layout(location=0)in vec3 p;uniform mat4 LP;uniform vec3 off;void main(){gl_Position=LP*vec4(p+off,1.);}`;
const SFS = COMMON + `void main(){}`;
const GVS = COMMON + `layout(location=0)in vec4 p;layout(location=1)in vec4 c;uniform mat4 VP;uniform float px,tm,k;uniform vec3 off;out vec3 C;
void main(){gl_Position=VP*vec4(p.xyz+off,1.);gl_PointSize=min(p.w*px/gl_Position.w,500.);C=c.rgb*k*(1.+.12*sin(tm*(3.+c.a*2.7)+p.x*5.+p.z*3.));gl_Position.z-=.012*gl_Position.w;}`;
const GFS = COMMON + `in vec3 C;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;float a=max(0.,1.-d);o=vec4(C*(a*a*.5+pow(a,7.)*.6),0.);}`;
const KVS = COMMON + `out vec2 q;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);q=p;gl_Position=vec4(p,1.,1.);}`;
const KFS = COMMON + `in vec2 q;out vec4 o;uniform float day,asp,tm,hz;uniform vec3 fg;float h(vec2 p){return fract(sin(dot(p,vec2(12.99,78.23)))*43758.5);}
void main(){float y=clamp((q.y-hz)/(1.-hz),0.,1.);y=smoothstep(-.12,1.,y);vec3 c=day>.5?mix(vec3(1.,.85,.64),vec3(.45,.72,.82),y):mix(vec3(.56,.24,.33),vec3(.10,.05,.18),y);
 vec2 p=vec2(q.x*asp,q.y);
 if(day<.5){vec2 g=p*26.,i=floor(g),f=fract(g)-.5;float r=h(i);vec2 d=f-(vec2(h(i+3.),h(i+7.))-.5)*.7;c+=vec3(1.,.93,.8)*step(.86,r)*smoothstep(.09*r,.0,length(d))*(.55+.45*sin(tm*1.5+r*90.))*smoothstep(.1,.35,y);
  vec2 m=(p-(asp<1.?vec2(-asp*.3,.6):vec2(-asp*.72,.72)))/(asp<1.?.62:1.);float a=length(m)-.085,b=length(m-vec2(.045,.028))-.075;c=mix(c,vec3(1.,.93,.76),smoothstep(.006,-.006,max(a,-b)));c+=vec3(.5,.35,.3)*.25*exp(-length(m)*7.);}
 else{vec2 m=(p-(asp<1.?vec2(-asp*.3,.6):vec2(-asp*.72,.72)))/(asp<1.?.62:1.);c=mix(c,vec3(1.,.97,.86),smoothstep(.01,-.01,length(m)-.1));c+=vec3(.4,.3,.12)*exp(-length(m)*4.);}
 o=vec4(c,1.);}`;

// ---------- runtime
let gl, cv, prog, state = { eid: false, gifts: [], level: 0 }, camp, roofB, items, fall, fallT = 0, centers = [], az = 0, azT = 0, zoom = 1, zoomT = 1, vis = true, dirty = true, VPm, tagTex, shTex, shFb, prevIds = null;
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
function program(v, f) { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); } return { p, u }; }
function upload(m, old) { if (old) { gl.deleteBuffer(old.b); gl.deleteBuffer(old.gb); gl.deleteVertexArray(old.a); gl.deleteVertexArray(old.ga); }
  const mk = (data, layout) => { const a = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); const st = layout.reduce((x, y) => x + y) * 4; let o = 0; layout.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st, o); o += n * 4; }); gl.bindVertexArray(null); return [a, b]; };
  const [a, b] = mk(m.d, [3, 3, 3, 3]), [ga, gb] = mk(m.g, [4, 4]); return { a, b, ga, gb, n: m.d.length / 12, gn: m.g.length / 8 }; }

function buildItems() {
  const { gifts, level } = state, m = new Mesh(), f = new Mesh(), slots = SLOTS(level > 3); let hi = 0, si = 0; centers = [];
  const cvs = document.createElement('canvas'); cvs.width = 1024; cvs.height = 2048; const x = cvs.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl';
  const fresh = prevIds && gifts.filter(g => !prevIds.has(g.id)), one = fresh && fresh.length == 1 && !still ? fresh[0].id : null;
  gifts.forEach((g, i) => { const c = lin(COLORS[g.color] || COLORS[0]), r = rng(hashOf(g.id)), t = g.id === one ? f : m; let p, hang = false;
    if (g.kind == 'fanous' && hi < HANG.length && (hi <= si || si >= slots.length)) { p = HANG[[2, 8, 4, 10, 1, 7, 3, 9, 0, 6, 5, 11][hi++]]; hang = true; } else if (si < slots.length) { const s = slots[si++]; p = [s[0], .03, s[1]]; } else return;
    const k = i % 128, tx = (k % 4) * 256, ty = floor(k / 4) * 64; x.fillStyle = '#fff6e4'; x.fillRect(tx, ty, 256, 64); x.strokeStyle = '#a31d2a'; x.lineWidth = 5; x.strokeRect(tx + 5, ty + 5, 246, 54); x.fillStyle = '#3b1420'; x.font = '600 40px "Readex Pro",Tahoma,sans-serif'; x.fillText(String(g.from || '').slice(0, 14), tx + 128, ty + 34, 226);
    const uv = [[tx, ty + 64], [tx + 256, ty + 64], [tx + 256, ty], [tx, ty]].map(([a, b]) => [a / 1024, b / 2048]);
    const card = (y, z, rx) => t.at(0, y, z, { rx }, () => t.quad([-.3, 0, 0], [.3, 0, 0], [.3, .15, 0], [-.3, .15, 0], WHITE, 5, uv));
    if (hang) t.at(p[0], p[1] - .87, p[2], {}, () => { t.tube([[0, .75, 0], [0, .9, 0]], .008, DARK, 0, 3); GIFTS.fanous(t, c, r); card(-.14, .02, 0); });
    else t.at(p[0], p[1], p[2], {}, () => { t.at(0, 0, 0, { ry: (r() - .5) * .7, s: 1.02 }, () => (GIFTS[g.kind] || GIFTS.dallah)(t, c, r)); card(.01, .37, -.35); });
    centers.push({ id: g.id, p: [p[0], hang ? p[1] - .55 : .25, p[2]] });
  });
  gl.bindTexture(gl.TEXTURE_2D, tagTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cvs); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  items = upload(m, items); fall = one ? upload(f, fall) : null; fallT = one ? performance.now() : 0; prevIds = new Set(gifts.map(g => g.id)); shadows();
}
const lightDir = () => norm(state.eid ? [-.5, .8, .75] : [.35, 1, .7]);
const lightVP = () => { const l = lightDir(); return mul(ortho(9.5, 1, 45), look(l.map((v, i) => v * 22 + [0, 0, .5][i]), [0, 0, .5])); };
const drop = () => { if (!fallT) return 0; const t = (performance.now() - fallT) / 1000; if (t > 1.1) return 0; return t < .45 ? 3.4 * (1 - pow(t / .45, 2)) : .35 * abs(sin((t - .45) / .65 * PI * 2)) * (1 - (t - .45) / .65); };
function shadows() { const s = prog.sh; gl.bindFramebuffer(gl.FRAMEBUFFER, shFb); gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.useProgram(s.p); gl.uniformMatrix4fv(s.u.LP, false, lightVP());
  for (const [b, y] of [[camp, 0], [items, 0], [fall, drop()]]) if (b) { gl.uniform3f(s.u.off, 0, y, 0); gl.bindVertexArray(b.a); gl.drawArrays(gl.TRIANGLES, 0, b.n); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); dirty = true; }
const NIGHT = { Lc: [1.3, .84, .54], sky: [.3, .19, .32], gnd: [.2, .1, .1], fog: [.17, .045, .085] }, DAY = { Lc: [2.5, 2.05, 1.5], sky: [.62, .62, .66], gnd: [.45, .32, .22], fog: [1.05, .66, .36] };
function draw(vp, eye, w, h, list, thumb, tm) { const s = prog.main, e = state.eid && !thumb, A = thumb ? { Lc: [2.3, 2, 1.7], sky: [.7, .66, .66], gnd: [.4, .3, .28], fog: [0, 0, 0] } : e ? DAY : NIGHT, fl = 1 + .06 * sin(tm * 9) + .05 * sin(tm * 14.3);
  gl.useProgram(s.p); gl.uniformMatrix4fv(s.u.VP, false, vp); gl.uniformMatrix4fv(s.u.LP, false, lightVP()); gl.uniform3fv(s.u.eye, eye); gl.uniform3fv(s.u.L, thumb ? norm([-.4, .8, .7]) : lightDir()); for (const k in A) gl.uniform3fv(s.u[k], A[k]);
  const b = thumb ? 0 : e ? .35 : 1, lit = state.level > 0 ? 1 : 0, P = [[-3.85, 1.2, -2.5, 3.2 * b], [3.85, 1.2, -2.5, 3.2 * b], [0, 3.2, -2.6, 5 * b], [3.35, .75, 4.25, 6 * b * lit * fl], [0, 3.6, 1.4, 6.5 * b], [-5.3, .7, 3.3, 2.2 * b]], c = [[.7, .8, .6], [1, .6, .25], [1, .66, .3], [1, .42, .12], [1, .72, .42], [1, .55, .2]];
  gl.uniform4fv(s.u.pl, P.flat()); gl.uniform3fv(s.u.pc, c.flat()); gl.uniform1f(s.u.tm, tm); gl.uniform1f(s.u.thumb, thumb ? 1 : 0); gl.uniform1f(s.u.day, e ? 1 : 0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.uniform1i(s.u.sh, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tagTex); gl.uniform1i(s.u.tag, 1); gl.activeTexture(gl.TEXTURE0);
  for (const [b, y] of list) if (b) { gl.uniform3f(s.u.off, 0, y, 0); gl.bindVertexArray(b.a); gl.drawArrays(gl.TRIANGLES, 0, b.n); }
  const g = prog.glow; gl.useProgram(g.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.uniformMatrix4fv(g.u.VP, false, vp); gl.uniform1f(g.u.px, h * 1.45); gl.uniform1f(g.u.tm, still ? 0 : tm); gl.uniform1f(g.u.k, thumb ? .25 : e ? .22 : .62);
  for (const [b, y] of list) if (b && b.gn) { gl.uniform3f(g.u.off, 0, y, 0); gl.bindVertexArray(b.ga); gl.drawArrays(gl.POINTS, 0, b.gn); } gl.disable(gl.BLEND); gl.depthMask(true); gl.bindVertexArray(null); }
function camera(tm) { const a = cv.width / cv.height, fov = .62, side = a > 1.3 && !Scene.centered, half = a < 1 ? 4.05 : side ? 7.4 : 5.6, d = max(half / (Math.tan(fov / 2) * a), 13.5) / zoom, sw = still ? 0 : .035 * sin(tm * .35), A = az + sw, el = .3 + (zoom - 1) * .22, ty = a < 1 ? (a < .6 ? 3 : 2.1) : 2.3, t = [0, ty / (1 + (zoom - 1) * 1.6), .8 + (zoom - 1) * .7];
  const eye = [t[0] + sin(A) * cos(el) * d, t[1] + sin(el) * d, t[2] + cos(A) * cos(el) * d]; const P = persp(fov, a, .5, 120); if (side) P[8] = .27; return { eye, vp: mul(P, look(eye, t)) }; }
let last = 0, tick = 0;
function frame(now) { requestAnimationFrame(frame); if (!vis || document.hidden) return; const mv = abs(azT - az) > .0005 || abs(zoomT - zoom) > .0005, falling = fallT && now - fallT < 1200; if (!dirty && still && !mv && !falling) return; if (!mv && !falling && !dirty && now - last < 40) return;
  const dt = min(.1, (now - last) / 1000); last = now; const k = still ? 1 : 1 - pow(.002, dt); az += (azT - az) * k; zoom += (zoomT - zoom) * k; dirty = false; if (falling && tick++ % 2) shadows(); else if (fallT && !falling) { fallT = 0; shadows(); } render(now / 1000); }
function render(tm) { const r = min(devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r); if (!w || !h) return; if (cv.width != w || cv.height != h) { cv.width = w; cv.height = h; }
  const { eye, vp } = camera(tm); VPm = vp; gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const k = prog.sky, t = [0, 6, -60], cw = vp[3] * t[0] + vp[7] * t[1] + vp[11] * t[2] + vp[15], hz = (vp[1] * t[0] + vp[5] * t[1] + vp[9] * t[2] + vp[13]) / cw; gl.disable(gl.DEPTH_TEST); gl.useProgram(k.p); gl.uniform1f(k.u.day, state.eid ? 1 : 0); gl.uniform1f(k.u.asp, w / h); gl.uniform1f(k.u.tm, still ? 0 : tm); gl.uniform1f(k.u.hz, hz); gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
  draw(vp, eye, w, h, [[camp, 0], [roofB, 0], [items, 0], [fall, drop()]], false, tm); }
function setup() { gl = cv.getContext('webgl2', { antialias: true, alpha: false }); if (!gl) throw Error('no webgl2');
  prog = { main: program(VS, FS), sh: program(SVS, SFS), glow: program(GVS, GFS), sky: program(KVS, KFS) }; tagTex = gl.createTexture(); shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
  shFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null); camp = roofB = items = fall = null; }
let builtKey = '';
function rebuild(all) { const k = state.eid + '|' + state.level; if (all || k != builtKey) { const b = buildCamp(state.eid, state.level); camp = upload(b.m, camp); roofB = upload(b.roof, roofB); builtKey = k; } buildItems(); }
const thumbs = {};
window.Scene = {
  COLORS, ok: false, centered: false,
  init(canvas) { cv = canvas; setup(); this.ok = true; let x0 = null, moved = 0;
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); vis = false; }); cv.addEventListener('webglcontextrestored', () => { setup(); rebuild(true); vis = true; });
    cv.addEventListener('pointerdown', e => { x0 = e.clientX; moved = 0; }); addEventListener('pointermove', e => { if (x0 === null) return; const d = e.clientX - x0; x0 = e.clientX; moved += abs(d); azT = max(-.62, min(.62, azT - d * .005)); }); addEventListener('pointerup', () => { x0 = null; }); addEventListener('pointercancel', () => { x0 = null; });
    cv.addEventListener('click', e => { if (moved > 8) return; const id = this.pick(e.offsetX, e.offsetY); if (id) cv.dispatchEvent(new CustomEvent('gift', { detail: id })); });
    new IntersectionObserver(e => { vis = e.at(-1).isIntersecting; dirty = true; }).observe(cv); this.ro = new ResizeObserver(() => { dirty = true; }); this.ro.observe(cv); requestAnimationFrame(frame); },
  set(s) { if (s.eid !== undefined && s.eid != state.eid) prevIds = null; state = { ...state, ...s }; rebuild(); },
  fresh() { prevIds = null; }, // next set() places everything with no falling
  pick(x, y) { let best = null, bd = 30; for (const c of centers) { const p = c.p, w = VPm[3] * p[0] + VPm[7] * p[1] + VPm[11] * p[2] + VPm[15], sx = ((VPm[0] * p[0] + VPm[4] * p[1] + VPm[8] * p[2] + VPm[12]) / w * .5 + .5) * cv.clientWidth, sy = (.5 - (VPm[1] * p[0] + VPm[5] * p[1] + VPm[9] * p[2] + VPm[13]) / w * .5) * cv.clientHeight, d = hypot(sx - x, sy - y); if (d < bd) { bd = d; best = c.id; } } return best; },
  zoom(on) { zoomT = on ? 1.75 : 1; }, get zoomed() { return zoomT > 1; },
  redraw() { rebuild(); },
  thumb(kind, color) { const k = kind + color; if (thumbs[k]) return thumbs[k]; const S = 224, m = new Mesh(); GIFTS[kind](m, lin(COLORS[color] || COLORS[0]), rng(5)); const b = upload(m), fb = gl.createFramebuffer(), rb = gl.createRenderbuffer(), db = gl.createRenderbuffer(), N = S * 2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, N, N); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb); gl.bindRenderbuffer(gl.RENDERBUFFER, db); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, N, N); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, db);
    gl.viewport(0, 0, N, N); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); const tall = kind == 'fanous' || kind == 'dallah', eye = [.3, tall ? 1 : 1.35, 2.2], vp = mul(persp(tall ? .39 : .33, 1, .5, 9), look(eye, [0, tall ? .37 : .13, 0])); b.gn = 0; draw(vp, eye, N, N, [[b, 0]], true, 0);
    const px = new Uint8Array(N * N * 4); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb); gl.deleteRenderbuffer(db); gl.deleteBuffer(b.b); gl.deleteBuffer(b.gb); gl.deleteVertexArray(b.a); gl.deleteVertexArray(b.ga);
    const c = document.createElement('canvas'), o = document.createElement('canvas'); c.width = c.height = N; o.width = o.height = S; const x = c.getContext('2d'), im = x.createImageData(N, N); for (let r = 0; r < N; r++) im.data.set(px.subarray((N - 1 - r) * N * 4, (N - r) * N * 4), r * N * 4); x.putImageData(im, 0, 0); const y = o.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, S, S); dirty = true; return thumbs[k] = o.toDataURL(); }
};
})();
