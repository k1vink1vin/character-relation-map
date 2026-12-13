// 自動排版，回傳 Map(nodeId -> {x,y})
// 先把每個家庭（以婚姻、親子相連的人）各自依世代排好，再把各家當成區塊拼在一起，
// 讓「同一人」金線與關係線盡量短、整體接近橫幅比例。
export function autoLayout(view) {
  const parts = clusters(view).map((ids) => {
    const own = new Set(ids), inside = (e) => own.has(e.from) && own.has(e.to);
    const pos = layered({
      nodes: new Map(ids.map((i) => [i, view.nodes.get(i)])),
      unions: view.unions.filter((u) => own.has(u.partners[0])),
      links: view.links.filter(inside), relations: view.relations.filter(inside),
    });
    closeGaps(view, pos);
    return pos;
  });
  return packParts(view, parts);
}

// 分群：婚姻與親子線相連的是一家；落單的人依序投靠 家族 → 同一人 → 關係對象
function clusters(view) {
  const ids = [...view.nodes.keys()], root = new Map(ids.map((i) => [i, i]));
  const find = (i) => { while (root.get(i) !== i) i = root.get(i); return i; };
  const join = (a, b) => root.set(find(b), find(a));
  const kin = new Set();
  for (const u of view.unions) for (const i of [...u.partners, ...u.children.map((c) => c.node)]) { join(u.partners[0], i); kin.add(i); }
  const placed = new Set(kin), home = new Map();
  for (const i of kin) { const f = view.nodes.get(i).families[0]?.id; if (f && !home.has(f)) home.set(f, i); }
  for (const i of ids) {
    const f = view.nodes.get(i).families[0]?.id;
    if (placed.has(i) || !f) continue;
    if (home.has(f)) join(home.get(f), i); else home.set(f, i);
    placed.add(i);
  }
  for (const list of [view.links, view.relations]) for (const e of list) {
    if (placed.has(e.from) === placed.has(e.to) && (placed.has(e.from) || list === view.relations)) continue;
    join(e.from, e.to); placed.add(e.from); placed.add(e.to);
  }
  const out = new Map();
  for (const i of ids) { const k = find(i); out.has(k) ? out.get(k).push(i) : out.set(k, [i]); }
  return [...out.values()];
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

// 拼圖：逐一嘗試貼在已放好的區塊四周（必要時才左右鏡射，因為會讓長幼順序顛倒），取代價最低的位置
function packParts(view, parts) {
  const PAD = { x: 50, t: 66, b: 46 };
  const boxes = parts.map((pos, k) => {
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const [id, p] of pos) { const n = view.nodes.get(id); l = Math.min(l, p.x - n.w / 2); r = Math.max(r, p.x + n.w / 2); t = Math.min(t, p.y - n.h / 2); b = Math.max(b, p.y + n.h / 2); }
    return { k, pos, l: l - PAD.x, t: t - PAD.t, w: r - l + 2 * PAD.x, h: b - t + PAD.t + PAD.b, x: 0, y: 0, flip: false, on: false };
  });
  const owner = new Map(boxes.flatMap((q) => [...q.pos.keys()].map((id) => [id, q])));
  const edges = [...view.links.map((e) => ({ ...e, k: 1 })), ...view.relations.map((e) => ({ ...e, k: 0.4 }))].filter((e) => owner.get(e.from) !== owner.get(e.to));
  const at = (id) => { const q = owner.get(id), p = q.pos.get(id), dx = p.x - q.l; return { x: q.x + (q.flip ? q.w - dx : dx), y: q.y + p.y - q.t }; };
  const overlap = (a, b) => a.x < b.x + b.w - 1 && a.x + a.w > b.x + 1 && a.y < b.y + b.h - 1 && a.y + a.h > b.y + 1;
  const nodes = [...view.nodes.values()];
  // 線段是否穿過別人的卡片
  const crosses = (a, b, skip) => nodes.reduce((s, n) => {
    if (skip.includes(n.id) || !owner.get(n.id).on) return s;
    const c = at(n.id);
    for (let i = 1; i < 16; i++) if (Math.abs(a.x + ((b.x - a.x) * i) / 16 - c.x) < n.w / 2 && Math.abs(a.y + ((b.y - a.y) * i) / 16 - c.y) < n.h / 2) return s + 1;
    return s;
  }, 0);
  const cost = () => {
    const on = boxes.filter((q) => q.on);
    const W = Math.max(...on.map((q) => q.x + q.w)) - Math.min(...on.map((q) => q.x)), H = Math.max(...on.map((q) => q.y + q.h)) - Math.min(...on.map((q) => q.y));
    let c = 1.5 * Math.max(W / 1.7, H) + 0.3 * (W / 1.7 + H) + 700 * on.filter((q) => q.flip).length;
    for (const e of edges) {
      if (!owner.get(e.from).on || !owner.get(e.to).on) continue;
      const a = at(e.from), b = at(e.to);
      c += e.k * Math.hypot(a.x - b.x, a.y - b.y);
      if (nodes.length < 160) c += 140 * e.k * crosses(a, b, [e.from, e.to]);
    }
    return c;
  };
  const place = (q) => {
    const others = boxes.filter((o) => o.on && o !== q);
    q.on = true;
    if (!others.length) return;
    let best = { c: Infinity };
    const mine = edges.filter((e) => owner.get(e.from) === q || owner.get(e.to) === q);
    for (const flip of q.pos.size > 1 ? [false, true] : [false]) {
      q.flip = flip;
      // 對齊相連的人：讓金線盡量垂直或水平
      q.x = q.y = 0;
      const al = mine.map((e) => (owner.get(e.from) === q ? [e.from, e.to] : [e.to, e.from])).filter(([, o]) => owner.get(o).on)
        .map(([i, o]) => { const a = at(i), b = at(o); return { x: b.x - a.x, y: b.y - a.y }; });
      for (const o of others) {
        const xs = [o.x, o.x + o.w - q.w, o.x + (o.w - q.w) / 2, ...al.map((a) => a.x)], ys = [o.y, o.y + o.h - q.h, ...al.map((a) => a.y)];
        for (const [x, y] of [...ys.flatMap((y) => [[o.x + o.w, y], [o.x - q.w, y]]), ...xs.flatMap((x) => [[x, o.y + o.h], [x, o.y - q.h]])]) {
          q.x = x; q.y = y;
          if (others.some((p) => overlap(q, p))) continue;
          const c = cost();
          if (c < best.c - 0.01) best = { c, x, y, flip };
        }
      }
    }
    Object.assign(q, { x: best.x, y: best.y, flip: best.flip });
  };
  const tied = new Set(edges.flatMap((e) => [owner.get(e.from), owner.get(e.to)]));
  const order = boxes.filter((q) => tied.has(q) || q.pos.size > 1).sort((a, b) => b.w * b.h - a.w * a.h);
  order.forEach(place);
  if (order.length > 1 && order.length <= 14) for (let k = 0; k < 4; k++) for (const q of order) { q.on = false; place(q); }
  // 完全沒有關係的人排在最下面
  const L = Math.min(0, ...order.map((q) => q.x)), span = Math.max(900, ...order.map((q) => q.x + q.w - L));
  let x = L, y = order.length ? Math.max(...order.map((q) => q.y + q.h)) : 0, row = 0;
  for (const q of boxes) if (!q.on) {
    if (x > L && x + q.w > L + span) { x = L; y += row; row = 0; }
    Object.assign(q, { x, y, on: true }); x += q.w; row = Math.max(row, q.h);
  }
  return new Map([...view.nodes.keys()].map((id) => { const p = at(id); return [id, { x: Math.round(p.x), y: Math.round(p.y) }]; }));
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
