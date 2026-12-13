import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/model.js';
import { autoLayout } from '../js/layout.js';
import { unionGeometry, regions } from '../js/render.js';
import { SAMPLES } from '../js/samples.js';

const sample = (k) => SAMPLES.find((s) => s[0] === k)[2]();
const overlap = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
const collisions = (view) => {
  const n = [...view.nodes.values()], out = [];
  n.forEach((a, i) => n.slice(i + 1).forEach((b) => overlap(a, b) && out.push(a.n.name + '/' + b.n.name)));
  return out;
};

for (const [key, , make] of SAMPLES) test(`範例 ${key}：參照完整、卡片不重疊、可自動排版`, () => {
  const d = make();
  assert.deepEqual(M.normalize(JSON.parse(JSON.stringify(d))), d);
  for (const merged of [false, true]) for (const spoilers of [false, true]) {
    const v = M.buildView(d, { merged, spoilers });
    if (!merged) assert.deepEqual(collisions(v), []);
    const pos = autoLayout(v);
    assert.equal(pos.size, v.nodes.size);
    for (const [id, p] of pos) Object.assign(v.nodes.get(id), p);
    assert.deepEqual(collisions(v), []);
    for (const u of v.unions) if (u.partners.length > 1) {
      const [a, b] = u.partners.map((p) => v.nodes.get(p));
      assert.ok(Math.abs(a.y - b.y) < 44, '伴侶同列');
    }
    for (const g of unionGeometry(v)) assert.ok(Number.isFinite(g.m.x + g.m.y));
  }
});

test('合併檢視：梅茵收成一張卡，並保留三組父母', () => {
  const d = sample('bookworm'), v = M.buildView(d, { merged: true });
  assert.equal(v.at.get('rose1'), 'myne');
  assert.equal(v.nodes.get('myne').all.length, 4);
  const kinds = v.unions.flatMap((u) => u.children.filter((c) => c.node === 'myne').map((c) => c.kind));
  assert.deepEqual(kinds.sort(), ['adopted', 'blood', 'nominal']);
});

test('關閉劇透：秘密身分不會被連起來或合併', () => {
  const d = sample('conan');
  const v = M.buildView(d, { spoilers: false });
  assert.equal(v.links.length, 0);
  assert.equal(v.nodes.get('conan').count, 1);
  assert.equal(M.buildView(d, { merged: true, spoilers: false }).at.get('conan'), 'conan');
});

test('聯姻：婚後改名的卡片仍找得到本家', () => {
  const d = sample('royals');
  assert.equal(M.birthFamily(d, 'marF').id, 'dk');
  assert.ok(M.alliances(d).some((a) => a.families.map((f) => f.id).sort().join() === 'dk,ru'));
});

test('過繼：同一個孩子可同時有親生與收養父母', () => {
  const d = M.emptyDoc(), [a, b, c] = ['生父', '養父', '孩子'].map((name) => M.addIdentity(d, { name }).id);
  M.addChild(d, a, c, 'blood'); M.addChild(d, b, c, 'adopted');
  assert.equal(M.buildView(d).unions.length, 2);
  assert.equal(M.addChild(d, a, a), null);
});

test('同一人：連結、換主要身分、解除、刪除', () => {
  const d = M.emptyDoc(), [a, b, c] = 'abc'.split('').map((name) => M.addIdentity(d, { name }).id);
  M.linkSamePerson(d, a, b); M.linkSamePerson(d, b, c);
  assert.equal(M.samePerson(d, a).length, 3);
  M.byId(d, b).secret = true;
  M.makePrimary(d, b);
  assert.ok(M.byId(d, a).secret && M.byId(d, b).primary && !M.byId(d, b).secret);
  M.removeIdentity(d, b);
  assert.equal(M.samePerson(d, a).filter((n) => n.primary).length, 1);
  M.unlinkIdentity(d, c);
  assert.equal(M.samePerson(d, a).length, 1);
});

test('不可信輸入：壞參照與惡意欄位會被清掉', () => {
  assert.throws(() => M.normalize({}));
  const d = M.normalize({ title: 'x', families: [{ id: 'f', name: 'f', color: 'red;}' }], identities: [{ id: 'a', x: 'NaN', families: [{ id: 'zz' }] }, { id: 'a' }, null],
    unions: [{ id: 'u', partners: ['a', 'ghost'], kind: 'constructor' }], relations: [{ id: 'r', from: 'a', to: 'ghost' }] });
  assert.match(d.families[0].color, /^#[0-9a-f]{6}$/);
  assert.deepEqual([d.identities.length, d.unions.length, d.relations.length, d.identities[0].families.length], [1, 0, 0, 0]);
});

test('親子循環與親上加親不會讓排版卡死', () => {
  const d = M.emptyDoc(), [a, b, c] = 'abc'.split('').map((name) => M.addIdentity(d, { name }).id);
  M.addChild(d, a, b); M.addChild(d, b, c); M.addChild(d, c, a); M.addUnion(d, [a, c]);
  assert.equal(autoLayout(M.buildView(d)).size, 3);
});

test('家族底色不會圈到不屬於該家族的人', () => {
  for (const [, , make] of SAMPLES) {
    const v = M.buildView(make());
    for (const [id, p] of autoLayout(v)) Object.assign(v.nodes.get(id), p);
    for (const r of regions(v)) for (const n of v.nodes.values()) {
      if (n.families.some((f) => f.id === r.f.id)) continue;
      assert.ok(!(n.x > r.l && n.x < r.r && n.y > r.t && n.y < r.b), `${r.f.name} 圈到 ${n.n.name}`);
    }
  }
});

test('自動排版品質：梅茵三家緊湊、金線不拉長、長幼順序不顛倒', () => {
  const v = M.buildView(sample('bookworm')), pos = autoLayout(v), X = (i) => pos.get(i).x;
  const xs = [...pos.values()].map((p) => p.x), ys = [...pos.values()].map((p) => p.y);
  const W = Math.max(...xs) - Math.min(...xs), H = Math.max(...ys) - Math.min(...ys);
  assert.ok(W < 1700 && W / H < 3, `${W}x${H}`);
  for (const l of v.links) { const a = pos.get(l.from), b = pos.get(l.to); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 950, l.label); }
  for (const l of [['eck', 'lam', 'cor'], ['wil', 'cha', 'mel'], ['tuuli', 'myne', 'kamil']]) assert.ok(l.every((i, k) => !k || X(l[k - 1]) < X(i)), l.join('<'));
});

test('自動排版：黑衣組織聚成一塊', () => {
  const v = M.buildView(sample('conan'));
  for (const [id, p] of autoLayout(v)) Object.assign(v.nodes.get(id), p);
  assert.equal(new Set(regions(v).filter((r) => r.f.id === 'org').map((r) => r.group)).size, 1);
});

test('上下屬：舊檔自動升級，並逐層往下畫成組織圖', () => {
  const d = M.emptyDoc(), n = ['部長', '課長', '甲', '乙', '友'].map((name) => M.addIdentity(d, { name }).id);
  for (const [a, b] of [[1, 0], [2, 1], [3, 1]]) M.addRelation(d, n[a], n[b], { kind: 'duty', arrow: 'to', label: '上司' });
  M.addRelation(d, n[4], n[0], { kind: 'duty', arrow: 'to', label: '師徒' });
  const e = M.normalize(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(e.relations.map((r) => r.kind), ['boss', 'boss', 'boss', 'duty']);
  const v = M.buildView(e);
  for (const [id, p] of autoLayout(v)) Object.assign(v.nodes.get(id), p);
  const y = n.map((i) => v.nodes.get(i).y);
  assert.ok(y[0] < y[1] && y[1] < y[2] && y[2] === y[3], y.join());
  assert.equal(unionGeometry(v).filter((g) => g.boss).flatMap((g) => g.kids).length, 3);
});

test('自動排版：同一所屬只有一整塊，跨校戀人、外人配偶都切不開', () => {
  const d = M.emptyDoc(), N = (name, f) => M.addIdentity(d, { name, families: f ? [{ id: f, kind: 'member' }] : [] }).id;
  for (const id of ['A', 'B', 'C']) d.families.push({ id, name: id, color: '#336699', box: true, wide: true });
  const [a, b, c] = ['A', 'B', 'C'].map((f) => Array.from({ length: 7 }, (_, i) => N(f + i, f)));
  for (let i = 1; i < 4; i++) M.addRelation(d, a[i], a[0], { kind: 'boss' });
  for (let i = 0; i < 5; i++) { const u = M.addUnion(d, [a[i], N('配偶' + i)]); M.addChild(d, a[i], (i % 2 ? b : c)[i], 'blood', u.id); }
  M.addUnion(d, [b[5], c[5]], 'lovers'); M.addUnion(d, [b[6], a[6]], 'lovers');
  const v = M.buildView(d);
  for (const [id, p] of autoLayout(v)) Object.assign(v.nodes.get(id), p);
  assert.deepEqual(collisions(v), []);
  for (const f of ['A', 'B', 'C']) assert.equal(new Set(regions(v).filter((r) => r.f.id === f).map((r) => r.group)).size, 1, f);
});

test('上下屬互為上司（循環）不會讓排版卡死', () => {
  const d = M.emptyDoc(), [a, b] = 'ab'.split('').map((name) => M.addIdentity(d, { name }).id);
  M.addRelation(d, a, b, { kind: 'boss' }); M.addRelation(d, b, a, { kind: 'boss' });
  assert.equal(autoLayout(M.buildView(d)).size, 2);
});

test('重複的伴侶關係會合併，子女不遺失', () => {
  const d = M.emptyDoc(), [a, b, c] = 'abc'.split('').map((name) => M.addIdentity(d, { name }).id);
  for (const children of [[], [{ id: c, kind: 'blood', secret: false }]]) d.unions.push({ id: M.uid('u'), kind: 'marriage', label: '', secret: false, partners: [a, b], children });
  M.tidy(d);
  assert.deepEqual(d.unions.map((u) => u.children.length), [1]);
});

test('自動排版：大量人物仍在合理時間內完成', () => {
  const d = M.emptyDoc(), n = Array.from({ length: 240 }, (_, i) => M.addIdentity(d, { name: '人' + i }).id);
  for (let i = 0; i < 60; i++) { const u = M.addUnion(d, [n[i * 4], n[i * 4 + 1]]); M.addChild(d, n[i * 4], n[i * 4 + 2], 'blood', u.id); M.addRelation(d, n[i * 4 + 2], n[(i * 7 + 8) % 240]); }
  const t = Date.now();
  assert.equal(autoLayout(M.buildView(d)).size, 240);
  assert.ok(Date.now() - t < 4000, `${Date.now() - t}ms`);
});

test('Mine：依網址判斷 repo，只列出 JSON 檔', async () => {
  const { repoOf, jsonFiles } = await import('../js/mine.js');
  assert.deepEqual(repoOf({ hostname: 'amy.github.io', pathname: '/my-map/' }), { owner: 'amy', repo: 'my-map' });
  assert.equal(repoOf({ hostname: 'localhost', pathname: '/' }).owner, 'k1vink1vin');
  assert.deepEqual(jsonFiles([{ type: 'file', name: 'd' }, { type: 'file', name: '圖.png' }, { type: 'dir', name: 'a.json' }, { type: 'file', name: '柯南.json' }]), [{ file: '柯南.json', name: '柯南' }]);
});

test('自動排版：一人與多家聯姻時，各家仍各自是一整塊', () => {
  const d = M.emptyDoc(), N = (name, f, kind = 'birth') => M.addIdentity(d, { name, families: f ? [{ id: f, kind }] : [] }).id;
  const fams = ['皇', '甲', '乙', '丙', '丁', '戊', '己'];
  for (const id of fams) d.families.push({ id, name: id, color: '#336699', box: true });
  const king = N('皇帝', '皇');
  M.addChild(d, N('先帝', '皇'), king);
  for (const f of fams.slice(1)) {
    const [pa, ma, girl, boy, kid, maid] = [N(f + '父', f), N(f + '母', f, 'married'), N(f + '女', f), N(f + '子', f), N(f + '皇子', '皇'), N(f + '侍女')];
    const u = M.addUnion(d, [pa, ma]); M.addChild(d, pa, girl, 'blood', u.id); M.addChild(d, pa, boy, 'blood', u.id);
    const w = M.addUnion(d, [king, girl], 'concubine'); M.addChild(d, king, kid, 'blood', w.id);
    M.addRelation(d, maid, girl, { kind: 'duty' });
  }
  const v = M.buildView(d);
  for (const [id, p] of autoLayout(v)) Object.assign(v.nodes.get(id), p);
  assert.deepEqual(collisions(v), []);
  for (const f of fams) assert.equal(new Set(regions(v).filter((r) => r.f.id === f).map((r) => r.group)).size, 1, f);
});

test('建議色：格式正確、不重複，新家族優先用還沒用過的顏色', () => {
  const all = M.SWATCHES.map(([c]) => c);
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.every((c) => /^#[0-9a-f]{6}$/.test(c)));
  const doc = M.emptyDoc();
  for (const c of all) { assert.equal(M.freeColor(doc), c); doc.families.push({ id: c, name: c, color: c.toUpperCase() }); }
  assert.ok(all.includes(M.freeColor(doc)));
});
