// 自動排版：依世代分列、伴侶相鄰、子女置於父母下方。回傳 Map(nodeId -> {x,y})
export function autoLayout(view, { gapX = 64, gapY = 120 } = {}) {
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
    for (const c of [...kids.get(b)]) {
      if (state.get(c) === 1) kids.get(b).delete(c);
      else if (!state.has(c)) visit(c);
    }
    state.set(b, 2); topo.unshift(b);
  };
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
  const flip = (b) => {
    const l = blocks.get(b);
    if (l.length !== 2) return;
    const pull = (i) => { const n = near.get(i).filter(([j]) => find(j) !== b && gen.get(find(j)) < gen.get(b)); return n.length ? n.reduce((s, [j]) => s + x.get(j), 0) / n.length : null; };
    const p = pull(l[0]), q = pull(l[1]), c = centerOf(b);
    if ((p ?? c) > (q ?? c) + 1) { blocks.set(b, [l[1], l[0]]); setBlock(b, c); }
  };
  for (let k = 0; k < 24; k++) {
    for (const row of k % 2 ? [...usedRows].reverse() : usedRows) {
      const t = new Map(row.map((b) => [b, want(b)]));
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
