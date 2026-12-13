// 內建範例。座標單位是格子，方便手動排版。
import { emptyDoc, normalize } from './model.js';

function build(title, theme, fams, fn) {
  const d = { ...emptyDoc(title), theme };
  d.families = fams.map(([id, name, color, o]) => ({ id, name, color, box: true, ...o }));
  let k = 0;
  const N = (id, name, x, y, o = {}) => {
    const { f = [], as, ...rest } = o;
    d.identities.push({ id, name, x: x * 150, y: y * 195, personId: 'p_' + (as || id), primary: !as, kind: 'main', ...rest,
      families: [].concat(f).map((s) => { const [fid, kind = 'birth'] = s.split(':'); return { id: fid, kind }; }) });
  };
  const U = (a, b, kids = [], o = {}) => d.unions.push({ id: 'u' + ++k, kind: 'marriage', partners: b ? [a, b] : [a], ...o,
    children: kids.map((s) => { const [id, kind = 'blood', secret] = s.split(':'); return { id, kind, secret: !!secret }; }) });
  const R = (from, to, label, o = {}) => d.relations.push({ id: 'r' + ++k, from, to, label, kind: 'other', ...o });
  fn(N, U, R);
  return normalize(d);
}

const bookworm = () => build('小書痴的下剋上・梅茵的多重身分', 'navy', [
  ['quinta', '平民・昆特家', '#4fa876'], ['karstedt', '卡斯泰德家', '#3d8fd1'], ['aub', '領主一族', '#9b6fc4'],
], (N, U, R) => {
  N('urano', '本須麗乃', 6.1, 3.5, { as: 'myne', role: '前世・日本的愛書人', kind: 'reborn', linkLabel: '轉生', secret: true, dead: true });
  N('gunther', '昆特', 1.7, 2.5, { f: 'quinta', role: '士兵' });
  N('effa', '伊娃', 3, 2.5, { f: 'quinta:married', role: '染色工' });
  N('tuuli', '多莉', 1.7, 3.5, { f: 'quinta', role: '姊姊' });
  N('myne', '梅茵', 4.2, 3.5, { f: 'quinta', role: '昆特之女', note: '對外宣稱已經死亡，之後以羅潔梅茵的身分生活。' });
  N('kamil', '加米爾', 2.8, 3.5, { f: 'quinta', role: '弟弟' });
  N('karstedt', '卡斯泰德', 1.1, 0, { f: 'karstedt', role: '騎士團長' });
  N('elvira', '艾薇拉', 2.5, 0, { f: 'karstedt:married', role: '第一夫人' });
  N('rose1', '羅潔梅茵', 3.5, 1, { as: 'myne', f: 'karstedt:adopted', role: '卡斯泰德之女', kind: 'adopted', linkLabel: '改以貴族身分受洗', secret: true });
  N('eck', '艾克哈特', 0, 1, { f: 'karstedt', role: '長男' });
  N('lam', '蘭普雷特', 1.1, 1, { f: 'karstedt', role: '次男' });
  N('cor', '柯尼留斯', 2.2, 1, { f: 'karstedt', role: '三男' });
  N('sylvester', '齊爾維斯特', 6.9, 0, { f: 'aub', role: '第7任領主' });
  N('florencia', '芙蘿洛翠亞', 8.4, 0, { f: 'aub:married', role: '領主夫人' });
  N('rose2', '羅潔梅茵', 5.2, 1, { as: 'myne', f: 'aub:adopted', role: '領主養女', kind: 'adopted', linkLabel: '成為領主養女' });
  N('wil', '韋菲利特', 6.8, 1, { f: 'aub', role: '長男' });
  N('cha', '夏綠蒂', 7.95, 1, { f: 'aub', role: '長女' });
  N('mel', '麥西歐爾', 9.05, 1, { f: 'aub', role: '次男' });
  N('ferdinand', '斐迪南', 5.1, 0, { f: 'aub', role: '神官長' });
  U('gunther', 'effa', ['tuuli', 'myne', 'kamil']);
  U('karstedt', 'elvira', ['rose1:nominal', 'eck', 'lam', 'cor']);
  U('sylvester', 'florencia', ['rose2:adopted', 'wil', 'cha', 'mel']);
  U('rose2', 'wil', [], { kind: 'engaged', label: '婚約' });
  R('sylvester', 'ferdinand', '異母兄弟', { kind: 'kin' });
  R('karstedt', 'sylvester', '堂兄弟', { kind: 'kin', bend: { x: 0, y: -75 } });
  R('ferdinand', 'rose2', '監護人', { kind: 'bond', arrow: 'to' });
});

const conan = () => build('名偵探柯南・偽裝與臥底', 'ink', [
  ['kudo', '工藤家', '#3d8fd1'], ['mouri', '毛利家', '#d9883b'], ['miyano', '宮野家', '#4fa876'], ['akai', '赤井家', '#cf5568'],
  ['org', '黑衣組織', '#7c879c', { wide: true }],
], (N, U, R) => {
  N('yusaku', '工藤優作', 0, 0, { f: 'kudo', role: '推理小說家' });
  N('yukiko', '工藤有希子', 1.3, 0, { f: 'kudo:married', role: '前女演員' });
  N('kogoro', '毛利小五郎', 2.9, 0, { f: 'mouri', role: '偵探' });
  N('eri', '妃英理', 4.3, 0, { f: 'mouri:married', role: '律師' });
  N('atsushi', '宮野厚司', 6, 0, { f: 'miyano', role: '科學家', dead: true });
  N('elena', '宮野艾蓮娜', 7.4, 0, { f: 'miyano:married', role: '科學家', dead: true });
  N('mary', '赤井瑪麗', 9.4, 0, { f: 'akai:married', role: 'MI6' });
  N('tsutomu', '赤井務武', 10.9, 0, { f: 'akai', role: 'MI6' });
  N('shinichi', '工藤新一', 0.65, 1, { f: 'kudo', role: '高中生偵探' });
  N('ran', '毛利蘭', 3.6, 1, { f: 'mouri', role: '高中生' });
  N('akemi', '宮野明美', 6, 1, { f: 'miyano', role: '志保的姊姊', dead: true });
  N('shiho', '宮野志保', 7.4, 1, { f: 'miyano', role: '本名' });
  N('shuichi', '赤井秀一', 9, 1, { f: 'akai', role: 'FBI 探員' });
  N('shukichi', '羽田秀吉', 10.2, 1, { f: 'akai', role: '棋士' });
  N('masumi', '世良真純', 11.4, 1, { f: 'akai', role: '高中生偵探' });
  N('rei', '降谷零', 13.2, 1, { role: '警察廳公安' });
  N('conan', '江戶川柯南', 0.65, 2.15, { as: 'shinichi', role: '小學生', kind: 'transformed', linkLabel: '藥物變小', secret: true });
  N('haibara', '灰原哀', 7.9, 2.15, { as: 'shiho', role: '小學生', kind: 'transformed', linkLabel: '藥物變小', secret: true });
  N('okiya', '沖矢昴', 10.1, 2.15, { as: 'shuichi', role: '研究生', kind: 'disguise', linkLabel: '假死後變裝', secret: true });
  N('amuro', '安室透', 13.9, 2.15, { as: 'rei', role: '咖啡廳店員・偵探', kind: 'alias', linkLabel: '化名', secret: true });
  N('sherry', '雪莉', 6.6, 3.2, { as: 'shiho', f: 'org:member', role: '藥物開發者', kind: 'title', linkLabel: '組織代號', secret: true });
  N('rye', '萊伊', 9, 3.2, { as: 'shuichi', f: 'org:member', role: '化名 諸星大', kind: 'undercover', linkLabel: '臥底', secret: true });
  N('bourbon', '波本', 12.4, 3.2, { as: 'rei', f: 'org:member', role: '情報員', kind: 'undercover', linkLabel: '臥底', secret: true });
  N('gin', '琴酒', 4.6, 3.2, { f: 'org:member', role: '幹部' });
  U('yusaku', 'yukiko', ['shinichi']);
  U('kogoro', 'eri', ['ran'], { kind: 'divorced', label: '分居' });
  U('atsushi', 'elena', ['akemi', 'shiho']);
  U('mary', 'tsutomu', ['shuichi', 'shukichi', 'masumi']);
  U('shinichi', 'ran', [], { kind: 'lovers' });
  R('elena', 'mary', '姊妹', { kind: 'kin' });
  R('akemi', 'rye', '戀人', { kind: 'love', arrow: 'both' });
  R('gin', 'conan', '灌下毒藥', { kind: 'hate', arrow: 'to' });
  R('gin', 'sherry', '追殺', { kind: 'hate', arrow: 'to' });
  R('bourbon', 'rye', '互相敵視', { kind: 'hate', arrow: 'both' });
});

const royals = () => build('歐洲皇室的聯姻網', 'paper', [
  ['dk', '丹麥・格呂克斯堡', '#cf5568'], ['uk', '英國・薩克森－科堡', '#3d8fd1'], ['ru', '俄國・羅曼諾夫', '#b59a2e'],
  ['pr', '普魯士・霍亨索倫', '#7c879c'], ['he', '黑森', '#4fa876'],
], (N, U, R) => {
  N('c9', '克里斯蒂安九世', 1.3, 0, { f: 'dk', role: '丹麥國王' });
  N('lou', '露易絲', 3, 0, { f: 'dk:married', role: '丹麥王后' });
  N('vic', '維多利亞', 7, 0, { f: 'uk', role: '英國女王' });
  N('alb', '阿爾伯特', 8.5, 0, { f: 'uk:married', role: '親王' });
  N('dag', '達格瑪', 1.2, 1, { f: 'dk', role: '丹麥公主' });
  N('geo1', '喬治一世', 2.5, 1, { f: 'dk', role: '希臘國王' });
  N('alx', '亞歷山德拉', 3.9, 1, { f: 'dk', role: '丹麥公主' });
  N('ed7', '愛德華七世', 5.9, 1, { f: 'uk', role: '英國國王' });
  N('vicky', '維多利亞長公主', 7.7, 1, { f: 'uk', role: '英國長公主' });
  N('ali', '愛麗絲', 9.4, 1, { f: 'uk', role: '英國公主' });
  N('lud', '路德維希四世', 11.3, 1, { f: 'he', role: '黑森大公' });
  N('fr3', '腓特烈三世', 7.7, 2.1, { f: 'pr', role: '德意志皇帝' });
  N('alix', '阿利克斯', 10.4, 2.1, { f: 'he', role: '黑森公主' });
  N('al3', '亞歷山大三世', -1.6, 2.1, { f: 'ru', role: '俄國沙皇' });
  N('marF', '瑪麗亞', 0.2, 2.1, { as: 'dag', f: 'ru:married', role: '俄國皇后', kind: 'married', linkLabel: '出嫁改名' });
  N('geo5', '喬治五世', 4.5, 2.1, { f: 'uk', role: '英國國王' });
  N('may', '瑪麗', 5.9, 2.1, { f: 'uk:married', role: '特克的瑪麗' });
  N('nic', '尼古拉二世', -0.9, 3.2, { f: 'ru', role: '末代沙皇' });
  N('alF', '亞歷珊德拉', 0.8, 3.2, { as: 'alix', f: 'ru:married', role: '末代皇后', kind: 'married', linkLabel: '出嫁改名' });
  N('wil2', '威廉二世', 7.7, 3.2, { f: 'pr', role: '末代德皇' });
  N('geo6', '喬治六世', 5.2, 3.2, { f: 'uk', role: '英國國王' });
  N('ana', '安娜塔西亞', -0.9, 4.2, { f: 'ru', role: '女大公' });
  N('ale', '阿列克謝', 0.8, 4.2, { f: 'ru', role: '皇太子' });
  U('c9', 'lou', ['dag', 'geo1', 'alx']);
  U('vic', 'alb', ['ed7', 'vicky', 'ali']);
  U('alx', 'ed7', ['geo5'], { kind: 'alliance' });
  U('vicky', 'fr3', ['wil2'], { kind: 'alliance' });
  U('ali', 'lud', ['alix'], { kind: 'alliance' });
  U('al3', 'marF', ['nic'], { kind: 'alliance' });
  U('geo5', 'may', ['geo6']);
  U('nic', 'alF', ['ana', 'ale'], { kind: 'alliance' });
  R('nic', 'geo5', '姨表兄弟', { kind: 'kin' });
  R('wil2', 'geo5', '表兄弟', { kind: 'kin' });
});

const apothecary = () => build('藥師少女的獨語・皇族與馬家', 'navy', [
  ['ma', '「馬」之一族', '#9b6fc4'], ['friends', '青梅竹馬', '#3d8fd1', { wide: true }],
], (N, U, R) => {
  N('ff', '先先帝', 0.9, 0); N('nvdi', '女帝', 2.3, 0, { role: '先帝之母' });
  N('xian', '先帝', 1.6, 1); N('anshi', '安氏', 4.6, 1, { role: '現皇太后' });
  N('tao', '桃美', 0, 2.1, { f: 'ma:married', role: '妻' });
  N('gao', '高順', 1.5, 2.1, { f: ['ma', 'friends:member'] });
  N('emp', '現皇帝', 3.1, 2.1, { f: 'friends:member' });
  N('aduo', '阿多', 4.9, 2.1, { f: 'friends:member' });
  N('shui', '水蓮', 7, 1);
  N('mamei', '麻美', -0.4, 3.2, { f: 'ma', role: '姊' });
  N('maliang', '馬良', 0.6, 3.2, { f: 'ma', role: '兄' });
  N('basen', '馬閃', 1.6, 3.2, { f: 'ma' });
  N('jinshi', '壬氏', 4, 3.2);
  N('boy', '男嬰', 6.2, 3.2, { role: '調換後夭折', dead: true });
  U('ff', 'nvdi', ['xian']);
  U('xian', 'anshi', ['emp', 'boy:blood:s', 'jinshi:nominal']);
  U('gao', 'tao', ['mamei', 'maliang', 'basen']);
  U('emp', 'aduo', ['jinshi:blood:s', 'boy:nominal']);
  U('shui', null, ['aduo']);
  R('anshi', 'xian', '憎恨', { kind: 'hate', arrow: 'to', bend: { x: 0, y: -50 } });
  R('basen', 'jinshi', '乳兄弟', { kind: 'bond', arrow: 'both' });
  R('boy', 'jinshi', '嬰兒時期調換', { kind: 'swap', arrow: 'both', secret: true });
  R('shui', 'jinshi', '乳母・侍女／外孫', { kind: 'duty', arrow: 'both', secret: true });
});

export const SAMPLES = [
  ['bookworm', '小書痴的下剋上（多重身分＋收養）', bookworm],
  ['royals', '歐洲皇室（跨家族聯姻）', royals],
  ['conan', '名偵探柯南（化名・臥底・變小）', conan],
  ['apothecary', '藥師少女的獨語（參考圖重現）', apothecary],
];
