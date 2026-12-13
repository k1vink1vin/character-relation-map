// 讀取 GitHub repo 裡 Mine/ 資料夾的關係圖（公開內容，不需登入）
const DIR = 'Mine', HOME = { owner: 'k1vink1vin', repo: 'character-relation-map' };

// 別人 fork 後發布在自己的 GitHub Pages 時，讀他自己的 Mine
export function repoOf({ hostname, pathname }) {
  const owner = hostname.match(/^([^.]+)\.github\.io$/)?.[1], repo = pathname.split('/')[1];
  return owner && repo ? { owner, repo } : HOME;
}

const base = () => { const { owner, repo } = repoOf(location); return `https://api.github.com/repos/${owner}/${repo}/contents/${DIR}`; };
async function get(url, type) {
  let r;
  try { r = await fetch(url, { headers: { Accept: `application/vnd.github.${type}+json` }, cache: 'no-cache' }); } catch { throw new Error('連不到 GitHub'); }
  if (r.status === 403 || r.status === 429) throw new Error('GitHub 暫時限制讀取次數（每小時 60 次），請稍後再試');
  return r;
}

export const jsonFiles = (list) => list.filter((f) => f.type === 'file' && /\.json$/i.test(f.name)).map((f) => ({ file: f.name, name: f.name.replace(/\.json$/i, '') }));

export async function listMine() {
  const r = await get(base(), 'object');
  if (r.status === 404) return [];
  if (!r.ok) throw new Error('GitHub 回應 ' + r.status);
  return jsonFiles((await r.json()).entries || []);
}
export async function readMine(file) {
  const r = await get(`${base()}/${encodeURIComponent(file)}`, 'raw');
  if (!r.ok) throw new Error(r.status === 404 ? '檔案已不在 Mine 裡' : 'GitHub 回應 ' + r.status);
  try { return JSON.parse(await r.text()); } catch { throw new Error('不是有效的 JSON'); }
}
