// 資料模型與所有「純函式」操作（不碰 DOM，可在 Node 測試）
//
// identity 一張卡片 = 一個身分。personId 相同的卡片 = 同一個人。
// union    一段伴侶關係（1～2 人）＋子女；每個子女各自記錄 親生／過繼／名義…
// relation 其他任意關係線
// family   家族／陣營；一張卡片可屬於多個，第一個是主要家族
// throne   寫在 identity.thrones：{name 王位, from, to, now 現任}，同名的就是同一個王位

export const IDENTITY_KINDS = {
  main: '本名／原身', alias: '化名', undercover: '臥底身分', disguise: '變裝',
  transformed: '變身／變小', adopted: '過繼後身分', married: '婚後身分',
  reborn: '前世／轉生', title: '頭銜／封號', other: '其他身分',
};
export const UNION_KINDS = {
  marriage: '婚姻', alliance: '政治聯姻', concubine: '側室／妾', engaged: '婚約',
  divorced: '離異／分居', lovers: '戀人',
};
export const CHILD_KINDS = {
  blood: '親生', adopted: '過繼／收養', nominal: '名義上（對外宣稱）',
  step: '繼子女', illegit: '私生',
};
export const REL_KINDS = {
  boss: '上下屬（終點是上司）',
  kin: '親族', bond: '友好／同伴', love: '愛慕', hate: '敵對／憎恨',
  duty: '主從／職務', swap: '掉包／交換', other: '其他',
};
export const MEMBER_KINDS = {
  birth: '出身', married: '嫁入／入贅', adopted: '過繼／收養', member: '所屬',
};
// 建議色。前 8 個是預設輪替的順序
export const SWATCHES = [
  ['#9b6fc4', '紫藤'], ['#3d8fd1', '天藍'], ['#4fa876', '翠綠'], ['#d9883b', '橙'], ['#cf5568', '玫紅'], ['#2fa3a3', '青碧'], ['#b59a2e', '芥黃'], ['#7c879c', '灰藍'],
  ['#5a6fd0', '靛藍'], ['#58abc9', '湖水'], ['#86a83c', '草綠'], ['#e5806a', '珊瑚'], ['#d9739f', '桃粉'], ['#5fb89a', '薄荷'], ['#d1a520', '亮金'], ['#5c6470', '石墨'],
  ['#a99adf', '薰衣草'], ['#2f6f94', '深海'], ['#3f7d5c', '墨綠'], ['#b8583f', '磚紅'], ['#a84d86', '梅紫'], ['#7d4f9e', '葡萄'], ['#7d7a35', '橄欖'], ['#946b4d', '可可'],
];
export const PALETTE = SWATCHES.slice(0, 8).map(([c]) => c);
// 新家族用的顏色：第一個還沒被用掉的建議色
export const freeColor = (doc) => {
  const used = new Set(doc.families.map((f) => f.color.toLowerCase()));
  return (SWATCHES.find(([c]) => !used.has(c)) || SWATCHES[doc.families.length % SWATCHES.length])[0];
};
export const THEMES = { navy: '藏青', paper: '和紙', ink: '墨夜' };
export const LINES = { free: '自由線條', ortho: '直角線條' };

export const uid = (p) => p + Math.random().toString(36).slice(2, 9);
export const emptyDoc = (title = '未命名關係圖') =>
  ({ version: 1, title, theme: 'navy', lines: 'free', families: [], identities: [], unions: [], relations: [] });

const str = (v, max = 200) => (v == null ? '' : String(v)).slice(0, max);
const num = (v, d = 0) => (Number.isFinite(v) ? Math.max(-1e5, Math.min(1e5, v)) : d);
const pick = (map, v, d) => (Object.hasOwn(map, v) ? v : d);
const arr = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const bend = (b) => (b && Number.isFinite(b.x) && Number.isFinite(b.y) ? { x: num(b.x), y: num(b.y) } : null);

// 匯入檔、分享連結都不可信：只保留已知欄位、修掉壞掉的參照
export function normalize(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.identities)) throw new Error('這不是人物關係圖的檔案');
  const doc = emptyDoc(str(raw.title) || undefined);
  doc.theme = pick(THEMES, raw.theme, 'navy');
  doc.lines = pick(LINES, raw.lines, 'free');
  const uniq = (list) => {
    const seen = new Set();
    return list.filter((x) => x.id && !seen.has(x.id) && seen.add(x.id));
  };
  doc.families = uniq(arr(raw.families).map((f, i) => ({
    id: str(f.id, 60), name: str(f.name) || '未命名家族',
    color: /^#[0-9a-f]{6}$/i.test(f.color) ? f.color : PALETTE[i % PALETTE.length],
    box: f.box !== false, wide: !!f.wide,
  })));
  const fam = new Set(doc.families.map((f) => f.id));
  doc.identities = uniq(arr(raw.identities).map((n) => {
    const seen = new Set();
    const o = {
      id: str(n.id, 60), personId: str(n.personId, 60) || 'p_' + str(n.id, 60), primary: !!n.primary,
      name: str(n.name) || '未命名', reading: str(n.reading), role: str(n.role), note: str(n.note, 5000),
      kind: pick(IDENTITY_KINDS, n.kind, 'main'), linkLabel: str(n.linkLabel), linkBend: bend(n.linkBend),
      secret: !!n.secret, dead: !!n.dead, x: num(n.x), y: num(n.y),
      thrones: arr(n.thrones).slice(0, 12).map((t) => ({ name: str(t.name, 60), from: str(t.from, 30), to: str(t.to, 30), now: !!t.now })),
      families: arr(n.families).filter((m) => fam.has(m.id) && !seen.has(m.id) && seen.add(m.id))
        .map((m) => ({ id: m.id, kind: pick(MEMBER_KINDS, m.kind, 'birth') })),
    };
    if (Number.isFinite(n.mx) && Number.isFinite(n.my)) { o.mx = num(n.mx); o.my = num(n.my); }
    return o;
  }));
  const ids = new Set(doc.identities.map((n) => n.id));
  doc.unions = uniq(arr(raw.unions).map((u) => {
    const partners = [...new Set((Array.isArray(u.partners) ? u.partners : []).filter((p) => ids.has(p)))].slice(0, 2);
    const seen = new Set(partners);
    return {
      id: str(u.id, 60), kind: pick(UNION_KINDS, u.kind, 'marriage'), label: str(u.label), secret: !!u.secret, partners,
      children: arr(u.children).filter((c) => ids.has(c.id) && !seen.has(c.id) && seen.add(c.id))
        .map((c) => ({ id: c.id, kind: pick(CHILD_KINDS, c.kind, 'blood'), secret: !!c.secret })),
    };
  }));
  doc.relations = uniq(arr(raw.relations).filter((r) => ids.has(r.from) && ids.has(r.to) && r.from !== r.to).map((r) => ({
    id: str(r.id, 60), from: r.from, to: r.to, kind: pick(REL_KINDS, r.kind, 'other'), label: str(r.label),
    arrow: pick({ none: 1, to: 1, both: 1 }, r.arrow, 'none'), secret: !!r.secret, bend: bend(r.bend),
  })));
  // 舊檔用「主從＋上司標籤＋箭頭」表示的，升級成有階層的上下屬
  for (const r of doc.relations) if (r.kind === 'duty' && r.arrow === 'to' && /^(上司|主管|長官)$/.test(r.label.trim())) Object.assign(r, { kind: 'boss', label: '' });
  return tidy(doc);
}

// 維持不變量：每人恰有一個主要身分；沒有意義或重複的伴侶關係會移除
export function tidy(doc) {
  for (const list of persons(doc).values()) {
    const p = list.find((n) => n.primary) || list[0];
    list.forEach((n) => { n.primary = n === p; });
  }
  const pairs = new Map();
  for (const u of doc.unions) {
    const k = [u.kind, u.label, u.secret, ...[...u.partners].sort()].join('|'), o = pairs.get(k);
    if (!o) { pairs.set(k, u); continue; }
    o.children.push(...u.children.filter((c) => !o.children.some((q) => q.id === c.id)));
    u.partners = [];
  }
  doc.unions = doc.unions.filter((u) => u.partners.length && u.partners.length + u.children.length > 1);
  return doc;
}

export function persons(doc) {
  const m = new Map();
  for (const n of doc.identities) m.has(n.personId) ? m.get(n.personId).push(n) : m.set(n.personId, [n]);
  return m;
}
export const byId = (doc, id) => doc.identities.find((n) => n.id === id);
export const samePerson = (doc, id) => {
  const n = byId(doc, id);
  return n ? doc.identities.filter((m) => m.personId === n.personId) : [];
};

export function addIdentity(doc, props = {}) {
  const id = uid('n');
  const n = {
    id, personId: uid('p'), primary: true, name: '新人物', reading: '', role: '', note: '', kind: 'main',
    linkLabel: '', linkBend: null, secret: false, dead: false, x: 0, y: 0, thrones: [], families: [], ...props,
  };
  doc.identities.push(n);
  return n;
}

export function addUnion(doc, partners, kind = 'marriage') {
  const same = doc.unions.find((u) => u.partners.length === partners.length && partners.every((p) => u.partners.includes(p)));
  if (same) return same;
  const u = { id: uid('u'), kind, label: '', secret: false, partners: [...partners], children: [] };
  doc.unions.push(u);
  return u;
}

// unionId 為空時：建立／沿用「只有這位家長」的單親關係
export function addChild(doc, parentId, childId, kind = 'blood', unionId = null) {
  const u = doc.unions.find((x) => x.id === unionId) || addUnion(doc, [parentId]);
  if (u.partners.includes(childId)) return null;
  const c = u.children.find((x) => x.id === childId);
  if (c) c.kind = kind; else u.children.push({ id: childId, kind, secret: false });
  return u;
}

export function addRelation(doc, from, to, props = {}) {
  const r = { id: uid('r'), from, to, kind: 'other', label: '', arrow: 'none', secret: false, bend: null, ...props };
  doc.relations.push(r);
  return r;
}

export function linkSamePerson(doc, a, b) {
  const A = byId(doc, a), B = byId(doc, b);
  if (!A || !B || A.personId === B.personId) return;
  const old = B.personId;
  for (const n of doc.identities) if (n.personId === old) {
    n.personId = A.personId; n.primary = false;
    if (n.kind === 'main') n.kind = 'other';
  }
}
export function unlinkIdentity(doc, id) {
  const n = byId(doc, id);
  if (!n) return;
  Object.assign(n, { personId: uid('p'), primary: true, secret: false, linkLabel: '', linkBend: null });
  tidy(doc);
}
export function makePrimary(doc, id) {
  // secret 的語意是「與主要身分的關聯是秘密」，換主要身分時要把它搬到舊的那張
  const n = byId(doc, id), old = samePerson(doc, id).find((m) => m.primary);
  if (!n || old === n) return;
  old.primary = false; old.secret = n.secret; old.linkBend = null;
  n.primary = true; n.secret = false; n.linkBend = null;
}
export function removeIdentity(doc, id) {
  doc.identities = doc.identities.filter((n) => n.id !== id);
  doc.relations = doc.relations.filter((r) => r.from !== id && r.to !== id);
  for (const u of doc.unions) {
    u.partners = u.partners.filter((p) => p !== id);
    u.children = u.children.filter((c) => c.id !== id);
  }
  tidy(doc);
}
export function removeFamily(doc, id) {
  doc.families = doc.families.filter((f) => f.id !== id);
  for (const n of doc.identities) n.families = n.families.filter((m) => m.id !== id);
}

// 娘家／本家：婚後身分的卡片會回頭找同一人的出身家族
export function birthFamily(doc, id) {
  const n = byId(doc, id);
  if (!n) return null;
  const own = n.families.find((m) => m.kind === 'birth');
  const kin = n.kind === 'married' || n.families.some((m) => m.kind === 'married')
    ? samePerson(doc, id).flatMap((m) => m.families).find((m) => m.kind === 'birth') : null;
  const hit = own || kin || n.families[0];
  return hit ? doc.families.find((f) => f.id === hit.id) || null : null;
}

// 跨家族聯姻一覽：[{families:[f1,f2], unions:[...]}]，多的排前面
export function alliances(doc) {
  const out = new Map();
  for (const u of doc.unions) {
    if (u.partners.length < 2 || u.kind === 'lovers') continue;
    const [a, b] = u.partners.map((p) => birthFamily(doc, p));
    if (!a || !b || a === b) continue;
    const key = [a.id, b.id].sort().join('|');
    if (!out.has(key)) out.set(key, { families: [a, b], unions: [] });
    out.get(key).unions.push(u);
  }
  return [...out.values()].sort((a, b) => b.unions.length - a.unions.length);
}

// 王位一覽：[{name, list:[{n, t}]}]，每個王位依起始年份排好；有現任者的排前面
const year = (t) => { const m = /\d+/.exec(t.from) || /\d+/.exec(t.to); return m ? +m[0] : Infinity; };
export const throneText = (t) => (t.name + (t.from || t.to || t.now ? ' ' + (t.now ? t.from + '–今' : t.from === t.to ? t.from : t.from + '–' + t.to) : '')).trim();
export function thrones(doc) {
  const m = new Map();
  for (const n of doc.identities) for (const t of n.thrones) if (t.name) m.has(t.name) ? m.get(t.name).push({ n, t }) : m.set(t.name, [{ n, t }]);
  const now = (q) => q.list.some((e) => e.t.now);
  return [...m].map(([name, list]) => ({ name, list: list.sort((a, b) => year(a.t) - year(b.t) || a.t.now - b.t.now || 0) })).sort((a, b) => now(b) - now(a));
}

// ---- 檢視：把文件轉成畫面上的節點與線 ----
// merged   同一人的多個身分收成一張卡
// spoilers false 時，隱藏標為「劇透」的關聯（秘密身分看起來就是不同的人）
const ems = (s) => [...s].reduce((w, c) => w + (c.charCodeAt(0) < 0x2000 ? 0.56 : 1), 0);

export function buildView(doc, { merged = false, spoilers = true } = {}) {
  const nodes = new Map(), at = new Map(), links = [];
  for (const list of persons(doc).values()) {
    const main = list.find((n) => n.primary) || list[0];
    const open = list.filter((n) => n === main || spoilers || !n.secret);
    for (const n of list) {
      const known = open.includes(n);
      if (merged && known && n !== main) continue;
      const all = merged && n === main ? [main, ...open.filter((m) => m !== main)] : [n];
      const fams = new Map();
      all.forEach((m) => m.families.forEach((f) => fams.has(f.id) || fams.set(f.id, f)));
      const extra = all.slice(1).map((m) => '＝ ' + m.name + (m.role ? `（${m.role}）` : ''));
      const seats = all.flatMap((m) => m.thrones).filter((t) => t.name);
      const w = Math.max(92, ems(n.name) * 23 + 30, ems(n.reading) * 11 + 24, ems(n.role) * 12 + 24, ...extra.map((s) => ems(s) * 12 + 24), ...seats.map((t) => ems(throneText(t)) * 12 + 44));
      const node = {
        id: n.id, n, all, extra, seats, families: [...fams.values()], count: known ? open.length : 1, w: Math.round(w),
        h: 52 + (n.reading ? 14 : 0) + (n.role ? 18 : 0) + seats.length * 18 + (extra.length ? 8 + extra.length * 17 : 0),
        x: merged ? n.mx ?? n.x : n.x, y: merged ? n.my ?? n.y : n.y,
      };
      nodes.set(n.id, node);
      all.forEach((m) => at.set(m.id, n.id));
      if (!merged && known && n !== main) {
        links.push({ id: n.id, from: main.id, to: n.id, label: n.linkLabel || IDENTITY_KINDS[n.kind === 'main' ? main.kind : n.kind], bend: n.linkBend, secret: n.secret });
      }
    }
  }
  const show = (x) => spoilers || !x.secret;
  const unions = doc.unions.filter(show).map((u) => {
    const partners = [...new Set(u.partners.map((p) => at.get(p)))];
    const children = u.children.filter(show).filter((c) => !partners.includes(at.get(c.id))).map((c) => ({
      node: at.get(c.id), kind: c.kind,
      via: nodes.get(at.get(c.id)).all.length > 1 ? byId(doc, c.id).name : '',
    }));
    return { id: u.id, u, partners, children, colors: u.partners.map((p) => birthFamily(doc, p)?.color || null) };
  }).filter((u) => u.partners.length + u.children.length > 1);
  const relations = doc.relations.filter(show)
    .map((r) => ({ id: r.id, r, from: at.get(r.from), to: at.get(r.to), bend: merged ? null : r.bend }))
    .filter((r) => r.from !== r.to);
  // 上下屬：依上司分組，畫成組織圖（from = 下屬、to = 上司）
  const orgs = new Map();
  for (const e of relations) if (e.r.kind === 'boss') {
    if (!orgs.has(e.to)) orgs.set(e.to, { id: 'boss:' + e.to, partners: [e.to], children: [] });
    const o = orgs.get(e.to);
    if (!o.children.some((c) => c.node === e.from)) o.children.push({ node: e.from, kind: 'boss', rel: e.id });
  }
  return { nodes, at, unions, relations, orgs: [...orgs.values()], links, families: doc.families, merged, lines: doc.lines };
}
