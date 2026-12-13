// 自動排版，回傳 Map(nodeId -> {x,y})
// 1. 有所屬（學校、警隊、組織…）的人先依所屬分區，同一所屬一定排成一整塊；
//    許多家族靠聯姻連成一大串時（後宮、各國皇室），也改為一家一區，聯姻只拉線
//    沒有所屬的父母、配偶自成小家，落單的就近放在最親的人那一區
// 2. 區內：家庭與組織樹用世代分列，其餘排成方陣
// 3. 把各區當拼圖拼起來，讓父母在子女上方、連線短、少穿過別人的卡片
import { blobs, box, isOrg, REACH } from './region.js';

export function autoLayout(view) {
  const { zones, rest } = homes(view), parts = [];
  const arrange = (v) => clusters(v).map((c) => {
    const s = subView(v, c.ids), p = c.grid ? { ids: c.ids, guests: v.main && c.ids.some((i) => !v.main.has(i)), ...gridOrder(v, s) } : { ids: c.ids, pos: layered(s) };
    if (!c.grid) closeGaps(v, p.pos);
    parts.push(p);
    return p;
  });
  const blocks = [], TIGHT = { x: 24, t: 44, b: 30 };
  for (const z of zones) {
    const fit = (ids) => { const list = arrange(subView(view, ids, z.main)).map((p) => ({ pos: p.pos })); return list.length > 1 ? packParts(view, list, TIGHT) : list[0].pos; };
    const grow = (q, t, b) => ({ l: q.l - 26, r: q.r + 26, t: q.t - t, b: q.b + b });
    const look = (pos) => {
      const at = (i) => ({ id: i, ...box({ ...view.nodes.get(i), ...pos.get(i) }) }), guests = [...pos.keys()].filter((i) => !z.main.has(i)).map(at);
      const own = blobs([...z.main].map(at), guests, z.house ? REACH : undefined), s = spanOf(view, pos);
      return { pos, n: own.length, area: s.w * s.h, rects: [...own.flatMap((g) => g.rects).map((q) => grow(q, 26, 26)), ...guests.map((q) => grow(q, 40, 30))] };
    };
    // 先排 ids，再把其他人（借住的）一個個放到外圍
    const around = (ids) => {
      const keep = parts.length, inner = new Set(ids), core = look(fit(ids));
      const r = look(packParts(view, [core, ...z.ids.filter((i) => !inner.has(i)).map((i) => ({ pos: new Map([[i, { x: 0, y: 0 }]]) }))], { x: 30, t: 34, b: 30 }));
      return { ...r, parts: parts.splice(keep) };
    };
    const tries = [around(z.ids)];
    // 借住的人把底色切開了，或家族裡混了只靠關係線相連的人 → 試試把他們移到外圍，取塊數最少、最緊湊的
    if (z.house && z.kin.length < z.ids.length) tries.push(around(z.kin));
    if (tries.every((q) => q.n > 1)) tries.push(around([...z.main]));
    const best = tries.reduce((m, q) => (q.n < m.n || (q.n === m.n && q.area < m.area) ? q : m));
    parts.push(...best.parts);
    blocks.push(best);
  }
  // 沒有所屬的家庭：同家族的先拼在一起
  const houses = new Map();
  for (const p of rest.length ? arrange(subView(view, rest)) : []) {
    const n = new Map();
    for (const i of p.ids) for (const f of view.nodes.get(i).families) n.set(f.id, (n.get(f.id) || 0) + 1);
    const top = [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? p;
    houses.has(top) ? houses.get(top).push(p) : houses.set(top, [p]);
  }
  for (const z of houses.values()) blocks.push({ pos: z.length > 1 ? packParts(view, z.map((p) => ({ pos: p.pos })), TIGHT) : z[0].pos });
  const pos = packParts(view, blocks, zones.length ? { x: 40, t: 56, b: 44 } : { x: 56, t: 70, b: 50 });
  polishGrids(view, parts, pos);
  return pos;
}

function subView(view, ids, main = view.main) {
  const own = new Set(ids), inside = (e) => own.has(e.from) && own.has(e.to);
  return {
    main, nodes: new Map(ids.map((i) => [i, view.nodes.get(i)])),
    unions: view.unions.map((u) => ({ ...u, partners: u.partners.filter((p) => own.has(p)), children: u.children.filter((k) => own.has(k.node)) })).filter((u) => u.partners.length && u.partners.length + u.children.length > 1),
    orgs: view.orgs.filter((o) => own.has(o.partners[0])).map((o) => ({ ...o, children: o.children.filter((k) => own.has(k.node)) })),
    links: view.links.filter(inside), relations: view.relations.filter(inside),
  };
}

// 每個人住哪一區
function homes(view) {
  const orgs = new Set(view.families.filter((f) => isOrg(view, f)).map((f) => f.id)), home = new Map(), N = (i) => view.nodes.get(i);
  const ids = [...view.nodes.keys()];
  for (const i of ids) { const f = N(i).families[0]?.id; if (orgs.has(f)) home.set(i, f); }
  const houses = new Set();
  const kinOnly = { ...view, relations: [], links: [], orgs: [] };
  for (const c of clusters(kinOnly)) {
    const n = new Map();
    for (const i of c.ids) { const f = N(i).families[0]?.id; if (f && !orgs.has(f)) n.set(f, (n.get(f) || 0) + 1); }
    if (c.ids.length > 24 && [...n.values()].filter((k) => k > 2).length > 2) for (const f of n.keys()) houses.add(f);
  }
  for (const i of ids) { const f = N(i).families[0]?.id; if (houses.has(f)) home.set(i, f); }
  if (!home.size) return { zones: [], rest: ids };
  const main = new Set(home.keys());
  for (const e of view.links) if (!home.has(e.to) && !N(e.to).families.length && home.has(e.from)) home.set(e.to, home.get(e.from));
  // 落單的人跟著最親的人；兩人以上的家庭自成一區
  const left = ids.filter((i) => !home.has(i)), v = subView(view, left);
  v.relations = v.relations.filter((e) => e.r.kind === 'kin');
  const ties = [...view.links.map((e) => [e.from, e.to, 6]), ...view.unions.filter((u) => u.partners.length > 1).map((u) => [...u.partners, 5]),
    ...view.orgs.flatMap((o) => o.children.map((c) => [o.partners[0], c.node, 4])), ...view.unions.flatMap((u) => u.children.flatMap((c) => u.partners.map((p) => [p, c.node, 3]))), ...view.relations.map((e) => [e.from, e.to, 1])];
  // 一家一區時，沒有自己家族的配偶、父母、子女住進對方家
  if (houses.size) for (let k = 0; k < 4; k++) for (const i of left) {
    if (home.has(i) || N(i).families.length) continue;
    const best = ties.filter(([a, b, w]) => w > 2 && w !== 4 && (a === i || b === i)).map(([a, b, w]) => [a === i ? b : a, w]).filter(([o]) => houses.has(home.get(o))).sort((a, b) => b[1] - a[1])[0];
    if (best) home.set(i, home.get(best[0]));
  }
  const single = new Set(left.length ? clusters(v).filter((c) => c.ids.length === 1 && !N(c.ids[0]).families.length).map((c) => c.ids[0]) : []);
  for (let k = 0; k < 3; k++) for (const i of single) {
    if (home.has(i)) continue;
    const best = ties.filter(([a, b]) => a === i || b === i).map(([a, b, w]) => [a === i ? b : a, w]).filter(([o]) => home.has(o)).sort((a, b) => b[1] - a[1])[0];
    if (best) home.set(i, home.get(best[0]));
  }
  const zones = new Map();
  for (const [i, f] of home) zones.has(f) ? zones.get(f).push(i) : zones.set(f, [i]);
  const wed = new Set([...view.unions.flatMap((u) => [...u.partners, ...u.children.map((c) => c.node)])]);
  return { zones: [...zones].map(([f, z]) => { const own = new Set(z), mine = ids.filter((i) => own.has(i)); return { ids: mine, house: houses.has(f), kin: mine.filter((i) => main.has(i) || wed.has(i)), main: new Set(z.filter((i) => main.has(i))) }; }), rest: ids.filter((i) => !home.has(i)) };
}

const sharesFamily = (a, b) => a.families.some((f) => b.families.some((g) => g.id === f.id));

// 分群。回傳 [{ids, grid}]
function clusters(view) {
  const ids = [...view.nodes.keys()], N = (i) => view.nodes.get(i), root = new Map(ids.map((i) => [i, i])), size = new Map(ids.map((i) => [i, 1]));
  const find = (i) => { while (root.get(i) !== i) i = root.get(i); return i; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) { root.set(b, a); size.set(a, size.get(a) + size.get(b)); } };
  const placed = new Set(), put = (a, b) => { join(a, b); placed.add(a); placed.add(b); };
  const soft = (u) => (u.u.kind === 'lovers' || u.u.kind === 'engaged') && !u.children.length;
  // 婚姻與親子是一家
  for (const u of view.unions) if (!soft(u)) for (const i of [...u.partners, ...u.children.map((c) => c.node)]) put(u.partners[0], i);
  const kin = new Map(ids.map((i) => [i, size.get(find(i)) > 1 ? find(i) : null])), kinSize = new Map([...size]);
  // 上下屬：先把沒有家庭牽絆的人接成組織樹，再接上小家庭（大家庭留在原地，只拉線）
  const boss = view.orgs.flatMap((o) => o.children.map((c) => [o.partners[0], c.node]));
  for (const [a, b] of boss) if (!kin.get(a) && !kin.get(b)) put(a, b);
  for (const [a, b] of boss) if (!kin.get(a) !== !kin.get(b)) {
    const k = kin.get(a) ?? kin.get(b), o = kin.get(a) ? b : a;
    if (kinSize.get(k) <= 3 || size.get(find(o)) === 1) put(a, b);
  }
  // 戀人：各有不同陣營、且其中一人落單時不硬拉在一起，只拉線
  for (const u of view.unions) if (soft(u) && u.partners.length > 1) {
    const [a, b] = u.partners, alone = !placed.has(a) || !placed.has(b);
    const lone = placed.has(a) ? b : a, home = N(lone).families[0]?.id;
    const hasHome = home && ids.some((i) => i !== lone && !u.partners.includes(i) && N(i).families[0]?.id === home);
    if (sharesFamily(N(a), N(b)) || !hasHome || (!alone && size.get(find(a)) + size.get(find(b)) <= 12)) put(a, b);
  }
  // 化名卡沒有自己的陣營就跟著本人
  const withOwner = new Map();
  for (const e of view.links) if (!placed.has(e.to) && !N(e.to).families.length) withOwner.set(e.to, e.from);
  // 同陣營落單的人：1～2 位併入同陣營的家，多的自成方陣
  const loose = new Map(), grids = new Set();
  for (const i of ids) { const f = N(i).families[0]?.id; if (!placed.has(i) && f) loose.has(f) ? loose.get(f).push(i) : loose.set(f, [i]); }
  for (const [f, list] of loose) {
    const n = new Map();
    for (const i of placed) if (N(i).families[0]?.id === f && !list.includes(i)) n.set(find(i), (n.get(find(i)) || 0) + 1);
    const home = [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (home && list.length < 3) list.forEach((i) => put(home, i));
    else { list.forEach((i) => put(list[0], i)); if (list.length > 2) grids.add(list[0]); }
  }
  for (const [i, o] of withOwner) put(o, i);
  // 剩下沒有陣營的人依序投靠 同一人 → 關係對象
  for (const list of [view.links, view.relations]) for (const e of list) {
    if (placed.has(e.from) === placed.has(e.to) && (placed.has(e.from) || list === view.relations)) continue;
    put(e.from, e.to);
  }
  const out = new Map(), isGrid = new Set([...grids].map(find));
  for (const i of ids) { const k = find(i); out.has(k) ? out.get(k).ids.push(i) : out.set(k, { ids: [i], grid: isGrid.has(k) }); }
  return [...out.values()];
}

// ---- 方陣：伴侶、化名相鄰成一組，其餘換行排列 ----
function gridPlace(view, units, width) {
  const pos = new Map(), rows = [[]];
  let x = 0;
  for (const q of units) {
    if (x && x + q.w > width) { rows.push([]); x = 0; }
    rows[rows.length - 1].push(q); x += q.w + 56;
  }
  let y = 0;
  const full = Math.max(...rows.map((r) => r.reduce((s, q) => s + q.w + 56, -56)));
  for (const r of rows) {
    const h = Math.max(...r.flatMap((q) => q.ids).map((i) => view.nodes.get(i).h));
    let l = (full - r.reduce((s, q) => s + q.w + 56, -56)) / 2;
    for (const q of r) { for (const i of q.ids) { const w = view.nodes.get(i).w; pos.set(i, { x: l + w / 2, y: y + h / 2 }); l += w + q.gap; } l += 56 - q.gap; }
    y += h + 84;
  }
  return pos;
}
const spanOf = (view, pos) => {
  let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
  for (const [id, p] of pos) { const n = view.nodes.get(id); l = Math.min(l, p.x - n.w / 2); r = Math.max(r, p.x + n.w / 2); t = Math.min(t, p.y - n.h / 2); b = Math.max(b, p.y + n.h / 2); }
  return { l, r, t, b, w: r - l, h: b - t };
};
// 兩兩交換，讓 cost 變小
function swapSearch(units, cost, ok = () => true) {
  let best = cost(units);
  for (let k = 0; k < 6; k++) {
    let better = false;
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
      const t = [...units]; [t[i], t[j]] = [t[j], t[i]];
      if (!ok(t)) continue;
      const c = cost(t);
      if (c < best - 0.5) { best = c; units = t; better = true; }
    }
    if (!better) break;
  }
  return units;
}
const length = (pos, list) => list.reduce((s, [a, b, k]) => { const p = pos(a), q = pos(b); return s + k * Math.hypot(p.x - q.x, p.y - q.y); }, 0);
const wires = (view) => [
  // [a, b, 權重, a 應在 b 上方的程度]
  ...view.links.map((e) => [e.from, e.to, 0.8]), ...view.relations.map((e) => (e.r.kind === 'boss' ? [e.to, e.from, 0.9, 0.6] : [e.from, e.to, e.r.kind === 'kin' ? 0.5 : 0.3])),
  ...view.unions.filter((u) => u.partners.length > 1).map((u) => [...u.partners, 0.7]),
  ...view.unions.flatMap((u) => u.children.flatMap((c) => u.partners.map((p) => [p, c.node, 1.6 / u.partners.length, 1 / u.partners.length]))),
];
function gridOrder(view, sub) {
  const unit = new Map([...sub.nodes.keys()].map((i) => [i, { ids: [i], gap: 64 }]));
  const pair = (a, b, gap) => {
    const p = unit.get(a), q = unit.get(b);
    if (p === q || p.ids.length + q.ids.length > 3) return;
    p.ids = p.ids[0] === a && p.ids.length > 1 ? [...q.ids, ...p.ids] : [...p.ids, ...q.ids]; p.gap = Math.max(p.gap, gap);
    for (const i of q.ids) unit.set(i, p);
  };
  for (const u of sub.unions) if (u.partners.length > 1) pair(...u.partners, 64);
  for (const e of sub.links) pair(e.from, e.to, 112);
  let units = [...new Set(unit.values())];
  for (const q of units) q.w = q.ids.reduce((s, i) => s + view.nodes.get(i).w + q.gap, -q.gap);
  const area = units.reduce((s, q) => s + (q.w + 56) * 150, 0), width = Math.max(Math.sqrt(area * 1.9), ...units.map((q) => q.w));
  const own = wires(view).filter(([a, b]) => sub.nodes.has(a) && sub.nodes.has(b));
  if (own.length && units.length <= 40) units = swapSearch(units, (t) => { const p = gridPlace(view, t, width); return length((i) => p.get(i), own); });
  return { pos: gridPlace(view, units, width), units, width };
}
// 全圖定位後，再讓方陣內的人往自己的連線方向換位置
function polishGrids(view, parts, pos) {
  const all = wires(view);
  for (const p of parts) if (p.units && p.units.length <= 40) {
    const own = new Set(p.ids), mine = all.filter(([a, b]) => own.has(a) || own.has(b)), was = spanOf(view, new Map(p.ids.map((i) => [i, pos.get(i)])));
    const put = (t) => { const g = gridPlace(view, t, p.width), s = spanOf(view, g); for (const q of g.values()) { q.x = Math.round(q.x + (was.l + was.r - s.l - s.r) / 2); q.y = Math.round(q.y + was.t - s.t); } return { g, s }; };
    const fits = (t) => { const { s } = put(t); return s.w <= was.w + 2 && s.h <= was.h + 2; };
    if (!fits(p.units) || p.guests) continue;
    const units = swapSearch(p.units, (t) => { const { g } = put(t); return length((i) => g.get(i) || pos.get(i), mine); }, fits);
    for (const [i, q] of put(units).g) pos.set(i, q);
  }
}

// 整群都空著的直條縮回正常間距
function closeGaps(view, pos, gap = 90) {
  const list = [...pos].map(([id, p]) => ({ p, w: view.nodes.get(id).w })).sort((a, b) => a.p.x - a.w / 2 - (b.p.x - b.w / 2));
  let edge = null, shift = 0;
  for (const { p, w } of list) {
    const l = p.x - w / 2 - shift;
    if (edge !== null && l - edge > gap) shift += l - edge - gap;
    p.x -= shift;
    edge = Math.max(edge ?? -Infinity, p.x + w / 2);
  }
}

// 線段 ab 是否穿過以 c 為中心的卡片
function through(a, b, c, w, h) {
  const dx = b.x - a.x, dy = b.y - a.y;
  let t0 = 0, t1 = 1;
  for (const [d, lo, hi] of [[dx, c.x - w / 2 - a.x, c.x + w / 2 - a.x], [dy, c.y - h / 2 - a.y, c.y + h / 2 - a.y]]) {
    if (!d) { if (lo > 0 || hi < 0) return false; continue; }
    const p = lo / d, q = hi / d;
    t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
    if (t0 >= t1) return false;
  }
  return true;
}

// 拼圖：逐一嘗試貼在已放好的區塊四周（必要時才左右鏡射，因為會讓長幼順序顛倒），取代價最低的位置
// 每塊可以是多個矩形組成的形狀，小家庭能塞進大區塊的缺角
function packParts(view, parts, PAD) {
  const boxes = parts.map(({ pos, rects }) => {
    const s = spanOf(view, pos), list = rects || [{ l: s.l - PAD.x, r: s.r + PAD.x, t: s.t - PAD.t, b: s.b + PAD.b }];
    const l = Math.min(...list.map((q) => q.l)), t = Math.min(...list.map((q) => q.t)), r = Math.max(...list.map((q) => q.r)), b = Math.max(...list.map((q) => q.b));
    return { pos, l, t, w: r - l, h: b - t, shape: list.map((q) => ({ l: q.l - l, r: q.r - l, t: q.t - t, b: q.b - t })), x: 0, y: 0, flip: false, on: false };
  });
  const owner = new Map(boxes.flatMap((q) => [...q.pos.keys()].map((id) => [id, q])));
  const nodes = [...owner.keys()].map((i) => view.nodes.get(i));
  const edges = wires(view).filter(([a, b]) => owner.has(a) && owner.has(b) && owner.get(a) !== owner.get(b));
  // 同陣營分散在不同區塊時輕輕互相拉近
  const pull = view.families.flatMap((f) => {
    const m = nodes.filter((n) => n.families.some((q) => q.id === f.id));
    return m.slice(1).filter((n) => owner.get(n.id) !== owner.get(m[0].id)).map((n) => [m[0].id, n.id, 0.12]);
  });
  const at = (id) => { const q = owner.get(id), p = q.pos.get(id), dx = p.x - q.l; return { x: q.x + (q.flip ? q.w - dx : dx), y: q.y + p.y - q.t }; };
  const shape = (q) => (q.flip ? q.shape.map((s) => ({ l: q.w - s.r, r: q.w - s.l, t: s.t, b: s.b })) : q.shape);
  const overlap = (a, sa, b, sb) => a.x < b.x + b.w - 1 && a.x + a.w > b.x + 1 && a.y < b.y + b.h - 1 && a.y + a.h > b.y + 1
    && sa.some((p) => sb.some((q) => a.x + p.l < b.x + q.r - 1 && a.x + p.r > b.x + q.l + 1 && a.y + p.t < b.y + q.b - 1 && a.y + p.b > b.y + q.t + 1));
  const live = ([a, b]) => owner.get(a).on && owner.get(b).on;
  // 尺寸＋連線長度＋輩分（父母應在子女上方、上司應在下屬上方）
  const rough = (on, list, soft) => {
    let L = Infinity, R = -Infinity, T = Infinity, B = -Infinity, c = 0;
    for (const q of on) { L = Math.min(L, q.x); R = Math.max(R, q.x + q.w); T = Math.min(T, q.y); B = Math.max(B, q.y + q.h); if (q.flip) c += 700; }
    const W = R - L, H = B - T;
    c += 2.4 * Math.max(W / 1.7, H) + 0.4 * (W / 1.7 + H) + length(at, soft);
    for (const [i, j, k, down] of list) {
      const a = at(i), b = at(j);
      c += k * Math.hypot(a.x - b.x, a.y - b.y);
      if (down && b.y - a.y < 130) c += down * (700 + Math.min(900, 130 - b.y + a.y));
    }
    return c;
  };
  // 只移動 q 時：q 自己的線要檢查所有卡片，其他線只需檢查 q 的卡片
  const crossMove = (q, mine, others, spots, c, limit) => {
    if (nodes.length > 170) return c;
    const own = [...q.pos.keys()].map((i) => [view.nodes.get(i), at(i)]), all = [...spots, ...own];
    for (const [i, j, k] of mine) {
      const a = at(i), b = at(j);
      for (const [n, p] of all) if (n.id !== i && n.id !== j && through(a, b, p, n.w, n.h)) c += 140 * k;
      if (c >= limit) return c;
    }
    for (const [a, b, k] of others) for (const [n, p] of own) if (through(a, b, p, n.w, n.h)) c += 140 * k;
    return c;
  };
  const cross = (on, list, c, limit) => {
    if (nodes.length > 170) return c;
    const spots = nodes.filter((n) => owner.get(n.id).on).map((n) => [n, at(n.id)]);
    for (const [i, j, k] of list) {
      const a = at(i), b = at(j);
      for (const [n, p] of spots) if (n.id !== i && n.id !== j && through(a, b, p, n.w, n.h)) c += 140 * k;
      if (c >= limit) return c;
    }
    return c;
  };
  const cost = () => { const on = boxes.filter((q) => q.on), list = edges.filter(live); return cross(on, list, rough(on, list, pull.filter(live)), Infinity); };
  const place = (q) => {
    const others = boxes.filter((o) => o.on && o !== q), shapes = others.map(shape);
    q.on = true;
    if (!others.length) return;
    const mine = edges.filter(([a, b]) => owner.get(a) === q || owner.get(b) === q), on = boxes.filter((o) => o.on), tries = [];
    const touches = ([a, b]) => owner.get(a) === q || owner.get(b) === q;
    const list = mine.filter(live), soft = pull.filter((e) => live(e) && touches(e));
    const fixed = edges.filter((e) => live(e) && !touches(e)).map(([a, b, k]) => [at(a), at(b), k]), spots = nodes.filter((n) => owner.get(n.id).on && owner.get(n.id) !== q).map((n) => [n, at(n.id)]);
    for (const flip of q.pos.size > 1 ? [false, true] : [false]) {
      q.flip = flip; q.x = q.y = 0;
      const mySelf = shape(q), own = [{ l: 0, r: q.w, t: 0, b: q.h }, ...(mySelf.length > 1 && mySelf.length <= 12 ? mySelf : [])];
      // 對齊相連的人：讓線盡量垂直或水平
      const al = mine.map(([a, b]) => (owner.get(a) === q ? [a, b] : [b, a])).filter(([, o]) => owner.get(o).on)
        .map(([i, o]) => { const a = at(i), b = at(o); return { x: b.x - a.x, y: b.y - a.y }; });
      const seen = new Set();
      others.forEach((o, k) => {
        const around = [{ l: 0, r: o.w, t: 0, b: o.h }, ...(shapes[k].length > 1 ? shapes[k] : [])];
        for (const e of around) for (const s of own) {
          const E = { l: o.x + e.l, r: o.x + e.r, t: o.y + e.t, b: o.y + e.b };
          const xs = [E.l - s.l, E.r - s.r, (E.l + E.r - s.l - s.r) / 2, ...al.map((a) => a.x)], ys = [E.t - s.t, E.b - s.b, ...al.map((a) => a.y)];
          for (const [x, y] of [...ys.flatMap((y) => [[E.r - s.l, y], [E.l - s.r, y]]), ...xs.flatMap((x) => [[x, E.b - s.t], [x, E.t - s.b]])]) {
            const key = Math.round(x / 4) + ',' + Math.round(y / 4);
            if (seen.has(key)) continue;
            seen.add(key); q.x = x; q.y = y;
            if (others.some((p, m) => overlap(q, mySelf, p, shapes[m]))) continue;
            tries.push({ x, y, flip, c: rough(on, list, soft) });
          }
        }
      });
    }
    tries.sort((a, b) => a.c - b.c);
    let best = { c: Infinity };
    for (const t of tries) {
      if (t.c >= best.c) break;
      Object.assign(q, { x: t.x, y: t.y, flip: t.flip });
      const c = crossMove(q, list, fixed, spots, t.c, best.c);
      if (c < best.c) best = { ...t, c };
    }
    Object.assign(q, { x: best.x, y: best.y, flip: best.flip });
  };
  const tied = new Set(edges.flatMap(([a, b]) => [owner.get(a), owner.get(b)]));
  const big = boxes.filter((q) => tied.has(q) || q.pos.size > 1).sort((a, b) => b.w * b.h - a.w * a.h);
  // 其他順序：從不同的大區塊出發，每次放與已放好的人連線最多的那塊
  const linkedFrom = (first) => {
    const near = [first], rest = big.filter((q) => q !== first);
    while (rest.length) {
      const n = (q) => edges.filter(([a, b]) => (owner.get(a) === q && near.includes(owner.get(b))) || (owner.get(b) === q && near.includes(owner.get(a)))).length;
      const k = rest.reduce((m, q) => (n(q) > n(m) ? q : m), rest[0]);
      near.push(k); rest.splice(rest.indexOf(k), 1);
    }
    return near;
  };
  let win = null;
  for (const order of big.length > 2 && big.length <= 24 ? [big, ...big.slice(0, 5).map(linkedFrom)] : [big]) {
    boxes.forEach((q) => Object.assign(q, { on: false, flip: false, x: 0, y: 0 }));
    order.forEach(place);
    if (order.length > 1 && order.length <= 24) for (let k = 0, last = Infinity; k < 5; k++) {
      for (const q of order) { q.on = false; place(q); }
      const c = cost(); if (c > last - 1) break; last = c;
    }
    const c = order.length ? cost() : 0;
    if (!win || c < win.c) win = { c, at: order.map((q) => [q, { x: q.x, y: q.y, flip: q.flip }]) };
  }
  win.at.forEach(([q, p]) => Object.assign(q, p));
  // 完全沒有關係的人排在最下面
  const L = Math.min(...big.map((q) => q.x), big.length ? Infinity : 0), span = Math.max(900, ...big.map((q) => q.x + q.w - L));
  let x = L, y = big.length ? Math.max(...big.map((q) => q.y + q.h)) : 0, row = 0;
  for (const q of boxes) if (!q.on) {
    if (x > L && x + q.w > L + span) { x = L; y += row; row = 0; }
    Object.assign(q, { x, y, on: true }); x += q.w; row = Math.max(row, q.h);
  }
  return new Map([...owner.keys()].map((id) => { const p = at(id); return [id, { x: Math.round(p.x), y: Math.round(p.y) }]; }));
}

function layered(view, { gapX = 64, gapY = 120 } = {}) {
  const ids = [...view.nodes.keys()];
  if (!ids.length) return new Map();

  // 1. 伴侶併成同一塊（同一列）
  const root = new Map(ids.map((i) => [i, i]));
  const find = (i) => { while (root.get(i) !== i) i = root.get(i); return i; };
  for (const u of view.unions) if (u.partners.length > 1) root.set(find(u.partners[0]), find(u.partners[1]));
  const blocks = new Map();
  for (const i of ids) { const r = find(i); blocks.has(r) ? blocks.get(r).push(i) : blocks.set(r, [i]); }

  // 2. 世代 = 最長路徑；遇到循環（近親婚、輩分交錯）就略過那條邊
  const kids = new Map([...blocks.keys()].map((b) => [b, new Set()]));
  for (const u of view.unions) for (const c of u.children) {
    const a = find(u.partners[0]), b = find(c.node);
    if (a !== b) kids.get(a).add(b);
  }
  // 上下屬也是一層一層往下；但兩家已有共同子女（親家）時以親屬輩分為準
  for (const o of view.orgs) for (const c of o.children) {
    const a = find(o.partners[0]), b = find(c.node);
    if (a !== b && ![...kids.get(a)].some((k) => kids.get(b).has(k))) kids.get(a).add(b);
  }
  const state = new Map(), topo = [];
  const visit = (b) => {
    state.set(b, 1);
    for (const c of [...kids.get(b)].reverse()) {
      if (state.get(c) === 1) kids.get(b).delete(c);
      else if (!state.has(c)) visit(c);
    }
    state.set(b, 2); topo.unshift(b);
  };
  // 先從沒有父母的人走起，子女才會照「子女清單」的順序排列
  const born = new Set([...kids.values()].flatMap((c) => [...c]));
  for (const b of [...blocks.keys()].filter((k) => !born.has(k)).reverse()) if (!state.has(b)) visit(b);
  for (const b of blocks.keys()) if (!state.has(b)) visit(b);
  const gen = new Map(topo.map((b) => [b, 0]));
  for (const b of topo) for (const c of kids.get(b)) gen.set(c, Math.max(gen.get(c), gen.get(b) + 1));
  // 往下貼近子女，外家的祖父母才不會浮在最上面
  for (const b of [...topo].reverse()) {
    const g = [...kids.get(b)].map((c) => gen.get(c));
    if (g.length) gen.set(b, Math.max(gen.get(b), Math.min(...g) - 1));
  }
  // 沒有親屬線的人跟著關係對象同列
  const hasKin = new Set();
  for (const [b, s] of kids) for (const c of s) { hasKin.add(b); hasKin.add(c); }
  const loose = [...view.links, ...view.relations];
  for (const e of loose) {
    const a = find(e.from), b = find(e.to);
    if (!hasKin.has(b) && hasKin.has(a)) { gen.set(b, gen.get(a) + (view.links.includes(e) ? 1 : 0)); hasKin.add(b); }
    else if (!hasKin.has(a) && hasKin.has(b)) { gen.set(a, gen.get(b)); hasKin.add(a); }
  }

  // 3. 塊內順序：從伴侶鏈的端點走，讓多位配偶圍著共同的人
  const mates = new Map(ids.map((i) => [i, []]));
  for (const u of view.unions) if (u.partners.length > 1) {
    mates.get(u.partners[0]).push(u.partners[1]); mates.get(u.partners[1]).push(u.partners[0]);
  }
  for (const [b, list] of blocks) {
    if (list.length < 3) continue;
    const start = list.find((i) => mates.get(i).length === 1) || list[0];
    const seen = new Set([start]), out = [start];
    for (let k = 0; k < out.length; k++) for (const m of mates.get(out[k])) if (!seen.has(m)) { seen.add(m); out.push(m); }
    blocks.set(b, out);
  }

  // 4. 列內排序：重心法，並以主要家族為輔助鄰近力
  const rows = [];
  for (const b of topo) (rows[gen.get(b)] ||= []).push(b);
  const x = new Map();
  const width = (b) => blocks.get(b).reduce((s, i) => s + view.nodes.get(i).w, 0) + gapX * (blocks.get(b).length - 1);
  const setBlock = (b, center) => {
    let l = center - width(b) / 2;
    for (const i of blocks.get(b)) { const w = view.nodes.get(i).w; x.set(i, l + w / 2); l += w + gapX; }
  };
  const centerOf = (b) => { const l = blocks.get(b); return (x.get(l[0]) + x.get(l[l.length - 1])) / 2; };
  const pack = (row) => { let l = 0; for (const b of row) { setBlock(b, l + width(b) / 2); l += width(b) + gapX; } };
  const usedRows = rows.filter(Boolean);
  usedRows.forEach(pack);
  const near = new Map(ids.map((i) => [i, []]));
  const add = (a, b, w) => { near.get(a).push([b, w]); near.get(b).push([a, w]); };
  for (const u of view.unions) for (const c of u.children) for (const p of u.partners) add(p, c.node, 4);
  for (const o of view.orgs) for (const c of o.children) add(o.partners[0], c.node, 4);
  for (const e of view.links) add(e.from, e.to, 1);
  for (const e of view.relations) add(e.from, e.to, 0.3);
  const want = (b) => {
    let s = 0, w = 0;
    for (const i of blocks.get(b)) for (const [j, k] of near.get(i)) if (find(j) !== b) { s += (x.get(j) - x.get(i) + centerOf(b)) * k; w += k; }
    return w ? s / w : centerOf(b);
  };
  // 排序只看親屬；沒有親屬線的人才看關係線，免得金線把兄弟姊妹的順序拉亂
  const rank = (b) => {
    let s = 0, w = 0;
    for (const i of blocks.get(b)) for (const [j, k] of near.get(i)) if (k >= 4 && find(j) !== b) { s += x.get(j) * k; w += k; }
    return w ? s / w : want(b);
  };
  const flip = (b) => {
    const l = blocks.get(b);
    if (l.length !== 2) return;
    const pull = (i) => { const n = near.get(i).filter(([j]) => find(j) !== b && gen.get(find(j)) < gen.get(b)); return n.length ? n.reduce((s, [j]) => s + x.get(j), 0) / n.length : null; };
    const p = pull(l[0]), q = pull(l[1]), c = centerOf(b);
    if ((p ?? c) > (q ?? c) + 1) { blocks.set(b, [l[1], l[0]]); setBlock(b, c); }
  };
  for (let k = 0; k < 24; k++) {
    for (const row of k % 2 ? [...usedRows].reverse() : usedRows) {
      const t = new Map(row.map((b) => [b, Math.round(rank(b))]));
      row.sort((a, b) => t.get(a) - t.get(b));
      pack(row); row.forEach(flip);
    }
  }
  // 借住的配偶放在最外側，陣營底色才不會被切開
  if (view.main) for (const row of usedRows) for (const b of row) {
    const l = blocks.get(b), g = l.map((i) => !view.main.has(i));
    if (l.length === 2 && g[0] !== g[1] && g[b === row[0] && row.length > 1 ? 1 : 0]) { const c = centerOf(b); blocks.set(b, [l[1], l[0]]); setBlock(b, c); }
  }
  // 5. 座標：在不重疊、不換序的前提下靠向理想位置
  for (let k = 0; k < 60; k++) for (const row of k % 2 ? [...usedRows].reverse() : usedRows) {
    const t = row.map(want), L = [], R = [];
    row.forEach((b, i) => { L[i] = i ? Math.max(t[i], L[i - 1] + (width(row[i - 1]) + width(b)) / 2 + gapX) : t[i]; });
    for (let i = row.length - 1; i >= 0; i--) R[i] = i < row.length - 1 ? Math.min(t[i], R[i + 1] - (width(row[i + 1]) + width(row[i])) / 2 - gapX) : t[i];
    row.forEach((b, i) => setBlock(b, (L[i] + R[i]) / 2));
  }
  const pos = new Map();
  let y = 0;
  for (const row of usedRows) {
    const h = Math.max(...row.flatMap((b) => blocks.get(b)).map((i) => view.nodes.get(i).h));
    for (const b of row) for (const i of blocks.get(b)) pos.set(i, { x: Math.round(x.get(i)), y: Math.round(y + h / 2) });
    y += h + gapY;
  }
  return pos;
}
