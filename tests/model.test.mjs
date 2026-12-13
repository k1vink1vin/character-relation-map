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

test('自動排版：黑衣組織待在同一排', () => {
  const pos = autoLayout(M.buildView(sample('conan')));
  assert.equal(new Set(['gin', 'sherry', 'rye', 'bourbon'].map((i) => pos.get(i).y)).size, 1);
});

test('自動排版：大量人物仍在合理時間內完成', () => {
  const d = M.emptyDoc(), n = Array.from({ length: 240 }, (_, i) => M.addIdentity(d, { name: '人' + i }).id);
  for (let i = 0; i < 60; i++) { const u = M.addUnion(d, [n[i * 4], n[i * 4 + 1]]); M.addChild(d, n[i * 4], n[i * 4 + 2], 'blood', u.id); M.addRelation(d, n[i * 4 + 2], n[(i * 7 + 8) % 240]); }
  const t = Date.now();
  assert.equal(autoLayout(M.buildView(d)).size, 240);
  assert.ok(Date.now() - t < 4000, `${Date.now() - t}ms`);
});
