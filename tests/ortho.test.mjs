import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from '../js/model.js';
import { autoLayout } from '../js/layout.js';
import { SAMPLES } from '../js/samples.js';
import { orthoFaults, orthoView } from './ortho.mjs';

const dir = new URL('../Mine/', import.meta.url);
const docs = [...SAMPLES.map((s) => [s[0], s[2]()]), ...(fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => [f, M.normalize(JSON.parse(fs.readFileSync(new URL(encodeURIComponent(f), dir))))]) : [])];
for (const [name, doc] of docs) test(`直角線條 ${name}：沒有斜線與曲線，也不穿過人物`, () => {
  for (const merged of [false, true]) {
    const v = orthoView(doc, { merged });
    for (const [i, p] of autoLayout(v)) Object.assign(v.nodes.get(i), p);
    const r = orthoFaults(v);
    assert.ok(r.count > 0);
    assert.deepEqual([r.slanted, r.covered], [[], []]);
    // 拖曳途中走備用線，也不能出現斜線
    const n = v.nodes.values().next().value;
    n.x += 137; n.y += 61;
    assert.deepEqual(orthoFaults(v, true).slanted, []);
  }
});

test('線條風格：舊檔沒有這個欄位時維持原本的自由線條', () => {
  const raw = JSON.parse(JSON.stringify(SAMPLES[0][2]()));
  delete raw.lines;
  assert.equal(M.normalize(raw).lines, 'free');
  assert.equal(M.normalize({ ...raw, lines: 'ortho' }).lines, 'ortho');
  assert.equal(M.normalize({ ...raw, lines: 'x' }).lines, 'free');
});

test('皇位：依年份串成傳承，現任在前，一人可有多個王位', () => {
  const d = M.emptyDoc();
  const add = (name, thrones) => M.addIdentity(d, { name, thrones });
  add('兒子', [{ name: '英國', from: '2022', to: '', now: true }]);
  add('母親', [{ name: '英國', from: '1952', to: '2022', now: false }]);
  add('兩冠王', [{ name: '荷蘭', from: '1849', to: '1890', now: false }, { name: '盧森堡', from: '1849', to: '1890', now: false }]);
  const all = M.thrones(d);
  assert.equal(all[0].name, '英國');
  assert.deepEqual(all[0].list.map((e) => e.n.name), ['母親', '兒子']);
  assert.equal(all.length, 3);
  assert.equal(M.throneText(all[0].list[1].t), '英國 2022–今');
  assert.deepEqual(M.normalize(JSON.parse(JSON.stringify(d))).identities.map((n) => n.thrones), d.identities.map((n) => n.thrones));
});
