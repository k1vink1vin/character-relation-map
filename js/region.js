// 陣營底色的形狀：一個陣營盡量是「一整塊」多邊形，遇到外人就缺一角繞過去，不拆開。
export const REACH = 320; // 血緣家族的兩塊相隔多遠以內要連起來（組織一律連）
export const box = (n, p = 0) => ({ l: n.x - n.w / 2 - p, r: n.x + n.w / 2 + p, t: n.y - n.h / 2 - p, b: n.y + n.h / 2 + p });
export const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
const merge = (a, b) => ({ l: Math.min(a.l, b.l), r: Math.max(a.r, b.r), t: Math.min(a.t, b.t), b: Math.max(a.b, b.b) });
const pad = (q) => ({ l: q.l - 18, r: q.r + 18, t: q.t - 36, b: q.b + 16 });

// own／rest：自己人與外人的外框。回傳 [{rects, size, ids}]，每一項是一塊相連的形狀
export function blobs(own, rest, reach = 600) {
  // 1. 先合併成不含外人的大矩形；兩種合併次序取塊數少的
  const join = (tall) => {
    let list = own.map((q) => ({ ...q, ids: [q.id] }));
    for (;;) {
      let best = null;
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const m = merge(list[i], list[j]), size = m.r - m.l + tall * (m.b - m.t);
        if ((!best || size < best.size) && !rest.some((q) => hit(q, m))) best = { i, j, m, size };
      }
      if (!best) return list;
      list = list.filter((_, k) => k !== best.i && k !== best.j).concat({ ...best.m, ids: [...list[best.i].ids, ...list[best.j].ids] });
    }
  };
  const near = join(1), flat = join(2), cores = near.length < flat.length ? near : flat;
  let groups = cores.map((q) => ({ rects: [pad(q)], ids: q.ids }));
  const fuse = (a, b, extra = []) => { a.rects.push(...b.rects, ...extra); a.ids.push(...b.ids); groups = groups.filter((g) => g !== b); };
  const touch = (a, b) => a.rects.some((p) => b.rects.some((q) => hit(p, q)));
  // 2. 還分開的，用不碰到外人的通道接起來（先接最近的）
  const free = (q) => q.r - q.l > 0 && q.b - q.t > 0 && !rest.some((o) => hit(q, { l: o.l - 6, r: o.r + 6, t: o.t - 6, b: o.b + 6 }));
  const W = 22;
  const bridge = (p, q) => {
    const out = [], add = (rects, len) => { if (len <= reach && rects.every(free)) out.push({ rects, len }); };
    const xl = Math.max(p.l, q.l), xr = Math.min(p.r, q.r), yt = Math.max(p.t, q.t), yb = Math.min(p.b, q.b);
    if (xr - xl >= 2 * W) {
      const t = Math.min(p.b, q.b) - 4, b = Math.max(p.t, q.t) + 4;
      for (const [l, r] of [[xl, xr], [xl, (xl + xr) / 2], [(xl + xr) / 2, xr], ...[0, 0.25, 0.5, 0.75, 1].map((k) => { const x = xl + W + k * (xr - xl - 2 * W); return [x - W, x + W]; })]) add([{ l, r, t, b }], b - t - (r - l) * 0.02);
    }
    if (yb - yt >= 2 * W) {
      const l = Math.min(p.r, q.r) - 4, r = Math.max(p.l, q.l) + 4;
      for (const [t, b] of [[yt, yb], ...[0, 0.5, 1].map((k) => { const y = yt + W + k * (yb - yt - 2 * W); return [y - W, y + W]; })]) add([{ l, r, t, b }], r - l - (b - t) * 0.02);
    }
    // L 形
    for (const [a, c] of [[p, q], [q, p]]) for (const x of [a.l + W, (a.l + a.r) / 2, a.r - W]) for (const y of [c.t + W, (c.t + c.b) / 2, c.b - W]) {
      const v = { l: x - W, r: x + W, t: Math.min(y - W, (a.t + a.b) / 2), b: Math.max(y + W, (a.t + a.b) / 2) };
      const h = { l: Math.min(x - W, (c.l + c.r) / 2), r: Math.max(x + W, (c.l + c.r) / 2), t: y - W, b: y + W };
      add([v, h], Math.max(0, y - a.b, a.t - y) + Math.max(0, c.l - x, x - c.r) + 60);
    }
    return out.sort((m, n) => m.len - n.len)[0];
  };
  for (;;) {
    let best = null;
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      if (touch(groups[i], groups[j])) { best = { a: groups[i], b: groups[j], len: -1, rects: [] }; continue; }
      for (const p of groups[i].rects) for (const q of groups[j].rects) { const g = bridge(p, q); if (g && (!best || g.len < best.len)) best = { a: groups[i], b: groups[j], ...g }; }
    }
    if (!best) break;
    fuse(best.a, best.b, best.rects);
  }
  return groups.map((g) => ({ ...g, size: g.ids.length })).sort((a, b) => b.size - a.size);
}

// 以「所屬」為主的是組織（學校、警隊…），以出身／嫁入為主的是家族
export const isOrg = (view, f) => {
  const k = [...view.nodes.values()].flatMap((n) => n.families.filter((q) => q.id === f.id).map((q) => q.kind));
  return k.filter((q) => q === 'member').length * 2 > k.length;
};
