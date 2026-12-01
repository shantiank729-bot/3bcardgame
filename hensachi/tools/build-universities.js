// tools/universities.txt から data/universities.json を作る。  node tools/build-universities.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'universities.txt'), 'utf8');
const TYPE = { 国: '国立', 公: '公立', 私: '私立' };
const SOURCE = '河合塾Kei-Net 入試難易予想・旺文社パスナビ掲載値の全学部平均（概算）';
const YEAR = '2026年度入試';
function autoShort(name) {
  let s = name.replace(/大學$|大学$/, '');
  if (s.length <= 3) return s + '大';
  return s.slice(0, 2) + '大';
}
const out = []; const seen = new Set(); let pref = null;
for (const raw of src.split('\n')) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  if (line.startsWith('@')) { pref = line.slice(1); continue; }
  const [t, name, hv, short] = line.split(/\s+/);
  if (!TYPE[t] || !name || !hv) throw new Error('bad line: ' + line);
  if (seen.has(name)) throw new Error('dup: ' + name);
  seen.add(name);
  const hensachi = hv === 'BF' ? 35 : Number(hv);
  if (!(hensachi >= 35 && hensachi <= 80)) throw new Error('bad hensachi: ' + line);
  out.push({ name, short: short || autoShort(name), pref, type: TYPE[t], hensachi, source: hv === 'BF' || hensachi === 35 ? SOURCE + '／BF・未公表は35' : SOURCE, year: YEAR });
}
const json = {
  meta: {
    description: '偏差値リーグ用の大学データ。偏差値は学部・方式別の値を平均した大学の代表値（概算）。BF（ボーダーフリー）や未公表は35。アプリ内で書き換え可能。',
    count: out.length,
  },
  universities: out,
};
const text = '{\n"meta": ' + JSON.stringify(json.meta) + ',\n"universities": [\n' + out.map(u => JSON.stringify(u)).join(',\n') + '\n]}\n';
fs.writeFileSync(path.join(__dirname, '..', 'data', 'universities.json'), text);
console.log('wrote', out.length, 'universities');
