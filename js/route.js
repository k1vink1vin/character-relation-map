// 直角走線：在格子上找一條避開卡片、少轉彎、少跟別的線重疊的路
import { box, hit } from './region.js';

const STEP = 12, DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
// strict：直角線條模式。卡片周圍留得比較窄，好讓線鑽得過窄縫；貼著卡片走與疊線的代價則提高
export function createRouter(view, strict = false) {
  const B = [...view.nodes.values()].map((n) => ({ id: n.id, ...box(n, strict ? 4 : 9) })), near = strict ? 24 : 9;
  const L = Math.min(...B.map((b) => b.l)) - 120, T = Math.min(...B.map((b) => b.t)) - 120;
  const W = Math.ceil((Math.max(...B.map((b) => b.r)) + 120 - L) / STEP), H = Math.ceil((Math.max(...B.map((b) => b.b)) + 120 - T) / STEP);
  if (W * H > (strict ? 2e6 : 4e5)) return null;
  const wall = new Uint8Array(W * H), usedH = new Int32Array(W * H), usedV = new Int32Array(W * H);
  const cx = (x) => Math.max(0, Math.min(W - 1, Math.round((x - L) / STEP))), cy = (y) => Math.max(0, Math.min(H - 1, Math.round((y - T) / STEP)));
  for (const b of B) for (let y = Math.ceil((b.t - T) / STEP); y <= (b.b - T) / STEP; y++) for (let x = Math.ceil((b.l - L) / STEP); x <= (b.r - L) / STEP; x++) wall[y * W + x] = 1;
  const g = new Float32Array(W * H * 4), from = new Int32Array(W * H * 4), seen = new Int32Array(W * H * 4);
  let run = 0;
  const open = (c) => !wall[c];
  // 卡片四邊的出入口：[格, 出去的方向, 卡片上的點, 額外代價]
  const ports = (n, cost) => {
    const out = [], b = box(n);
    const side = (d, k) => {
      const flat = d % 2 === 0, len = flat ? n.h : n.w, at = flat ? [0, -0.28, 0.28] : [0, -0.2, 0.2, -0.36, 0.36];
      for (const o of at) {
        let x = cx(flat ? (d ? b.l - 16 : b.r + 16) : n.x + o * len), y = cy(flat ? n.y + o * len : d === 1 ? b.b + 16 : b.t - 16);
        while (!open(y * W + x) && x > 0 && y > 0 && x < W - 1 && y < H - 1 && x * STEP + L > b.l - 30 && x * STEP + L < b.r + 30 && y * STEP + T > b.t - 30 && y * STEP + T < b.b + 30) { x += DX[d]; y += DY[d]; }
        const X = x * STEP + L, Y = y * STEP + T;
        // 出入口本身被別張卡片擋住就不用
        if (strict && B.some((q) => q.id !== n.id && hit({ l: Math.min(X, flat ? (d ? b.l : b.r) : X) - 1, r: Math.max(X, flat ? (d ? b.l : b.r) : X) + 1, t: Math.min(Y, flat ? Y : d === 1 ? b.b : b.t) - 1, b: Math.max(Y, flat ? Y : d === 1 ? b.b : b.t) + 1 }, { l: q.l + 4, r: q.r - 4, t: q.t + 4, b: q.b - 4 }))) continue;
        if (open(y * W + x)) out.push([y * W + x, d, flat ? { x: d ? b.l : b.r, y: y * STEP + T } : { x: x * STEP + L, y: d === 1 ? b.b : b.t }, k + Math.abs(o) * 6]);
      }
    };
    for (let d = 0; d < 4; d++) if (cost[d] < 99) side(d, cost[d]);
    return out;
  };
  // src／dst：卡片節點，或 {x,y}（伴侶線中點）。sides 依序為 右、下、左、上 的代價
  // 已經畫好的直角線先登記，後來的線才會讓開
  const mark = (pts, group) => pts.slice(1).forEach((b, i) => {
    const a = pts[i], v = Math.abs(a.x - b.x) < 1, use = v ? usedV : usedH;
    for (let x = cx(Math.min(a.x, b.x)); x <= cx(Math.max(a.x, b.x)); x++) for (let y = cy(Math.min(a.y, b.y)); y <= cy(Math.max(a.y, b.y)); y++) use[y * W + x] = group;
  });
  const route = function route(src, dst, group, { out = [0, 0, 0, 0], into = [0, 0, 0, 0] } = {}) {
    run++;
    // 直角線條：結點四面都能出發，但不可以跨過卡片
    const S = src.w ? ports(src, out) : strict ? [0, 1, 2, 3].flatMap((d) => {
      let x = cx(src.x), y = cy(src.y);
      for (let k = 0; k < 8; k++) {
        x += DX[d]; y += DY[d];
        const X = x * STEP + L, Y = y * STEP + T;
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || B.some((b) => X > b.l + 4 && X < b.r - 4 && Y > b.t + 4 && Y < b.b - 4)) return [];
        if (open(y * W + x)) return [[y * W + x, d, { x: src.x, y: src.y }, d % 2 ? out[d] : 3]];
      }
      return [];
    }) : [1, 3].map((d) => {
      let x = cx(src.x), y = cy(src.y) + DY[d];
      while (!open(y * W + x) && y > 0 && y < H - 1) y += DY[d];
      return [y * W + x, d, { x: src.x, y: src.y }, out[d]];
    });
    const E = new Map();
    for (const p of ports(dst, into)) if (!E.has(p[0]) || E.get(p[0])[3] > p[3]) E.set(p[0], p);
    if (!S.length || !E.size) return null;
    const tx = cx(dst.x), ty = cy(dst.y), rx = dst.w / 2 / STEP + 2, ry = dst.h / 2 / STEP + 2;
    const h = (c) => Math.max(0, Math.abs((c % W) - tx) - rx) + Math.max(0, Math.abs(((c / W) | 0) - ty) - ry);
    const heap = [], push = (f, s) => { let i = heap.length; heap.push([f, s]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[i][0] <= heap[k][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return top; };
    const start = new Map();
    for (const [c, d, p, k] of S) { const s = c * 4 + d; if (seen[s] === run && g[s] <= k) continue; seen[s] = run; g[s] = k; from[s] = -1; start.set(s, p); push(k + h(c), s); }
    let end = -1, port = null, best = Infinity;
    while (heap.length) {
      const [f, s] = pop(), c = s >> 2, d = s & 3;
      if (f >= best) break;
      if (f > g[s] + h(c) + 1e-3) continue;
      const e = E.get(c);
      if (e) { const k = g[s] + e[3] + (d === (e[1] + 2) % 4 ? 0 : 5); if (k < best) { best = k; end = s; port = e; } }
      const x = c % W, y = (c / W) | 0;
      for (let nd = 0; nd < 4; nd++) {
        if (nd === (d + 2) % 4) continue;
        const nx = x + DX[nd], ny = y + DY[nd];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const nc = ny * W + nx;
        if (wall[nc]) continue;
        const same = nd % 2 ? usedV : usedH, other = nd % 2 ? usedH : usedV;
        const k = g[s] + 1 + (nd === d ? 0 : 5) + (same[nc] && same[nc] !== group ? near : 0) + (other[nc] && other[nc] !== group ? 1.5 : 0) - (same[nc] === group ? 0.6 : 0);
        const ns = nc * 4 + nd;
        if (seen[ns] === run && g[ns] <= k) continue;
        seen[ns] = run; g[ns] = k; from[ns] = s; push(k + h(nc), ns);
      }
    }
    if (end < 0) return null;
    const cells = [];
    let s = end;
    for (; s >= 0; s = from[s]) { cells.push(s); if (from[s] < 0) break; }
    const pts = [port[2]];
    for (const q of cells) { const c = q >> 2; pts.push({ x: (c % W) * STEP + L, y: ((c / W) | 0) * STEP + T }); ((q & 3) % 2 ? usedV : usedH)[c] = group; }
    pts.push(start.get(s));
    pts.reverse();
    // 兩端對齊卡片邊上的點，並去掉共線的點
    const n = pts.length;
    const loose = !strict || !src.w; // 卡片的出入口本來就在格線上，不必再對齊
    if (loose && Math.abs(pts[0].x - pts[1].x) < STEP && pts[0].x !== pts[1].x && (!strict || Math.abs(pts[0].y - pts[1].y) > 1)) { const x = pts[1].x; for (let i = 1; i < n && pts[i].x === x; i++) pts[i].x = pts[0].x; }
    if (strict && loose && Math.abs(pts[0].y - pts[1].y) < STEP && pts[0].y !== pts[1].y && pts[0].x !== pts[1].x) { const y = pts[1].y; for (let i = 1; i < n && pts[i].y === y; i++) pts[i].y = pts[0].y; }
    const clean = pts.filter((p, i) => !i || i === n - 1 || !((pts[i - 1].x === p.x && p.x === pts[i + 1].x) || (pts[i - 1].y === p.y && p.y === pts[i + 1].y)));
    return clean;
  };
  return { route, mark };
}
// 圓角折線
export function rounded(pts, r = 9) {
  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, p, b] = [pts[i - 1], pts[i], pts[i + 1]], la = Math.hypot(a.x - p.x, a.y - p.y) || 1, lb = Math.hypot(b.x - p.x, b.y - p.y) || 1, k = Math.min(r, la / 2, lb / 2);
    d += `L${(p.x + ((a.x - p.x) * k) / la).toFixed(1)} ${(p.y + ((a.y - p.y) * k) / la).toFixed(1)}Q${p.x.toFixed(1)} ${p.y.toFixed(1)} ${(p.x + ((b.x - p.x) * k) / lb).toFixed(1)} ${(p.y + ((b.y - p.y) * k) / lb).toFixed(1)}`;
  }
  const e = pts[pts.length - 1];
  return d + `L${e.x.toFixed(1)} ${e.y.toFixed(1)}`;
}
