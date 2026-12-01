// 1万試合シミュレーションで、偏差値50どうしの試合が NPB 平均に近いか確認し、ずれていれば補正係数を合わせ込む。
//   node tools/calibrate.js          … 確認だけ（結果を tools/calibration-log.txt に保存）
//   node tools/calibrate.js --tune   … 補正係数を自動調整して js/engine.js の CALIB を書き換える
const fs = require('fs'), path = require('path');
const ENGINE = path.join(__dirname, '..', 'js', 'engine.js');
function load() { delete require.cache[require.resolve(ENGINE)]; return require(ENGINE); }
let HL = load();

function runLeague(HL, games, hensachi, seed) {
  const agg = HL.newAgg();
  const teams = [];
  for (let i = 0; i < 40; i++) teams.push(HL.buildTeam({ name: '基準大学' + i, short: '基準' + i, hensachi }, 'std'));
  for (let i = 0; i < games; i++) {
    const a = teams[i % 40], b = teams[(i * 7 + 3) % 40 === i % 40 ? (i + 1) % 40 : (i * 7 + 3) % 40];
    const g = HL.newGame(a, b, { seed: (seed + i * 2654435761) >>> 0, quiet: true });
    HL.simToEnd(g);
    HL.aggGame(agg, g);
  }
  return HL.aggSummary(agg);
}

const tune = process.argv.includes('--tune');
if (tune) {
  const K = ['K', 'BB', 'HBP', 'HR', 'D', 'T', 'S'];
  const tgt = { K: HL.TARGET.kPct, BB: HL.TARGET.bbPct, HBP: HL.TARGET.hbpPct, HR: HL.BASE.HR, D: HL.BASE.D, T: HL.BASE.T, S: HL.BASE.S };
  for (let it = 0; it < 6; it++) {
    const s = runLeague(HL, 8000, 50, 777 + it);
    const obs = { K: s.kPct, BB: s.bbPct, HBP: s.hbpPct, HR: s.hrPerPA, D: s.dPerPA, T: s.tPerPA, S: s.sPerPA };
    const calib = Object.assign({}, HL.CALIB);
    for (const k of K) calib[k] = +(calib[k] * Math.pow(tgt[k] / obs[k], 0.9)).toFixed(4);
    // 単打は打率そのものに合わせる（犠打・犠飛で打数が減るぶんを吸収）
    calib.S = +(HL.CALIB.S * Math.pow(HL.TARGET.avg / s.avg, 2.2)).toFixed(4);
    let src = fs.readFileSync(ENGINE, 'utf8');
    src = src.replace(/const CALIB = \{[^}]*\};/, 'const CALIB = ' + JSON.stringify(calib).replace(/"/g, '').replace(/:/g, ': ').replace(/,/g, ', ').replace('{', '{ ').replace('}', ' }') + ';');
    fs.writeFileSync(ENGINE, src);
    HL = load();
    console.log('iter', it, 'avg', s.avg.toFixed(3), 'K', s.kPct.toFixed(3), 'BB', s.bbPct.toFixed(3), 'HR/G', s.hrPerGame.toFixed(2), 'R/G', s.runsPerGame.toFixed(2), '->', JSON.stringify(calib));
  }
}

const N = 10000;
const t0 = Date.now();
const s = runLeague(HL, N, 50, 20251201);
const T = HL.TARGET;
const rows = [
  ['打率', s.avg, T.avg, 3], ['出塁率', s.obp, T.obp, 3], ['長打率', s.slg, T.slg, 3], ['OPS', s.ops, T.ops, 3],
  ['三振率', s.kPct, T.kPct, 3], ['四球率', s.bbPct, T.bbPct, 3],
  ['本塁打/試合', s.hrPerGame, T.hrPerGame, 2], ['得点/試合', s.runsPerGame, T.runsPerGame, 2],
  ['盗塁/試合', s.sbPerGame, T.sbPerGame, 2], ['盗塁成功率', s.sbPct, T.sbPct, 3],
  ['併殺打/試合', s.gidpPerGame, T.gidpPerGame, 2], ['犠飛/試合', s.sfPerGame, T.sfPerGame, 2],
  ['失策/試合', s.errPerGame, T.errPerGame, 2], ['防御率', s.era, T.era, 2],
];
let out = `偏差値リーグ 検証ログ  ${new Date().toISOString()}\n偏差値50どうし ${N}試合（1チーム1試合あたり、${((Date.now() - t0) / 1000).toFixed(1)}秒）\n\n`;
out += '指標            シミュ    目標(NPB2025)  差\n';
for (const [n, v, t, d] of rows) out += `${n.padEnd(10, '　')} ${v.toFixed(d).padStart(8)} ${t.toFixed(d).padStart(10)} ${((v - t) >= 0 ? '+' : '') + (v - t).toFixed(d)}\n`;
out += '\n偏差値ごと（相手は偏差値50）:\n偏差値  打率   本塁打/試合 得点/試合 失点/試合 勝率\n';
for (const effect of ['low', 'std', 'high']) {
  out += `--- 偏差値の効き: ${HL.EFFECT_LABEL[effect]}\n`;
  for (const h of [35, 45, 50, 55, 60, 65, 70]) {
    const A = HL.newAgg(); let w = 0, l = 0, ra = 0, rb = 0;
    for (let i = 0; i < 400; i++) {
      const ta = HL.buildTeam({ name: 'H' + h + '_' + (i % 20), hensachi: h }, effect);
      const tb = HL.buildTeam({ name: 'B50_' + (i % 20), hensachi: 50 }, effect);
      const g = HL.newGame(i % 2 ? ta : tb, i % 2 ? tb : ta, { seed: 99 + i, quiet: true });
      HL.simToEnd(g);
      const me = g.teams[i % 2 ? 0 : 1], op = g.teams[i % 2 ? 1 : 0];
      const agg = HL.newAgg(); HL.aggGame(agg, { teams: [me] });
      for (const k in agg) A[k] += agg[k];
      ra += me.runs; rb += op.runs; if (me.runs > op.runs) w++; else if (me.runs < op.runs) l++;
    }
    const sm = HL.aggSummary(A);
    out += `${String(h).padStart(4)}   ${sm.avg.toFixed(3)}   ${(sm.hr / 400 || A.hr / 400).toFixed(2).padStart(6)}     ${(ra / 400).toFixed(2)}     ${(rb / 400).toFixed(2)}    ${(w / Math.max(1, w + l)).toFixed(3)}\n`;
  }
}
// 上位校の主軸打者が上限内か
out += '\nトップ校の打者（平均的な投手と対戦した場合の予想）:\n';
for (const effect of ['std', 'high']) {
  let best = { avg: 0 }, bestHR = { hrPer600: 0 };
  for (const nm of ['東京大学', '京都大学', '慶應義塾大学', '東京慈恵会医科大学', '一橋大学']) {
    const t = HL.buildTeam({ name: nm, hensachi: 70 }, effect);
    for (const b of t.batters) { const L = HL.batterLine(b); if (L.avg > best.avg) best = Object.assign({ n: nm + ' ' + b.name }, L); if (L.hrPer600 > bestHR.hrPer600) bestHR = Object.assign({ n: nm + ' ' + b.name }, L); }
  }
  out += `  ${HL.EFFECT_LABEL[effect]}: 最高打率 ${best.avg.toFixed(3)}（${best.n}）／ 最多本塁打ペース ${bestHR.hrPer600.toFixed(1)}本/600打席（${bestHR.n}）\n`;
}
fs.writeFileSync(path.join(__dirname, 'calibration-log.txt'), out);
console.log(out);
