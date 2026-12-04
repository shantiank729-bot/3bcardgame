/* 偏差値リーグ 試合エンジン
 * ブラウザでは window.HL、Node では require() で使う。DOM には触らない。
 * 試合の状態はすべて JSON にできる素のオブジェクトで持つ（localStorage に保存するため）。
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------------------
  // 基準値：NPB 2025年 両リーグ平均（1球団あたり）
  //   打率 .242 / 出塁率 .302 / OPS .652 / 三振 1038 / 四球 372 / 打席 5324（公開集計より）
  //   本塁打・二塁打・死球・犠飛・盗塁・併殺・失策は近年NPBの平均的な水準から設定。
  //   大学リーグ（東京六大学など）は打率.240前後・本塁打はNPBより少なめで、
  //   偏差値50の基準はNPB平均に合わせ、トップ校でも打率.350前後に収まるようにした。
  // ---------------------------------------------------------------------------
  const TARGET = {
    avg: 0.242, obp: 0.302, slg: 0.350, ops: 0.652,
    kPct: 0.195, bbPct: 0.070, hbpPct: 0.009,
    hrPerGame: 0.63,      // 1チーム1試合あたり本塁打（約90本/143試合）
    runsPerGame: 3.40,    // 1チーム1試合あたり得点
    sbPerGame: 0.50, sbPct: 0.70,
    gidpPerGame: 0.72, sfPerGame: 0.20, errPerGame: 0.50,
    era: 3.10,            // 得点/試合 × 自責点の割合(約0.91) から求めた目安
  };

  // 1打席の基準確率（偏差値50の打者 × 平均的な投手）。合計1。
  // 安打/打席 = .242 × (1 - .070 - .009 - .006) ≒ .2215
  const BASE = {
    K: 0.195, BB: 0.070, HBP: 0.009,
    HR: 0.017, D: 0.042, T: 0.004,
    S: 0.1585,
  };
  BASE.OUT = 1 - (BASE.K + BASE.BB + BASE.HBP + BASE.HR + BASE.D + BASE.T + BASE.S);

  // 1万試合シミュレーションで合わせ込んだ補正係数（tools/calibrate.js が出力）
  const CALIB = { K: 0.9954, BB: 0.9912, HBP: 1.0299, HR: 0.9733, D: 1.0196, T: 0.9621, S: 0.9898, OUT: 1 };

  // 能力1（＝偏差値10ぶん）あたりの効き方（対数スケール）
  const COEF = {
    kCon: 0.22, kStf: 0.25, kPow: 0.06,
    bbEye: 0.18, bbCtl: 0.20,
    hrPow: 0.40, hrStf: 0.22,
    dPow: 0.12, dCon: 0.05, dStf: 0.08,
    tPow: 0.10, tSpd: 0.30, tStf: 0.08,
    sCon: 0.05, sSpd: 0.04, sStf: 0.07,
  };

  // 走塁・守備まわり（NPB平均に合わせた値）
  const RUN = {
    errRate: 0.027,        // インプレーの凡打のうち失策で出塁
    gbShare: 0.47, fbShare: 0.38,  // 残りはライナー・内野フライ
    dpBase: 0.47,          // 一塁走者あり・2アウト未満の内野ゴロが併殺になる割合
    sfBase: 0.66,          // 三塁走者あり・2アウト未満の外野フライで生還する割合
    stealBase: 0.645,       // 盗塁成功率の基準
    stealTry: 0.16,        // CPUの盗塁企図率（足のある一塁走者・二塁空き）
  };

  const EFFECT = { low: 0.5, std: 1.0, high: 1.6 };
  const EFFECT_LABEL = { low: '控えめ', std: '標準', high: '露骨' };

  // ---------------------------------------------------------------------------
  // 乱数
  // ---------------------------------------------------------------------------
  function hashStr(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function makeRng(seed) {
    const st = { s: seed >>> 0 };
    const f = function () {
      let t = (st.s = (st.s + 0x6D2B79F5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.state = st;
    return f;
  }
  function gauss(rng) {
    let u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ---------------------------------------------------------------------------
  // 選手づくり（大学名をシードにするので毎回同じ選手になる）
  // ---------------------------------------------------------------------------
  const SEI = ('佐藤 鈴木 高橋 田中 伊藤 渡辺 山本 中村 小林 加藤 吉田 山田 佐々木 山口 松本 井上 木村 林 斎藤 清水 ' +
    '山崎 森 池田 橋本 阿部 石川 山下 中島 石井 小川 前田 岡田 長谷川 藤田 後藤 近藤 村上 遠藤 青木 坂本 ' +
    '斉藤 福田 太田 西村 藤井 金子 岡本 藤原 中野 三浦 原田 中川 松田 竹内 小野 田村 中山 和田 石田 森田 ' +
    '上田 原 柴田 酒井 工藤 横山 宮崎 宮本 内田 高木 安藤 島田 谷口 大野 高田 丸山 今井 河野 藤本 村田 ' +
    '武田 上野 杉山 増田 小山 大塚 平野 菅原 久保 松井 千葉 岩崎 桜井 木下 野口 松尾 菊地 野村 新井 浅野').split(' ');
  const MEI = ('翔太 大輝 拓海 颯太 蓮 陸斗 悠真 大和 湊 蒼 陽翔 樹 悠斗 海斗 隼人 健太 優斗 翼 駿 亮 ' +
    '大翔 直樹 一輝 和也 龍之介 匠 光 瑛太 慎也 誠 雄大 航 勇気 啓太 智也 将吾 恭平 圭佑 晴 朝陽 ' +
    '凌 快 涼介 康平 尚人 達也 雅人 勝 塁 天真 響 奏太 健人 大地 創 颯 晃 遥斗 怜 敦也 ' +
    '琉生 陽斗 侑 剛 拓真 竜也 哲平 浩二 修 優太 叶夢 新 暖 泰成 裕太 弘樹 真司 俊介 歩夢 爽').split(' ');
  const POS_ORDER = ['中', '二', '遊', '右', '一', '三', '左', '捕', 'DH'];
  // 打順ごとの特徴（クリーンナップ強め、下位打線弱め）。平均がほぼ0になるようにしてある
  const SLOT = {
    con: [0.35, 0.40, 0.50, 0.30, 0.20, 0.00, -0.45, -0.60, -0.70],
    pow: [-0.55, -0.15, 0.60, 0.95, 0.60, 0.05, -0.30, -0.55, -0.65],
    eye: [0.45, 0.15, 0.40, 0.50, 0.20, -0.05, -0.40, -0.55, -0.70],
    spd: [0.90, 0.50, 0.00, -0.40, -0.25, 0.10, -0.05, 0.05, 0.15],
  };
  const RMAX = 3.1, RMIN = -3.5;

  function teamZ(hensachi, effect) {
    return ((hensachi - 50) / 10) * (EFFECT[effect] || 1);
  }

  function buildTeam(uni, effect) {
    const rng = makeRng(hashStr(uni.name));
    const z = teamZ(uni.hensachi, effect);
    const usedNames = new Set();
    const pickName = () => {
      for (let i = 0; i < 50; i++) {
        const n = SEI[Math.floor(rng() * SEI.length)] + ' ' + MEI[Math.floor(rng() * MEI.length)];
        if (!usedNames.has(n)) { usedNames.add(n); return n; }
      }
      return '無名 選手';
    };
    const batters = [];
    for (let i = 0; i < 9; i++) {
      const name = pickName();
      const nc = gauss(rng), np = gauss(rng), ne = gauss(rng), ns = gauss(rng);
      const bats = rng() < 0.32 ? '左' : (rng() < 0.03 ? '両' : '右');
      batters.push({
        id: uni.name + '#B' + i, name, pos: POS_ORDER[i], bats, slot: i + 1,
        con: clamp(z + SLOT.con[i] + 0.35 * nc, RMIN, RMAX),
        pow: clamp(z + SLOT.pow[i] + 0.40 * np, RMIN, RMAX),
        eye: clamp(0.8 * z + SLOT.eye[i] + 0.35 * ne, RMIN, RMAX),
        spd: clamp(0.4 * z + SLOT.spd[i] + 0.50 * ns, RMIN, RMAX),
      });
    }
    const pitchers = [];
    const roles = ['先発', '中継ぎ', '中継ぎ', '抑え'];
    for (let j = 0; j < 4; j++) {
      const name = pickName();
      const n1 = gauss(rng), n2 = gauss(rng), n3 = gauss(rng);
      const throws = rng() < 0.28 ? '左' : '右';
      const bonus = j === 0 ? 0.25 : (j === 3 ? 0.30 : -0.10);
      const sta = j === 0 ? 26 + 2.5 * n3 + 1.5 * z : (j === 3 ? 6 + 0.8 * n3 : 9 + 1.5 * n3);
      pitchers.push({
        id: uni.name + '#P' + j, name, role: roles[j], throws,
        stf: clamp(z + bonus + 0.35 * n1, RMIN, RMAX),
        ctl: clamp(z + bonus + 0.35 * n2, RMIN, RMAX),
        sta: Math.round(clamp(sta, j === 0 ? 18 : 4, j === 0 ? 36 : 14)),
      });
    }
    return {
      uni: { name: uni.name, short: uni.short || uni.name, hensachi: uni.hensachi, pref: uni.pref, type: uni.type },
      batters, pitchers,
    };
  }

  // ---------------------------------------------------------------------------
  // 1打席の確率
  // ---------------------------------------------------------------------------
  const EV = ['K', 'BB', 'HBP', 'S', 'D', 'T', 'HR', 'OUT'];
  function fatiguePenalty(bf, sta) {
    const f = bf / sta;
    return f < 0.7 ? 0 : Math.min(1.3, (f - 0.7) * 1.6);  // 投げすぎても能力低下は偏差値13ぶんまで
  }
  function paProbs(b, p, pen, mode) {
    const stf = p.stf - (pen || 0), ctl = p.ctl - (pen || 0);
    const C = COEF;
    const w = {
      K: BASE.K * CALIB.K * Math.exp(-C.kCon * b.con + C.kStf * stf + C.kPow * b.pow),
      BB: BASE.BB * CALIB.BB * Math.exp(C.bbEye * b.eye - C.bbCtl * ctl),
      HBP: BASE.HBP * CALIB.HBP * Math.exp(-0.10 * ctl),
      S: BASE.S * CALIB.S * Math.exp(C.sCon * b.con + C.sSpd * b.spd - C.sStf * stf),
      D: BASE.D * CALIB.D * Math.exp(C.dPow * b.pow + C.dCon * b.con - C.dStf * stf),
      T: BASE.T * CALIB.T * Math.exp(C.tPow * b.pow + C.tSpd * b.spd - C.tStf * stf),
      HR: BASE.HR * CALIB.HR * Math.exp(C.hrPow * b.pow - C.hrStf * stf),
      OUT: BASE.OUT * CALIB.OUT,
    };
    if (mode === 'power') { w.K *= 1.35; w.HR *= 1.55; w.D *= 1.10; w.S *= 0.88; }
    let sum = 0; for (const k of EV) sum += w[k];
    const out = {}; for (const k of EV) out[k] = w[k] / sum;
    return out;
  }
  const AVG_BATTER = { con: 0, pow: 0, eye: 0, spd: 0 };
  const AVG_PITCHER = { stf: 0, ctl: 0 };

  // 打撃の予想成績（平均的な投手＝偏差値50 と対戦した場合）
  function batterLine(b, p) {
    const q = paProbs(b, p || AVG_PITCHER, 0);
    return lineFromProbs(q);
  }
  function lineFromProbs(q) {
    const sf = 0.006;
    const ab = 1 - q.BB - q.HBP - sf;
    const h = q.S + q.D + q.T + q.HR;
    const tb = q.S + 2 * q.D + 3 * q.T + 4 * q.HR;
    return {
      avg: h / ab, obp: (h + q.BB + q.HBP) / (1 - 0.0), slg: tb / ab,
      hrPct: q.HR, kPct: q.K, bbPct: q.BB,
      hrPer600: q.HR * 600,
    };
  }
  // 投手の予想成績（偏差値50の打者と対戦した場合）。防御率は BaseRuns で推定
  function pitcherLine(p) {
    const q = paProbs(AVG_BATTER, p, 0);
    const line = lineFromProbs(q);
    const H = q.S + q.D + q.T + q.HR, TB = q.S + 2 * q.D + 3 * q.T + 4 * q.HR;
    const outs = q.K + q.OUT * 1.02; // 併殺などを少し上乗せ
    const A = H + q.BB + q.HBP - q.HR;
    const B = (1.4 * TB - 0.6 * H - 3 * q.HR + 0.1 * (q.BB + q.HBP)) * 1.02;
    const runs = A * B / (B + q.OUT + q.K) + q.HR;
    const era = runs / outs * 27 * ERA_SCALE.v;
    return { oppAvg: line.avg, kPct: q.K, bbPct: q.BB, k9: q.K / outs * 27, era };
  }
  const ERA_SCALE = { v: 0.86 };  // 1万試合の防御率に合うように調整

  // ---------------------------------------------------------------------------
  // 試合
  // ---------------------------------------------------------------------------
  function emptyBat() { return { pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, rbi: 0, r: 0, bb: 0, hbp: 0, k: 0, sb: 0, cs: 0, sf: 0, sh: 0, gidp: 0 }; }
  function emptyPit() { return { bf: 0, outs: 0, h: 0, r: 0, er: 0, bb: 0, k: 0, hr: 0, used: false, order: 0 }; }

  function newGame(awayTeam, homeTeam, opts) {
    opts = opts || {};
    const seed = opts.seed != null ? opts.seed >>> 0 : (Math.random() * 4294967296) >>> 0;
    const mk = (t, human) => ({
      uni: t.uni, batters: t.batters, pitchers: t.pitchers, human: !!human,
      next: 0, pIdx: 0, usedP: 1,
      bat: t.batters.map(emptyBat), pit: t.pitchers.map((_, i) => { const s = emptyPit(); if (i === 0) { s.used = true; s.order = 1; } return s; }),
      line: [], runs: 0, hits: 0, errors: 0, lob: 0,
    });
    const g = {
      v: 1, seed, rs: seed,
      teams: [mk(awayTeam, opts.humanSide === 0), mk(homeTeam, opts.humanSide === 1)],
      inning: 1, half: 0, outs: 0, bases: [null, null, null],
      // 走者ごとに「誰の責任の走者か」と「失策絡みか」を持つ
      baseInfo: [null, null, null],
      log: [], over: false, result: null, walkoff: false, xBottom: false,
      quiet: !!opts.quiet, meta: opts.meta || null, events: 0, noDraw: !!opts.noDraw,
      lastPlay: null,
    };
    g.teams[0].line.push(0);
    if (!g.quiet) addLog(g, 'info', `試合開始！ ${awayTeam.uni.name}（先攻） 対 ${homeTeam.uni.name}（後攻）`);
    return g;
  }

  function rnd(g) {
    // 乱数の状態は g.rs（数値）に持たせ、JSON 保存後も同じ続きから引けるようにする
    let t = (g.rs = (g.rs + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function addLog(g, type, text) {
    if (g.quiet) return;
    g.log.push({ i: g.inning, h: g.half, type, text });
    if (g.log.length > 400) g.log.splice(0, g.log.length - 400);
  }

  const offIdx = g => g.half;            // 0: 表＝先攻の攻撃
  const defIdx = g => 1 - g.half;
  function curBatter(g) { const t = g.teams[offIdx(g)]; return { team: t, idx: t.next, p: t.batters[t.next] }; }
  function curPitcher(g) { const t = g.teams[defIdx(g)]; return { team: t, idx: t.pIdx, p: t.pitchers[t.pIdx], st: t.pit[t.pIdx] }; }
  function pitcherPen(g) { const c = curPitcher(g); return fatiguePenalty(c.st.bf, c.p.sta); }
  function stamina(t, j) { return Math.max(0, 1 - t.pit[j].bf / t.pitchers[j].sta); }
  const inningLabel = g => `${g.inning}回${g.half ? '裏' : '表'}`;

  function scoreRun(g, runnerIdx, info, rbiTo, isHR) {
    if (g.over) return false;
    const off = g.teams[offIdx(g)], def = g.teams[defIdx(g)];
    off.runs++; off.line[off.line.length - 1]++;
    off.bat[runnerIdx].r++;
    if (rbiTo != null) off.bat[rbiTo].rbi++;
    const pj = info && info.p != null ? info.p : def.pIdx;
    def.pit[pj].r++;
    // 失策が絡んだ回は、その後の得点の一部を非自責にする（失策がなければ3アウト目だった分の近似）
    if (!(info && info.unearned) && !(g.errHalf && rnd(g) < 0.5)) def.pit[pj].er++;
    // サヨナラ
    if (g.half === 1 && g.inning >= 9 && off.runs > def.runs && !isHR) { g.over = true; g.walkoff = true; }
    return true;
  }

  function placeRunner(g, base, batterIdx, unearned) {
    g.bases[base] = batterIdx;
    g.baseInfo[base] = { p: g.teams[defIdx(g)].pIdx, unearned: !!unearned };
  }

  function batterName(g) { const b = curBatter(g).p; return `${b.slot}番 ${b.name}`; }

  // --- 打席の結果に応じた走者の処理 --------------------------------------
  function forceAdvance(g, batterIdx, unearned) {
    // 四死球・失策：押し出し方式で1つずつ進む
    let runs = 0;
    const off = offIdx(g);
    if (g.bases[0] != null) {
      if (g.bases[1] != null) {
        if (g.bases[2] != null) { runs++; scoreRun(g, g.bases[2], g.baseInfo[2], unearned ? null : batterIdx); }
        g.bases[2] = g.bases[1]; g.baseInfo[2] = g.baseInfo[1];
      }
      g.bases[1] = g.bases[0]; g.baseInfo[1] = g.baseInfo[0];
    }
    placeRunner(g, 0, batterIdx, unearned);
    return runs;
  }

  function spdOf(g, idx) { return g.teams[offIdx(g)].batters[idx].spd; }

  function advanceOnHit(g, kind, batterIdx) {
    let runs = 0;
    const twoOut = g.outs === 2;
    const b = g.bases.slice(), bi = g.baseInfo.slice();
    const nb = [null, null, null], ni = [null, null, null];
    const sc = (i) => { if (b[i] != null) { runs++; scoreRun(g, b[i], bi[i], batterIdx, kind === 'HR'); } };
    if (kind === 'HR') { sc(2); sc(1); sc(0); runs++; scoreRun(g, batterIdx, { p: g.teams[defIdx(g)].pIdx }, batterIdx, true); g.bases = nb; g.baseInfo = ni; checkHRWalkoff(g); return runs; }
    if (kind === 'T') { sc(2); sc(1); sc(0); nb[2] = batterIdx; ni[2] = { p: g.teams[defIdx(g)].pIdx }; }
    if (kind === 'D') {
      sc(2); sc(1);
      if (b[0] != null) {
        const p = clamp(0.34 + 0.08 * spdOf(g, b[0]) + (twoOut ? 0.18 : 0), 0.1, 0.9);
        if (rnd(g) < p) sc(0); else { nb[2] = b[0]; ni[2] = bi[0]; }
      }
      nb[1] = batterIdx; ni[1] = { p: g.teams[defIdx(g)].pIdx };
    }
    if (kind === 'S') {
      sc(2);
      if (b[1] != null) {
        const p = clamp(0.47 + 0.08 * spdOf(g, b[1]) + (twoOut ? 0.22 : 0), 0.2, 0.95);
        if (rnd(g) < p) sc(1); else { nb[2] = b[1]; ni[2] = bi[1]; }
      }
      if (b[0] != null) {
        const p = clamp(0.21 + 0.06 * spdOf(g, b[0]) + (twoOut ? 0.06 : 0), 0.05, 0.6);
        if (nb[2] == null && rnd(g) < p) { nb[2] = b[0]; ni[2] = bi[0]; } else { nb[1] = b[0]; ni[1] = bi[0]; }
      }
      nb[0] = batterIdx; ni[0] = { p: g.teams[defIdx(g)].pIdx };
    }
    if (!g.over) { g.bases = nb; g.baseInfo = ni; }
    return runs;
  }
  function checkHRWalkoff(g) {
    const off = g.teams[offIdx(g)], def = g.teams[defIdx(g)];
    if (g.half === 1 && g.inning >= 9 && off.runs > def.runs) { g.over = true; g.walkoff = true; }
  }

  function recordOut(g, n) {
    const def = g.teams[defIdx(g)];
    g.outs += n; def.pit[def.pIdx].outs += n;
  }

  // 凡打（ゴロ／フライ／ライナー）
  function ballInPlayOut(g, batterIdx) {
    const off = g.teams[offIdx(g)], def = g.teams[defIdx(g)];
    const st = off.bat[batterIdx];
    const r = rnd(g);
    const outsBefore = g.outs;
    let text = '', runs = 0;
    // 失策
    if (r < RUN.errRate) {
      def.errors++; g.errHalf = true;
      st.ab++;
      // 失策で出た走者・進塁で入った点は自責点にしない
      for (let i = 0; i < 3; i++) if (g.baseInfo[i]) g.baseInfo[i] = Object.assign({}, g.baseInfo[i]);
      let scored = 0;
      const b = g.bases.slice(), bi = g.baseInfo.slice();
      g.bases = [null, null, null]; g.baseInfo = [null, null, null];
      if (b[2] != null) { scored++; scoreRun(g, b[2], Object.assign({}, bi[2], { unearned: true }), null); }
      if (b[1] != null) { g.bases[2] = b[1]; g.baseInfo[2] = bi[1]; }
      if (b[0] != null) { g.bases[1] = b[0]; g.baseInfo[1] = bi[0]; }
      placeRunner(g, 0, batterIdx, true);
      const f = ['ショート', 'サード', 'セカンド', 'ファースト', 'レフト'][Math.floor(rnd(g) * 5)];
      return { code: 'E', text: `${f}の失策で出塁` + (scored ? `、${scored}点が入る` : ''), runs: scored };
    }
    const kind = rnd(g);
    const fieldersG = ['ショート', 'セカンド', 'サード', 'ファースト', 'ピッチャー'];
    const fieldersF = ['レフト', 'センター', 'ライト'];
    if (kind < RUN.gbShare) {
      const f = fieldersG[Math.floor(rnd(g) * fieldersG.length)];
      st.ab++;
      if (g.bases[0] != null && outsBefore < 2) {
        const pdp = clamp(RUN.dpBase - 0.05 * off.batters[batterIdx].spd, 0.12, 0.6);
        if (rnd(g) < pdp) {
          st.gidp++;
          recordOut(g, 2);
          const b = g.bases.slice(), bi = g.baseInfo.slice();
          g.bases = [null, null, null]; g.baseInfo = [null, null, null];
          if (g.outs < 3) {
            if (b[2] != null) { runs++; scoreRun(g, b[2], bi[2], null); }
            if (b[1] != null) { g.bases[2] = b[1]; g.baseInfo[2] = bi[1]; }
          }
          return { code: 'DP', text: `${f}ゴロ、併殺打` + (runs ? `（その間に${runs}点）` : ''), runs };
        }
        // 一塁走者は二塁へ（打者は一塁アウト、または野選気味に入れ替わり）
        const b = g.bases.slice(), bi = g.baseInfo.slice();
        const forceLead = b[1] != null && b[2] != null && rnd(g) < 0.5; // 満塁は本塁封殺も
        if (forceLead) {
          recordOut(g, 1);
          g.bases = [batterIdx, b[0], b[1]]; g.baseInfo = [{ p: def.pIdx }, bi[0], bi[1]];
          return { code: 'GO', text: `${f}ゴロ、本塁封殺`, runs: 0 };
        }
        recordOut(g, 1);
        const fc = rnd(g) < 0.35;   // 一塁走者が二塁で封殺され、打者が一塁に残る
        const nb = [null, null, null], ni = [null, null, null];
        if (fc) { nb[0] = batterIdx; ni[0] = { p: def.pIdx }; } else { nb[1] = b[0]; ni[1] = bi[0]; }
        if (b[1] != null) {
          // 二塁走者は押し出されて三塁へ、三塁走者は生還
          nb[2] = b[1]; ni[2] = bi[1];
          if (b[2] != null && g.outs < 3) { runs++; scoreRun(g, b[2], bi[2], batterIdx); }
        } else if (b[2] != null) { nb[2] = b[2]; ni[2] = bi[2]; }
        g.bases = nb; g.baseInfo = ni;
        if (fc) return { code: 'FC', text: `${f}ゴロ、二塁封殺` + (runs ? `、${runs}点` : ''), runs };
        return { code: 'GO', text: `${f}ゴロ、走者進塁` + (runs ? `、${runs}点` : ''), runs };
      }
      recordOut(g, 1);
      if (g.outs < 3) {
        const b = g.bases.slice(), bi = g.baseInfo.slice();
        if (b[2] != null && outsBefore < 2 && rnd(g) < clamp(0.40 + 0.06 * off.batters[b[2]].spd, 0.2, 0.8)) {
          runs++; scoreRun(g, b[2], bi[2], batterIdx); g.bases[2] = null; g.baseInfo[2] = null;
        }
        if (b[1] != null && g.bases[2] == null && rnd(g) < 0.55) { g.bases[2] = b[1]; g.baseInfo[2] = bi[1]; g.bases[1] = null; g.baseInfo[1] = null; }
      }
      return { code: 'GO', text: `${f}ゴロ` + (runs ? `の間に${runs}点` : ''), runs };
    }
    if (kind < RUN.gbShare + RUN.fbShare) {
      const f = fieldersF[Math.floor(rnd(g) * 3)];
      recordOut(g, 1);
      if (g.outs < 3 && g.bases[2] != null && outsBefore < 2) {
        const p = clamp(RUN.sfBase + 0.08 * off.batters[g.bases[2]].spd, 0.3, 0.92);
        if (rnd(g) < p) {
          st.sf++;
          scoreRun(g, g.bases[2], g.baseInfo[2], batterIdx);
          g.bases[2] = null; g.baseInfo[2] = null;
          if (g.bases[1] != null && rnd(g) < 0.3) { g.bases[2] = g.bases[1]; g.baseInfo[2] = g.baseInfo[1]; g.bases[1] = null; g.baseInfo[1] = null; }
          return { code: 'SF', text: `${f}への犠牲フライ、1点`, runs: 1 };
        }
      }
      st.ab++;
      if (g.outs < 3 && g.bases[1] != null && g.bases[2] == null && rnd(g) < 0.3) {
        g.bases[2] = g.bases[1]; g.baseInfo[2] = g.baseInfo[1]; g.bases[1] = null; g.baseInfo[1] = null;
      }
      return { code: 'FO', text: `${f}フライ`, runs: 0 };
    }
    st.ab++;
    recordOut(g, 1);
    const isLiner = rnd(g) < 0.5;
    if (isLiner && g.outs < 3 && rnd(g) < 0.06) {
      for (let i = 2; i >= 0; i--) if (g.bases[i] != null) { g.bases[i] = null; g.baseInfo[i] = null; recordOut(g, 1); return { code: 'DP', text: 'ライナー、飛び出した走者も戻れず併殺', runs: 0 }; }
    }
    return { code: 'LO', text: isLiner ? ['ショートライナー', 'セカンドライナー', 'サードライナー'][Math.floor(rnd(g) * 3)] : ['キャッチャーファウルフライ', '内野フライ'][Math.floor(rnd(g) * 2)], runs: 0 };
  }

  // --- 打席 -----------------------------------------------------------------
  function playPA(g, opt) {
    opt = opt || {};
    const off = g.teams[offIdx(g)], def = g.teams[defIdx(g)];
    const bi = off.next, b = off.batters[bi];
    const pj = def.pIdx, p = def.pitchers[pj];
    const pst = def.pit[pj], bst = off.bat[bi];
    const pen = fatiguePenalty(pst.bf, p.sta);
    const head = `${b.slot}番 ${b.name}`;
    pst.bf++; bst.pa++;
    let res;
    if (opt.ibb) {
      bst.bb++; pst.bb++;
      const runs = forceAdvance(g, bi);
      res = { code: 'IBB', text: '敬遠', runs };
    } else if (opt.bunt && g.outs < 2 && (g.bases[0] != null || g.bases[1] != null || g.bases[2] != null)) {
      res = bunt(g, bi);
    } else {
      const q = paProbs(b, p, pen, opt.power ? 'power' : null);
      let r = rnd(g), ev = 'OUT';
      for (const k of EV) { if (r < q[k]) { ev = k; break; } r -= q[k]; }
      if (ev === 'K') { bst.ab++; bst.k++; pst.k++; recordOut(g, 1); res = { code: 'K', text: rnd(g) < 0.75 ? '空振り三振' : '見逃し三振', runs: 0 }; }
      else if (ev === 'BB') { bst.bb++; pst.bb++; res = { code: 'BB', text: '四球', runs: forceAdvance(g, bi) }; }
      else if (ev === 'HBP') { bst.hbp++; pst.bb++; res = { code: 'HBP', text: '死球', runs: forceAdvance(g, bi) }; }
      else if (ev === 'OUT') { res = ballInPlayOut(g, bi); }
      else {
        bst.ab++; bst.h++; pst.h++; off.hits++;
        if (ev === 'D') bst.d++;
        if (ev === 'T') bst.t++;
        if (ev === 'HR') { bst.hr++; pst.hr++; }
        const pick = a => a[Math.floor(rnd(g) * a.length)];
        const where = ev === 'S' ? pick(['レフト前ヒット', 'センター前ヒット', 'ライト前ヒット', '三遊間を破るヒット', '一二塁間を破るヒット', '内野安打', 'センター返しのヒット']) :
          ev === 'D' ? pick(['レフト線', '左中間', '右中間', 'ライト線', 'センターオーバー']) + 'のツーベース' :
          ev === 'T' ? pick(['右中間', '左中間', 'ライト線']) + 'を破るスリーベース' :
          pick(['レフトスタンドへ', 'バックスクリーンへ', 'ライトスタンドへ', '左中間スタンドへ']);
        const before = off.runs;
        advanceOnHit(g, ev, bi);
        const runs = off.runs - before;
        let txt = where;
        if (ev === 'HR') txt += runs >= 4 ? '満塁ホームラン！！' : (runs > 1 ? `${runs}ランホームラン！` : 'ソロホームラン！');
        res = { code: ev, text: txt, runs };
      }
    }
    // 自責点の扱いを単純化：失策で出た走者の得点は scoreRun 側で非自責
    off.next = (bi + 1) % 9;
    const runsTxt = res.runs && !/点|ホームラン/.test(res.text) ? `、${res.runs}点` : '';
    g.lastPlay = { code: res.code, batter: bi, team: offIdx(g), runs: res.runs };
    g.events++;
    addLog(g, res.runs ? 'score' : (res.code === 'HR' ? 'score' : 'play'), `${head}：${res.text}${runsTxt}`);
    afterPlay(g);
    return res;
  }

  function bunt(g, bi) {
    const off = g.teams[offIdx(g)], def = g.teams[defIdx(g)];
    const st = off.bat[bi];
    const r = rnd(g);
    const b = g.bases.slice(), inf = g.baseInfo.slice();
    const spd = off.batters[bi].spd;
    if (r < 0.80 - 0.03 * spd) {
      // 送りバント成功
      st.sh++; recordOut(g, 1);
      g.bases = [null, null, null]; g.baseInfo = [null, null, null];
      let runs = 0;
      if (b[2] != null && g.outs < 3) { runs++; scoreRun(g, b[2], inf[2], bi); }
      if (b[1] != null) { g.bases[2] = b[1]; g.baseInfo[2] = inf[1]; }
      if (b[0] != null) { g.bases[1] = b[0]; g.baseInfo[1] = inf[0]; }
      return { code: 'SH', text: b[2] != null ? 'スクイズ成功！' : '送りバント成功', runs };
    }
    st.ab++;
    if (r < 0.93) {
      // 失敗：先の走者がアウト
      recordOut(g, 1);
      const lead = b[2] != null ? 2 : (b[1] != null ? 1 : 0);
      g.bases[lead] = null; g.baseInfo[lead] = null;
      // 後ろの走者は押し出しで進む
      if (lead >= 1 && g.bases[lead - 1] != null) { g.bases[lead] = g.bases[lead - 1]; g.baseInfo[lead] = g.baseInfo[lead - 1]; g.bases[lead - 1] = null; g.baseInfo[lead - 1] = null; }
      if (g.bases[0] == null) placeRunner(g, 0, bi);
      return { code: 'SHF', text: 'バント失敗、先の走者がアウト', runs: 0 };
    }
    st.h++; off.hits++; def.pit[def.pIdx].h++;
    const runs = forceAdvance(g, bi);
    return { code: 'BH', text: 'セーフティバント成功！内野安打', runs };
  }

  // 盗塁（一塁→二塁、二塁→三塁）
  function canSteal(g) {
    if (g.over) return false;
    return (g.bases[0] != null && g.bases[1] == null) || (g.bases[1] != null && g.bases[2] == null && g.bases[0] == null);
  }
  function steal(g) {
    if (!canSteal(g)) return null;
    const off = g.teams[offIdx(g)];
    const from = g.bases[0] != null && g.bases[1] == null ? 0 : 1;
    const ri = g.bases[from], runner = off.batters[ri];
    const p = clamp(RUN.stealBase + 0.07 * runner.spd - (from === 1 ? 0.05 : 0), 0.35, 0.95);
    const ok = rnd(g) < p;
    if (ok) {
      off.bat[ri].sb++;
      g.bases[from + 1] = ri; g.baseInfo[from + 1] = g.baseInfo[from]; g.bases[from] = null; g.baseInfo[from] = null;
      addLog(g, 'play', `${runner.name}、${from === 0 ? '二' : '三'}盗成功！`);
    } else {
      off.bat[ri].cs++;
      g.bases[from] = null; g.baseInfo[from] = null;
      recordOut(g, 1);
      addLog(g, 'play', `${runner.name}、${from === 0 ? '二' : '三'}盗失敗（盗塁死）`);
    }
    g.events++;
    afterPlay(g);
    return ok;
  }

  function changePitcher(g, teamIdx, to) {
    const t = g.teams[teamIdx];
    let j = to;
    if (j == null) { for (let k = 1; k < 4; k++) if (!t.pit[k].used) { j = k; break; } }
    if (j == null || t.pit[j].used) return false;
    t.pIdx = j; t.pit[j].used = true; t.usedP++; t.pit[j].order = t.usedP;
    addLog(g, 'change', `${t.uni.short}、投手交代：${t.pitchers[j].name}（${t.pitchers[j].role}）`);
    return true;
  }
  function availableRelievers(t) { const a = []; for (let k = 1; k < 4; k++) if (!t.pit[k].used) a.push(k); return a; }

  function afterPlay(g) {
    if (g.over) { finish(g); return; }
    if (g.outs >= 3) endHalf(g);
  }

  function endHalf(g) {
    const off = g.teams[offIdx(g)];
    off.lob += g.bases.filter(x => x != null).length;
    g.outs = 0; g.bases = [null, null, null]; g.baseInfo = [null, null, null]; g.errHalf = false;
    const away = g.teams[0], home = g.teams[1];
    if (g.half === 0) {
      if (g.inning >= 9 && home.runs > away.runs) { g.xBottom = true; g.over = true; finish(g); return; }
      g.half = 1; home.line.push(0);
      addLog(g, 'inning', `${g.inning}回裏`);
    } else {
      if (g.inning >= 9 && home.runs !== away.runs) { g.over = true; finish(g); return; }
      if (g.inning >= 12 && !g.noDraw) { g.over = true; finish(g); return; }
      if (g.inning >= 40) { g.over = true; finish(g); return; }  // 念のための打ち切り
      g.inning++; g.half = 0; away.line.push(0);
      addLog(g, 'inning', `${g.inning}回表`);
    }
    tiebreak(g);
  }

  // 引き分けなしの試合（トーナメント）：13回からは無死一・二塁で始めるタイブレーク
  function tiebreak(g) {
    if (!g.noDraw || g.inning < 13) return;
    const off = g.teams[offIdx(g)];
    const prev1 = (off.next + 8) % 9, prev2 = (off.next + 7) % 9;
    g.bases = [prev1, prev2, null];
    g.baseInfo = [{ p: g.teams[defIdx(g)].pIdx, unearned: true }, { p: g.teams[defIdx(g)].pIdx, unearned: true }, null];
    addLog(g, 'info', 'タイブレーク：無死一・二塁から');
  }

  function finish(g) {
    if (g.result) return;
    const away = g.teams[0], home = g.teams[1];
    const w = away.runs > home.runs ? 0 : home.runs > away.runs ? 1 : -1;
    g.result = { winner: w, runs: [away.runs, home.runs], innings: g.inning, walkoff: g.walkoff };
    // 勝ち投手・負け投手（簡易：各チームで最もアウトを取った投手を勝ち、失点の多い投手を負け）
    if (w >= 0) {
      const W = g.teams[w], L = g.teams[1 - w];
      const pickW = W.pit.map((s, i) => [s, i]).filter(x => x[0].used).sort((a, b) => (a[1] === 0 && a[0].outs >= 15 ? -1 : 0) - (b[1] === 0 && b[0].outs >= 15 ? -1 : 0) || b[0].outs - a[0].outs)[0];
      const pickL = L.pit.map((s, i) => [s, i]).filter(x => x[0].used).sort((a, b) => b[0].r - a[0].r)[0];
      g.result.wp = pickW ? pickW[1] : 0; g.result.lp = pickL ? pickL[1] : 0;
    }
    addLog(g, 'end', w < 0 ? `試合終了　${away.runs}－${home.runs} 引き分け` :
      `試合終了　${g.teams[w].uni.name} の勝利（${away.runs}－${home.runs}）${g.walkoff ? '　サヨナラ！' : ''}`);
  }

  // --- CPU の采配 ------------------------------------------------------------
  function cpuDefense(g) {
    const t = g.teams[defIdx(g)];
    const st = t.pit[t.pIdx], p = t.pitchers[t.pIdx];
    const f = st.bf / p.sta;
    const lead = t.runs - g.teams[offIdx(g)].runs;
    const rel = availableRelievers(t);
    if (rel.length) {
      // 抑え：9回以降、3点差以内でリード
      if (g.inning >= 9 && lead > 0 && lead <= 3 && rel.includes(3) && t.pIdx !== 3 && g.outs === 0 && g.bases.every(x => x == null)) { changePitcher(g, defIdx(g), 3); return; }
      if (f >= 1.0 || (f >= 0.85 && g.bases.some(x => x != null)) || (t.pIdx === 0 && st.r >= 5 && g.inning >= 3)) {
        const to = rel.filter(k => k !== 3 || g.inning >= 8 || rel.length === 1)[0];
        if (to != null) { changePitcher(g, defIdx(g), to); return; }
      }
    }
  }
  function cpuWantsIBB(g) {
    if (g.bases[0] != null || (g.bases[1] == null && g.bases[2] == null)) return false;
    if (g.inning < 7) return false;
    const off = g.teams[offIdx(g)], def = g.teams[defIdx(g)];
    const b = off.batters[off.next], nx = off.batters[(off.next + 1) % 9];
    const close = Math.abs(off.runs - def.runs) <= 2;
    return close && b.pow - nx.pow > 1.0 && b.pow > def.pitchers[def.pIdx].stf;
  }
  function cpuOffense(g) {
    const off = g.teams[offIdx(g)], def = g.teams[defIdx(g)];
    const b = off.batters[off.next];
    // 盗塁
    if (canSteal(g) && g.outs < 2) {
      const from = g.bases[0] != null && g.bases[1] == null ? 0 : 1;
      const r = off.batters[g.bases[from]];
      if (r.spd > 0.3 && rnd(g) < RUN.stealTry * (1 + r.spd) * (from === 1 ? 0.3 : 1)) return { steal: true };
    }
    // 送りバント：無死一塁（一二塁）、下位打線 or 終盤の接戦
    const diff = off.runs - def.runs;
    if (g.outs === 0 && g.bases[0] != null && g.bases[2] == null) {
      const late = g.inning >= 7 && diff >= -1 && diff <= 1;
      if ((b.slot >= 8 && rnd(g) < 0.45) || (late && b.slot !== 3 && b.slot !== 4 && rnd(g) < 0.6)) return { bunt: true };
    }
    return {};
  }

  // 1打席（または盗塁1回）進める。human の判断は opt で渡す
  // opt: { offense: 'normal'|'power'|'bunt', ibb: bool }
  function step(g, opt) {
    if (g.over) return null;
    opt = opt || {};
    const offHuman = g.teams[offIdx(g)].human && !opt.auto;
    const defHuman = g.teams[defIdx(g)].human && !opt.auto;
    if (!defHuman) cpuDefense(g);
    let ibb = defHuman ? !!opt.ibb : cpuWantsIBB(g);
    let po = {};
    if (offHuman) {
      po = { power: opt.offense === 'power', bunt: opt.offense === 'bunt' };
    } else {
      const c = cpuOffense(g);
      if (c.steal && !ibb) { steal(g); return { code: 'SB' }; }
      po = c;
    }
    return playPA(g, { ibb, power: po.power, bunt: po.bunt });
  }

  function simToEnd(g, opt) {
    let guard = 0;
    while (!g.over && guard++ < 2000) step(g, opt || { auto: true });
    return g;
  }

  // 勝率予想（事前シミュレーション）
  function winProb(teamA, teamB, n, seed, opts) {
    opts = opts || {};
    n = n || 400;
    let a = 0, b = 0, d = 0, ra = 0, rb = 0;
    let s = seed != null ? seed : 12345;
    for (let i = 0; i < n; i++) {
      const aHome = i % 2 === 1;
      const g = newGame(aHome ? teamB : teamA, aHome ? teamA : teamB, { seed: (s + i * 7919) >>> 0, quiet: true, noDraw: !!opts.noDraw });
      simToEnd(g);
      const rA = aHome ? g.teams[1].runs : g.teams[0].runs, rB = aHome ? g.teams[0].runs : g.teams[1].runs;
      ra += rA; rb += rB;
      if (rA > rB) a++; else if (rB > rA) b++; else d++;
    }
    return { a: a / n, b: b / n, draw: d / n, runsA: ra / n, runsB: rb / n, n };
  }

  // --- 集計（検証用） ---------------------------------------------------------
  function newAgg() { return { games: 0, teamGames: 0, pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, bb: 0, hbp: 0, k: 0, sf: 0, sh: 0, r: 0, sb: 0, cs: 0, gidp: 0, e: 0, outs: 0, er: 0 }; }
  function aggGame(agg, g) {
    agg.games++;
    for (const t of g.teams) {
      agg.teamGames++;
      for (const s of t.bat) { agg.pa += s.pa; agg.ab += s.ab; agg.h += s.h; agg.d += s.d; agg.t += s.t; agg.hr += s.hr; agg.bb += s.bb; agg.hbp += s.hbp; agg.k += s.k; agg.sf += s.sf; agg.sh += s.sh; agg.sb += s.sb; agg.cs += s.cs; agg.gidp += s.gidp; }
      agg.r += t.runs; agg.e += t.errors;
      for (const s of t.pit) { agg.outs += s.outs; agg.er += s.er; }
    }
  }
  function aggSummary(a) {
    const tb = a.h + a.d + 2 * a.t + 3 * a.hr;
    return {
      avg: a.h / a.ab, obp: (a.h + a.bb + a.hbp) / (a.ab + a.bb + a.hbp + a.sf), slg: tb / a.ab,
      ops: (a.h + a.bb + a.hbp) / (a.ab + a.bb + a.hbp + a.sf) + tb / a.ab,
      kPct: a.k / a.pa, bbPct: a.bb / a.pa, hbpPct: a.hbp / a.pa,
      hrPerGame: a.hr / a.teamGames, runsPerGame: a.r / a.teamGames,
      sbPerGame: a.sb / a.teamGames, sbPct: a.sb / Math.max(1, a.sb + a.cs),
      gidpPerGame: a.gidp / a.teamGames, sfPerGame: a.sf / a.teamGames, errPerGame: a.e / a.teamGames,
      era: a.er / Math.max(1, a.outs) * 27,
      hrPerPA: a.hr / a.pa, dPerPA: a.d / a.pa, tPerPA: a.t / a.pa, sPerPA: (a.h - a.d - a.t - a.hr) / a.pa,
    };
  }

  const API = {
    TARGET, BASE, CALIB, COEF, RUN, EFFECT, EFFECT_LABEL, ERA_SCALE,
    hashStr, makeRng, buildTeam, teamZ, paProbs, batterLine, pitcherLine, fatiguePenalty,
    newGame, step, playPA, steal, canSteal, changePitcher, availableRelievers, simToEnd, winProb,
    curBatter, curPitcher, stamina, inningLabel, offIdx, defIdx, cpuDefense,
    newAgg, aggGame, aggSummary,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.HL = API;
})(typeof window !== 'undefined' ? window : globalThis);
