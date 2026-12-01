/* 偏差値リーグ — 画面と操作 */
(function () {
'use strict';
const HL = window.HL;
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- 保存 ---------- */
const K = { set: 'hl.settings.v1', unis: 'hl.unis.v1', game: 'hl.game.v1', league: 'hl.league.v1' };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* noop */ } },
};

let unis = store.get(K.unis, null);
if (!Array.isArray(unis) || !unis.length) unis = HL.defaultUnis();
const S = Object.assign({ myId: 'd5', effect: 'std', mode: 'single', oppId: 'd6', side: 'home', leagueSel: [] }, store.get(K.set, {}));
let G = store.get(K.game, null);      // 進行中（または直近）の試合
let L = store.get(K.league, null);    // リーグ
let R = null;                          // 結果画面に出す試合
const ui = { screen: 'top', off: 'hit', def: 'normal', timer: null };

if (G && (!G.T || !G.line)) G = null;
const saveUnis = () => store.set(K.unis, unis);
const saveS = () => store.set(K.set, S);
const saveG = () => { if (G) store.set(K.game, G); else store.del(K.game); };
const saveL = () => { if (L) store.set(K.league, L); else store.del(K.league); };
const uniById = id => unis.find(u => u.id === id);
if (!uniById(S.myId)) S.myId = unis[0].id;

/* ---------- 画面切り替え ---------- */
const SCREENS = ['top', 'game', 'result', 'league'];
function show(name) {
  if (name !== 'game') stopAuto();
  ui.screen = name;
  for (const n of SCREENS) $('#scr-' + n).hidden = n !== name;
  render();
  window.scrollTo(0, 0);
}
function render() {
  ({ top: renderTop, game: renderGame, result: renderResult, league: renderLeague })[ui.screen]();
}

/* ---------- トップ ---------- */
const barW = h => Math.max(4, Math.min(100, (h - 35) / 45 * 100));
const EFFECT_DESC = { soft: '番狂わせ多め', std: 'ほどよく', hard: '格差そのまま' };

function renderTop() {
  const mine = uniById(S.myId);
  const sorted = unis.slice().sort((a, b) => b.h - a.h || a.name.localeCompare(b.name, 'ja'));
  let h = `<header class="brand"><h1>偏差値<em>リーグ</em></h1><p>大学の偏差値が、そのままチームの強さ。</p></header>`;
  if (G && !G.over) {
    h += `<div class="resume"><p>試合の途中です<br><b>${esc(G.T[0].short)} ${G.score[0]}−${G.score[1]} ${esc(G.T[1].short)}</b>（${HL.innLabel(G)}）</p>
      <button class="btn primary" data-act="resume">再開</button></div>`;
  }
  h += `<div class="panel"><h2>自分の大学 <small>名前をタップで選択／数字で偏差値を変更</small></h2>
    <div class="mine"><div class="nm">${esc(mine.name)}</div><div class="hv">${mine.h}</div></div>
    <ul class="unilist">${sorted.map(u => `<li class="uni${u.id === S.myId ? ' on' : ''}">
      <button class="pick" data-act="pick" data-id="${u.id}"><span class="n"><span>${esc(u.name)}</span>${u.id === S.myId ? '<span class="tag">自分</span>' : ''}</span><span class="bar"><i style="width:${barW(u.h)}%"></i></span></button>
      <input type="number" inputmode="numeric" min="30" max="80" step="1" value="${u.h}" data-hid="${u.id}" aria-label="${esc(u.name)}の偏差値">
      <button class="mini" data-act="roster" data-id="${u.id}">選手</button></li>`).join('')}</ul>
    <div class="addrow"><input id="addName" placeholder="大学名" maxlength="16" aria-label="追加する大学名"><input id="addH" type="number" inputmode="numeric" placeholder="偏差値" min="30" max="80" aria-label="追加する大学の偏差値"><button data-act="add">追加</button></div>
    <button class="linkbtn" data-act="resetUnis">大学一覧と偏差値を初期値に戻す</button>
  </div>`;
  h += `<div class="panel"><h2>偏差値の効き</h2><div class="seg">${['soft', 'std', 'hard'].map(k =>
    `<button data-act="effect" data-v="${k}" class="${S.effect === k ? 'on' : ''}">${HL.EFFECT_LABEL[k]}<small>${EFFECT_DESC[k]}</small></button>`).join('')}</div>
    <p class="hint">「露骨」ほど偏差値の高い大学が順当に勝ちます。「控えめ」なら下剋上も珍しくありません。</p></div>`;
  h += `<div class="panel"><h2>モード</h2><div class="seg">
      <button data-act="mode" data-v="single" class="${S.mode === 'single' ? 'on' : ''}">1試合</button>
      <button data-act="mode" data-v="league" class="${S.mode === 'league' ? 'on' : ''}">リーグ戦</button></div>`;
  if (S.mode === 'single') {
    const opps = sorted.filter(u => u.id !== S.myId);
    if (!opps.some(u => u.id === S.oppId)) S.oppId = opps[0] && opps[0].id;
    const opp = uniById(S.oppId);
    const d = opp ? Math.round((mine.h - opp.h) * 10) / 10 : 0;
    h += `<div class="field-label">対戦相手</div>
      <select class="sel" id="oppSel" aria-label="対戦相手">${opps.map(u => `<option value="${u.id}"${u.id === S.oppId ? ' selected' : ''}>${esc(u.name)}（${u.h}）</option>`).join('')}</select>
      <p class="hint">偏差値差 ${d > 0 ? '+' : ''}${d}　${d >= 5 ? '（格下相手）' : d <= -5 ? '（格上相手。下剋上のチャンス）' : '（ほぼ互角）'}</p>
      <div class="field-label">攻撃の順番</div>
      <div class="seg"><button data-act="side" data-v="home" class="${S.side === 'home' ? 'on' : ''}">後攻<small>裏の攻撃</small></button>
      <button data-act="side" data-v="away" class="${S.side === 'away' ? 'on' : ''}">先攻<small>表の攻撃</small></button></div>
      <div style="margin-top:14px"><button class="btn primary" data-act="startSingle"${opp ? '' : ' disabled'}>プレイボール</button></div>`;
  } else {
    if (L) {
      h += `<div class="resume"><p>${L.done ? '前回のリーグは全日程終了' : `開催中のリーグ：第${L.round + 1}節／全${L.schedule.length}節`}</p>
        <button class="btn primary" data-act="openLeague">${L.done ? '結果' : '再開'}</button></div>`;
    }
    S.leagueSel = S.leagueSel.filter(id => id !== S.myId && uniById(id));
    const n = S.leagueSel.length + 1;
    h += `<div class="field-label">参加校を選ぶ（自分を含めて3〜8校・いま<b>${n}</b>校）</div>
      <div class="chips"><button class="chip on" disabled>${esc(mine.short || HL.shortName(mine.name))}<span class="h">${mine.h}</span></button>
      ${sorted.filter(u => u.id !== S.myId).map(u => `<button class="chip${S.leagueSel.includes(u.id) ? ' on' : ''}" data-act="lsel" data-id="${u.id}">${esc(u.short || HL.shortName(u.name))}<span class="h">${u.h}</span></button>`).join('')}</div>
      <p class="hint">総当たり2回戦（ホームとビジターを入れ替えて2回対戦）。${L && !L.done ? '新しく始めると開催中のリーグは上書きされます。' : ''}</p>
      <div style="margin-top:12px"><button class="btn primary" data-act="startLeague"${n >= 3 && n <= 8 ? '' : ' disabled'}>リーグ開幕</button></div>`;
  }
  h += `</div>`;
  $('#scr-top').innerHTML = h;
}

/* ---------- 試合画面 ---------- */
function lineTable(g, cls) {
  const N = Math.max(9, g.inning);
  let h = `<table class="${cls}"><thead><tr><th></th>`;
  for (let i = 1; i <= N; i++) h += `<th>${i}</th>`;
  h += `<th class="rhe">R</th><th class="rhe">H</th><th class="rhe">E</th></tr></thead><tbody>`;
  for (let s = 0; s < 2; s++) {
    h += `<tr><td class="tm${g.user === s ? ' me' : ''}">${esc(g.T[s].short)}</td>`;
    for (let i = 0; i < N; i++) {
      const v = g.line[s][i];
      const cur = !g.over && i === g.inning - 1 && s === g.half;
      h += `<td class="${cur ? 'cur' : ''}">${v === undefined ? '' : v}</td>`;
    }
    h += `<td class="rhe R">${g.score[s]}</td><td class="rhe">${g.hits[s]}</td><td class="rhe">${g.errors[s]}</td></tr>`;
  }
  return h + '</tbody></table>';
}
function diamondSVG(g) {
  const T = g.T[g.half], B = g.bases;
  const pos = [[110, 56], [66, 16], [22, 56]];
  const lab = [[110, 80], [66, 42], [22, 80]];
  let h = `<svg class="diamond" viewBox="0 0 132 108" role="img" aria-label="走者：${B.map((x, i) => x != null ? ['一塁', '二塁', '三塁'][i] : '').filter(Boolean).join('・') || 'なし'}">
    <path class="grass" d="M66 8 L120 56 L66 104 L12 56 Z"/>
    <path class="path" d="M66 96 L110 56 L66 16 L22 56 Z"/>
    <rect class="home" x="60" y="90" width="12" height="12" transform="rotate(45 66 96)"/>`;
  for (let i = 0; i < 3; i++) {
    const [x, y] = pos[i];
    h += `<rect class="base${B[i] != null ? ' on' : ''}" x="${x - 8}" y="${y - 8}" width="16" height="16" transform="rotate(45 ${x} ${y})"/>`;
    if (B[i] != null && !g.over) h += `<text x="${lab[i][0]}" y="${lab[i][1]}" text-anchor="middle">${esc(T.bat[B[i]].fam)}</text>`;
  }
  return h + '</svg>';
}
function staminaClass(r) { return r < 0.25 ? 'low' : r < 0.5 ? 'mid' : ''; }
function renderGame() {
  const g = G;
  if (!g) { show('top'); return; }
  const s = g.half, f = 1 - s;
  const ctx = g.ctx && g.ctx.league ? `リーグ戦 第${g.ctx.round + 1}節` : '1試合';
  let h = `<div class="board">
    <div class="board-top"><span class="inn">${g.over ? '試合終了' : HL.innLabel(g)}</span><span>${ctx}・偏差値の効き：${HL.EFFECT_LABEL[g.effect]}</span></div>
    <div class="sbwrap">${lineTable(g, 'sb')}</div>
    <div class="field-row"><div class="lamps">
      <div class="row"><b>OUT</b><span class="lamp${g.outs >= 1 && !g.over ? ' on' : ''}"></span><span class="lamp${g.outs >= 2 && !g.over ? ' on' : ''}"></span></div>
      <div class="sit">${g.over ? esc(g.result.winner < 0 ? '引き分け' : g.T[g.result.winner].short + 'の勝利') : `攻撃：${esc(g.T[s].short)}${g.user === s ? '（あなた）' : ''}`}</div>
    </div>${diamondSVG(g)}</div></div>`;

  const bi = g.bat[s], b = g.T[s].bat[bi], bst = g.bs[s][bi];
  const pi = g.cur[f], p = g.T[f].pit[pi], ps = g.ps[f][pi];
  const pen = HL.fatiguePen(p, ps.used), rem = Math.max(0, 1 - ps.used / p.sta);
  const effStuff = Math.round(p.stuff - pen);
  h += `<div class="cards">
    <div class="card"><div class="lbl"><span>打者</span><span>${esc(g.T[s].short)}</span></div>
      <div class="who">${b.order}番 ${esc(b.fam)} ${esc(b.giv)}<small>${HL.POS_NAME[b.pos]}</small></div>
      <div class="stats"><span>ミート</span><span class="v">${b.con}</span><span>パワー</span><span class="v">${b.pow}</span><span>走力</span><span class="v">${b.spd}</span></div>
      <div class="today">今日：${HL.statLine(bst)}</div></div>
    <div class="card"><div class="lbl"><span>投手</span><span>${esc(g.T[f].short)}</span></div>
      <div class="who">${esc(p.fam)} ${esc(p.giv)}<small>${p.role}</small></div>
      <div class="stats"><span>球威</span><span class="v${pen >= 1 ? ' low' : ''}">${effStuff}${pen >= 1 ? `<small>（${p.stuff}）</small>` : ''}</span><span>制球</span><span class="v">${p.ctl}</span></div>
      <div class="gauge" role="meter" aria-label="スタミナ" aria-valuenow="${Math.round(rem * 100)}" aria-valuemin="0" aria-valuemax="100"><i class="${staminaClass(rem)}" style="width:${rem * 100}%"></i></div>
      <div class="today">スタミナ ${Math.round(rem * 100)}%・${ps.bf}人 ${ps.h}安 ${ps.r}失点 ${ps.k}K</div></div>
  </div>`;

  if (!g.over && g.user != null) {
    if (ui.timer) {
      h += `<div class="tactics"><h3>オート進行中 <small>監督代行（CPU）が両軍を采配</small></h3></div>`;
    } else if (g.user === s) {
      const st = HL.canSteal(g);
      const tip = { hit: 'ふつうに打たせる', power: '本塁打が増えるが三振も増える', bunt: '走者を進める。走者なしならセーフティ' }[ui.off];
      h += `<div class="tactics"><h3>攻撃の采配 <small>${tip}</small></h3><div class="seg">
        <button data-act="off" data-v="hit" class="${ui.off === 'hit' ? 'on' : ''}">打て</button>
        <button data-act="off" data-v="power" class="${ui.off === 'power' ? 'on' : ''}">強振</button>
        <button data-act="off" data-v="bunt" class="${ui.off === 'bunt' ? 'on' : ''}">バント</button>
        <button data-act="steal"${st == null ? ' disabled' : ''}>盗塁<small>${st == null ? '—' : st === 0 ? '二盗' : '三盗'}</small></button></div></div>`;
    } else {
      const av = HL.availablePitchers(g, f);
      const tip = { normal: 'ふつうに勝負', ibb: 'この打者を歩かせる' }[ui.def];
      h += `<div class="tactics"><h3>守備の采配 <small>${tip}</small></h3><div class="seg">
        <button data-act="def" data-v="normal" class="${ui.def === 'normal' ? 'on' : ''}">通常</button>
        <button data-act="def" data-v="ibb" class="${ui.def === 'ibb' ? 'on' : ''}">敬遠</button>
        <button data-act="pchange"${av.length ? '' : ' disabled'}>継投<small>残り${av.length}人</small></button></div></div>`;
    }
  }
  h += `<div class="controls">`;
  if (!g.over) {
    h += `<button class="btn primary" data-act="next"${ui.timer ? ' disabled' : ''}>次の打席 ▶</button>
      <div class="btn-row"><button class="btn${ui.timer ? ' running' : ''}" data-act="auto">${ui.timer ? '■ 停止' : 'オート進行'}</button>
      <button class="btn" data-act="skip">試合終了まで飛ばす</button></div>`;
  } else {
    h += `<button class="btn primary" data-act="toResult">試合結果を見る</button>`;
  }
  h += `<button class="btn warn" data-act="quit">${g.ctx && g.ctx.league ? 'リーグ画面へ' : 'トップに戻る'}${g.over ? '' : '（試合は保存されます）'}</button></div>`;
  h += `<div class="log"><h3>実況</h3><ol>${g.log.map(e => `<li class="${e.c}"><span class="i">${esc(e.i)}</span><span class="t">${esc(e.t)}</span></li>`).join('')}</ol></div>`;
  $('#scr-game').innerHTML = h;
}

function afterStep() {
  if (G && G.over) onGameOver(G);
  saveG();
  if (ui.screen === 'game') renderGame();
}
function stopAuto() { if (ui.timer) { clearInterval(ui.timer); ui.timer = null; } }
function onGameOver(g) {
  stopAuto();
  if (g.ctx && g.ctx.league && !g.ctx.recorded && L && L.created === g.ctx.lid && L.round === g.ctx.round && !L.done) {
    finishRound({ a: g.T[0].id, h: g.T[1].id, as: g.score[0], hs: g.score[1], wo: g.walkoff });
    g.ctx.recorded = true;
  }
}

/* ---------- 結果（スポーツ新聞） ---------- */
function ipText(outs) { return `${Math.floor(outs / 3)}回${outs % 3 ? `${outs % 3}/3` : ''}`; }
function article(g) {
  const r = g.result, [a, hh] = g.score, out = [];
  if (r.winner < 0) {
    out.push(`${g.T[0].name}と${g.T[1].name}の一戦は延長12回でも決着がつかず、${a}−${hh}の引き分けに終わった。`);
  } else {
    const W = g.T[r.winner], Lt = g.T[1 - r.winner];
    out.push(`偏差値${W.h}の${W.name}が、偏差値${Lt.h}の${Lt.name}を${g.score[r.winner]}−${g.score[1 - r.winner]}で下した。`);
  }
  if (r.mvp) {
    const T = g.T[r.mvp.side], b = T.bat[r.mvp.idx], st = g.bs[r.mvp.side][r.mvp.idx];
    if (st.h || st.rbi) out.push(`${T.short}は${b.order}番・${b.fam}が${HL.statLine(st)}と躍動した。`);
  }
  const hr = g.bs[0].concat(g.bs[1]).reduce((t, x) => t + x.hr, 0);
  if (hr) out.push(`両軍あわせて${hr}本のアーチが飛び出した。`);
  if (r.winner >= 0) {
    const ws = r.winner, ps = g.ps[ws];
    let best = 0; ps.forEach((x, i) => { if (x.outs > ps[best].outs) best = i; });
    const p = g.T[ws].pit[best];
    out.push(`投げては${p.role}の${p.fam}が${ipText(ps[best].outs)}を${ps[best].r}失点${ps[best].k ? `、${ps[best].k}奪三振` : ''}。`);
    if (r.diff <= -3) out.push(`偏差値差${-r.diff}をはね返す、まさに下剋上の一勝となった。`);
    else if (r.diff >= 8) out.push('偏差値の差が、そのままスコアに表れた格好だ。');
    if (g.walkoff) out.push('最後はサヨナラで試合を決め、ベンチから選手が飛び出した。');
  }
  return out.join('');
}
function boxScore(g, s) {
  const T = g.T[s];
  let h = `<div class="box-wrap"><table class="box"><caption>${esc(T.short)}</caption><thead><tr><th>打順</th><th>守</th><th class="nm">選手</th><th>打数</th><th>安打</th><th>本塁</th><th>打点</th><th>四死</th><th>三振</th></tr></thead><tbody>`;
  T.bat.forEach((b, i) => { const x = g.bs[s][i]; h += `<tr><td>${b.order}</td><td>${b.pos}</td><td class="nm">${esc(b.fam)}</td><td>${x.ab}</td><td>${x.h}</td><td>${x.hr}</td><td>${x.rbi}</td><td>${x.bb}</td><td>${x.k}</td></tr>`; });
  h += `</tbody></table><table class="box"><thead><tr><th class="nm">投手</th><th>回</th><th>打者</th><th>安打</th><th>失点</th><th>三振</th><th>四死</th></tr></thead><tbody>`;
  T.pit.forEach((p, i) => { const x = g.ps[s][i]; if (!x.on) return; h += `<tr><td class="nm">${esc(p.fam)}（${p.role}）</td><td>${ipText(x.outs)}</td><td>${x.bf}</td><td>${x.h}</td><td>${x.r}</td><td>${x.k}</td><td>${x.bb}</td></tr>`; });
  return h + '</tbody></table></div>';
}
function renderResult() {
  const g = R;
  if (!g || !g.result) { show('top'); return; }
  const r = g.result, now = new Date();
  const date = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日（${'日月火水木金土'[now.getDay()]}）`;
  const hl = esc(r.headline).replace(/^(下剋上！|劇的サヨナラ勝ち！|格の違い)/, '<span class="r">$1</span>');
  const kick = g.ctx && g.ctx.league ? `偏差値リーグ 第${g.ctx.round + 1}節` : '大学野球';
  let h = `<article class="paper">
    <div class="masthead"><div class="title">偏差値スポーツ</div><div class="date">${date}<br>${kick}</div></div>
    ${r.tags.length ? r.tags.map((t, i) => `<span class="kicker${i ? ' alt' : ''}">${esc(t)}</span> `).join('') : `<span class="kicker alt">${esc(kick)}</span>`}
    <h1 class="hl">${hl}</h1>
    <p class="subhl">${esc(r.sub)}</p>
    <div class="sbmini-wrap">${lineTable(g, 'sbmini')}</div>`;
  if (r.mvp) {
    const T = g.T[r.mvp.side], b = T.bat[r.mvp.idx], st = g.bs[r.mvp.side][r.mvp.idx];
    h += `<div class="mvp"><div class="badge">MVP</div><div><div class="nm">${esc(T.short)}　${esc(b.fam)} ${esc(b.giv)}</div>
      <div class="ln">${b.order}番・${HL.POS_NAME[b.pos]}　${HL.statLine(st)}</div></div></div>`;
  }
  h += `<p class="article">${esc(article(g))}</p>
    <details><summary style="margin-top:10px;cursor:pointer;font-weight:700">詳しい成績</summary>${boxScore(g, 0)}${boxScore(g, 1)}</details>
  </article><div class="result-actions">`;
  if (g.ctx && g.ctx.league) h += `<button class="btn primary" data-act="openLeague">リーグに戻る</button>`;
  else h += `<button class="btn primary" data-act="again">もう一度（同じ対戦）</button><button class="btn" data-act="home">トップへ</button>`;
  h += `<button class="btn warn" data-act="backGame">試合の実況を見返す</button></div>`;
  $('#scr-result').innerHTML = h;
}

/* ---------- リーグ ---------- */
function teamShort(id) { const u = uniById(id); return u ? (u.short || HL.shortName(u.name)) : '?'; }
function finishRound(myRes) {
  const games = L.schedule[L.round], res = [];
  for (const [a, h] of games) {
    if (myRes && myRes.a === a && myRes.h === h) { res.push(myRes); continue; }
    const g = HL.newGame(uniById(a), uniById(h), { effect: S.effect });
    HL.simToEnd(g);
    res.push({ a, h, as: g.score[0], hs: g.score[1], wo: g.walkoff });
  }
  L.results.push(res);
  L.round++;
  if (L.round >= L.schedule.length) L.done = true;
  saveL();
}
function leagueValid() {
  return L && Array.isArray(L.teams) && L.teams.every(id => uniById(id));
}
function gameRow(r, my) {
  const me = r.a === my || r.h === my;
  const aw = r.as > r.hs, hw = r.hs > r.as;
  return `<li class="${me ? 'me' : ''}"><span class="a${aw ? ' w' : ''}">${esc(teamShort(r.a))}</span>
    <span class="sc">${r.as}−${r.hs}<small>${r.as === r.hs ? '引き分け' : r.wo ? 'サヨナラ' : ''}</small></span>
    <span class="h${hw ? ' w' : ''}">${esc(teamShort(r.h))}</span></li>`;
}
function renderLeague() {
  if (!L) { show('top'); return; }
  if (!leagueValid()) {
    $('#scr-league').innerHTML = `<div class="panel"><h2>リーグを続けられません</h2><p class="hint">参加校が大学一覧から削除されました。</p>
      <button class="btn" data-act="dropLeague">リーグを終了する</button><button class="btn" data-act="home">トップへ</button></div>`;
    return;
  }
  const total = L.schedule.length, st = HL.standings(L);
  let h = `<div class="lg-head"><h1>偏差値リーグ戦</h1><div class="rnd">${L.done ? '全日程終了' : `第${L.round + 1}節 ／ 全${total}節`}</div></div>`;
  if (L.done) {
    const c = st[0], mine = c.id === L.my;
    h += `<div class="champ"><div class="k">CHAMPION</div><div class="nm">${esc(uniById(c.id).name)}</div>
      <p>${c.w}勝${c.l}敗${c.d}分　偏差値${uniById(c.id).h}${mine ? '<br><b style="color:var(--lamp)">祝・優勝！ あなたの大学が頂点に立ちました</b>' : ''}</p></div>`;
  }
  h += `<div class="panel"><h2>順位表</h2><table class="stand"><thead><tr><th></th><th style="text-align:left">大学</th><th>勝</th><th>敗</th><th>分</th><th>勝率</th><th>差</th><th>得失</th></tr></thead><tbody>
    ${st.map((x, i) => `<tr class="${x.id === L.my ? 'me' : ''}"><td class="rk">${i + 1}</td><td class="tm">${esc(teamShort(x.id))}</td><td>${x.w}</td><td>${x.l}</td><td>${x.d}</td>
      <td>${x.w + x.l ? x.pct.toFixed(3).replace(/^0/, '') : '---'}</td><td>${i === 0 || x.gb === 0 ? '-' : x.gb}</td><td>${x.diff > 0 ? '+' : ''}${x.diff}</td></tr>`).join('')}
    </tbody></table></div>`;
  if (!L.done) {
    const games = L.schedule[L.round];
    const myg = games.find(([a, b]) => a === L.my || b === L.my);
    h += `<div class="panel"><h2>第${L.round + 1}節の対戦</h2>`;
    if (myg) {
      const resumable = G && !G.over && G.ctx && G.ctx.league && G.ctx.lid === L.created && G.ctx.round === L.round;
      h += `<div class="myplay"><div class="vs">${esc(teamShort(myg[0]))}（先攻） vs ${esc(teamShort(myg[1]))}（後攻）</div>`;
      if (resumable) h += `<button class="btn primary" data-act="resume">試合を再開（${HL.innLabel(G)}）</button>`;
      else h += `<button class="btn primary" data-act="lplay">采配して戦う</button><button class="btn" data-act="lwatch">結果だけ見る</button>`;
      h += `</div>`;
    } else {
      h += `<p class="hint">この節はあなたの大学の試合がありません（休み）。</p><button class="btn primary" data-act="ladvance">この節を進める</button>`;
    }
    const others = games.filter(g => g !== myg);
    if (others.length) h += `<p class="hint">ほかの試合（自動で処理されます）</p><ul class="games">${others.map(([a, b]) =>
      `<li><span class="a">${esc(teamShort(a))}</span><span class="sc">vs</span><span class="h">${esc(teamShort(b))}</span></li>`).join('')}</ul>`;
    h += `</div>`;
  }
  if (L.results.length) {
    const last = L.results[L.results.length - 1];
    h += `<div class="panel"><h2>第${L.results.length}節の結果</h2><ul class="games">${last.map(r => gameRow(r, L.my)).join('')}</ul></div>`;
  }
  h += `<div style="margin-top:14px"><button class="btn" data-act="home">トップへ</button>
    <button class="btn warn" data-act="dropLeague">${L.done ? 'このリーグを片付ける' : 'リーグをやめる'}</button></div>`;
  $('#scr-league').innerHTML = h;
}
function startLeagueGame(watch) {
  const [a, b] = L.schedule[L.round].find(([x, y]) => x === L.my || y === L.my);
  G = HL.newGame(uniById(a), uniById(b), { user: a === L.my ? 0 : 1, effect: S.effect, ctx: { league: true, lid: L.created, round: L.round } });
  ui.off = 'hit'; ui.def = 'normal';
  if (watch) {
    HL.simToEnd(G); onGameOver(G); saveG();
    R = G; show('result');
  } else { saveG(); show('game'); }
}

/* ---------- モーダル ---------- */
function openModal(html) { const m = $('#modal'); m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; m.hidden = false; }
function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; }
function rosterModal(id) {
  const u = uniById(id); if (!u) return;
  const T = HL.buildTeam(u);
  openModal(`<h2>${esc(u.name)}　<span style="font-family:var(--f-led);color:var(--lamp)">偏差値${u.h}</span></h2>
    <table class="ptable"><thead><tr><th>打順</th><th>守</th><th style="text-align:left">野手</th><th>ミート</th><th>パワー</th><th>走力</th><th>守備</th></tr></thead><tbody>
    ${T.bat.map(b => `<tr><td>${b.order}</td><td>${b.pos}</td><td class="nm">${esc(b.fam)} ${esc(b.giv)}</td><td><span class="v">${b.con}</span></td><td><span class="v">${b.pow}</span></td><td><span class="v">${b.spd}</span></td><td><span class="v">${b.def}</span></td></tr>`).join('')}
    </tbody></table>
    <table class="ptable"><thead><tr><th>役割</th><th style="text-align:left">投手</th><th>球威</th><th>制球</th><th>スタミナ</th></tr></thead><tbody>
    ${T.pit.map(p => `<tr><td>${p.role}</td><td class="nm">${esc(p.fam)} ${esc(p.giv)}</td><td><span class="v">${p.stuff}</span></td><td><span class="v">${p.ctl}</span></td><td><span class="v">${p.sta}</span></td></tr>`).join('')}
    </tbody></table>
    <p class="hint">選手は大学名から毎回同じ顔ぶれで作られます。能力は偏差値に連動します。</p>
    ${id.startsWith('c') ? `<button class="btn warn" data-act="delUni" data-id="${id}">この大学を削除</button>` : ''}
    <button class="btn" data-act="closeModal" style="margin-top:10px">閉じる</button>`);
}
/* ブラウザの confirm/alert の代わりに画面内のダイアログを使う */
function ask(msg, act, id) {
  openModal(`<h2>確認</h2><p>${esc(msg)}</p><div class="btn-row">
    <button class="btn" data-act="closeModal">やめる</button>
    <button class="btn primary" data-act="${act}" data-ok="1"${id ? ` data-id="${esc(id)}"` : ''}>はい</button></div>`);
}
function notice(msg) {
  openModal(`<p>${esc(msg)}</p><button class="btn" data-act="closeModal">OK</button>`);
}
function pitcherModal() {
  const f = 1 - G.half, av = HL.availablePitchers(G, f);
  openModal(`<h2>継投：誰を出す？</h2>${av.map(i => {
    const p = G.T[f].pit[i];
    return `<button class="pchoice" data-act="dopitch" data-i="${i}"><b>${esc(p.fam)} ${esc(p.giv)}</b><span>${p.role}</span><span>球威 ${p.stuff}・制球 ${p.ctl}</span><span>スタミナ ${p.sta}</span></button>`;
  }).join('')}<p class="hint">一度降りた投手は再登板できません。</p><button class="btn" data-act="closeModal">やめる</button>`);
}

/* ---------- 操作 ---------- */
const ACT = {
  pick(el) { S.myId = el.dataset.id; S.leagueSel = S.leagueSel.filter(x => x !== S.myId); saveS(); renderTop(); },
  roster(el) { rosterModal(el.dataset.id); },
  closeModal() { closeModal(); },
  add() {
    const name = $('#addName').value.trim().slice(0, 16);
    let h = Number($('#addH').value);
    if (!name) { $('#addName').focus(); return; }
    if (unis.some(u => u.name === name)) { notice('同じ名前の大学がすでにあります'); return; }
    if (!isFinite(h) || h <= 0) h = 50;
    h = Math.max(30, Math.min(80, Math.round(h)));
    unis.push({ id: 'c' + Date.now().toString(36), name, short: HL.shortName(name), h });
    saveUnis(); renderTop();
  },
  delUni(el) {
    const id = el.dataset.id, u = uniById(id);
    if (!u) return;
    if (!el.dataset.ok) { ask(`${u.name}を削除しますか？`, 'delUni', id); return; }
    unis = unis.filter(x => x.id !== id);
    if (S.myId === id) S.myId = unis[0].id;
    S.leagueSel = S.leagueSel.filter(x => x !== id);
    saveUnis(); saveS(); closeModal(); renderTop();
  },
  resetUnis(el) {
    if (!el.dataset.ok) { ask('大学一覧と偏差値を初期値に戻しますか？（追加した大学は消えます）', 'resetUnis'); return; }
    closeModal();
    unis = HL.defaultUnis();
    if (!uniById(S.myId)) S.myId = 'd5';
    saveUnis(); saveS(); renderTop();
  },
  effect(el) { S.effect = el.dataset.v; saveS(); renderTop(); },
  mode(el) { S.mode = el.dataset.v; saveS(); renderTop(); },
  side(el) { S.side = el.dataset.v; saveS(); renderTop(); },
  lsel(el) {
    const id = el.dataset.id, i = S.leagueSel.indexOf(id);
    if (i >= 0) S.leagueSel.splice(i, 1);
    else if (S.leagueSel.length < 7) S.leagueSel.push(id);
    else { notice('参加できるのは自分を含めて8校までです'); return; }
    saveS(); renderTop();
  },
  startSingle() {
    const me = uniById(S.myId), opp = uniById(S.oppId);
    if (!me || !opp) return;
    const away = S.side === 'away' ? me : opp, home = S.side === 'away' ? opp : me;
    G = HL.newGame(away, home, { user: S.side === 'away' ? 0 : 1, effect: S.effect });
    ui.off = 'hit'; ui.def = 'normal';
    saveG(); show('game');
  },
  startLeague(el) {
    const ids = [S.myId].concat(S.leagueSel.filter(id => uniById(id) && id !== S.myId)).slice(0, 8);
    if (ids.length < 3) return;
    if (L && !L.done && !el.dataset.ok) { ask('開催中のリーグを終了して、新しいリーグを始めますか？', 'startLeague'); return; }
    closeModal();
    L = { teams: ids, my: S.myId, schedule: HL.makeSchedule(ids), round: 0, results: [], done: false, created: Date.now() };
    saveL(); show('league');
  },
  openLeague() { show('league'); },
  dropLeague(el) {
    if (!el.dataset.ok) { ask(L && !L.done ? 'リーグをやめますか？（成績は消えます）' : 'このリーグの記録を消しますか？', 'dropLeague'); return; }
    closeModal();
    L = null; saveL(); show('top');
  },
  lplay() { startLeagueGame(false); },
  lwatch() { startLeagueGame(true); },
  ladvance() { finishRound(null); renderLeague(); window.scrollTo(0, 0); },
  resume() { ui.off = 'hit'; ui.def = 'normal'; show('game'); },
  home() { show('top'); },
  off(el) { ui.off = el.dataset.v; renderGame(); },
  def(el) { ui.def = el.dataset.v; renderGame(); },
  steal() { HL.doSteal(G); afterStep(); },
  pchange() { pitcherModal(); },
  dopitch(el) { HL.changePitcher(G, 1 - G.half, Number(el.dataset.i)); closeModal(); afterStep(); },
  next() {
    if (!G || G.over) return;
    HL.step(G, { off: ui.off, def: ui.def });
    ui.off = 'hit'; ui.def = 'normal';
    afterStep();
  },
  auto() {
    if (ui.timer) { stopAuto(); renderGame(); return; }
    ui.timer = setInterval(() => {
      if (!G || G.over || ui.screen !== 'game') { stopAuto(); return; }
      HL.step(G, { auto: true });
      afterStep();
    }, 650);
    renderGame();
  },
  skip() {
    stopAuto();
    HL.simToEnd(G);
    afterStep();
    R = G; show('result');
  },
  toResult() { R = G; show('result'); },
  backGame() { G = R; show('game'); },
  again() {
    const g = R;
    const away = uniById(g.T[0].id), home = uniById(g.T[1].id);
    if (!away || !home) { show('top'); return; }
    G = HL.newGame(away, home, { user: g.user, effect: S.effect });
    ui.off = 'hit'; ui.def = 'normal';
    saveG(); show('game');
  },
  quit() {
    stopAuto();
    show(G && G.ctx && G.ctx.league && L ? 'league' : 'top');
  },
};
document.addEventListener('click', e => {
  const m = $('#modal');
  if (e.target === m) { closeModal(); return; }
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act];
  if (fn) fn(el);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset && t.dataset.hid) {
    const u = uniById(t.dataset.hid);
    let v = Math.round(Number(t.value));
    if (!u) return;
    if (!isFinite(v)) v = u.h;
    u.h = Math.max(30, Math.min(80, v));
    saveUnis(); renderTop();
  } else if (t.id === 'oppSel') {
    S.oppId = t.value; saveS(); renderTop();
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

saveS();
show('top');
})();
