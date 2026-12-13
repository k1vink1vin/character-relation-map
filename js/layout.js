// 自動排版，回傳 Map(nodeId -> {x,y})
// 1. 分群：家庭（婚姻、親子）與組織樹（上下屬）各成一塊，同陣營沒有階層的人排成方陣
// 2. 各塊自己排好：有階層的用世代分列，方陣用多列
// 3. 同陣營的塊先拼成一區，再把各區拼成整張圖，讓連線短、少穿過別人的卡片
export function autoLayout(view) {
  const parts = clusters(view).map((c) => {
    const own = new Set(c.ids), inside = (e) => own.has(e.from) && own.has(e.to);
    const sub = {
      nodes: new Map(c.ids.map((i) => [i, view.nodes.get(i)])),
      unions: view.unions.filter((u) => u.partners.every((p) => own.has(p))).map((u) => ({ ...u, children: u.children.filter((k) => own.has(k.node)) })),
      orgs: view.orgs.filter((o) => own.has(o.partners[0])).map((o) => ({ ...o, children: o.children.filter((k) => own.has(k.node)) })),
      links: view.links.filter(inside), relations: view.relations.filter(inside),
    };
    if (c.grid) return { ids: c.ids, ...gridOrder(view, sub) };
    const pos = layered(sub);
    closeGaps(view, pos);
    return { ids: c.ids, pos };
  });
  // 同陣營先拼
  const zones = new Map();
  for (const p of parts) {
    const n = new Map();
    for (const i of p.ids) for (const f of view.nodes.get(i).families) n.set(f.id, (n.get(f.id) || 0) + 1);
    const top = [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? p;
    zones.has(top) ? zones.get(top).push(p.pos) : zones.set(top, [p.pos]);
  }
  const blocks = [...zones.values()].map((z) => (z.length > 1 ? packParts(view, z, { x: 24, t: 44, b: 30 }) : z[0]));
  const pos = packParts(view, blocks, { x: 56, t: 70, b: 50 });
  polishGrids(view, parts, pos);
  return pos;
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
  ...view.links.map((e) => [e.from, e.to, 1]), ...view.relations.map((e) => [e.from, e.to, e.r.kind === 'boss' ? 0.9 : 0.4]),
  ...view.unions.filter((u) => u.partners.length > 1).map((u) => [...u.partners, 0.7]),
  ...view.unions.flatMap((u) => u.children.map((c) => [u.partners[0], c.node, 0.9])),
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
    if (!fits(p.units)) continue;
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
function packParts(view, parts, PAD) {
  const boxes = parts.map((pos) => {
    const s = spanOf(view, pos);
    return { pos, l: s.l - PAD.x, t: s.t - PAD.t, w: s.w + 2 * PAD.x, h: s.h + PAD.t + PAD.b, x: 0, y: 0, flip: false, on: false };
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
  const overlap = (a, b) => a.x < b.x + b.w - 1 && a.x + a.w > b.x + 1 && a.y < b.y + b.h - 1 && a.y + a.h > b.y + 1;
  const live = ([a, b]) => owner.get(a).on && owner.get(b).on;
  const cost = (limit = Infinity) => {
    const on = boxes.filter((q) => q.on);
    const W = Math.max(...on.map((q) => q.x + q.w)) - Math.min(...on.map((q) => q.x)), H = Math.max(...on.map((q) => q.y + q.h)) - Math.min(...on.map((q) => q.y));
    const wires = edges.filter(live);
    let c = 1.5 * Math.max(W / 1.7, H) + 0.3 * (W / 1.7 + H) + 700 * on.filter((q) => q.flip).length + length(at, wires) + length(at, pull.filter(live));
    if (c >= limit || nodes.length > 170) return c;
    const spots = nodes.filter((n) => owner.get(n.id).on).map((n) => [n, at(n.id)]);
    for (const [i, j, k] of wires) {
      const a = at(i), b = at(j);
      for (const [n, p] of spots) if (n.id !== i && n.id !== j && through(a, b, p, n.w, n.h)) c += 140 * k;
      if (c >= limit) return c;
    }
    return c;
  };
  const place = (q) => {
    const others = boxes.filter((o) => o.on && o !== q);
    q.on = true;
    if (!others.length) return;
    let best = { c: Infinity };
    const mine = edges.filter(([a, b]) => owner.get(a) === q || owner.get(b) === q);
    for (const flip of q.pos.size > 1 ? [false, true] : [false]) {
      q.flip = flip;
      // 對齊相連的人：讓線盡量垂直或水平
      q.x = q.y = 0;
      const al = mine.map(([a, b]) => (owner.get(a) === q ? [a, b] : [b, a])).filter(([, o]) => owner.get(o).on)
        .map(([i, o]) => { const a = at(i), b = at(o); return { x: b.x - a.x, y: b.y - a.y }; });
      for (const o of others) {
        const xs = [o.x, o.x + o.w - q.w, o.x + (o.w - q.w) / 2, ...al.map((a) => a.x)], ys = [o.y, o.y + o.h - q.h, ...al.map((a) => a.y)];
        for (const [x, y] of [...ys.flatMap((y) => [[o.x + o.w, y], [o.x - q.w, y]]), ...xs.flatMap((x) => [[x, o.y + o.h], [x, o.y - q.h]])]) {
          q.x = x; q.y = y;
          if (others.some((p) => overlap(q, p))) continue;
          const c = cost(best.c);
          if (c < best.c - 0.01) best = { c, x, y, flip };
        }
      }
    }
    Object.assign(q, { x: best.x, y: best.y, flip: best.flip });
  };
  const tied = new Set(edges.flatMap(([a, b]) => [owner.get(a), owner.get(b)]));
  const big = boxes.filter((q) => tied.has(q) || q.pos.size > 1).sort((a, b) => b.w * b.h - a.w * a.h);
  // 另一種順序：每次放與已放好的人連線最多的那塊
  const near = [], rest = [...big];
  while (rest.length) {
    const n = (q) => edges.filter(([a, b]) => (owner.get(a) === q && near.includes(owner.get(b))) || (owner.get(b) === q && near.includes(owner.get(a)))).length;
    const k = rest.reduce((m, q) => (n(q) > n(m) ? q : m), rest[0]);
    near.push(k); rest.splice(rest.indexOf(k), 1);
  }
  let win = null;
  for (const order of big.length > 2 && big.length <= 20 ? [big, near] : [big]) {
    boxes.forEach((q) => Object.assign(q, { on: false, flip: false, x: 0, y: 0 }));
    order.forEach(place);
    if (order.length > 1 && order.length <= 20) for (let k = 0, last = Infinity; k < 5; k++) {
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
