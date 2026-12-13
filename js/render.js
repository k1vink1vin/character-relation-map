// SVG 繪圖。全部用 createElementNS + textContent，使用者輸入不會被當成 HTML。
import { UNION_KINDS, throneText } from './model.js';
import { blobs, box, hit, isOrg, REACH } from './region.js';
import { createRouter, rounded } from './route.js';

const NS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v);
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
}
export const FONT = "'Noto Serif TC','Songti TC','Noto Serif CJK TC','Hiragino Mincho ProN','PMingLiU',serif";
const SANS = "'Noto Sans TC','PingFang TC','Noto Sans CJK TC','Microsoft JhengHei',sans-serif";

export const COLORS = {
  navy: { bg: '#3a5178', card: '#465f88', edge: '#dfe7f3', name: '#ffb9c4', text: '#f1f5fb', line: '#e6edf7', gold: '#ffd66b', hate: '#ff9d8a', love: '#ffaed0', bond: '#9fe0c0', boss: '#a9ccff', region: 0.42 },
  paper: { bg: '#f5efe2', card: '#fffdf8', edge: '#6a5d4d', name: '#8e2a3c', text: '#3d362d', line: '#5f5446', gold: '#a87400', hate: '#b93a22', love: '#b8437c', bond: '#2d7a56', boss: '#2c5f96', region: 0.2 },
  ink: { bg: '#15171d', card: '#232732', edge: '#8d96a8', name: '#f3e3c3', text: '#d9dee8', line: '#aab3c4', gold: '#f2c14e', hate: '#ff8570', love: '#f79cc4', bond: '#7fd1aa', boss: '#86b4f2', region: 0.3 },
};
const relColor = (c, k) => ({ hate: c.hate, love: c.love, bond: c.bond, boss: c.boss })[k] || c.line;
const CHILD_DASH = { blood: null, adopted: '8 5', nominal: '2 5', step: '12 4 2 4', illegit: '4 3' };
const UNION_DASH = { engaged: '6 5', lovers: '2 5' };

const inside = (p, b) => p.x > b.l && p.x < b.r && p.y > b.t && p.y < b.b;
const turns = (pts) => pts.slice(1).map((p, i) => ({ l: Math.min(p.x, pts[i].x) - 3, r: Math.max(p.x, pts[i].x) + 3, t: Math.min(p.y, pts[i].y) - 3, b: Math.max(p.y, pts[i].y) + 3 }));
const textW = (t, size) => [...t].reduce((w, c) => w + (c.charCodeAt(0) < 0x2000 ? 0.56 : 1), 0) * size;

// ---- 伴侶線與子女匯流線 ----
export function unionGeometry(view) {
  const all = [...view.nodes.values()], lanes = [], under = new Map(), ports = new Map();
  const geo = view.unions.map((v) => {
    const P = v.partners.map((p) => view.nodes.get(p));
    if (P.length < 2) return { v, P, halves: [], m: { x: P[0].x, y: box(P[0]).b } };
    const swap = P[0].x > P[1].x;
    const [a, b] = swap ? [P[1], P[0]] : P;
    const A = box(a), B = box(b);
    const colors = swap ? [...v.colors].reverse() : v.colors;
    let pts, m;
    // 分屬兩地的戀人／婚約：改用曲線，不在別人的卡片間拉折線
    if (UNION_DASH[v.u.kind] && !v.children.length && (Math.abs(a.y - b.y) >= 44 || B.l - A.r > 260 || A.r >= B.l)) return { v, P, halves: [], far: true, m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    if (Math.abs(a.y - b.y) < 44 && A.r < B.l) {
      const y = (a.y + b.y) / 2;
      const blocked = all.some((n) => n !== a && n !== b && hit(box(n), { l: A.r, r: B.l, t: y - 4, b: y + 4 }));
      if (!blocked) {
        const x = (A.r + B.l) / 2;
        m = { x, y };
        pts = [[{ x: A.r, y: a.y }, { x, y: a.y }, m], [m, { x, y: b.y }, { x: B.l, y: b.y }]];
      } else {
        // 中間隔著別人（例如多位配偶）：從卡片下方繞過去
        const k = Math.max(under.get(a.id) || 0, under.get(b.id) || 0);
        under.set(a.id, k + 1); under.set(b.id, k + 1);
        const yy = Math.max(A.b, B.b, ...all.filter((n) => n.x > a.x && n.x < b.x && Math.abs(n.y - y) < 60).map((n) => box(n).b)) + 18 + k * 14;
        m = { x: (a.x + b.x) / 2, y: yy };
        const ax = a.x + 14 + k * 8, bx = b.x - 14 - k * 8;
        pts = [[{ x: ax, y: A.b }, { x: ax, y: yy }, m], [m, { x: bx, y: yy }, { x: bx, y: B.b }]];
      }
    } else {
      const up = a.y <= b.y, U = up ? a : b, D = up ? b : a;
      const y = (box(U).b + box(D).t) / 2;
      m = { x: (a.x + b.x) / 2, y };
      pts = [[{ x: a.x, y: up ? A.b : A.t }, { x: a.x, y }, m], [m, { x: b.x, y }, { x: b.x, y: up ? B.t : B.b }]];
    }
    // 兩人離得遠、或中間隔著別人的卡片：交給直角繞線
    const wide = B.l - A.r > 700 || Math.abs(a.y - b.y) > 260 || pts.some((p) => turns(p).some((q) => all.some((n) => n !== a && n !== b && hit(q, box(n)))));
    return { v, P, m, wide, ends: [a, b], halves: pts.map((p, i) => ({ p, color: colors[i] })) };
  });
  // 上下屬：下屬在上司下方且路上沒有別人的卡片 → 畫成組織圖；其餘留給曲線
  for (const o of view.orgs) {
    const sup = view.nodes.get(o.partners[0]), b = box(sup);
    const m = { x: sup.x + (view.unions.some((u) => u.partners.length === 1 && u.partners[0] === sup.id) ? 24 : 0), y: b.b };
    const clear = (list) => {
      const bus = Math.min(...list.map((c) => box(view.nodes.get(c.node)).t)) - 26;
      return list.filter((c) => {
        const n = view.nodes.get(c.node), segs = [{ l: m.x - 3, r: m.x + 3, t: b.b, b: bus }, { l: Math.min(m.x, n.x) - 3, r: Math.max(m.x, n.x) + 3, t: bus - 3, b: bus + 3 }, { l: n.x - 3, r: n.x + 3, t: bus, b: box(n).t }];
        return !all.some((q) => q !== n && q !== sup && segs.some((g) => hit(g, box(q))));
      });
    };
    let list = o.children.filter((c) => box(view.nodes.get(c.node)).t > b.b + 40);
    list = list.length ? clear(list) : list;
    if (list.length) geo.push({ boss: true, v: { ...o, children: list }, P: [sup], halves: [], m });
  }
  // 一個孩子有多組父母（親生＋過繼）時，入口沿卡片上緣分開
  for (const g of geo) for (const c of g.v.children) {
    if (!ports.has(c.node)) ports.set(c.node, []);
    ports.get(c.node).push({ g, c });
  }
  const portX = new Map();
  for (const [id, list] of ports) {
    const n = view.nodes.get(id);
    list.sort((a, b) => a.g.m.x - b.g.m.x);
    list.forEach((e, i) => portX.set(e.c, { x: n.x - n.w / 2 + (n.w * (i + 1)) / (list.length + 1), i }));
    // 獨生子女幾乎在正下方時直接拉直，不留小折角
    const g = list[0].g;
    if (list.length === 1 && g.v.children.length === 1 && Math.abs(g.m.x - n.x) < n.w / 2 - 12) portX.set(list[0].c, { x: g.m.x, i: 0 });
  }
  for (const g of geo) {
    const ends = g.v.children.map((c) => ({ c, i: portX.get(c).i, x: portX.get(c).x, y: box(view.nodes.get(c.node)).t }));
    g.kids = [];
    if (!ends.length) continue;
    // 直角模式：排在父母上方的孩子（嫁到別區等）會另外繞線，不讓他把整條匯流線往上拉
    const low = view.lines === 'ortho' && !g.boss ? ends.filter((e) => e.y > g.m.y + 20) : [], base = low.length ? low : ends;
    const top = Math.min(...base.map((e) => e.y));
    const l = Math.min(g.m.x, ...base.map((e) => e.x)), r = Math.max(g.m.x, ...base.map((e) => e.x));
    let y = top - 26;
    if (r - l > 2) {
      let guard = 0;
      while (guard++ < 12 && lanes.some((q) => Math.abs(q.y - y) < 12 && q.l < r + 6 && q.r > l - 6)) y -= 14;
      lanes.push({ y, l, r });
    }
    if (top > g.m.y + 20) y = Math.max(y, g.m.y + 12);
    g.kids = ends.map((e) => ({ ...e, bus: y, pts: [g.m, { x: g.m.x, y }, { x: e.x, y }, { x: e.x, y: e.y }] }));
    // 匯流線錯開後若壓到卡片，直角模式改交給繞線
    if (g.boss && view.lines === 'ortho') g.kids = g.kids.filter((k) => !k.pts.slice(1).some((p, i) => { const a = k.pts[i], q = { l: Math.min(a.x, p.x) - 3, r: Math.max(a.x, p.x) + 3, t: Math.min(a.y, p.y) + 1, b: Math.max(a.y, p.y) - 1 }; if (q.b < q.t) { q.t -= 3; q.b += 3; } return all.some((n) => hit(q, box(n))); }));
  }
  return geo.filter((g) => !g.boss || g.kids.length);
}

// 直角繞線：同一人的金線、會穿過別人卡片的親子線、分處兩地的上下屬與戀人。結果依位置快取
let cache = { key: '', map: new Map(), at: new Map() };
export function routes(view, geo) {
  const nodes = [...view.nodes.values()], ortho = view.lines === 'ortho';
  const key = JSON.stringify([ortho, nodes.map((n) => [n.id, n.x, n.y, n.w, n.h]), view.unions.map((u) => [u.id, u.partners, u.children.map((c) => c.node)]), view.links.map((e) => [e.id, !!e.bend]), view.relations.map((e) => [e.id, e.from, e.to, e.r.kind, !!e.bend])]);
  if (cache.key === key) return cache.map;
  const map = new Map(), router = nodes.length ? createRouter(view, ortho) : null, go = router?.route;
  cache = { key, map, at: new Map(nodes.map((n) => [n.id, n.x + ',' + n.y])) };
  if (!go) return map;
  let group = 0;
  const N = (i) => view.nodes.get(i);
  for (const g of geo) if (g.boss) { group++; for (const k of g.kids) router.mark(k.pts, group); }
  for (const g of geo) if (!g.boss && !g.wide) { group++; for (const h of g.halves) router.mark(h.p, group); }
  // 遠距離的婚姻：先繞線，再決定中間的結點放哪（有子女就靠近子女）
  const span = (g) => Math.abs(g.ends[0].x - g.ends[1].x) + Math.abs(g.ends[0].y - g.ends[1].y);
  for (const g of geo.filter((q) => q.wide).sort((a, b) => span(a) - span(b))) {
    const p = go(g.ends[0], g.ends[1], ++group, { out: [2, 0, 2, 8], into: [2, 0, 2, 8] });
    if (p) map.set('wed:' + g.v.id, split(p, g.v.children.map((c) => N(c.node)), nodes));
  }
  const late = [];
  for (const g of geo) if (!g.boss) {
    group++;
    const wed = map.get('wed:' + g.v.id);
    for (const k of g.kids) {
      const kid = N(k.c.node), segs = turns(k.pts);
      const bad = wed || k.y < g.m.y + 20 || nodes.some((n) => { const b = box(n); return segs.some((q, i) => hit(q, b) && !(n === kid && i === segs.length - 1) && !(g.P.includes(n) && i === 0 && !(ortho && g.P.length > 1))); });
      if (bad) late.push({ g, k, kid, group, m: wed?.m || g.m }); else router.mark(k.pts, group);
    }
  }
  for (const { g, k, kid, group: q, m } of late) { const p = go(g.P.length > 1 && g.halves.length ? m : g.P[0], kid, q, { out: [9, 0, 9, 12], into: [7, 14, 7, 0] }); if (p) map.set(g.v.id + '|' + k.c.node, p); }
  const drawn = new Set(geo.filter((g) => g.boss).flatMap((g) => g.kids.map((k) => k.c.rel)));
  const sup = new Map(); // 同一位上司的線可以共用
  for (const e of view.relations) if (e.r.kind === 'boss' && !drawn.has(e.id) && (ortho || !e.bend)) {
    if (!sup.has(e.to)) sup.set(e.to, ++group);
    const p = go(N(e.from), N(e.to), sup.get(e.to), { out: [4, 9, 4, 0], into: [4, 0, 4, 9] }); if (p) map.set('relation:' + e.id, p);
  }
  const far = (e) => Math.abs(N(e.from).x - N(e.to).x) + Math.abs(N(e.from).y - N(e.to).y);
  for (const e of [...view.links].sort((a, b) => far(a) - far(b))) if (ortho || !e.bend) { const p = go(N(e.from), N(e.to), ++group); if (p) map.set('link:' + e.id, p); }
  for (const g of geo) if (g.far) { const p = go(g.P[0], g.P[1], ++group); if (p) map.set('union:' + g.v.id, p); }
  if (ortho) {
    for (const e of view.relations.filter((q) => q.r.kind !== 'boss').sort((a, b) => far(a) - far(b))) { const p = go(N(e.from), N(e.to), ++group); if (p) map.set('relation:' + e.id, p); }
    return map;
  }
  // 其他關係線：怎麼彎都會穿過別人卡片時才改走直角
  for (const e of view.relations) if (e.r.kind !== 'boss' && !e.bend) {
    const q = route(view, e, '', []), others = nodes.filter((n) => n.id !== e.from && n.id !== e.to).map((n) => box(n));
    const crosses = Array.from({ length: 39 }, (_, i) => quad(q.A, q.c, q.B, (i + 1) / 40)).some((p) => others.some((b) => inside(p, b)));
    const p = crosses && go(N(e.from), N(e.to), ++group); if (p) map.set('relation:' + e.id, p);
  }
  return map;
}

// 直角模式的備用線（拖曳中、或卡片擠到沒有路）：一折或兩折的直角線，墊在卡片底下
const elbow = (a, b) => {
  if (Math.abs(a.x - b.x) < 2 || Math.abs(a.y - b.y) < 2) return Math.abs(a.x - b.x) < 2 ? [{ x: a.x, y: a.y }, { x: a.x, y: b.y }] : [{ x: a.x, y: a.y }, { x: b.x, y: a.y }];
  const A = { x: a.x + (b.x > a.x ? 1 : -1) * (a.w || 0) / 2, y: a.y }, B = { x: b.x, y: b.y + (b.y > a.y ? -1 : 1) * (b.h || 0) / 2 };
  return [A, { x: B.x, y: A.y }, B];
};
// 拖曳中：沒動到的線沿用上次的走線，只有被拖的人改畫備用線
function kept(view, geo) {
  const still = (i) => { const n = view.nodes.get(i); return n && cache.at.get(i) === n.x + ',' + n.y; }, out = new Map();
  const ends = new Map([...view.relations.map((e) => ['relation:' + e.id, [e.from, e.to]]), ...view.links.map((e) => ['link:' + e.id, [e.from, e.to]])]);
  for (const g of geo) { ends.set('wed:' + g.v.id, g.v.partners); ends.set('union:' + g.v.id, g.v.partners); for (const c of g.v.children) ends.set(g.v.id + '|' + c.node, [...g.v.partners, c.node]); }
  for (const [k, p] of cache.map) if (ends.get(k)?.every(still)) out.set(k, p);
  return out;
}

// 把婚姻線切成兩半，各塗自己本家的顏色
function split(pts, kids, nodes) {
  const to = kids.length && { x: kids.reduce((t, n) => t + n.x, 0) / kids.length, y: Math.min(...kids.map((n) => n.y - n.h / 2)) - 50 };
  const cards = nodes.map((n) => box(n, 12));
  let best = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = Math.abs(a.x - b.x) + Math.abs(a.y - b.y), flat = Math.abs(a.y - b.y) < 1;
    for (const t of [0.5, 0.3, 0.7, 0.12, 0.88]) {
      const m = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      let k = (len < 44 ? 500 : 0) + Math.abs(t - 0.5) * 30 + (cards.some((c) => inside(m, c)) ? 2000 : 0);
      k += to ? Math.abs(m.x - to.x) + Math.abs(m.y - to.y) * (m.y > to.y ? 3 : 1) + (flat ? 0 : 300) : -Math.min(len, 600);
      if (!best || k < best.k) best = { k, m, i };
    }
  }
  return { m: best.m, halves: [[...pts.slice(0, best.i), best.m], [best.m, ...pts.slice(best.i)]] };
}

const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
const clip = (n, to, pad = 3) => {
  const dx = to.x - n.x, dy = to.y - n.y;
  const k = Math.min(dx ? (n.w / 2 + pad) / Math.abs(dx) : Infinity, dy ? (n.h / 2 + pad) / Math.abs(dy) : Infinity, 1);
  return { x: n.x + dx * k, y: n.y + dy * k };
};
const quad = (a, c, b, t) => ({ x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * c.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * c.y + t * t * b.y });

// 自由曲線：自動挑一條不壓到其他卡片、標籤不互撞的弧度；使用者拖過就照使用者的
function route(view, e, label, taken) {
  const a = view.nodes.get(e.from), b = view.nodes.get(e.to);
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
  const others = [...view.nodes.values()].filter((n) => n !== a && n !== b).map((n) => box(n, 4));
  const lw = label ? textW(label, 12) + 14 : 0;
  const make = (ox, oy) => {
    let M = { x: mid.x + ox, y: mid.y + oy };
    const c0 = { x: 2 * M.x - mid.x, y: 2 * M.y - mid.y };
    const straight = !ox && !oy, A = clip(a, straight ? b : c0), B = clip(b, straight ? a : c0);
    if (straight) M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }; // 直線時標籤放在兩張卡的空隙正中
    const c = { x: 2 * M.x - (A.x + B.x) / 2, y: 2 * M.y - (A.y + B.y) / 2 };
    return { A, B, c, M, lb: { l: M.x - lw / 2, r: M.x + lw / 2, t: M.y - 10, b: M.y + 10 } };
  };
  let best;
  if (e.bend) best = make(e.bend.x, e.bend.y);
  else {
    const all = [a, b].map((n) => box(n)).concat(others), edge = { l: Math.min(...all.map((q) => q.l)) - 30, r: Math.max(...all.map((q) => q.r)) + 30, t: Math.min(...all.map((q) => q.t)) - 30, b: Math.max(...all.map((q) => q.b)) + 30 };
    let score = Infinity;
    for (const o of [0, 34, -34, 68, -68, 105, -105, 150, -150, 200, -200, ...(len > 700 ? [280, -280, 370, -370] : [])]) {
      const g = make(nx * o, ny * o);
      let k = Math.abs(o) / 60;
      if (g.M.x < edge.l || g.M.x > edge.r || g.M.y < edge.t || g.M.y > edge.b) k += 25; // 不要彎到圖外面
      const l = Math.min(g.A.x, g.B.x, g.c.x), r = Math.max(g.A.x, g.B.x, g.c.x), tp = Math.min(g.A.y, g.B.y, g.c.y), bt = Math.max(g.A.y, g.B.y, g.c.y);
      const close = others.filter((q) => hit(q, { l, r: r + 1, t: tp, b: bt + 1 })), steps = Math.max(20, Math.min(60, Math.round(len / 25)));
      const pts = close.length ? Array.from({ length: steps - 1 }, (_, i) => quad(g.A, g.c, g.B, (i + 1) / steps)) : [];
      k += 10 * close.filter((q) => pts.some((p) => inside(p, q))).length;
      if (label) {
        if (others.some((q) => hit(g.lb, q)) || hit(g.lb, box(a)) || hit(g.lb, box(b))) k += 12;
        k += 8 * taken.filter((q) => hit(g.lb, q)).length;
      }
      if (k < score) { score = k; best = g; }
    }
  }
  if (label) taken.push(best.lb);
  return { ...best, mid };
}
// 直角線的標籤：放在較長、不壓到卡片與其他標籤的那一段
const SAME = '同一人・';
const spots = (len) => { const n = Math.min(40, Math.ceil(len / 30)); return Array.from({ length: n - 1 }, (_, i) => (i + 1) / n); };
function along(view, pts, label, taken) {
  const A = pts[0], B = pts[pts.length - 1], mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, lw = label ? textW(label, 12) + 14 : 0;
  let M = mid, score = Infinity, lb;
  const cards = [...view.nodes.values()].map((n) => box(n, 2));
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = Math.hypot(a.x - b.x, a.y - b.y);
    // 直角模式沿線多試幾個位置，讓標籤也避開人物卡
    for (const t of view.lines === 'ortho' && len > 80 ? spots(len) : [0.5, 0.3, 0.7, 0.15, 0.85]) {
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, q = { l: p.x - lw / 2, r: p.x + lw / 2, t: p.y - 10, b: p.y + 10 };
      const k = (label ? 12 * cards.filter((c) => hit(c, q)).length + 9 * taken.filter((c) => hit(c, q)).length : 0) - Math.min(len, 400) / 80 + Math.abs(t - 0.5);
      if (k < score) { score = k; M = p; lb = q; }
    }
  }
  if (label && score > 7 && label.startsWith(SAME)) return along(view, pts, label.slice(SAME.length), taken); // 空隙太窄就用短標籤
  if (label) taken.push(lb);
  return { A, B, c: M, M, mid, label };
}
function arrow(tip, from, color) {
  const d = Math.atan2(tip.y - from.y, tip.x - from.x), p = (r, o) => `${(tip.x - r * Math.cos(d + o)).toFixed(1)},${(tip.y - r * Math.sin(d + o)).toFixed(1)}`;
  return s('polygon', { points: `${tip.x.toFixed(1)},${tip.y.toFixed(1)} ${p(11, 0.42)} ${p(11, -0.42)}`, fill: color });
}
function tag(x, y, text, c, color, size = 12) {
  const w = textW(text, size) + 12;
  return s('g', {}, s('rect', { x: x - w / 2, y: y - size * 0.8, width: w, height: size * 1.6, rx: 4, fill: c.bg, 'fill-opacity': 0.92 }),
    s('text', { x, y: y + size * 0.36, 'text-anchor': 'middle', 'font-size': size, 'font-family': SANS, fill: color }, text));
}

// 皇冠；實心＝現任，空心＝曾經在位
const crown = (x, y, w, color, solid, rim) => s('path', { d: `M${x} ${y + w * 0.75}L${x - w * 0.04} ${y + w * 0.18}L${x + w * 0.27} ${y + w * 0.42}L${x + w * 0.5} ${y}L${x + w * 0.73} ${y + w * 0.42}L${x + w * 1.04} ${y + w * 0.18}L${x + w} ${y + w * 0.75}Z`, fill: solid ? color : 'none', stroke: rim || color, 'stroke-width': 1.3, 'stroke-linejoin': 'round' });

// 家族／陣營範圍：一個陣營盡量是一整塊；離本隊太遠的次要成員改掛小名牌，不另開一塊
export function regions(view) {
  const nodes = [...view.nodes.values()], out = [];
  for (const f of view.families) {
    if (!f.box) continue;
    const prime = (n) => n.families[0]?.id === f.id, own = (n) => (f.wide ? n.families.some((q) => q.id === f.id) : prime(n));
    // 沒有陣營的化名卡跟著本人，不算外人
    const alias = new Set(view.links.filter((e) => own(view.nodes.get(e.from)) && !view.nodes.get(e.to).families.length).map((e) => e.to));
    const org = isOrg(view, f), rest = nodes.filter((n) => !own(n) && !alias.has(n.id)).map((n) => box(n));
    let groups = blobs(nodes.filter(own).map((n) => ({ id: n.id, ...box(n) })), rest, org ? 600 : REACH);
    if (org) {
      const solid = groups.filter((g) => g.ids.some((i) => prime(view.nodes.get(i))));
      groups = solid.length ? solid : groups.slice(0, 1);
    }
    groups.forEach((g, k) => g.rects.forEach((q) => out.push({ f, group: f.id + k, size: g.size, ids: g.ids, ...q })));
  }
  return out;
}

export function bounds(view) {
  const b = [...view.nodes.values()].map((n) => box(n, 30)).concat(regions(view));
  if (!b.length) return { l: -300, r: 300, t: -200, b: 200 };
  return { l: Math.min(...b.map((q) => q.l)), r: Math.max(...b.map((q) => q.r)), t: Math.min(...b.map((q) => q.t)), b: Math.max(...b.map((q) => q.b)) + 10 };
}

// sparse：只畫家系、組織與同一人；其他關係線等選到當事人才出現
// quick：拖曳中不重算直角繞線
export function drawGraph(view, theme, sel = {}, sparse = false, quick = false) {
  const c = COLORS[theme], ortho = view.lines === 'ortho', bent = ortho ? path : rounded, fam = new Map(view.families.map((f) => [f.id, f]));
  const G = s('g', { class: 'graph' });
  const isSel = (t, id) => sel.type === t && sel.id === id;
  const me = sel.type === 'node' ? view.at.get(sel.id) : null;
  const person = me ? view.nodes.get(me)?.n.personId : null;

  // 選取人物時，把無關的線淡化
  const mine = new Set(person ? [...view.nodes.values()].filter((n) => n.n.personId === person).map((n) => n.id) : []);
  // 選取王位時，只留下歷任持有人，並標上先後順序
  const reign = new Map();
  if (sel.type === 'throne') (sel.holders || []).forEach((i, k) => { const at = view.at.get(i); reign.has(at) ? reign.get(at).push(k + 1) : reign.set(at, [k + 1]); });
  const fade = (...ids) => (reign.size ? 0.2 : mine.size && !ids.some((i) => mine.has(i)) ? 0.13 : null);

  // 家族底色：同一家的多塊先畫框再一起填色，重疊處不會變深
  const R = s('g'), titles = [], rs = regions(view).sort((a, b) => b.size - a.size);
  for (const f of view.families) {
    const own = rs.filter((r) => r.f === f), rect = (r, o) => s('rect', { x: r.l, y: r.t, width: r.r - r.l, height: r.b - r.t, rx: 6, ...o });
    if (own.length) R.append(s('g', { 'data-sel': 'family:' + f.id, opacity: c.region },
      own.map((r) => rect(r, { fill: 'none', stroke: c.edge, 'stroke-width': isSel('family', f.id) ? 8 : 2.4 })), own.map((r) => rect(r, { fill: f.color }))));
  }
  // 每一塊寫一次標題，放在最上面那一列的左端；互撞時往右讓
  for (const g of new Set(rs.map((r) => r.group))) {
    const own = rs.filter((r) => r.group === g), y0 = Math.min(...own.map((r) => r.t)), r = own.filter((q) => q.t < y0 + 2).sort((a, b) => a.l - b.l)[0];
    const size = r.size > 1 ? 14 : 11, w = textW(r.f.name, size);
    let x = r.l + 12;
    for (const q of titles) if (Math.abs(q.y - r.t) < 18 && x < q.r + 10 && x + w > q.l - 10) x = q.r + 12;
    titles.push({ l: x, r: x + w, y: r.t });
    R.append(s('text', { 'data-sel': 'family:' + r.f.id, x, y: r.t + 22, 'font-size': size, 'font-weight': 700, 'font-family': FONT, fill: c.text }, r.f.name));
  }
  // 次要所屬沒被底色圈到的人，卡片下緣掛名牌
  const badges = new Map();
  for (const f of view.families) if (f.box && f.wide) for (const n of view.nodes.values()) {
    if (n.families.some((q) => q.id === f.id) && !rs.some((r) => r.f === f && r.ids.includes(n.id))) badges.has(n.id) ? badges.get(n.id).push(f) : badges.set(n.id, [f]);
  }

  // 親子線、伴侶線
  const L = s('g', { fill: 'none', 'stroke-linejoin': 'round' }), top = s('g');
  const cards = [...view.nodes.values()].map((n) => box(n)), taken = [], drawn = new Set(), far = [], geo = unionGeometry(view), ways = quick ? (ortho ? kept(view, geo) : new Map()) : routes(view, geo);
  for (const g of geo) { const wed = ways.get('wed:' + g.v.id); if (wed) { g.m = wed.m; g.halves.forEach((h, i) => { h.p = wed.halves[i]; h.way = true; }); } }
  for (const g of geo) if (g.boss) {
    const some = g.kids.some((k) => isSel('relation', k.c.rel) || mine.has(k.c.node)) || mine.has(g.P[0].id);
    for (const k of g.kids) {
      drawn.add(k.c.rel);
      const d = path([g.m, { x: g.m.x, y: k.bus }, { x: k.x, y: k.bus }, { x: k.x, y: k.y }]), on = isSel('relation', k.c.rel) || mine.has(k.c.node) || mine.has(g.P[0].id);
      L.append(s('g', { 'data-sel': 'relation:' + k.c.rel, class: 'hit', opacity: fade(g.P[0].id, k.c.node) }, s('path', { d, stroke: 'transparent', 'stroke-width': 12 }), s('path', { d, stroke: c.boss, 'stroke-width': on ? 3.2 : 2 })));
      const r = view.relations.find((e) => e.id === k.c.rel).r;
      if (r.label) top.append(tag(k.x, k.y - 12, r.label, c, c.boss, 11));
    }
    top.append(s('path', { d: `M${g.m.x - 6} ${g.m.y + 12}L${g.m.x} ${g.m.y + 2}L${g.m.x + 6} ${g.m.y + 12}Z`, fill: c.boss, opacity: mine.size && !some ? 0.13 : null }));
  }
  for (const g of geo) if (g.far) far.push(g); else if (!g.boss) {
    const on = isSel('union', g.v.id) || g.v.partners.includes(me);
    const dim = fade(...g.v.partners, ...g.v.children.map((k) => k.node)), wrap = s('g', { 'data-sel': 'union:' + g.v.id, class: 'hit', opacity: dim });
    for (const k of g.kids) {
      const way = ways.get(g.v.id + '|' + k.c.node), d = way ? bent(way, 7) : path(k.pts);
      const hot = on || k.c.node === me;
      wrap.append(s('path', { d, stroke: 'transparent', 'stroke-width': 12 }),
        s('path', { d, stroke: hot ? c.gold : c.line, 'stroke-width': hot ? 2.8 : 1.7, 'stroke-dasharray': CHILD_DASH[k.c.kind] }));
      if (k.c.via) top.append(tag(k.x, k.y - 12 - k.i * 18, k.c.via, c, c.gold, 11));
    }
    for (const h of g.halves) {
      const d = h.way ? bent(h.p) : path(h.p), w = on ? 7 : 5.5;
      wrap.append(s('path', { d, stroke: 'transparent', 'stroke-width': 14 }));
      // 雙線 = 正式婚姻，兩半各用自己本家的顏色 → 聯姻一眼可見
      if (UNION_DASH[g.v.u.kind]) wrap.append(s('path', { d, stroke: h.color || c.line, 'stroke-width': 3, 'stroke-dasharray': UNION_DASH[g.v.u.kind] }));
      else wrap.append(s('path', { d, stroke: on ? c.gold : c.edge, 'stroke-width': w }), s('path', { d, stroke: h.color || c.bg, 'stroke-width': w - 2.4 }));
    }
    L.append(wrap);
    if (g.halves.length) {
      const { x, y } = g.m, [p, q] = g.halves.map((h) => h.color || c.card);
      const mk = s('g', { 'data-sel': 'union:' + g.v.id, class: 'hit', opacity: dim },
        s('path', { d: `M${x} ${y - 9}A9 9 0 0 0 ${x} ${y + 9}Z`, fill: p }), s('path', { d: `M${x} ${y - 9}A9 9 0 0 1 ${x} ${y + 9}Z`, fill: q }),
        s('circle', { cx: x, cy: y, r: 9, fill: 'none', stroke: on ? c.gold : c.edge, 'stroke-width': 1.8 }));
      if (g.v.u.kind === 'divorced') mk.append(s('path', { d: `M${x - 5} ${y + 13}L${x + 1} ${y - 13}M${x} ${y + 13}L${x + 6} ${y - 13}`, stroke: c.edge, 'stroke-width': 2 }));
      top.append(mk);
      const label = g.v.u.label || (g.v.u.kind === 'marriage' ? '' : UNION_KINDS[g.v.u.kind]);
      if (label) {
        const w = textW(label, 11) / 2 + 6, free = (dy) => !cards.some((q) => hit(q, { l: x - w, r: x + w, t: y + dy - 9, b: y + dy + 9 }));
        const dy = !free(-21) && free(21) ? 21 : -21, lb = tag(x, y + dy, label, c, c.text, 11);
        if (dim) lb.setAttribute('opacity', dim);
        top.append(lb);
        taken.push({ l: x - w, r: x + w, t: y + dy - 10, b: y + dy + 10 });
      }
      taken.push({ l: x - 11, r: x + 11, t: y - 11, b: y + 11 });
    }
  }

  // 同一人（金色雙線）與一般關係線
  const free = (e, kind, label, color, opts) => {
    const way = ways.get(`${kind}:${e.id}`) || (ortho && elbow(view.nodes.get(e.from), view.nodes.get(e.to))), g = way ? along(view, way, label, taken) : route(view, e, label, taken), on = isSel(kind, e.id) || e.from === me || e.to === me;
    const d = way ? bent(way) : `M${g.A.x} ${g.A.y}Q${g.c.x} ${g.c.y} ${g.B.x} ${g.B.y}`;
    const dim = fade(e.from, e.to), w = s('g', { 'data-sel': `${kind}:${e.id}`, class: 'hit', opacity: dim }, s('path', { d, stroke: 'transparent', 'stroke-width': 14 }));
    if (opts.twin) w.append(s('path', { d, stroke: color, 'stroke-width': on ? 7 : 5 }), s('path', { d, stroke: c.bg, 'stroke-width': on ? 3 : 2 }));
    else w.append(s('path', { d, stroke: color, 'stroke-width': (on ? 2.8 : 1.6) + (opts.dash ? 1 : 0), 'stroke-dasharray': opts.dash }));
    if (opts.to) w.append(arrow(g.B, way ? way[way.length - 2] : g.c, color));
    if (opts.back) w.append(arrow(g.A, way ? way[1] : g.c, color));
    if (way && opts.twin) w.append([g.A, g.B].map((p) => s('circle', { cx: p.x, cy: p.y, r: 4.5, fill: color })));
    L.append(w);
    const t = label ? tag(g.M.x, g.M.y, g.label || label, c, color) : s('circle', { cx: g.M.x, cy: g.M.y, r: isSel(kind, e.id) ? 5 : 0, fill: color });
    if (dim) t.setAttribute('opacity', dim);
    if (kind !== 'union' && !ortho) t.setAttribute('data-bend', `${kind}:${e.id}`);
    t.setAttribute('data-sel', `${kind}:${e.id}`);
    t.setAttribute('data-mid', `${g.mid.x},${g.mid.y}`); t.setAttribute('class', kind === 'union' || ortho ? 'hit' : 'hit grab');
    top.append(t);
  };
  for (const e of view.links) free(e, 'link', SAME + e.label, c.gold, { twin: true });
  for (const g of far) free({ id: g.v.id, from: g.v.partners[0], to: g.v.partners[1] }, 'union', g.v.u.label || UNION_KINDS[g.v.u.kind], c.love, { dash: UNION_DASH[g.v.u.kind] });
  const quiet = (e) => sparse && e.r.kind !== 'boss' && e.r.kind !== 'kin' && !mine.has(e.from) && !mine.has(e.to) && !isSel('relation', e.id);
  for (const e of view.relations) if (!drawn.has(e.id) && !quiet(e)) {
    const boss = e.r.kind === 'boss';
    free(e, 'relation', e.r.label || (boss ? '上司' : ''), relColor(c, e.r.kind), { to: boss || e.r.arrow !== 'none', back: !boss && e.r.arrow === 'both' });
  }

  // 人物卡
  const N = s('g');
  for (const n of view.nodes.values()) {
    const b = box(n), on = n.id === me, kin = person && n.n.personId === person && n.count > 1;
    const g = s('g', { 'data-sel': 'node:' + n.id, class: 'node', opacity: reign.size && !reign.has(n.id) ? 0.3 : n.n.dead ? 0.86 : null }), rules = n.seats.some((t) => t.now);
    if (on || kin) g.append(s('rect', { x: b.l - 5, y: b.t - 5, width: n.w + 10, height: n.h + 10, rx: 7, fill: 'none', stroke: c.gold, 'stroke-width': on ? 3 : 2, 'stroke-dasharray': on ? null : '5 4' }));
    g.append(s('rect', { x: b.l, y: b.t, width: n.w, height: n.h, rx: 3, fill: c.card, stroke: rules ? c.gold : c.edge, 'stroke-width': rules ? 3.4 : 1.6 }),
      s('rect', { x: b.l + 3.5, y: b.t + 3.5, width: n.w - 7, height: n.h - 7, rx: 1, fill: 'none', stroke: c.edge, 'stroke-width': 0.6, 'stroke-opacity': 0.6 }));
    const f = n.families.map((m) => fam.get(m.id)).filter(Boolean), sw = n.w / (f.length || 1);
    f.forEach((q, i) => g.append(s('rect', { x: b.l + i * sw, y: b.b - 5, width: sw, height: 5, fill: q.color })));
    let y = b.t + 12;
    const line = (t, size, fill, font, weight) => { y += size; g.append(s('text', { x: n.x, y, 'text-anchor': 'middle', 'font-size': size, 'font-family': font, 'font-weight': weight, fill }, t)); };
    if (n.n.reading) { line(n.n.reading, 11, c.text, SANS); y += 3; }
    line(n.n.name, 23, c.name, FONT, 700);
    if (n.n.role) { y += 6; line(n.n.role, 12, c.text, SANS); }
    for (const t of n.seats) {
      const label = throneText(t), w = textW(label, 12) + 18, x = n.x - w / 2, color = t.now ? c.gold : c.text;
      y += 18;
      g.append(crown(x, y - 10, 13, color, t.now), s('text', { x: x + 18, y, 'font-size': 12, 'font-family': SANS, 'font-weight': t.now ? 700 : null, fill: color }, label));
    }
    if (n.extra.length) {
      y += 10;
      g.append(s('line', { x1: b.l + 10, x2: b.r - 10, y1: y - 1, y2: y - 1, stroke: c.gold, 'stroke-width': 0.8 }));
      n.extra.forEach((t) => { y += 4; line(t, 12, c.gold, SANS); y += 1; });
    }
    if (rules) g.append(crown(n.x - 15, b.t - 20, 30, c.gold, true, c.bg));
    if (reign.has(n.id)) { const t = reign.get(n.id).join('、'), w = textW(t, 13) + 16; g.append(s('rect', { x: n.x - w / 2, y: b.b + 4, width: w, height: 21, rx: 10, fill: c.gold }), s('text', { x: n.x, y: b.b + 19, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, 'font-family': SANS, fill: '#2b2410' }, t)); }
    if (n.n.dead) g.append(s('circle', { cx: b.l, cy: b.t, r: 9, fill: c.bg, stroke: c.edge }), s('text', { x: b.l, y: b.t + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-family': FONT, fill: c.text }, '歿'));
    let bx = b.l + 4;
    for (const q of badges.get(n.id) || []) {
      const w = textW(q.name, 10) + 10;
      g.append(s('rect', { x: bx, y: b.b - 2, width: w, height: 15, rx: 4, fill: q.color, stroke: c.edge, 'stroke-width': 0.8 }), s('text', { x: bx + w / 2, y: b.b + 9, 'text-anchor': 'middle', 'font-size': 10, 'font-family': SANS, fill: '#fff' }, q.name));
      bx += w + 4;
    }
    if (n.count > 1) g.append(s('circle', { cx: b.r, cy: b.t, r: 10, fill: c.gold }), s('text', { x: b.r, y: b.t + 4.5, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, 'font-family': SANS, fill: '#2b2410' }, String(n.count)));
    g.append(s('g', { class: 'handle', 'data-handle': n.id }, s('circle', { cx: n.x, cy: b.b + 2, r: 16, fill: 'transparent' }),
      s('circle', { cx: n.x, cy: b.b + 2, r: 9, fill: c.gold }), s('path', { d: `M${n.x - 4.5} ${b.b + 2}h9M${n.x} ${b.b - 2.5}v9`, stroke: '#2b2410', 'stroke-width': 2 })));
    N.append(g);
  }
  G.append(R, L, top, N);
  return G;
}

// 圖例只列出圖上真的有用到的線
export function legendItems(view, theme) {
  const c = COLORS[theme], out = [], has = (f) => view.unions.some(f);
  const dash = (d, t) => out.push({ t, draw: (x, y) => [s('path', { d: `M${x} ${y}h34`, stroke: c.line, 'stroke-width': 1.8, 'stroke-dasharray': d })] });
  const twin = (a, b, e, t) => out.push({ t, draw: (x, y) => [s('path', { d: `M${x} ${y}h34`, stroke: e, 'stroke-width': 5.5 }), s('path', { d: `M${x} ${y}h17`, stroke: a, 'stroke-width': 3 }), s('path', { d: `M${x + 17} ${y}h17`, stroke: b, 'stroke-width': 3 })] });
  if (has((u) => u.partners.length > 1 && !UNION_DASH[u.u.kind])) twin(c.bg, c.bg, c.edge, '婚姻');
  const x = view.unions.find((u) => u.colors[0] && u.colors[1] && u.colors[0] !== u.colors[1]);
  if (x) twin(x.colors[0], x.colors[1], c.edge, '跨家族聯姻（兩端本家顏色）');
  if (has((u) => UNION_DASH[u.u.kind])) dash('6 5', '婚約／戀人');
  for (const [k, t] of [['blood', '親生'], ['adopted', '過繼／收養'], ['nominal', '名義上的親子'], ['step', '繼子女'], ['illegit', '私生']]) if (has((u) => u.children.some((q) => q.kind === k))) dash(CHILD_DASH[k], t);
  if (view.orgs.length) out.push({ t: '上下屬（上為上司）', draw: (x, y) => [s('path', { d: `M${x} ${y + 5}v-5h30v5M${x + 15} ${y}v-3`, stroke: c.boss, 'stroke-width': 2 }), s('path', { d: `M${x + 10} ${y - 2}l5 -8l5 8z`, fill: c.boss })] });
  if (view.links.length) twin(c.bg, c.bg, c.gold, '同一人的不同身分');
  const seats = [...view.nodes.values()].flatMap((n) => n.seats);
  if (seats.some((t) => t.now)) out.push({ t: '現任在位', draw: (x, y) => [s('rect', { x: x + 2, y: y - 9, width: 30, height: 18, rx: 2, fill: c.card, stroke: c.gold, 'stroke-width': 3 }), crown(x + 10, y - 5, 13, c.gold, true)] });
  if (seats.some((t) => !t.now)) out.push({ t: '曾經在位', draw: (x, y) => [crown(x + 14, y - 6, 15, c.text, false)] });
  return out;
}
export function drawLegend(view, theme) {
  const c = COLORS[theme], g = s('g', { fill: 'none' });
  let x = 0;
  for (const i of legendItems(view, theme)) {
    g.append(...i.draw(x, 0), s('text', { x: x + 42, y: 4, 'font-size': 12, 'font-family': SANS, fill: c.text }, i.t));
    x += 42 + textW(i.t, 12) + 24;
  }
  return { g, w: Math.max(0, x - 24) };
}

// 匯出用：標題、回紋角框、圖例
export function exportSVG(view, doc, sparse = false) {
  const c = COLORS[doc.theme], b = bounds(view), lg = drawLegend(view, doc.theme);
  const tw = textW(doc.title, 28), W = Math.round(Math.max(b.r - b.l, lg.w, tw) + 110), H = Math.round(b.b - b.t + 210);
  const svg = s('svg', { xmlns: NS, width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  svg.append(s('rect', { width: W, height: H, fill: c.bg }),
    s('rect', { x: 12, y: 12, width: W - 24, height: H - 24, fill: 'none', stroke: c.edge, 'stroke-width': 3 }),
    s('rect', { x: 18, y: 18, width: W - 36, height: H - 36, fill: 'none', stroke: c.edge, 'stroke-width': 1 }));
  for (const [x, y, p, q] of [[12, 12, 1, 1], [W - 12, 12, -1, 1], [12, H - 12, 1, -1], [W - 12, H - 12, -1, -1]]) {
    svg.append(s('g', { transform: `translate(${x} ${y}) scale(${p} ${q})` }, s('rect', { x: -4, y: -4, width: 36, height: 36, fill: c.bg }),
      s('path', { d: 'M0 34V0H34M8 34V8H34M16 26V16H26V26H8M26 34V8M34 26H26', fill: 'none', stroke: c.edge, 'stroke-width': 2 })));
  }
  svg.append(s('text', { x: W / 2, y: 64, 'text-anchor': 'middle', 'font-size': 28, 'font-weight': 700, 'font-family': FONT, fill: c.text }, doc.title));
  const g = drawGraph(view, doc.theme, {}, sparse);
  g.querySelectorAll('.handle').forEach((e) => e.remove());
  g.setAttribute('transform', `translate(${(W - (b.r + b.l)) / 2} ${108 - b.t})`);
  lg.g.setAttribute('transform', `translate(${(W - lg.w) / 2} ${H - 48})`);
  svg.append(g, lg.g);
  return { svg, W, H };
}
