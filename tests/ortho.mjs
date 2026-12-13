// 讀取實際畫出來的線，檢查直角模式的兩項保證：只有水平／垂直線、不穿過任何人物卡
import * as M from '../js/model.js';
import { drawGraph } from '../js/render.js';
import { box, hit } from '../js/region.js';

class El {
  constructor(t) { this.t = t; this.a = {}; this.c = []; }
  setAttribute(k, v) { this.a[k] = String(v); }
  append(...k) { this.c.push(...k); }
}
export function orthoFaults(view, quick = false) {
  globalThis.document = { createElementNS: (_, t) => new El(t) };
  const root = drawGraph(view, 'navy', {}, false, quick), lines = root.c[1], cards = [...view.nodes.values()].map((n) => ({ n: n.n.name, ...box(n, -1) }));
  const bad = { slanted: new Set(), covered: new Set(), count: 0 };
  const walk = (e, id) => {
    id = e.a['data-sel'] || id;
    if (e.t === 'path') {
      bad.count++;
      if (/[^ML\d.\s-]/.test(e.a.d)) bad.slanted.add(id);
      const p = e.a.d.match(/-?\d+(\.\d+)?/g).map(Number);
      for (let i = 2; i < p.length; i += 2) {
        const [x, y, X, Y] = p.slice(i - 2, i + 2);
        if (Math.abs(x - X) > 0.11 && Math.abs(y - Y) > 0.11) bad.slanted.add(id);
        for (const c of cards) if (Math.min(x, X) < c.r && Math.max(x, X) > c.l && Math.min(y, Y) < c.b && Math.max(y, Y) > c.t) bad.covered.add(id + ' → ' + c.n);
      }
    }
    e.c.forEach((k) => k instanceof El && walk(k, id));
  };
  walk(lines, '');
  // 標籤底框（有 data-mid 的群組）
  const tags = [], find = (e) => { if (e.a['data-mid'] && e.c[0]?.t === 'rect') { const a = e.c[0].a, x = +a.x, y = +a.y; tags.push({ id: e.a['data-sel'], l: x, t: y, r: x + +a.width, b: y + +a.height }); } e.c.forEach((k) => k instanceof El && find(k)); };
  find(root);
  bad.tags = tags.filter((q) => cards.some((c) => hit(q, c))).map((q) => q.id);
  return { count: bad.count, slanted: [...bad.slanted], covered: [...bad.covered], tags: bad.tags };
}
export const orthoView = (doc, opts) => M.buildView({ ...doc, lines: 'ortho' }, opts);
