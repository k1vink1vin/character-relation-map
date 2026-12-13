import * as M from './model.js';
import { autoLayout } from './layout.js';
import { drawGraph, drawLegend, bounds, exportSVG, COLORS, s } from './render.js';
import { SAMPLES } from './samples.js';
import { listMine, readMine } from './mine.js';

const $ = (id) => document.getElementById(id);
const svg = $('svg'), panel = $('panel'), dlg = $('dlg');
const KEY = 'character-relation-map';

// 小型 DOM 工具；文字一律走 textContent
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'className') el[k] = v;
    else if (v != null && v !== false) el.setAttribute(k, v);
  }
  return fill(el, ...kids);
}
function fill(el, ...kids) { el.replaceChildren(...kids.flat(4).filter((x) => x != null && x !== false)); return el; }

// ---- 狀態 ----
let doc = M.emptyDoc(), sel = {}, merged = false, spoilers = true, sparse = false, tab = 'people';
let cam = { x: 0, y: 0, k: 1 }, linking = null, view;
let undo = [], redo = [], lastKey = '', lastTime = 0, saveFailed = false;

const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } } };
function save() {
  const ok = store.set(KEY, JSON.stringify(doc));
  if (!ok && !saveFailed) hint('瀏覽器無法自動儲存，請用「檔案」下載備份', 6000);
  saveFailed = !ok;
}

// 所有修改都走這裡：key 相同的連續輸入會併成一步復原
function edit(fn, { key = '', panelToo = true } = {}) {
  const before = JSON.stringify(doc), now = Date.now();
  fn();
  if (JSON.stringify(doc) === before) return;
  if (!key || key !== lastKey || now - lastTime > 1500) { undo.push(before); if (undo.length > 150) undo.shift(); }
  lastKey = key; lastTime = now; redo = [];
  save(); draw(); if (panelToo) drawPanel();
}
function step(from, to) {
  if (!from.length) return;
  to.push(JSON.stringify(doc)); doc = JSON.parse(from.pop()); lastKey = '';
  save(); fixSel(); draw(); drawPanel();
}
function load(next, { fresh = true } = {}) {
  if (fresh) { undo.push(JSON.stringify(doc)); redo = []; lastKey = ''; }
  doc = next; sel = {}; linking = null; save(); draw(); drawPanel(); fit();
}
const exists = (t, id) => ({ node: () => M.byId(doc, id), link: () => M.byId(doc, id), union: () => doc.unions.find((u) => u.id === id), relation: () => doc.relations.find((r) => r.id === id), family: () => doc.families.find((f) => f.id === id), throne: () => M.thrones(doc).find((t) => t.name === id) })[t]?.();
function fixSel() { if (sel.type && !exists(sel.type, sel.id)) sel = {}; }
function select(type, id) { sel = type ? { type, id } : {}; draw(); drawPanel(); panel.scrollTop = 0; }

// ---- 畫布 ----
function draw() {
  view = M.buildView(doc, { merged, spoilers });
  document.documentElement.dataset.theme = doc.theme;
  const c = COLORS[doc.theme];
  svg.style.background = c.bg;
  const g = drawGraph(view, doc.theme, sel.type === 'throne' ? { ...sel, holders: exists('throne', sel.id)?.list.map((e) => e.n.id) } : sel, sparse, !!drag?.moved);
  g.id = 'world';
  svg.replaceChildren(g);
  if (!doc.identities.length) svg.append(s('text', { x: '50%', y: '46%', 'text-anchor': 'middle', fill: c.text, 'font-size': 17 }, '雙擊空白處新增第一位人物'), s('text', { x: '50%', y: '46%', dy: 28, 'text-anchor': 'middle', fill: c.text, 'font-size': 14, opacity: 0.8 }, '或從「檔案」開啟範例'));
  svg.querySelector(`[data-sel="node:${CSS.escape(view.at.get(sel.id) || '')}"]`)?.classList.add('sel');
  moveCam();
  const lg = drawLegend(view, doc.theme);
  $('legend').style.background = c.bg;
  $('legend').setAttribute('viewBox', `-12 -16 ${lg.w + 24} 32`);
  $('legend').style.width = lg.w + 24 + 'px';
  $('legend').replaceChildren(lg.g);
  $('legend').toggleAttribute('hidden', !lg.w);
  if (document.activeElement !== $('title')) $('title').value = doc.title;
  document.title = doc.title + '｜人物關係圖工坊';
  $('b-undo').disabled = !undo.length; $('b-redo').disabled = !redo.length;
  $('b-split').classList.toggle('on', !merged); $('b-merge').classList.toggle('on', merged);
  $('b-split').setAttribute('aria-pressed', !merged); $('b-merge').setAttribute('aria-pressed', merged);
  for (const k of ['free', 'ortho']) { $('l-' + k).classList.toggle('on', doc.lines === k); $('l-' + k).setAttribute('aria-pressed', doc.lines === k); }
  $('c-spoil').checked = spoilers; $('c-sparse').checked = sparse;
}
const moveCam = () => $('world')?.setAttribute('transform', `translate(${cam.x} ${cam.y}) scale(${cam.k})`);
function fit() {
  const b = bounds(view), r = svg.getBoundingClientRect();
  if (!r.width) return;
  cam.k = Math.min(1.25, (r.width - 40) / (b.r - b.l), (r.height - 110) / (b.b - b.t));
  cam.x = r.width / 2 - ((b.l + b.r) / 2) * cam.k; cam.y = r.height / 2 - 28 - ((b.t + b.b) / 2) * cam.k;
  moveCam();
}
function zoomAt(f, px, py) {
  const k = Math.max(0.12, Math.min(3, cam.k * f));
  cam.x = px - ((px - cam.x) * k) / cam.k; cam.y = py - ((py - cam.y) * k) / cam.k; cam.k = k; moveCam();
}
const local = (e) => { const r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
const world = (e) => { const p = local(e); return { x: (p.x - cam.x) / cam.k, y: (p.y - cam.y) / cam.k }; };
const nodeAt = (p) => [...view.nodes.values()].reverse().find((n) => Math.abs(p.x - n.x) < n.w / 2 + 6 && Math.abs(p.y - n.y) < n.h / 2 + 6);
const snap = (v) => Math.round(v / 10) * 10;
function setPos(id, x, y) { const n = M.byId(doc, id); if (merged) { n.mx = x; n.my = y; } else { n.x = x; n.y = y; } }

const pointers = new Map();
let drag = null, lastTap = { t: 0, x: 0, y: 0 };
svg.addEventListener('pointerdown', (e) => {
  if (e.button > 1) return;
  svg.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, local(e));
  if (document.activeElement !== document.body) document.activeElement.blur();
  if (pointers.size === 2) { cancelDrag(); drag = { mode: 'pinch' }; return; }
  if (pointers.size > 2) return;
  const p = world(e), handle = e.target.closest('[data-handle]'), bend = e.target.closest('[data-bend]'), hit = e.target.closest('[data-sel]');
  const [type, ...rest] = (hit?.dataset.sel || '').split(':'), id = rest.join(':');
  drag = { mode: 'pan', start: local(e), cam: { ...cam }, p, type, id, moved: false };
  if (linking) drag.mode = 'pick';
  else if (handle) Object.assign(drag, { mode: 'connect', from: handle.dataset.handle });
  else if (type === 'node' && e.button === 0) { const n = view.nodes.get(id); Object.assign(drag, { mode: 'node', ox: n.x - p.x, oy: n.y - p.y, before: JSON.stringify(doc) }); }
  else if (bend && !merged) { const [x, y] = bend.dataset.mid.split(',').map(Number); Object.assign(drag, { mode: 'bend', mid: { x, y }, before: JSON.stringify(doc) }); }
});
svg.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId), now = local(e);
  if (drag?.mode === 'pinch') {
    const other = [...pointers].find(([k]) => k !== e.pointerId)?.[1];
    pointers.set(e.pointerId, now);
    if (other) {
      cam.x += (now.x - prev.x) / 2; cam.y += (now.y - prev.y) / 2;
      zoomAt(Math.hypot(now.x - other.x, now.y - other.y) / (Math.hypot(prev.x - other.x, prev.y - other.y) || 1), (now.x + other.x) / 2, (now.y + other.y) / 2);
    }
    return;
  }
  pointers.set(e.pointerId, now);
  if (!drag) return;
  if (!drag.moved && Math.hypot(now.x - drag.start.x, now.y - drag.start.y) < 5) return;
  drag.moved = true;
  const p = world(e);
  if (drag.mode === 'pan' || drag.mode === 'pick') { svg.classList.add('pan'); cam.x = drag.cam.x + now.x - drag.start.x; cam.y = drag.cam.y + now.y - drag.start.y; moveCam(); }
  else if (drag.mode === 'node') { setPos(drag.id, snap(p.x + drag.ox), snap(p.y + drag.oy)); draw(); }
  else if (drag.mode === 'bend') {
    const b = { x: Math.round(p.x - drag.mid.x), y: Math.round(p.y - drag.mid.y) };
    if (drag.type === 'link') M.byId(doc, drag.id).linkBend = b; else exists('relation', drag.id).bend = b;
    draw();
  } else if (drag.mode === 'connect') {
    const n = view.nodes.get(drag.from), t = nodeAt(p);
    $('rubber')?.remove();
    $('world').append(s('g', { id: 'rubber', 'pointer-events': 'none' },
      s('path', { d: `M${n.x} ${n.y + n.h / 2}L${p.x} ${p.y}`, stroke: COLORS[doc.theme].gold, 'stroke-width': 3, 'stroke-dasharray': '6 5', fill: 'none' }),
      t && t !== n ? s('rect', { x: t.x - t.w / 2 - 6, y: t.y - t.h / 2 - 6, width: t.w + 12, height: t.h + 12, rx: 8, fill: 'none', stroke: COLORS[doc.theme].gold, 'stroke-width': 3 }) : null));
  }
});
function cancelDrag() {
  const d = drag;
  drag = null; $('rubber')?.remove(); svg.classList.remove('pan');
  if (d?.before && d.moved) { doc = JSON.parse(d.before); draw(); }
}
function up(e) {
  if (!pointers.delete(e.pointerId)) return;
  if (e.type === 'pointercancel') return cancelDrag();
  const d = drag;
  if (!d) return;
  if (d.mode === 'pinch') { if (!pointers.size) drag = null; return; }
  drag = null; svg.classList.remove('pan');
  if (d.moved) {
    if (d.before) { undo.push(d.before); redo = []; lastKey = ''; save(); draw(); }
    if (d.mode === 'connect') { $('rubber')?.remove(); const t = nodeAt(world(e)); if (t && t.id !== d.from) connectDialog(d.from, t.id); }
    return;
  }
  if (linking) {
    const from = linking, t = nodeAt(world(e));
    stopLink();
    if (t && t.id !== view.at.get(from)) connectDialog(from, t.id);
    return;
  }
  const now = Date.now(), dbl = now - lastTap.t < 350 && Math.hypot(d.start.x - lastTap.x, d.start.y - lastTap.y) < 20;
  lastTap = { t: dbl ? 0 : now, x: d.start.x, y: d.start.y };
  if (dbl && (!d.type || d.type === 'family')) return newPerson(snap(d.p.x), snap(d.p.y), d.type === 'family' ? d.id : null);
  if (dbl && d.type === 'node') return panel.querySelector('[data-f=name]')?.select();
  d.type ? select(d.type, d.id) : select();
}
svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
svg.addEventListener('wheel', (e) => {
  e.preventDefault();
  const p = local(e), u = e.deltaMode === 1 ? 16 : 1;
  if (e.ctrlKey || e.metaKey || (!e.deltaX && Math.abs(e.deltaY * u) >= 50)) zoomAt(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * u)) * (e.ctrlKey ? 0.01 : 0.003)), p.x, p.y);
  else { cam.x -= e.deltaX * u; cam.y -= e.deltaY * u; moveCam(); }
}, { passive: false });

let hintTimer;
function hint(t, ms = 0) { clearTimeout(hintTimer); $('hint').textContent = t; $('hint').hidden = !t; if (ms) hintTimer = setTimeout(() => hint(''), ms); }
function startLink(id) { linking = id; svg.classList.add('link'); hint(`點選要和「${M.byId(doc, id).name}」連線的人物（Esc 取消）`); }
function stopLink() { linking = null; svg.classList.remove('link'); hint(''); }

// ---- 新增 ----
function freeSpot(x, y) {
  const v = M.buildView(doc, { merged, spoilers });
  for (let k = 0; k < 60; k++) {
    const dx = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 140;
    if (![...v.nodes.values()].some((n) => Math.abs(n.x - x - dx) < n.w / 2 + 62 && Math.abs(n.y - y) < n.h / 2 + 45)) return { x: snap(x + dx), y: snap(y) };
  }
  return { x, y };
}
function create(x, y, props = {}) {
  const p = freeSpot(x, y), n = M.addIdentity(doc, { ...p, ...props });
  if (merged) { n.mx = p.x; n.my = p.y; }
  return n;
}
function newPerson(x, y, fam) {
  let n;
  edit(() => { n = create(x, y, fam ? { families: [{ id: fam, kind: 'birth' }] } : {}); sel = { type: 'node', id: n.id }; });
  focusName();
}
const focusName = () => { if (matchMedia('(pointer:fine)').matches) panel.querySelector('[data-f=name]')?.select(); };
const centerWorld = () => { const r = svg.getBoundingClientRect(); return { x: (r.width / 2 - cam.x) / cam.k, y: (r.height / 2 - cam.y) / cam.k }; };
const main = (n) => n.families.slice(0, 1).map((f) => ({ ...f }));

function quickAdd(id, what) {
  const n = M.byId(doc, id), at = view.nodes.get(view.at.get(id));
  edit(() => {
    let m;
    if (what === 'spouse') { m = create(at.x + 190, at.y, { name: '伴侶' }); M.addUnion(doc, [id, m.id]); }
    if (what === 'child') {
      const us = doc.unions.filter((u) => u.partners.includes(id));
      const ps = us.length === 1 ? us[0].partners.map((p) => view.nodes.get(view.at.get(p)).x) : [at.x];
      m = create(ps.reduce((a, b) => a + b, 0) / ps.length, at.y + 195, { name: '子女', families: main(n) });
      M.addChild(doc, id, m.id, 'blood', us.length === 1 ? us[0].id : null);
    }
    if (what === 'parent') { m = create(at.x, at.y - 195, { name: '父母', families: main(n) }); M.addChild(doc, m.id, id); }
    if (what === 'staff') { m = create(at.x, at.y + 195, { name: '下屬', families: main(n).map((f) => ({ ...f, kind: 'member' })) }); M.addRelation(doc, m.id, id, { kind: 'boss', arrow: 'to' }); }
    if (what === 'identity') {
      m = create(at.x + 40, at.y + 195, { name: n.name, personId: n.personId, primary: false, kind: 'alias' });
      merged = false;
    }
    sel = { type: 'node', id: m.id };
  });
  reveal(sel.id); focusName();
}

// ---- 連線對話框 ----
function connectDialog(a, b) {
  const A = M.byId(doc, a), B = M.byId(doc, b);
  if (!A || !B) return;
  let mode = 'union';
  const st = { uKind: 'marriage', cKind: 'blood', union: '', idKind: 'alias', label: '', rKind: 'bond', arrow: 'none', secret: false };
  const who = (n) => `「${n.name}${n.role ? `・${n.role}` : ''}」`;
  const set = (k, again) => (e) => { st[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (again) render(); };
  const render = () => {
    const parent = mode === 'child2' ? B : A, child = mode === 'child2' ? A : B;
    const us = doc.unions.filter((u) => u.partners.includes(parent.id) && !u.partners.includes(child.id));
    if (!us.some((u) => u.id === st.union)) st.union = us[0]?.id || '';
    const opt = (m, t, sub) => h('button', { className: 'choice' + (mode === m ? ' on' : ''), 'aria-pressed': mode === m, onclick: () => { mode = m; st.secret = m === 'same'; render(); } }, h('b', {}, t), h('div', { className: 'dim' }, sub));
    const secret = h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: st.secret, onchange: set('secret') }), '這是劇透（關閉「顯示劇透」時隱藏）');
    fill(dlg, 
      h('h2', {}, `${who(A)} 與 ${who(B)} 的關係`),
      opt('union', '伴侶', '結婚、聯姻、婚約、戀人'),
      opt('child', `${who(A)} 是 ${who(B)} 的父母`, '親生、過繼、收養'),
      opt('child2', `${who(B)} 是 ${who(A)} 的父母`, '親生、過繼、收養'),
      opt('boss', `${who(A)} 是 ${who(B)} 的上司`, '組織、公司、警隊的階層，會畫成組織圖'),
      opt('boss2', `${who(B)} 是 ${who(A)} 的上司`, '組織、公司、警隊的階層，會畫成組織圖'),
      opt('same', '其實是同一個人', '化名、變裝、臥底、過繼或婚後的新身分'),
      opt('rel', '其他關係', '朋友、敵人、師徒、兄弟…自己寫標籤'),
      mode === 'union' && field('種類', choose(M.UNION_KINDS, st.uKind, set('uKind'))),
      mode.startsWith('child') && [
        field('親子種類', choose(M.CHILD_KINDS, st.cKind, set('cKind'))),
        us.length > 0 && field('算在哪一段關係下', choose({ ...Object.fromEntries(us.map((u) => [u.id, unionName(u)])), '': `只連 ${parent.name} 一人` }, st.union, set('union'))), secret],
      mode === 'same' && [field(`${who(B)} 是什麼身分`, choose(M.IDENTITY_KINDS, st.idKind, set('idKind'))), field('線上的說明（可留空）', h('input', { value: st.label, oninput: set('label'), placeholder: '例如：藥物變小、過繼給叔父' })), secret],
      mode.startsWith('boss') && [field('說明（可留空）', h('input', { value: st.label, oninput: set('label'), placeholder: '例如：代理、前上司' })), secret],
      mode === 'rel' && [
        field('標籤', h('input', { value: st.label, oninput: set('label'), placeholder: '例如：師徒、宿敵、兄弟' })),
        h('div', { className: 'row' }, choose(Object.fromEntries(Object.entries(M.REL_KINDS).filter(([k]) => k !== 'boss')), st.rKind, set('rKind')), choose({ none: '無箭頭', to: `指向 ${B.name}`, both: '雙向' }, st.arrow, set('arrow'))), secret],
      h('div', { className: 'end' }, h('button', { onclick: () => dlg.close() }, '取消'), h('button', { className: 'strong', onclick: apply }, '建立')));
  };
  const apply = () => {
    edit(() => {
      if (mode === 'union') { const u = M.addUnion(doc, [a, b], st.uKind); u.kind = st.uKind; sel = { type: 'union', id: u.id }; }
      if (mode.startsWith('child')) {
        const [p, c] = mode === 'child' ? [a, b] : [b, a], u = M.addChild(doc, p, c, st.cKind, st.union || null);
        if (u) { u.children.find((x) => x.id === c).secret = st.secret; sel = { type: 'union', id: u.id }; }
      }
      if (mode === 'same') {
        M.linkSamePerson(doc, a, b);
        if (!B.primary) Object.assign(B, { kind: st.idKind, linkLabel: st.label, secret: st.secret });
        sel = { type: 'node', id: b };
      }
      if (mode.startsWith('boss')) {
        const [from, to] = mode === 'boss' ? [b, a] : [a, b], r = doc.relations.find((x) => x.kind === 'boss' && x.from === from && x.to === to) || M.addRelation(doc, from, to);
        Object.assign(r, { kind: 'boss', arrow: 'to', label: st.label, secret: st.secret }); sel = { type: 'relation', id: r.id };
      }
      if (mode === 'rel') { const r = M.addRelation(doc, a, b, { label: st.label, kind: st.rKind, arrow: st.arrow, secret: st.secret }); sel = { type: 'relation', id: r.id }; }
    });
    dlg.close();
  };
  render(); dlg.showModal();
}

// ---- 面板 ----
const field = (t, el) => h('label', { className: 'field' }, h('span', {}, t), el);
const choose = (map, value, onchange) => {
  const el = h('select', { onchange }, Object.entries(map).map(([k, t]) => h('option', { value: k }, t)));
  el.value = value; return el;
};
const text = (obj, k, t, o = {}) => field(t, h(o.area ? 'textarea' : 'input', { value: obj[k], 'data-f': k, maxlength: o.area ? 5000 : 200, placeholder: o.ph, oninput: (e) => edit(() => { obj[k] = e.target.value; }, { key: k + obj.id, panelToo: false }) }));
const check = (obj, k, t) => h('p', {}, h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: obj[k], onchange: (e) => edit(() => { obj[k] = e.target.checked; }) }), t));
const nameOf = (id) => { const n = M.byId(doc, id); return n ? n.name + (M.samePerson(doc, id).length > 1 && n.role ? `（${n.role}）` : '') : '？'; };
const unionName = (u) => (u.partners.length > 1 ? u.partners.map(nameOf).join(' × ') : `${nameOf(u.partners[0])}（單親）`);
const dot = (c) => h('span', { className: 'dot', style: `background:${c || 'var(--line)'}` });
const famColor = (n) => doc.families.find((f) => f.id === n.families[0]?.id)?.color;
const item = (color, t, sub, go) => h('button', { className: 'item', onclick: go }, dot(color), h('b', {}, t), sub && h('span', { className: 'dim' }, sub));
const del = (t, fn) => h('p', {}, h('button', { className: 'danger', onclick: () => edit(() => { fn(); sel = {}; }) }, t));
const back = () => h('p', {}, h('button', { onclick: () => select() }, '← 總覽'));
const go = (type, id) => () => { select(type, id); reveal(id); };
function reveal(id) {
  const n = view.nodes.get(view.at.get(id)), r = svg.getBoundingClientRect();
  if (!n) return;
  const x = n.x * cam.k + cam.x, y = n.y * cam.k + cam.y;
  if (x < 60 || y < 60 || x > r.width - 60 || y > r.height - 60) { cam.x += r.width / 2 - x; cam.y += r.height / 2 - y; moveCam(); }
}

function drawPanel() {
  fixSel();
  const o = sel.type && exists(sel.type, sel.id);
  fill(panel, o ? { node: nodePanel, link: nodePanel, union: unionPanel, relation: relPanel, family: famPanel, throne: thronePanel }[sel.type](o) : overview());
}
function overview() {
  const tabs = h('div', { className: 'tabs' }, [['people', '人物'], ['rel', '關係'], ['fam', '家族'], ['seat', '皇位']].map(([k, t]) => h('button', { className: tab === k ? 'on' : '', 'aria-pressed': tab === k, onclick: () => { tab = k; drawPanel(); } }, t)));
  if (tab === 'people') return [tabs, h('p', { className: 'dim' }, `${M.persons(doc).size} 人、${doc.identities.length} 個身分。雙擊畫布可新增人物；從卡片下方的 ＋ 拖到另一張卡可建立關係。`),
    [...M.persons(doc).values()].flatMap((l) => [...l].sort((a, b) => b.primary - a.primary).map((n) => item(famColor(n), (n.primary ? '' : '└ ') + n.name, n.role, go('node', n.id))))];
  if (tab === 'rel') return [tabs, !doc.unions.length && !doc.relations.length && h('p', { className: 'dim' }, '還沒有任何關係。'),
    doc.unions.map((u) => item(M.birthFamily(doc, u.partners[0])?.color, unionName(u), u.children.length ? `${u.children.length} 名子女` : M.UNION_KINDS[u.kind], go('union', u.id))),
    doc.relations.map((r) => item(null, `${nameOf(r.from)} – ${nameOf(r.to)}`, r.label || (r.kind === 'boss' ? '上司' : ''), go('relation', r.id)))];
  if (tab === 'seat') {
    const all = M.thrones(doc);
    return [tabs, h('p', { className: 'dim' }, all.length ? '點王位可看傳承順序，圖上會依序標號、其他人變淡。' : '還沒有王位。點選人物，在「皇位／爵位」按「＋」就能加入；同名的會自動串成歷任。'),
      all.map((q) => { const now = q.list.filter((e) => e.t.now); return item(now[0] && famColor(now[0].n), q.name, now.length ? '♛ ' + now.map((e) => e.n.name).join('、') : `無現任・收錄 ${q.list.length} 段在位`, () => select('throne', q.name)); })];
  }
  const al = M.alliances(doc);
  return [tabs, doc.families.map((f) => item(f.color, f.name, `${doc.identities.filter((n) => n.families.some((m) => m.id === f.id)).length} 人`, go('family', f.id))),
    h('p', {}, h('button', { onclick: addFamily }, '＋ 新增家族／陣營')),
    h('h3', {}, '聯姻一覽'), !al.length && h('p', { className: 'dim' }, '兩位伴侶的本家不同時，會自動列在這裡。'),
    al.map((a) => [h('p', {}, dot(a.families[0].color), ' ', a.families[0].name, '　×　', dot(a.families[1].color), ' ', a.families[1].name), a.unions.map((u) => item(null, unionName(u), M.UNION_KINDS[u.kind], go('union', u.id)))])];
}
function thronePanel(q) {
  return [back(), h('h2', {}, q.name), h('p', { className: 'dim' }, '依起始年份排列，編號是這張圖裡的先後順序。點人名可跳到他的卡片。'),
    q.list.map((e, i) => item(famColor(e.n), `${i + 1}. ${e.n.name}`, (e.t.now ? '♛ ' : '') + M.throneText({ ...e.t, name: '' }).trim(), go('node', e.n.id)))];
}
function seatRows(n) {
  const names = [...new Set(doc.identities.flatMap((m) => m.thrones.map((t) => t.name)).filter(Boolean))];
  const box = (t, i, k, ph) => h('input', { value: t[k], placeholder: ph, 'aria-label': ph, list: k === 'name' ? 'seat-names' : null, maxlength: k === 'name' ? 60 : 30, oninput: (e) => edit(() => { t[k] = e.target.value; }, { key: 'seat' + k + i + n.id, panelToo: false }) });
  return [h('h3', {}, '皇位／爵位'), h('datalist', { id: 'seat-names' }, names.map((t) => h('option', { value: t }))),
    n.thrones.map((t, i) => [h('div', { className: 'row seat' }, box(t, i, 'name', '王位，例如：英國'), box(t, i, 'from', '起'), box(t, i, 'to', '迄'), h('button', { 'aria-label': '移除這個王位', onclick: () => edit(() => { n.thrones.splice(i, 1); }) }, '×')), check(t, 'now', '現任（戴皇冠）')]),
    h('p', {}, h('button', { onclick: () => edit(() => { n.thrones.push({ name: '', from: '', to: '', now: false }); }) }, '＋ 加入王位'))];
}
function addFamily() {
  edit(() => { const f = { id: M.uid('f'), name: '新家族', color: M.freeColor(doc), box: true, wide: false }; doc.families.push(f); sel = { type: 'family', id: f.id }; });
  focusName();
}
function nodePanel(n) {
  const all = M.samePerson(doc, n.id), multi = all.length > 1, free = doc.families.filter((f) => !n.families.some((m) => m.id === f.id));
  const us = doc.unions.filter((u) => u.partners.includes(n.id) || u.children.some((c) => c.id === n.id));
  const rs = doc.relations.filter((r) => r.from === n.id || r.to === n.id);
  const q = (t, w) => h('button', { onclick: () => quickAdd(n.id, w) }, t);
  return [back(), text(n, 'name', '名字'), text(n, 'role', '身分／稱號', { ph: '例如：領主養女' }), text(n, 'reading', '讀音或原文'),
    h('div', { className: 'wrap' }, q('＋ 伴侶', 'spouse'), q('＋ 子女', 'child'), q('＋ 父母', 'parent'), q('＋ 下屬', 'staff'), h('button', { onclick: () => startLink(n.id) }, '連線到…')),

    h('h3', {}, '多重身分'),
    multi ? all.map((m) => item(famColor(m), m.name, (m.primary ? '主要・' : '') + (m.role || M.IDENTITY_KINDS[m.kind]), go('node', m.id)))
      : h('p', { className: 'dim' }, '同一個人有化名、臥底或過繼後的新名字時，各做一張卡，再用金線相連。'),
    multi && !n.primary && [field('這張卡是', choose(M.IDENTITY_KINDS, n.kind, (e) => edit(() => { n.kind = e.target.value; }))), text(n, 'linkLabel', '金線上的說明', { ph: M.IDENTITY_KINDS[n.kind] }), check(n, 'secret', '這層關聯是劇透'),
      h('div', { className: 'wrap' }, h('button', { onclick: () => edit(() => M.makePrimary(doc, n.id)) }, '設為主要身分'), h('button', { onclick: () => edit(() => M.unlinkIdentity(doc, n.id)) }, '其實是不同人'))],
    h('p', {}, q('＋ 新增另一個身分', 'identity')),

    h('h3', {}, '家族／陣營'),
    n.families.map((m, i) => { const f = doc.families.find((x) => x.id === m.id); return h('div', { className: 'row' }, dot(f.color), h('span', { className: 'grow' }, f.name), choose(M.MEMBER_KINDS, m.kind, (e) => edit(() => { m.kind = e.target.value; })),
      i > 0 && h('button', { title: '設為主要家族', 'aria-label': '設為主要家族', onclick: () => edit(() => { n.families.splice(i, 1); n.families.unshift(m); }) }, '↑'), h('button', { 'aria-label': '移除 ' + f.name, onclick: () => edit(() => { n.families.splice(i, 1); }) }, '×')); }),
    free.length > 0 && choose({ '': '加入家族…', ...Object.fromEntries(free.map((f) => [f.id, f.name])) }, '', (e) => edit(() => { n.families.push({ id: e.target.value, kind: n.families.length ? 'married' : 'birth' }); })),
    !doc.families.length && h('button', { onclick: addFamily }, '＋ 新增家族'),

    seatRows(n),

    (us.length > 0 || rs.length > 0) && h('h3', {}, '關係'),
    us.map((u) => item(null, unionName(u), u.partners.includes(n.id) ? M.UNION_KINDS[u.kind] : '父母・' + M.CHILD_KINDS[u.children.find((c) => c.id === n.id).kind], go('union', u.id))),
    rs.map((r) => item(null, r.kind === 'boss' ? (r.from === n.id ? '上司' : '下屬') + (r.label ? `（${r.label}）` : '') : r.label || M.REL_KINDS[r.kind], nameOf(r.from === n.id ? r.to : r.from), go('relation', r.id))),

    h('h3', {}, '其他'), check(n, 'dead', '已故'), text(n, 'note', '備註（不會顯示在圖上）', { area: true }),
    del(multi ? '刪除這個身分' : '刪除人物', () => M.removeIdentity(doc, n.id))];
}
function unionPanel(u) {
  const two = u.partners.length > 1, used = new Set([...u.partners, ...u.children.map((c) => c.id)]);
  const others = Object.fromEntries(doc.identities.filter((n) => !used.has(n.id)).map((n) => [n.id, nameOf(n.id)]));
  const fams = u.partners.map((p) => M.birthFamily(doc, p));
  return [back(), h('h2', {}, unionName(u)),
    two && fams[0] && fams[1] && fams[0] !== fams[1] && h('p', {}, '聯姻：', dot(fams[0].color), ' ', fams[0].name, ' × ', dot(fams[1].color), ' ', fams[1].name),
    u.partners.map((p) => item(famColor(M.byId(doc, p)), nameOf(p), '', go('node', p))),
    two ? [field('種類', choose(M.UNION_KINDS, u.kind, (e) => edit(() => { u.kind = e.target.value; }))), text(u, 'label', '線上的說明')]
      : choose({ '': '補上另一位家長…', ...others }, '', (e) => edit(() => u.partners.push(e.target.value))),
    h('h3', {}, '子女'),
    u.children.map((c, i) => [h('div', { className: 'row' }, h('button', { className: 'grow', onclick: go('node', c.id) }, nameOf(c.id)), choose(M.CHILD_KINDS, c.kind, (e) => edit(() => { c.kind = e.target.value; })),
      h('button', { 'aria-label': '移除 ' + nameOf(c.id), onclick: () => edit(() => { u.children.splice(i, 1); M.tidy(doc); }) }, '×')), check(c, 'secret', '劇透')]),
    choose({ '': '加入既有人物為子女…', ...others }, '', (e) => edit(() => u.children.push({ id: e.target.value, kind: 'blood', secret: false }))),
    h('p', { className: 'dim' }, '過繼的孩子可以同時留在生父母與養父母兩邊，種類分別選「親生」和「過繼／收養」。'),
    check(u, 'secret', '整段關係是劇透'), del('刪除這段關係', () => { doc.unions = doc.unions.filter((x) => x !== u); })];
}
function relPanel(r) {
  return [back(), h('h2', {}, '關係線'), item(famColor(M.byId(doc, r.from)), nameOf(r.from), r.kind === 'boss' ? '下屬' : '起點', go('node', r.from)), item(famColor(M.byId(doc, r.to)), nameOf(r.to), r.kind === 'boss' ? '上司' : '終點', go('node', r.to)),
    text(r, 'label', '標籤'), field('種類（影響顏色）', choose(M.REL_KINDS, r.kind, (e) => edit(() => { r.kind = e.target.value; }))),
    r.kind !== 'boss' && field('箭頭', choose({ none: '無', to: '指向終點', both: '雙向' }, r.arrow, (e) => edit(() => { r.arrow = e.target.value; }))),
    h('div', { className: 'wrap' }, h('button', { onclick: () => edit(() => { [r.from, r.to] = [r.to, r.from]; }) }, '對調方向'), doc.lines === 'free' && r.bend && h('button', { onclick: () => edit(() => { r.bend = null; }) }, '重設線條弧度')),
    h('p', { className: 'dim' }, doc.lines === 'free' ? '在畫布上拖曳標籤可以調整線的弧度。' : '直角線條會自動繞開人物；想改走法，移動人物的位置即可。'), check(r, 'secret', '這是劇透'), del('刪除這條線', () => { doc.relations = doc.relations.filter((x) => x !== r); })];
}
function swatches(f) {
  return [h('div', { className: 'swatches', role: 'group', 'aria-label': '建議顏色' }, M.SWATCHES.map(([c, name]) => {
    const by = doc.families.filter((x) => x !== f && x.color.toLowerCase() === c).map((x) => x.name), on = f.color.toLowerCase() === c;
    const tip = name + (on ? '（目前使用）' : by.length ? '（已用於：' + by.join('、') + '）' : '');
    return h('button', { className: 'sw' + (by.length ? ' used' : ''), style: 'background:' + c, title: tip, 'aria-label': tip, 'aria-pressed': String(on), onclick: () => edit(() => { f.color = c; }) });
  })), h('p', { className: 'dim' }, '點一下就套用；有白點的顏色已被其他家族用掉。')];
}
function famPanel(f) {
  const ms = doc.identities.filter((n) => n.families.some((m) => m.id === f.id));
  return [back(), text(f, 'name', '家族／陣營名稱'),
    field('代表色', h('input', { type: 'color', value: f.color, oninput: (e) => edit(() => { f.color = e.target.value; }, { key: 'color' + f.id, panelToo: false }) })),
    swatches(f),
    check(f, 'box', '在圖上畫出底色範圍'), f.box && check(f, 'wide', '連次要成員也圈進來（範圍會重疊）'),
    h('h3', {}, '成員'), ms.map((n) => item(f.color, n.name, M.MEMBER_KINDS[n.families.find((m) => m.id === f.id).kind], go('node', n.id))),
    choose({ '': '加入成員…', ...Object.fromEntries(doc.identities.filter((n) => !ms.includes(n)).map((n) => [n.id, nameOf(n.id)])) }, '', (e) => edit(() => M.byId(doc, e.target.value).families.push({ id: f.id, kind: 'birth' }))),
    del('刪除家族（人物會保留）', () => M.removeFamily(doc, f.id))];
}

// ---- 檔案 ----
function download(blob, ext) {
  const a = h('a', { href: URL.createObjectURL(blob), download: (doc.title.replace(/[\\/:*?"<>|]/g, '_') || '關係圖') + ext });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const svgText = () => { const o = exportSVG(view, doc, sparse); return { ...o, xml: new XMLSerializer().serializeToString(o.svg) }; };
async function savePNG() {
  const { xml, W, H } = svgText(), img = new Image(), url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
  try {
    img.src = url; await img.decode();
    const k = Math.min(2, 8000 / W, 8000 / H, Math.sqrt(16e6 / (W * H))), cv = h('canvas');
    cv.width = W * k; cv.height = H * k; cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    if (!blob) throw new Error('圖片太大');
    download(blob, '.png');
  } finally { URL.revokeObjectURL(url); }
}
const pipe = async (data, t) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(t)).arrayBuffer());
async function shareURL() {
  const z = await pipe(JSON.stringify(doc), new CompressionStream('deflate-raw'));
  let b = ''; for (const c of z) b += String.fromCharCode(c);
  return location.href.split('#')[0] + '#d=' + btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function readShare() {
  if (!location.hash.startsWith('#d=')) return null;
  const b = atob(location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/'));
  return M.normalize(JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(b, (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw')))));
}
function fileDialog() {
  const status = h('p', { className: 'status', role: 'status' });
  const act = (t, fn, stay) => h('button', { onclick: async () => { try { await fn(); if (!stay) dlg.close(); } catch (e) { status.textContent = '沒有成功：' + e.message; } } }, t);
  const link = h('input', { readonly: true, hidden: true, 'aria-label': '分享連結' });
  // GitHub 上 Mine 資料夾的圖；每次打開對話框都重新讀清單
  const mine = h('div', {}, h('p', { className: 'dim' }, '讀取中…'));
  listMine().then((list) => fill(mine, list.length
    ? list.map((f) => h('button', { className: 'choice', onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true; fill(failed);
      try { const next = M.normalize(await readMine(f.file)); if (b.isConnected && dlg.open) { load(next); dlg.close(); } } catch (err) { fill(failed, '無法開啟：' + err.message); }
      b.disabled = false;
    } }, f.name))
    : h('p', { className: 'dim' }, '資料夾裡還沒有 JSON 檔。')), (err) => fill(mine, h('p', { className: 'dim' }, '讀不到清單：' + err.message)));
  const failed = h('p', { className: 'status', role: 'alert' });
  fill(dlg, h('h2', {}, '檔案'),
    h('div', { className: 'wrap' }, act('新的空白圖', () => load(M.emptyDoc())), act('開啟 JSON…', () => $('file').click()), act('下載 JSON', () => download(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }), '.json'))),
    h('p', { className: 'dim' }, '開啟其他圖會取代目前的內容，可用「復原」找回。'),
    h('h3', {}, '我的圖（GitHub 的 Mine 資料夾）'), mine, failed,
    h('h3', {}, '輸出圖片'), h('div', { className: 'wrap' }, act('PNG', savePNG), act('SVG', () => download(new Blob([svgText().xml], { type: 'image/svg+xml' }), '.svg'))),
    h('p', { className: 'dim' }, '會照目前的檢視輸出，包括是否合併身分、是否顯示劇透。'),
    h('h3', {}, '分享'), h('div', { className: 'wrap' }, act('產生分享連結', async () => { link.value = await shareURL(); link.hidden = false; link.select(); try { await navigator.clipboard.writeText(link.value); status.textContent = '已複製連結。'; } catch { status.textContent = '請手動複製上方連結。'; } }, true)), link,
    h('p', { className: 'dim' }, '整張圖（含劇透與備註）都壓縮在網址裡，不會上傳到伺服器。'),
    h('h3', {}, '配色'), choose(M.THEMES, doc.theme, (e) => edit(() => { doc.theme = e.target.value; })),
    h('h3', {}, '範例'), SAMPLES.map(([, t, make]) => h('button', { className: 'choice', onclick: () => { load(make()); dlg.close(); } }, t)),
    status, h('div', { className: 'end' }, h('button', { onclick: () => dlg.close() }, '關閉')));
  dlg.showModal();
}
function helpDialog() {
  const d = (t, x) => [h('dt', {}, t), h('dd', {}, x)];
  fill(dlg, h('h2', {}, '使用說明'), h('dl', {},
    d('新增人物', '雙擊畫布空白處，或按「＋ 人物」。'),
    d('建立關係', '從卡片下方的 ＋ 拖到另一張卡，再選關係。手機上先點卡片，再按「連線到…」。'),
    d('兩個家族聯姻', '先替兩人各設出身家族，再連成伴侶。婚姻線會變成兩家的顏色各半，「家族」分頁會自動整理出聯姻一覽。嫁得太遠、線很亂時，替對方新增一個「婚後身分」放到夫家那邊。'),
    d('過繼（名字沒變）', '同一張卡連到兩組父母：生父母選「親生」（實線），養父母選「過繼／收養」（虛線）。'),
    d('過繼後換了身分，或有化名、臥底、變身', '每個身分各做一張卡，以金色雙線相連。按「合併成一人」可收成一張卡，看出此人同時連到哪些家庭。'),
    d('皇位在誰那邊', '點人物，在「皇位／爵位」加入王位名稱與年份，現任者打勾。現任會戴金色皇冠、加金框；「皇位」分頁列出每個王位的現任，點進去可看歷任順序。'),
    d('線條風格', '上方可切換「自由線條」與「直角線條」。直角線條只有水平與垂直線，並自動繞開人物；兩種可以隨時換回來。'),
    d('劇透', '秘密身分可標成劇透。關掉「顯示劇透」後關聯會隱藏，看起來就是不同的人；卡片本身仍會留著。'),
    d('操作', '拖曳空白處平移，滾輪或雙指縮放，拖曳線上的標籤可改弧度，Delete 刪除，Ctrl/⌘+Z 復原。'),
    d('儲存', '自動存在這個瀏覽器裡。要換裝置或備份，請用「檔案」下載 JSON。')),
    h('div', { className: 'end' }, h('button', { className: 'strong', onclick: () => dlg.close() }, '知道了')));
  dlg.showModal();
}

// ---- 事件 ----
$('title').addEventListener('input', (e) => edit(() => { doc.title = e.target.value; }, { key: 'title', panelToo: false }));
$('b-undo').onclick = () => step(undo, redo);
$('b-redo').onclick = () => step(redo, undo);
$('b-add').onclick = () => { const p = centerWorld(); newPerson(p.x, p.y); };
$('b-layout').onclick = () => {
  edit(() => {
    for (const [id, p] of autoLayout(view)) setPos(id, p.x, p.y);
    if (!merged) { doc.relations.forEach((r) => { r.bend = null; }); doc.identities.forEach((n) => { n.linkBend = null; }); }
  });
  fit();
};
const setMerged = (v) => { merged = v; draw(); drawPanel(); };
$('b-split').onclick = () => setMerged(false);
$('b-merge').onclick = () => setMerged(true);
$('l-free').onclick = () => edit(() => { doc.lines = 'free'; });
$('l-ortho').onclick = () => edit(() => { doc.lines = 'ortho'; });
$('c-spoil').onchange = (e) => { spoilers = e.target.checked; draw(); };
$('c-sparse').onchange = (e) => { sparse = e.target.checked; draw(); };
$('b-file').onclick = fileDialog;
$('b-help').onclick = helpDialog;
const zoomBtn = (f) => () => { const r = svg.getBoundingClientRect(); zoomAt(f, r.width / 2, r.height / 2); };
$('z-in').onclick = zoomBtn(1.25); $('z-out').onclick = zoomBtn(0.8); $('z-fit').onclick = fit;
$('file').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { load(M.normalize(JSON.parse(await f.text()))); } catch (err) { hint('無法開啟檔案：' + (err instanceof SyntaxError ? '不是有效的 JSON' : err.message), 6000); }
};
addEventListener('keydown', (e) => {
  if (dlg.open) return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName), mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Escape') { linking ? stopLink() : select(); }
  if (typing) return;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); }
  else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); step(redo, undo); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && sel.type && sel.type !== 'throne') {
    const { type, id } = sel;
    edit(() => {
      if (type === 'node') M.removeIdentity(doc, id);
      if (type === 'link') M.unlinkIdentity(doc, id);
      if (type === 'union') doc.unions = doc.unions.filter((u) => u.id !== id);
      if (type === 'relation') doc.relations = doc.relations.filter((r) => r.id !== id);
      if (type === 'family') M.removeFamily(doc, id);
      sel = {};
    });
  }
});

// ---- 啟動：分享連結 > 上次內容 > 範例 ----
(async () => {
  let first = null, warn = '', mine = null;
  try { const t = store.get(KEY); if (t) mine = M.normalize(JSON.parse(t)); } catch { warn = '上次的內容讀取失敗，已改開範例'; }
  try { first = await readShare(); } catch { warn = '分享連結不完整，無法開啟'; }
  if (first) {
    // 開別人的連結前，把自己原本的圖放進復原紀錄，避免被蓋掉
    if (mine) { undo.push(JSON.stringify(mine)); warn = '已開啟分享的圖；按「復原」可回到你原本的圖'; }
    history.replaceState(null, '', location.pathname + location.search);
  }
  load(first || mine || SAMPLES[0][2](), { fresh: false });
  if (warn) hint(warn, 7000);
  addEventListener('resize', () => moveCam());
})();
