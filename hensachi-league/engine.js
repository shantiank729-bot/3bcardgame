/* 偏差値リーグ — 試合エンジン（DOM を使わない純粋なロジック。Node からも読み込める） */
(function (root) {
'use strict';

/* ---------- 大学の初期データ（偏差値はだいたいの目安） ---------- */
const DEFAULT_UNIS = [
  ['東京大学', '東大', 72], ['京都大学', '京大', 70], ['一橋大学', '一橋', 68],
  ['東京科学大学', '科学大', 67], ['早稲田大学', '早稲田', 67], ['慶應義塾大学', '慶應', 67],
  ['大阪大学', '阪大', 65], ['上智大学', '上智', 64], ['名古屋大学', '名大', 64],
  ['東北大学', '東北', 63], ['九州大学', '九大', 62], ['北海道大学', '北大', 62],
  ['神戸大学', '神戸', 62], ['筑波大学', '筑波', 61], ['東京理科大学', '理科大', 60],
  ['明治大学', '明治', 60], ['同志社大学', '同志社', 60], ['青山学院大学', '青学', 59],
  ['立教大学', '立教', 59], ['中央大学', '中央', 58], ['法政大学', '法政', 57],
  ['学習院大学', '学習院', 57], ['立命館大学', '立命館', 57], ['関西学院大学', '関学', 57],
  ['関西大学', '関大', 56], ['近畿大学', '近大', 53], ['東洋大学', '東洋', 52],
  ['日本大学', '日大', 51], ['駒澤大学', '駒澤', 50], ['専修大学', '専修', 50],
];
function defaultUnis() {
  return DEFAULT_UNIS.map((u, i) => ({ id: 'd' + (i + 1), name: u[0], short: u[1], h: u[2] }));
}
function shortName(name) {
  let s = String(name).trim().replace(/大学$/, '');
  if (s.length > 5) s = s.slice(0, 5);
  return s || String(name).slice(0, 5);
}

/* 偏差値の効き：能力差に掛ける倍率 */
const EFFECT = { soft: 0.2, std: 0.42, hard: 0.8 };
const EFFECT_LABEL = { soft: '控えめ', std: '標準', hard: '露骨' };

/* ---------- 乱数 ---------- */
let rng = Math.random;
function setRng(f) { rng = f || Math.random; }
function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = a => a[Math.floor(rng() * a.length)];

/* ---------- 選手の自動生成（大学名をシードにするので毎回同じ） ---------- */
const SURN = ['佐藤','鈴木','高橋','田中','伊藤','渡辺','山本','中村','小林','加藤','吉田','山田','佐々木','山口','松本','井上','木村','林','斎藤','清水','山崎','森','池田','橋本','阿部','石川','山下','中島','石井','小川','前田','岡田','長谷川','藤田','後藤','近藤','村上','遠藤','青木','坂本','福田','太田','西村','藤井','金子','岡本','藤原','中野','三浦','原田','松田','竹内','小野','田村','中山','和田','石田','森田','上田','柴田'];
const GIVEN = ['翔太','大輝','拓海','蓮','颯太','悠斗','陽翔','湊','大和','健太','直樹','亮','誠','隼人','優斗','海斗','龍之介','慎吾','智也','雄大','一輝','航','陸','駿','匠','樹','圭佑','康介','将大','勇気','達也','和真','光','晴人','蒼','悠真','啓太','拓也','修平','壮真'];
// 打順ごとの役割（c=ミート p=パワー s=走力 d=守備 の補正）。クリーンナップ高め、下位打線低め
const SLOTS = [
  { pos: '中', c: 3, p: -6, s: 14, d: 5 },
  { pos: '二', c: 2, p: -4, s: 8, d: 5 },
  { pos: '遊', c: 6, p: 5, s: 4, d: 4 },
  { pos: '一', c: 5, p: 12, s: -6, d: -3 },
  { pos: '指', c: 3, p: 9, s: -4, d: -10 },
  { pos: '右', c: 0, p: 3, s: 0, d: 0 },
  { pos: '三', c: -3, p: 0, s: -2, d: 0 },
  { pos: '左', c: -6, p: -5, s: 2, d: -2 },
  { pos: '捕', c: -8, p: -7, s: -8, d: 3 },
];
const POS_NAME = { 中: 'センター', 二: 'セカンド', 遊: 'ショート', 一: 'ファースト', 指: 'DH', 右: 'ライト', 三: 'サード', 左: 'レフト', 捕: 'キャッチャー' };
const PSLOTS = [
  { role: '先発', st: 3, ct: 2, sta: 88, sv: 6 },
  { role: '抑え', st: 2, ct: 0, sta: 34, sv: 3 },
  { role: '中継ぎ', st: -1, ct: -1, sta: 36, sv: 3 },
  { role: '中継ぎ', st: -3, ct: -2, sta: 38, sv: 3 },
];

function buildTeam(u) {
  const r = mulberry32(hashStr(u.name));
  const g = () => (r() + r() + r() + r() - 2) * 1.7; // 平均0・標準偏差およそ1
  const pool = SURN.slice();
  const fam = () => pool.splice(Math.floor(r() * pool.length), 1)[0];
  const giv = () => GIVEN[Math.floor(r() * GIVEN.length)];
  const h = Number(u.h) || 50;
  const cl = v => clamp(Math.round(v), 20, 99);
  const bat = SLOTS.map((s, i) => ({
    fam: fam(), giv: giv(), pos: s.pos, order: i + 1,
    con: cl(h + s.c + g() * 4), pow: cl(h + s.p + g() * 4.5),
    spd: cl(h + s.s + g() * 5), def: cl(h + s.d + g() * 4),
  }));
  const pit = PSLOTS.map(s => ({
    fam: fam(), giv: giv(), role: s.role,
    stuff: cl(h + s.st + g() * 3.5), ctl: cl(h + s.ct + g() * 4),
    sta: Math.round(s.sta + g() * s.sv),
  }));
  const defAvg = bat.reduce((a, b) => a + b.def, 0) / bat.length;
  return { id: u.id, name: u.name, short: u.short || shortName(u.name), h, bat, pit, defAvg };
}

/* ---------- 打席の確率 ---------- */
function fatiguePen(p, used) {
  const f = used / p.sta;
  let pen = 0;
  if (f > 0.55) pen += (Math.min(f, 1) - 0.55) * 28;
  if (f > 1) pen += Math.min(10, (used - p.sta) * 0.5);
  return pen;
}
function paProbs(b, p, used, defAvg, mode, k) {
  const st = p.stuff - fatiguePen(p, used);
  const dC = (b.con - st) * k, dP = (b.pow - st) * k;
  const dE = ((b.con + b.pow) / 2 - p.ctl) * k, dD = (b.spd - defAvg) * k;
  const P = {
    K: 0.19 * Math.exp(-0.03 * dC),
    BB: 0.08 * Math.exp(0.022 * dE),
    S: 0.148 * Math.exp(0.02 * dC),
    D: 0.044 * Math.exp(0.022 * (dC + dP) / 2),
    T: 0.006 * Math.exp(0.02 * dC + 0.03 * (b.spd - 55)),
    HR: 0.022 * Math.exp(0.038 * dP),
    E: 0.013 * Math.exp(0.02 * dD),
  };
  if (mode === 'power') { P.K *= 1.35; P.HR *= 1.75; P.D *= 1.15; P.S *= 0.8; P.BB *= 0.9; }
  let sum = 0; for (const x in P) sum += P[x];
  if (sum > 0.8) { const r = 0.8 / sum; for (const x in P) P[x] *= r; sum = 0.8; }
  P.OUT = 1 - sum;
  return P;
}

/* ---------- 試合の生成 ---------- */
function newGame(awayU, homeU, opt) {
  opt = opt || {};
  const mkB = () => Array.from({ length: 9 }, () => ({ ab: 0, h: 0, hr: 0, rbi: 0, r: 0, bb: 0, k: 0, d2: 0, d3: 0 }));
  const mkP = () => Array.from({ length: 4 }, () => ({ bf: 0, h: 0, r: 0, k: 0, bb: 0, outs: 0, used: 0, on: false }));
  const G = {
    v: 1, T: [buildTeam(awayU), buildTeam(homeU)],
    user: opt.user == null ? null : opt.user, effect: opt.effect || 'std', ctx: opt.ctx || null,
    inning: 1, half: 0, outs: 0, bases: [null, null, null],
    score: [0, 0], line: [[0], []], hits: [0, 0], errors: [0, 0],
    bat: [0, 0], cur: [0, 0], bs: [mkB(), mkB()], ps: [mkP(), mkP()],
    log: [], over: false, walkoff: false, draw: false, halfRuns: 0, pa: 0, result: null,
  };
  G.ps[0][0].on = true; G.ps[1][0].on = true;
  addLog(G, `プレイボール！ ${G.T[0].short}（偏差値${G.T[0].h}）対 ${G.T[1].short}（偏差値${G.T[1].h}）`, 'info');
  return G;
}

function innLabel(G) { return `${G.inning}回${G.half ? '裏' : '表'}`; }
function addLog(G, t, c) {
  G.log.unshift({ i: G.over ? '' : innLabel(G), t, c: c || '' });
  if (G.log.length > 160) G.log.length = 160;
}
function scoreText(G) { return `${G.T[0].short} ${G.score[0]}−${G.score[1]} ${G.T[1].short}`; }

/* 得点処理。サヨナラ（本塁打以外）は決勝点までしか入らない */
function scoreRuns(G, list, rbi, hr) {
  const s = G.half;
  let n = list.length;
  if (!n) return 0;
  if (s === 1 && G.inning >= 9 && !hr && G.score[1] <= G.score[0]) n = Math.min(n, G.score[0] - G.score[1] + 1);
  for (let j = 0; j < n; j++) G.bs[s][list[j]].r++;
  G.score[s] += n;
  G.line[s][G.inning - 1] += n;
  G.halfRuns += n;
  G.ps[1 - s][G.cur[1 - s]].r += n;
  if (rbi) G.bs[s][G.bat[s]].rbi += n;
  return n;
}
function forceAdvance(G, bi) {
  const B = G.bases, sc = [];
  if (B[0] != null) {
    if (B[1] != null) { if (B[2] != null) sc.push(B[2]); B[2] = B[1]; }
    B[1] = B[0];
  }
  B[0] = bi;
  return sc;
}

/* ---------- 盗塁・継投 ---------- */
function canSteal(G) {
  if (G.over || G.outs >= 3) return null;
  const B = G.bases;
  if (B[0] != null && B[1] == null) return 0;
  if (B[1] != null && B[2] == null) return 1;
  return null;
}
function doSteal(G) {
  const from = canSteal(G);
  if (from == null) return false;
  const s = G.half, f = 1 - s, ri = G.bases[from], r = G.T[s].bat[ri];
  const k = EFFECT[G.effect] || 1;
  const catcher = G.T[f].bat.find(x => x.pos === '捕');
  const prob = clamp(0.64 + (r.spd - 60) * 0.012 + (r.spd - catcher.def) * 0.008 * k - (from === 1 ? 0.12 : 0), 0.2, 0.93);
  const base = from === 0 ? '二盗' : '三盗';
  if (rng() < prob) {
    G.bases[from + 1] = ri; G.bases[from] = null;
    addLog(G, `${r.order}番 ${r.fam}：${base}成功！`, 'good');
  } else {
    G.bases[from] = null; G.outs++; G.ps[f][G.cur[f]].outs++;
    addLog(G, `${r.order}番 ${r.fam}：${base}失敗、タッチアウト`, 'bad');
    if (G.outs >= 3) endHalf(G);
  }
  return true;
}
function availablePitchers(G, side) {
  return [1, 2, 3].filter(i => !G.ps[side][i].on);
}
function changePitcher(G, side, idx) {
  if (G.ps[side][idx].on) return;
  G.ps[side][idx].on = true; G.cur[side] = idx; G.halfRuns = 0;
  const p = G.T[side].pit[idx];
  addLog(G, `${G.T[side].short} 投手交代 → ${p.role} ${p.fam}`, 'change');
}

/* ---------- 打席の解決 ---------- */
const OF = ['レフト', 'センター', 'ライト'];
const IF = ['ショート', 'セカンド', 'サード', 'ファースト', 'ピッチャー'];
function resolvePA(G, mode) {
  const s = G.half, f = 1 - s, bi = G.bat[s];
  const T = G.T[s], D = G.T[f];
  const b = T.bat[bi], pi = G.cur[f], p = D.pit[pi], ps = G.ps[f][pi], bst = G.bs[s][bi];
  const k = EFFECT[G.effect] || 1;
  const o0 = G.outs, B = G.bases.slice();
  ps.bf++; G.pa++;
  let cost = 3, desc = '', cls = '', isHR = false, runs = 0, hit = false;
  const spd = i => T.bat[i].spd;

  if (mode === 'ibb') {
    runs = scoreRuns(G, forceAdvance(G, bi), true, false);
    bst.bb++; ps.bb++; cost = 1; desc = '申告敬遠で一塁へ';
  } else if (mode === 'bunt') {
    cost = 2.5;
    if (!B.some(x => x != null)) {
      if (rng() < 0.12 + (b.spd - 55) * 0.01) {
        G.bases = [bi, null, null]; hit = true; bst.ab++; desc = 'セーフティバント！ 内野安打'; cls = 'good';
      } else { G.outs++; bst.ab++; desc = 'セーフティバント失敗、投ゴロ'; }
    } else {
      const pr = clamp(0.72 + (b.con - 55) * 0.006, 0.45, 0.9), r = rng();
      if (r < 0.07) {
        const sc = B[2] != null ? [B[2]] : [];
        G.bases = [bi, B[0], B[1]]; hit = true; bst.ab++;
        runs = scoreRuns(G, sc, true, false); desc = 'バントヒット！ 内野安打'; cls = 'good';
      } else if (r < pr) {
        G.outs++;
        if (G.outs < 3) {
          const sc = B[2] != null ? [B[2]] : [];
          G.bases = [null, B[0], B[1]];
          runs = scoreRuns(G, sc, true, false);
          desc = runs ? 'スクイズ成功！' : '送りバント成功';
        } else desc = '送りバント';
      } else if (r < pr + (1 - pr) * 0.6 && B[0] != null) {
        let m = 0; while (m < 2 && B[m + 1] != null) m++;
        const nb = [bi, null, null];
        for (let j = 0; j < 3; j++) { if (j < m) nb[j + 1] = B[j]; else if (j > m) nb[j] = B[j]; }
        G.bases = nb; G.outs++; bst.ab++;
        desc = `バント失敗、${['二塁', '三塁', '本塁'][m]}で封殺`; cls = 'bad';
      } else { G.outs++; bst.ab++; desc = 'バント失敗、小フライ'; cls = 'bad'; }
    }
  } else {
    const P = paProbs(b, p, ps.used, D.defAvg, mode, k);
    let r = rng(), ev = 'OUT';
    for (const key of ['K', 'BB', 'S', 'D', 'T', 'HR', 'E']) { if (r < P[key]) { ev = key; break; } r -= P[key]; }
    if (ev === 'K') {
      G.outs++; bst.ab++; bst.k++; ps.k++; desc = rng() < 0.7 ? '空振り三振' : '見逃し三振';
    } else if (ev === 'BB') {
      runs = scoreRuns(G, forceAdvance(G, bi), true, false); bst.bb++; ps.bb++; cost = 4.5;
      desc = rng() < 0.12 ? '死球' : '四球';
    } else if (ev === 'S') {
      const sc = []; let n2 = null, n3 = null;
      if (B[2] != null) sc.push(B[2]);
      if (B[1] != null) { if (rng() < 0.5 + (spd(B[1]) - 55) * 0.012 + (o0 === 2 ? 0.25 : 0)) sc.push(B[1]); else n3 = B[1]; }
      if (B[0] != null) { if (n3 == null && rng() < 0.22 + (spd(B[0]) - 55) * 0.01 + (o0 === 2 ? 0.12 : 0)) n3 = B[0]; else n2 = B[0]; }
      G.bases = [bi, n2, n3]; hit = true; bst.ab++; cost = 4;
      runs = scoreRuns(G, sc, true, false);
      desc = rng() < 0.15 ? `${pick(IF)}への内野安打` : `${pick(OF)}前ヒット`;
      if (runs) desc = desc.replace('ヒット', 'タイムリーヒット');
    } else if (ev === 'D') {
      const sc = []; let n3 = null;
      if (B[2] != null) sc.push(B[2]);
      if (B[1] != null) sc.push(B[1]);
      if (B[0] != null) { if (rng() < 0.38 + (spd(B[0]) - 55) * 0.012 + (o0 === 2 ? 0.25 : 0)) sc.push(B[0]); else n3 = B[0]; }
      G.bases = [null, bi, n3]; hit = true; bst.ab++; bst.d2++; cost = 4.5;
      runs = scoreRuns(G, sc, true, false);
      desc = `${pick(['左中間', '右中間', 'レフト線', 'ライト線'])}を破る${runs ? 'タイムリー' : ''}ツーベース`;
    } else if (ev === 'T') {
      const sc = [B[2], B[1], B[0]].filter(x => x != null);
      G.bases = [null, null, bi]; hit = true; bst.ab++; bst.d3++; cost = 4.5;
      runs = scoreRuns(G, sc, true, false);
      desc = `${pick(OF)}オーバーの${runs ? 'タイムリー' : ''}スリーベース！`; cls = 'good';
    } else if (ev === 'HR') {
      const sc = [B[2], B[1], B[0]].filter(x => x != null); sc.push(bi);
      G.bases = [null, null, null]; hit = true; isHR = true; bst.ab++; bst.hr++; cost = 5;
      runs = scoreRuns(G, sc, true, true);
      const kind = runs === 4 ? '満塁ホームラン' : runs === 1 ? 'ソロホームラン' : `${runs}ランホームラン`;
      desc = `${pick(OF)}スタンドへ ${kind}！`; cls = 'hr';
    } else if (ev === 'E') {
      const sc = B[2] != null ? [B[2]] : [];
      G.bases = [bi, B[0], B[1]]; bst.ab++; G.errors[f]++; cost = 3.5;
      runs = scoreRuns(G, sc, false, false);
      desc = `${pick(IF)}のエラーで出塁`; cls = 'good';
    } else {
      bst.ab++; cost = 2.6;
      const groundP = clamp(0.55 - (b.pow - 55) * 0.006, 0.3, 0.7);
      if (rng() < groundP) {
        const dir = pick(IF);
        if (B[0] != null && o0 < 2 && rng() < clamp(0.45 - (b.spd - 55) * 0.012, 0.12, 0.7)) {
          G.outs += 2;
          const sc = []; let n3 = null;
          if (G.outs < 3) { if (B[2] != null) sc.push(B[2]); n3 = B[1]; }
          G.bases = [null, null, n3];
          runs = scoreRuns(G, sc, false, false);
          desc = `${dir}ゴロ ダブルプレー`; cls = 'bad';
        } else if (B[0] != null) {
          G.outs++;
          let sc = [], n1, n2, n3 = B[2];
          if (B[1] != null) { if (B[2] != null) sc.push(B[2]); n3 = B[1]; }
          else if (B[2] != null && rng() < 0.35) { sc.push(B[2]); n3 = null; }
          if (rng() < 0.6) { n1 = bi; n2 = null; desc = `${dir}ゴロ、二塁封殺`; }
          else { n1 = null; n2 = B[0]; desc = `${dir}ゴロ、走者進塁`; }
          if (G.outs >= 3) sc = [];
          G.bases = [n1, n2, n3];
          runs = scoreRuns(G, sc, true, false);
        } else {
          G.outs++;
          const sc = []; let n2 = B[1], n3 = B[2];
          if (G.outs < 3) {
            if (B[2] != null && rng() < 0.45 + (spd(B[2]) - 55) * 0.01) { sc.push(B[2]); n3 = null; }
            if (B[1] != null && n3 == null && rng() < 0.55) { n3 = B[1]; n2 = null; }
          }
          G.bases = [null, n2, n3];
          runs = scoreRuns(G, sc, true, false);
          desc = `${dir}ゴロ`;
        }
      } else {
        G.outs++;
        const sc = []; let n2 = B[1], n3 = B[2], sac = false;
        if (G.outs < 3 && B[2] != null && rng() < 0.5 + (spd(B[2]) - 55) * 0.012 + (b.pow - 55) * 0.006) {
          sc.push(B[2]); n3 = null; sac = true; bst.ab--;
        }
        if (G.outs < 3 && B[1] != null && n3 == null && rng() < 0.25) { n3 = B[1]; n2 = null; }
        G.bases = [B[0], n2, n3];
        runs = scoreRuns(G, sc, true, false);
        desc = sac ? `${pick(OF)}への犠牲フライ` : `${pick(OF.concat(['ショート', 'セカンド']))}フライ`;
      }
    }
  }
  if (hit) { bst.h++; ps.h++; G.hits[s]++; }
  ps.used += cost;
  ps.outs += Math.min(G.outs, 3) - o0;
  if (runs && !cls) cls = 'score';
  addLog(G, `${b.order}番 ${b.fam}：${desc}${runs ? `（${runs}点） ${scoreText(G)}` : ''}`, cls);
  G.bat[s] = (bi + 1) % 9;
  afterPlay(G);
  return { runs, isHR };
}

function afterPlay(G) {
  if (G.over) return;
  if (G.half === 1 && G.inning >= 9 && G.score[1] > G.score[0]) {
    G.walkoff = true;
    addLog(G, `サヨナラ！ ${G.T[1].short}が劇的勝利`, 'hr');
    endGame(G); return;
  }
  if (G.outs >= 3) endHalf(G);
}
function endHalf(G) {
  if (G.over) return;
  addLog(G, `${innLabel(G)}終了　${scoreText(G)}`, 'inn');
  G.outs = 0; G.bases = [null, null, null]; G.halfRuns = 0;
  if (G.half === 0) {
    if (G.inning >= 9 && G.score[1] > G.score[0]) { G.line[1][G.inning - 1] = 'X'; endGame(G); return; }
    G.half = 1; G.line[1].push(0);
  } else {
    if (G.inning >= 9 && G.score[0] !== G.score[1]) { endGame(G); return; }
    if (G.inning >= 12) { G.draw = true; endGame(G); return; }
    G.inning++; G.half = 0; G.line[0].push(0);
  }
}
function endGame(G) {
  G.over = true;
  G.result = makeResult(G);
  addLog(G, `試合終了　${scoreText(G)}　${G.result.winner < 0 ? '引き分け' : G.T[G.result.winner].short + 'の勝利'}`, 'end');
}

/* ---------- CPU の采配 ---------- */
function aiChange(G) {
  const f = 1 - G.half, pi = G.cur[f], p = G.T[f].pit[pi], st = G.ps[f][pi];
  const avail = availablePitchers(G, f);
  if (!avail.length) return -1;
  const fr = st.used / p.sta, lead = G.score[f] - G.score[1 - f];
  let want = fr >= 0.9 || (fr >= 0.6 && G.halfRuns >= 3) || G.halfRuns >= 5;
  if (!want && pi === 0 && G.inning >= 9 && lead >= 1 && lead <= 3 && fr >= 0.5) want = true;
  if (!want) return -1;
  const late = G.inning >= 8 && Math.abs(lead) <= 3;
  avail.sort((a, b) => G.T[f].pit[b].stuff - G.T[f].pit[a].stuff);
  return late ? avail[0] : avail[avail.length - 1];
}
function aiDefense(G) {
  const B = G.bases, s = G.half, f = 1 - s, bi = G.bat[s];
  if (B[0] == null && (B[1] != null || B[2] != null) && G.inning >= 7 &&
      Math.abs(G.score[0] - G.score[1]) <= 1 && G.outs < 2 && bi >= 2 && bi <= 4) {
    const cur = G.T[s].bat[bi], nxt = G.T[s].bat[(bi + 1) % 9];
    if (cur.con + cur.pow > nxt.con + nxt.pow + 6 && rng() < 0.5) return 'ibb';
  }
  void f;
  return 'normal';
}
function aiOffense(G, noSteal) {
  const B = G.bases, s = G.half, bi = G.bat[s], b = G.T[s].bat[bi];
  const diff = G.score[s] - G.score[1 - s];
  if (!noSteal && B[0] != null && B[1] == null && G.outs < 2 && G.T[s].bat[B[0]].spd >= 62 && rng() < 0.3) return 'steal';
  if (G.outs === 0 && B[0] != null && B[2] == null && (bi >= 6 || (G.inning >= 7 && Math.abs(diff) <= 1)) && rng() < 0.55) return 'bunt';
  if (b.pow - b.con >= 6 && rng() < 0.3) return 'power';
  if (G.inning >= 8 && diff < 0 && diff >= -3 && B.every(x => x == null) && b.pow >= b.con && rng() < 0.4) return 'power';
  return 'hit';
}

/* 1手進める。opt.off / opt.def はユーザーが選んだ采配。opt.auto なら両軍 CPU が采配 */
function step(G, opt) {
  opt = opt || {};
  if (G.over) return;
  const s = G.half, f = 1 - s, auto = !!opt.auto;
  const userBat = !auto && G.user === s, userFld = !auto && G.user === f;
  if (!userFld) { const c = aiChange(G); if (c >= 0) changePitcher(G, f, c); }
  let off = userBat ? (opt.off || 'hit') : aiOffense(G);
  if (off === 'steal') {
    doSteal(G);
    if (G.over || G.half !== s) return;
    off = aiOffense(G, true);
  }
  const def = userFld ? (opt.def || 'normal') : aiDefense(G);
  resolvePA(G, def === 'ibb' ? 'ibb' : off);
}
function simToEnd(G) {
  let n = 0;
  while (!G.over && n++ < 3000) step(G, { auto: true });
  return G;
}

/* ---------- 試合結果・新聞見出し ---------- */
function mvpOf(G, side) {
  let best = null;
  const sides = side < 0 ? [0, 1] : [side];
  for (const s of sides) {
    G.bs[s].forEach((st, i) => {
      const v = st.h + 2 * st.hr + 1.5 * st.rbi + 0.5 * st.r + 0.5 * (st.d2 + st.d3) + 0.2 * st.bb;
      if (!best || v > best.v) best = { side: s, idx: i, v };
    });
  }
  return best;
}
function statLine(st) {
  const a = [`${st.ab}打数${st.h}安打`];
  if (st.hr) a.push(`${st.hr}本塁打`);
  if (st.rbi) a.push(`${st.rbi}打点`);
  if (st.r) a.push(`${st.r}得点`);
  return a.join(' ');
}
function makeResult(G) {
  const [a, h] = G.score;
  const winner = a > h ? 0 : h > a ? 1 : -1;
  const innings = G.inning;
  const mvp = mvpOf(G, winner);
  if (winner < 0) {
    return {
      winner, mvp,
      headline: `延長${innings}回 死闘ドロー`,
      sub: `${G.T[0].short}と${G.T[1].short}、${a}−${h}のまま決着つかず`,
      tags: ['引き分け'],
    };
  }
  const W = G.T[winner], Lt = G.T[1 - winner];
  const ws = G.score[winner], ls = G.score[1 - winner], margin = ws - ls;
  const d = Math.round((W.h - Lt.h) * 10) / 10;
  const tags = [];
  let headline, sub;
  if (d <= -3) {
    headline = `下剋上！${W.short}、偏差値差${-d}を覆す`;
    sub = G.walkoff ? `劇的サヨナラで格上${Lt.short}を撃破` : `格上${Lt.short}を${ws}−${ls}で撃破`;
    tags.push('下剋上');
  } else if (G.walkoff) {
    headline = `劇的サヨナラ勝ち！${W.short}`;
    sub = `${innings}回裏、${Lt.short}を${ws}−${ls}で振り切る`;
  } else if (margin >= 7) {
    headline = `格の違い　${W.short}、${ws}−${ls}で圧勝`;
    sub = d >= 3 ? `偏差値${W.h}の貫禄、${Lt.short}を寄せつけず` : `打線爆発、${Lt.short}を一蹴`;
  } else if (ls === 0) {
    headline = `${W.short}完封　${Lt.short}を零封`;
    sub = `投手陣が${Lt.short}打線を${G.hits[1 - winner]}安打に封じる`;
  } else if (innings > 9) {
    headline = `延長${innings}回の熱戦、${W.short}が制す`;
    sub = `${Lt.short}との${ws}−${ls}の死闘に決着`;
  } else if (margin === 1) {
    headline = `${W.short}、1点差の接戦を制す`;
    sub = `${Lt.short}の追い上げをかわす`;
  } else {
    headline = `${W.short}快勝`;
    sub = d >= 3 ? `偏差値どおりの完勝、${Lt.short}を${ws}−${ls}で下す` : `${Lt.short}を${ws}−${ls}で下す`;
  }
  if (G.walkoff) tags.push('サヨナラ');
  if (margin >= 7) tags.push('大勝');
  if (ls === 0) tags.push('完封');
  if (innings > 9) tags.push('延長');
  return { winner, mvp, headline, sub, tags, diff: d };
}

/* ---------- リーグ ---------- */
function makeSchedule(ids) {
  const t = ids.slice();
  if (t.length % 2) t.push(null);
  const n = t.length, rounds = [];
  let arr = t.slice();
  for (let r = 0; r < n - 1; r++) {
    const games = [];
    for (let i = 0; i < n / 2; i++) {
      const x = arr[i], y = arr[n - 1 - i];
      if (x == null || y == null) continue;
      games.push(r % 2 ? [x, y] : [y, x]);
    }
    rounds.push(games);
    arr = [arr[0], arr[n - 1]].concat(arr.slice(1, n - 1));
  }
  const second = rounds.map(g => g.map(([x, y]) => [y, x]));
  return rounds.concat(second);
}
function standings(L) {
  const rows = {};
  for (const id of L.teams) rows[id] = { id, w: 0, l: 0, d: 0, rf: 0, ra: 0, g: 0 };
  for (const round of L.results) for (const r of round) {
    const A = rows[r.a], H = rows[r.h];
    if (!A || !H) continue;
    A.g++; H.g++;
    A.rf += r.as; A.ra += r.hs; H.rf += r.hs; H.ra += r.as;
    if (r.as > r.hs) { A.w++; H.l++; } else if (r.hs > r.as) { H.w++; A.l++; } else { A.d++; H.d++; }
  }
  const list = Object.values(rows);
  list.forEach(x => { x.pct = x.w + x.l ? x.w / (x.w + x.l) : 0; x.diff = x.rf - x.ra; });
  list.sort((x, y) => y.pct - x.pct || y.w - x.w || y.diff - x.diff || y.rf - x.rf);
  const top = list[0];
  list.forEach(x => { x.gb = ((top.w - x.w) + (x.l - top.l)) / 2; });
  return list;
}

const HL = {
  DEFAULT_UNIS, defaultUnis, shortName, EFFECT, EFFECT_LABEL, POS_NAME,
  setRng, hashStr, buildTeam, paProbs, fatiguePen, newGame, step, simToEnd,
  resolvePA, doSteal, canSteal, changePitcher, availablePitchers, innLabel,
  makeResult, statLine, makeSchedule, standings, scoreText,
};
root.HL = HL;
if (typeof module !== 'undefined' && module.exports) module.exports = HL;
})(typeof window !== 'undefined' ? window : globalThis);
