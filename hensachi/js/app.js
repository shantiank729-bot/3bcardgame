/* 偏差値リーグ 画面と進行 */
(function () {
  'use strict';
  const HL = window.HL;
  const $ = (s, el) => (el || document).querySelector(s);
  const app = $('#app');

  // ---------------------------------------------------------------------------
  // 保存（localStorage）
  // ---------------------------------------------------------------------------
  const KEY = { settings: 'hl_settings_v1', league: 'hl_league_v1', game: 'hl_game_v1', cup: 'hl_cup_v1', jl: 'hl_jl_v1' };
  function load(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function save(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できない環境でも遊べる */ } }

  const S = {
    unis: [], byName: new Map(), prefs: [],
    settings: Object.assign({ my: '東京大学', opp: '早稲田大学', effect: 'std', side: 1, mode: 'single', overrides: {}, leagueOpp: [], leagueSize: 8, cupOpp: [], jlTeams: [], jlSize: 10, jlStartJ3: false }, load(KEY.settings, {})),
    league: load(KEY.league, null),
    cup: load(KEY.cup, null),
    jl: load(KEY.jl, null),
    game: load(KEY.game, null),
    view: 'home', wpCache: {},
  };
  const UI = { jlDiv: null, cupTab: 'group', offMode: 'normal', ibb: false, showRelief: false, auto: null, rankTab: 'avg', dbQuery: { q: '', pref: '', type: '', min: 35, max: 80, limit: 100 } };
  const saveSettings = () => save(KEY.settings, S.settings);
  let gameSaveTimer = null;
  function saveGame() {
    clearTimeout(gameSaveTimer);
    gameSaveTimer = setTimeout(() => save(KEY.game, S.game), 150);
  }

  // ---------------------------------------------------------------------------
  // 表示用の小物
  // ---------------------------------------------------------------------------
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r3 = x => (isFinite(x) ? x.toFixed(3).replace(/^0/, '') : '---');
  const pct = (x, d) => (x * 100).toFixed(d == null ? 1 : d) + '%';
  const ip = outs => Math.floor(outs / 3) + (outs % 3 ? '.' + (outs % 3) : '');
  const era = (er, outs) => outs ? (er * 27 / outs).toFixed(2) : '---';
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 1800); }
  const PREF_ORDER = '北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(' ');

  function uni(name) { return S.byName.get(name); }
  function uniSnap(u) { return { name: u.name, short: u.short, hensachi: u.hensachi, pref: u.pref, type: u.type }; }
  function shortOf(u) { return u.short || u.name; }
  function team(u, effect) { return HL.buildTeam(u, effect || S.settings.effect); }

  function applyOverrides() {
    for (const u of S.unis) {
      const o = S.settings.overrides[u.name];
      u.hensachi = o != null ? o : u.orig;
    }
  }

  // ---------------------------------------------------------------------------
  // 起動
  // ---------------------------------------------------------------------------
  async function boot() {
    try {
      const res = await fetch('data/universities.json');
      const json = await res.json();
      S.unis = json.universities.map(u => Object.assign({ orig: u.hensachi }, u));
      S.meta = json.meta;
    } catch (e) {
      app.innerHTML = `<div class="card"><h2>データを読み込めませんでした</h2><p class="muted">data/universities.json を読み込むには、ファイルを直接開くのではなく、Webサーバー経由（例：<code>npx serve</code> や GitHub Pages）で開いてください。</p></div>`;
      return;
    }
    S.unis.forEach(u => S.byName.set(u.name, u));
    S.prefs = PREF_ORDER.filter(p => S.unis.some(u => u.pref === p));
    applyOverrides();
    if (!uni(S.settings.my)) S.settings.my = S.unis[0].name;
    if (!uni(S.settings.opp)) S.settings.opp = S.unis[1].name;
    S.settings.leagueOpp = (S.settings.leagueOpp || []).filter(n => uni(n) && n !== S.settings.my);
    S.settings.cupOpp = (S.settings.cupOpp || []).filter(n => uni(n) && n !== S.settings.my);
    S.settings.jlTeams = (S.settings.jlTeams || []).filter(n => uni(n) && n !== S.settings.my);
    if (S.game && S.game.over) {
      // 試合終了直後に閉じた場合：リーグの結果だけは記録しておく
      if (S.game.leagueRef && !S.game.leagueRecorded) recordLeagueGame(S.game);
      S.game = null; save(KEY.game, null);
    }
    render();
  }

  // ---------------------------------------------------------------------------
  // 画面切り替え
  // ---------------------------------------------------------------------------
  function go(view) { stopAuto(); S.view = view; render(); window.scrollTo(0, 0); }
  function render() {
    const v = S.view;
    if (v === 'home') renderHome();
    else if (v === 'roster') renderRoster();
    else if (v === 'game') renderGame();
    else if (v === 'result') renderResult();
    else if (v === 'league') renderLeague();
    else if (v === 'cup') renderCup();
    else if (v === 'jl') renderJL();
    else if (v === 'db') renderDB();
    else if (v === 'calib') renderCalib();
  }

  function uniRow(u, extra) {
    return `<div class="uni"><div class="hv num">${u.hensachi}<small>偏差値</small></div><div class="grow"><div class="name">${esc(u.name)}</div>
      <div class="meta">${esc(u.pref)}・${esc(u.type)}${extra || ''}</div></div></div>`;
  }

  // ---------------------------------------------------------------------------
  // トップ
  // ---------------------------------------------------------------------------
  function renderHome() {
    const my = uni(S.settings.my), opp = uni(S.settings.opp);
    const st = S.settings;
    const resume = S.game && !S.game.over ? `<div class="card"><div class="row"><div class="grow"><b>試合の途中です</b><div class="muted">${esc(S.game.teams[0].uni.name)} 対 ${esc(S.game.teams[1].uni.name)}（${HL.inningLabel(S.game)}）</div></div>
      <button class="btn small primary" data-act="resumeGame">続きから</button></div></div>` : '';
    let modeHtml = '';
    if (st.mode === 'single') {
      const away = st.side === 1 ? opp : my, home = st.side === 1 ? my : opp;
      modeHtml = `
        <h3>対戦相手</h3>
        <button class="list-item" data-act="pick" data-target="opp">${uniRow(opp)}<span class="muted">変更 ›</span></button>
        <h3>先攻・後攻（自分）</h3>
        <div class="seg compact"><button class="${st.side === 0 ? 'on' : ''}" data-act="side" data-v="0">先攻</button><button class="${st.side === 1 ? 'on' : ''}" data-act="side" data-v="1">後攻</button></div>
        <div class="card tight" style="margin-top:12px">
          ${vsBlock(away, home, '（先攻）', '（後攻）')}
        </div>
        <div class="stack">
          <button class="btn primary" data-act="startSingle" data-play="1">采配して戦う</button>
          <div class="btn-grid"><button class="btn ghost" data-act="startSingle" data-play="0">結果だけ見る</button>
          <button class="btn ghost" data-act="roster" data-a="${esc(away.name)}" data-b="${esc(home.name)}">選手を見る</button></div>
        </div>`;
    } else if (st.mode === 'cup') {
      modeHtml = cupSetupHtml();
    } else if (st.mode === 'jl') {
      modeHtml = jlSetupHtml();
    } else {
      if (S.league) {
        const L = S.league;
        modeHtml = `<h3>開催中のリーグ</h3><p>${L.teams.length}校・全${L.rounds.length}節（第${Math.min(L.round + 1, L.rounds.length)}節${L.round >= L.rounds.length ? '・全日程終了' : ''}）</p>
          <div class="stack"><button class="btn primary" data-act="goLeague">リーグへ</button>
          <button class="btn danger" data-act="dropLeague">このリーグを破棄して作り直す</button></div>`;
      } else {
        const opps = st.leagueOpp.map(uni).filter(Boolean);
        modeHtml = `<h3>参加校（3〜20校、総当たり2回戦）</h3>
          <div class="label muted small">おまかせで選ぶときの校数</div>
          <div class="seg compact" style="margin-bottom:10px">${[4, 6, 8, 10, 12, 16, 20].map(k => `<button class="${st.leagueSize === k ? 'on' : ''}" data-act="leagueSize" data-v="${k}">${k}</button>`).join('')}</div>
          <div class="chips" style="max-height:240px;overflow-y:auto">${[my].concat(opps).map((u, i) => `<span class="chip">${esc(u.name)}（${u.hensachi}）${i ? `<button data-act="rmLeague" data-name="${esc(u.name)}" aria-label="${esc(u.name)}を外す">×</button>` : '<span class="badge">自分</span>'}</span>`).join('')}</div>
          <div class="btn-grid" style="margin-top:10px">
            <button class="btn ghost" data-act="pick" data-target="league" ${opps.length >= 19 ? 'disabled' : ''}>＋ 大学を追加</button>
            <button class="btn ghost" data-act="autoLeague">おまかせで${st.leagueSize}校</button>
          </div>
          ${opps.length ? '<div style="margin-top:8px"><button class="btn ghost small danger" style="width:100%" data-act="leagueClear">全部外す</button></div>' : ''}
          <div style="margin-top:10px"><button class="btn primary" data-act="startLeague" ${opps.length < 2 ? 'disabled' : ''}>リーグ開始（${opps.length + 1}校・全${opps.length * 2 + (opps.length % 2 ? 0 : 2)}節）</button></div>`;
      }
    }
    app.innerHTML = `
      <header class="hero"><h1>偏差値<span>リーグ</span></h1><p>大学の偏差値が、そのままチームの強さ。</p></header>
      ${resume}
      <section class="card">
        <h2>自分の大学</h2>
        <button class="list-item" data-act="pick" data-target="my">${uniRow(my)}<span class="muted">変更 ›</span></button>
      </section>
      <section class="card">
        <h2>偏差値の効き</h2>
        <div class="seg">${['low', 'std', 'high'].map(k => `<button class="${st.effect === k ? 'on' : ''}" data-act="effect" data-v="${k}">${HL.EFFECT_LABEL[k]}</button>`).join('')}</div>
        <p class="muted" style="margin:8px 0 0">${{ low: '偏差値の差が出にくく、下剋上が起きやすい。', std: '偏差値10の差で、勝率はおよそ7割。', high: '偏差値の差がそのまま出る。高偏差値校が圧倒的。' }[st.effect]}</p>
      </section>
      <section class="card">
        <div class="seg" style="margin-bottom:6px"><button class="${st.mode === 'single' ? 'on' : ''}" data-act="mode" data-v="single">1試合</button><button class="${st.mode === 'league' ? 'on' : ''}" data-act="mode" data-v="league">リーグ</button><button class="${st.mode === 'jl' ? 'on' : ''}" data-act="mode" data-v="jl">J1〜J3</button><button class="${st.mode === 'cup' ? 'on' : ''}" data-act="mode" data-v="cup">W杯</button></div>
        ${modeHtml}
      </section>
      <nav class="foot-nav">
        <button class="btn ghost" data-act="go" data-v="db">大学データ・偏差値の編集</button>
        <button class="btn ghost" data-act="go" data-v="calib">確率の検証（1万試合）</button>
      </nav>
      <p class="muted small" style="text-align:center;margin-top:14px">${S.unis.length}校収録・偏差値は全学部平均の概算（あとから書き換え可）</p>`;
    if (st.mode === 'single') {
      const away = st.side === 1 ? opp : my, home = st.side === 1 ? my : opp;
      fillWinProb(away, home);
    }
  }

  function vsBlock(a, b, la, lb) {
    return `<div class="vs">
      <div class="side"><div class="hv num">${a.hensachi}</div><div class="name">${esc(a.name)}</div><div class="muted small">${la || ''}</div></div>
      <div class="x">VS</div>
      <div class="side"><div class="hv num">${b.hensachi}</div><div class="name">${esc(b.name)}</div><div class="muted small">${lb || ''}</div></div></div>
      <div class="wp" id="wp" data-a="${esc(a.name)}" data-b="${esc(b.name)}"><div class="muted small" style="text-align:center">勝つ確率を計算中…（事前シミュレーション）</div></div>`;
  }

  // 試合前の勝率（事前に数百試合シミュレーション）
  function wpKey(a, b, effect, noDraw) { return [a.name, a.hensachi, b.name, b.hensachi, effect, noDraw ? 'nd' : ''].join('|'); }
  function computeWP(a, b, effect, n, noDraw) {
    const k = wpKey(a, b, effect, noDraw);
    if (!S.wpCache[k]) S.wpCache[k] = HL.winProb(team(a, effect), team(b, effect), n || 500, HL.hashStr(k), { noDraw: !!noDraw });
    return S.wpCache[k];
  }
  function fillWinProb(a, b, effect, noDraw) {
    setTimeout(() => {
      const el = $('#wp'); if (!el || el.dataset.a !== a.name || el.dataset.b !== b.name) return;
      const w = computeWP(a, b, effect || S.settings.effect, 500, noDraw);
      el.innerHTML = wpHtml(w, a, b, noDraw);
    }, 20);
  }
  function wpHtml(w, a, b, noDraw) {
    if (noDraw) {
      const pa = Math.round(w.a * 1000) / 10, pb = +(100 - pa).toFixed(1);
      return `<div class="wp-bar"><div class="a" style="width:${pa}%">${pa >= 12 ? pa + '%' : ''}</div><div class="b" style="width:${pb}%">${pb >= 12 ? pb + '%' : ''}</div></div>
      <div class="wp-legend"><span>${esc(shortOf(a))} ${pa}%</span><span>勝ち上がる確率</span><span>${esc(shortOf(b))} ${pb}%</span></div>
      <div class="muted small" style="text-align:center">${w.n}試合の事前シミュレーション（引き分けなし・13回からタイブレーク）</div>`;
    }
    const pa = Math.round(w.a * 1000) / 10, pb = Math.round(w.b * 1000) / 10, pd = Math.max(0, +(100 - pa - pb).toFixed(1));
    return `<div class="wp-bar"><div class="a" style="width:${pa}%">${pa >= 12 ? pa + '%' : ''}</div><div class="d" style="width:${pd}%"></div><div class="b" style="width:${pb}%">${pb >= 12 ? pb + '%' : ''}</div></div>
      <div class="wp-legend"><span>${esc(shortOf(a))} ${pa}%</span><span>引分 ${pd}%</span><span>${esc(shortOf(b))} ${pb}%</span></div>
      <div class="muted small" style="text-align:center">${w.n}試合の事前シミュレーション／予想得点 ${w.runsA.toFixed(1)}－${w.runsB.toFixed(1)}</div>`;
  }

  // ---------------------------------------------------------------------------
  // 大学えらび（モーダル）
  // ---------------------------------------------------------------------------
  const P = { q: '', pref: '', type: '', min: 35, max: 80, onPick: null, exclude: new Set() };
  function filtersHtml(q, prefix) {
    const opts = [];
    for (let h = 35; h <= 75; h += 5) opts.push(h);
    return `<input class="full" type="search" placeholder="大学名で検索（例：早稲田、工業、看護）" value="${esc(q.q)}" data-f="${prefix}q" aria-label="大学名で検索">
      <label>都道府県<select data-f="${prefix}pref"><option value="">すべて</option>${S.prefs.map(p => `<option ${q.pref === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <label>区分<select data-f="${prefix}type"><option value="">すべて</option>${['国立', '公立', '私立'].map(t => `<option ${q.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>偏差値（下限）<select data-f="${prefix}min">${opts.map(h => `<option value="${h}" ${+q.min === h ? 'selected' : ''}>${h}以上</option>`).join('')}</select></label>
      <label>偏差値（上限）<select data-f="${prefix}max">${opts.concat([80]).filter(h => h > 35).map(h => `<option value="${h}" ${+q.max === h ? 'selected' : ''}>${h === 80 ? '上限なし' : h + '以下'}</option>`).join('')}</select></label>`;
  }
  function filterUnis(q) {
    const s = (q.q || '').trim().replace(/\s+/g, '');
    return S.unis.filter(u => (!s || u.name.includes(s) || (u.short && u.short.includes(s)))
      && (!q.pref || u.pref === q.pref) && (!q.type || u.type === q.type)
      && u.hensachi >= +q.min && u.hensachi <= +q.max);
  }
  function openPicker(title, onPick, exclude, multi) {
    P.onPick = onPick; P.exclude = new Set(exclude || []); P.multi = !!multi; P.title = title;
    Object.assign(P, { q: '', pref: '', type: '', min: 35, max: 80 });
    $('#pickerTitle').textContent = title;
    $('#pickerFilters').innerHTML = filtersHtml(P, 'p_');
    $('#picker').hidden = false;
    renderPickerList();
    setTimeout(() => { const i = $('#pickerFilters input'); if (i && window.matchMedia('(min-width: 700px)').matches) i.focus(); }, 30);
  }
  function renderPickerList() {
    const list = filterUnis(P).filter(u => !P.exclude.has(u.name));
    const shown = list.slice(0, 150);
    $('#pickerList').innerHTML = `<div class="muted small" style="padding:4px 6px">${list.length}校${list.length > shown.length ? '（上位150件を表示。条件をしぼってください）' : ''}</div>` +
      shown.map(u => `<button class="list-item" data-act="pickUni" data-name="${esc(u.name)}">
        <div class="hv num" style="font-size:1.2rem">${u.hensachi}</div><div class="grow"><div class="t">${esc(u.name)}</div><div class="muted small">${esc(u.pref)}・${esc(u.type)}</div></div></button>`).join('');
  }
  function closePicker() { $('#picker').hidden = true; }

  // ---------------------------------------------------------------------------
  // 選手一覧（予想成績つき）
  // ---------------------------------------------------------------------------
  function rosterHtml(u, effect) {
    const t = team(u, effect);
    const bat = t.batters.map(b => { const L = HL.batterLine(b); return `<tr><td>${b.slot}</td><td class="l">${b.pos}</td><td class="nm l">${esc(b.name)} <span class="muted small">${b.bats}打</span></td><td>${r3(L.avg)}</td><td>${r3(L.obp)}</td><td>${pct(L.hrPct)}</td><td>${pct(L.kPct)}</td></tr>`; }).join('');
    const pit = t.pitchers.map(p => { const L = HL.pitcherLine(p); return `<tr><td class="l">${p.role}</td><td class="nm l">${esc(p.name)} <span class="muted small">${p.throws}投</span></td><td>${r3(L.oppAvg)}</td><td>${pct(L.kPct)}</td><td>${L.era.toFixed(2)}</td><td>${p.sta}</td></tr>`; }).join('');
    return `<section class="card">${uniRow(u)}
      <h3>野手（打順）</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>打順</th><th>守</th><th>選手</th><th>打率</th><th>出塁率</th><th>本塁打率</th><th>三振率</th></tr></thead><tbody>${bat}</tbody></table></div>
      <h3>投手</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>役割</th><th>選手</th><th>被打率</th><th>奪三振率</th><th>防御率</th><th>体力</th></tr></thead><tbody>${pit}</tbody></table></div></section>`;
  }
  function renderRoster() {
    const a = uni(S.rosterA), b = uni(S.rosterB);
    app.innerHTML = `<div class="topbar"><button class="icon-btn" data-act="go" data-v="${S.rosterBack || 'home'}" aria-label="戻る">‹</button><h2>選手と予想成績</h2></div>
      <p class="muted small">予想成績は、偏差値50の平均的な相手と対戦した場合の確率です（偏差値の効き：${HL.EFFECT_LABEL[S.rosterEffect || S.settings.effect]}）。本塁打率・三振率は1打席あたり、体力はおよその対戦打者数。</p>
      ${a ? rosterHtml(a, S.rosterEffect) : ''}${b ? rosterHtml(b, S.rosterEffect) : ''}`;
  }

  // ---------------------------------------------------------------------------
  // 試合
  // ---------------------------------------------------------------------------
  function startGame(away, home, humanSide, play, leagueRef, effect) {
    const ef = effect || S.settings.effect;
    const g = HL.newGame(team(away, ef), team(home, ef), { humanSide: play ? humanSide : -1, meta: { effect: ef }, noDraw: !!(leagueRef && leagueRef.noDraw) });
    g.leagueRef = leagueRef || null;
    g.mySide = humanSide;
    S.game = g;
    UI.offMode = 'normal'; UI.ibb = false; UI.showRelief = false;
    if (!play) { HL.simToEnd(g, { auto: true }); onGameOver(); return; }
    save(KEY.game, g);
    go('game');
  }

  function scoreboardHtml(g, live) {
    const n = Math.max(9, g.inning);
    let h = `<table class="score num"><thead><tr><th></th>`;
    for (let i = 1; i <= n; i++) h += `<th>${i}</th>`;
    h += `<th class="rhe">R</th><th class="rhe">H</th><th class="rhe">E</th></tr></thead><tbody>`;
    g.teams.forEach((t, ti) => {
      const batting = live && !g.over && g.half === ti;
      h += `<tr class="${batting ? 'bat' : ''}"><td class="team">${esc(t.uni.short)}</td>`;
      for (let i = 0; i < n; i++) {
        let v = t.line[i];
        let cls = '';
        if (v == null) v = (ti === 1 && g.xBottom && i === g.inning - 1) ? 'X' : '';
        else if (ti === 1 && g.walkoff && i === g.inning - 1) v = v + 'x';
        if (live && !g.over && i === g.inning - 1 && g.half === ti) cls = 'cur';
        h += `<td class="${cls}">${v}</td>`;
      }
      h += `<td class="rhe">${t.runs}</td><td class="rhe">${t.hits}</td><td class="rhe">${t.errors}</td></tr>`;
    });
    return h + '</tbody></table>';
  }

  function diamondSvg(bases) {
    const on = i => (bases[i] != null ? 'on' : '');
    return `<svg class="diamond" viewBox="0 0 120 108" role="img" aria-label="走者：${['一塁', '二塁', '三塁'].filter((_, i) => bases[i] != null).join('・') || 'なし'}">
      <path class="path" d="M60 96 L106 52 L60 10 L14 52 Z"/>
      <rect class="base ${on(1)}" x="50" y="0" width="20" height="20" transform="rotate(45 60 10)"/>
      <rect class="base ${on(0)}" x="96" y="42" width="20" height="20" transform="rotate(45 106 52)"/>
      <rect class="base ${on(2)}" x="4" y="42" width="20" height="20" transform="rotate(45 14 52)"/>
      <path class="home" d="M52 92 L68 92 L68 98 L60 105 L52 98 Z"/></svg>`;
  }

  function batToday(s) {
    let t = `${s.ab}打数${s.h}安打`;
    if (s.hr) t += ` ${s.hr}本塁打`;
    if (s.rbi) t += ` ${s.rbi}打点`;
    if (s.bb + s.hbp) t += ` ${s.bb + s.hbp}四死球`;
    return t;
  }

  function renderGame() {
    const g = S.game;
    if (!g) { go('home'); return; }
    const off = g.teams[g.half], def = g.teams[1 - g.half];
    const b = off.batters[off.next], bs = off.bat[off.next];
    const p = def.pitchers[def.pIdx], ps = def.pit[def.pIdx];
    const pen = HL.fatiguePenalty(ps.bf, p.sta);
    const q = HL.paProbs(b, p, pen, (off.human && UI.offMode === 'power') ? 'power' : null);
    const hitP = q.S + q.D + q.T + q.HR;
    const stam = HL.stamina(def, def.pIdx);
    const bl = HL.batterLine(b), pl = HL.pitcherLine(p);
    const gcls = stam > 0.5 ? '' : stam > 0.2 ? 'mid' : 'low';
    const humanOff = off.human, humanDef = def.human;
    const anyRunner = g.bases.some(x => x != null);
    let ctrl = '';
    if (!g.over && humanOff) {
      ctrl = `<div class="label">攻撃の采配（${esc(off.uni.short)}）</div>
        <div class="btn-grid four">
          <button class="opt ${UI.offMode === 'normal' ? 'on' : ''}" data-act="off" data-v="normal">打て</button>
          <button class="opt ${UI.offMode === 'power' ? 'on' : ''}" data-act="off" data-v="power">強振</button>
          <button class="opt ${UI.offMode === 'bunt' ? 'on' : ''}" data-act="off" data-v="bunt" ${g.outs >= 2 || !anyRunner ? 'disabled' : ''}>バント</button>
          <button class="opt" data-act="steal" ${HL.canSteal(g) ? '' : 'disabled'}>盗塁</button>
        </div>`;
    }
    if (!g.over && humanDef) {
      const rel = HL.availableRelievers(def);
      ctrl = `<div class="label">守備の采配（${esc(def.uni.short)}）</div>
        <div class="btn-grid three">
          <button class="opt ${!UI.ibb && !UI.showRelief ? 'on' : ''}" data-act="def" data-v="normal">通常</button>
          <button class="opt ${UI.ibb ? 'on' : ''}" data-act="def" data-v="ibb">敬遠</button>
          <button class="opt ${UI.showRelief ? 'on' : ''}" data-act="def" data-v="relief" ${rel.length ? '' : 'disabled'}>継投</button>
        </div>
        ${UI.showRelief ? `<div class="stack" style="margin-top:8px">${rel.map(j => { const rp = def.pitchers[j], L = HL.pitcherLine(rp); return `<button class="list-item" data-act="relieve" data-j="${j}"><div class="grow"><div class="t">${esc(rp.name)}（${rp.role}・${rp.throws}投）</div><div class="muted small">被打率${r3(L.oppAvg)}・奪三振率${pct(L.kPct)}・防御率${L.era.toFixed(2)}・体力${rp.sta}</div></div><span class="muted">登板 ›</span></button>`; }).join('')}</div>` : ''}
        ${stam <= 0.15 && rel.length ? `<div class="notice">${esc(p.name)}のスタミナが切れかけています。継投を検討しましょう。</div>` : ''}`;
    }
    const mine = g.mySide != null ? g.teams[g.mySide] : null;
    const autoOn = !!UI.auto;
    const main = g.over ? `<div style="margin-top:10px"><button class="btn primary" data-act="toResult">試合結果を見る</button></div>` :
      `<div class="mainbtns"><button class="btn primary" data-act="next" ${autoOn ? 'disabled' : ''}>次の打席</button>
        <button class="btn ${autoOn ? 'primary' : ''}" data-act="auto">${autoOn ? '停止' : 'オート進行'}</button>
        <button class="btn ghost" data-act="skip">終了まで飛ばす</button></div>
        ${autoOn ? '<p class="muted small" style="margin:6px 0 0">オート進行中は、両チームともCPUが采配します。</p>' : ''}`;
    const logHtml = g.log.slice().reverse().slice(0, 120).map(l => `<p class="${l.type}">${esc(l.text)}</p>`).join('');
    app.innerHTML = `
      <div class="topbar"><button class="icon-btn" data-act="leaveGame" aria-label="中断して戻る">‹</button><h2>${g.leagueRef ? (g.leagueRef.kind ? esc(g.leagueRef.label) : `リーグ第${g.leagueRef.round + 1}節`) : '1試合'}${mine ? `<span class="muted small">　自分：${esc(mine.uni.short)}</span>` : ''}</h2></div>
      <div class="board">
        <div class="board-scroll">${scoreboardHtml(g, true)}</div>
        <div class="field">
          <div class="situation">
            <div class="inning-big">${g.over ? '試合終了' : HL.inningLabel(g)}</div>
            <div class="lamps">O <span class="lamp ${g.outs >= 1 ? 'on' : ''}"></span><span class="lamp ${g.outs >= 2 ? 'on' : ''}"></span></div>
            <div class="muted small">攻撃：${esc(off.uni.name)}</div>
          </div>
          ${diamondSvg(g.bases)}
        </div>
      </div>
      ${g.over ? '' : `<div class="duel">
        <div class="pcard"><div class="role">打者　${b.slot}番・${b.pos}・${b.bats}打</div><div class="pname">${esc(b.name)}</div>
          <div class="today">今日：${batToday(bs)}</div>
          <dl><dt>この打席の安打</dt><dd>${pct(hitP)}</dd><dt>本塁打</dt><dd>${pct(q.HR)}</dd><dt>三振</dt><dd>${pct(q.K)}</dd><dt>四死球</dt><dd>${pct(q.BB + q.HBP)}</dd>
          <dt>予想打率</dt><dd>${r3(bl.avg)}</dd><dt>出塁率</dt><dd>${r3(bl.obp)}</dd></dl></div>
        <div class="pcard"><div class="role">投手　${p.role}・${p.throws}投</div><div class="pname">${esc(p.name)}</div>
          <div class="today">今日：${ip(ps.outs)}回 ${ps.h}安 ${ps.r}失 ${ps.k}K</div>
          <div class="muted small" style="margin-top:4px">スタミナ ${Math.round(stam * 100)}%</div><div class="gauge ${gcls}"><i style="width:${Math.round(stam * 100)}%"></i></div>
          <dl><dt>被打率</dt><dd>${r3(pl.oppAvg)}</dd><dt>奪三振率</dt><dd>${pct(pl.kPct)}</dd><dt>予想防御率</dt><dd>${pl.era.toFixed(2)}</dd><dt>対戦打者</dt><dd>${ps.bf}</dd></dl></div>
      </div>`}
      <div class="controls">${ctrl}</div>
      ${main}
      <div class="log" aria-live="polite">${logHtml}</div>`;
  }

  function doStep() {
    const g = S.game; if (!g || g.over) return;
    HL.step(g, { offense: UI.offMode, ibb: UI.ibb });
    UI.ibb = false; UI.showRelief = false;
    if (UI.offMode === 'bunt') UI.offMode = 'normal';
    afterStep();
  }
  function afterStep() {
    const g = S.game;
    saveGame();
    if (g.over) { stopAuto(); onGameOver(true); return; }
    renderGame();
  }
  function stopAuto() { if (UI.auto) { clearInterval(UI.auto); UI.auto = null; } }
  function toggleAuto() {
    if (UI.auto) { stopAuto(); renderGame(); return; }
    UI.auto = setInterval(() => {
      const g = S.game;
      if (!g || g.over || S.view !== 'game') { stopAuto(); return; }
      HL.step(g, { auto: true });
      afterStep();
    }, 650);
    renderGame();
  }

  // ---------------------------------------------------------------------------
  // 試合後（新聞の見出し・個人成績）
  // ---------------------------------------------------------------------------
  function onGameOver(stayOnGame) {
    const g = S.game;
    if (g.leagueRef && !g.leagueRecorded) { recordLeagueGame(g); g.leagueRecorded = true; }
    save(KEY.game, null);
    S.lastGame = g;
    if (stayOnGame) { renderGame(); return; }
    go('result');
  }

  function mvpOf(g) {
    const w = g.result.winner;
    const sides = w >= 0 ? [w] : [0, 1];
    let best = null;
    for (const ti of sides) {
      const t = g.teams[ti];
      t.bat.forEach((s, i) => {
        const sc = s.h * 1.0 + s.hr * 2.2 + s.rbi * 1.3 + s.d * 0.4 + s.t * 0.6 + s.sb * 0.3 + (s.bb + s.hbp) * 0.3 + s.r * 0.3;
        if (!best || sc > best.sc) best = { sc, ti, kind: 'b', i, s, p: t.batters[i] };
      });
      t.pit.forEach((s, j) => {
        if (!s.used) return;
        const sc = s.outs >= 18 ? 4 + s.outs / 9 * 1.2 + s.k * 0.35 - s.r * 1.5 : -1;
        if (best && sc > best.sc) best = { sc, ti, kind: 'p', i: j, s, p: t.pitchers[j] };
      });
    }
    return best;
  }

  function headlineOf(g) {
    const r = g.result, A = g.teams[0], B = g.teams[1];
    if (r.winner < 0) return { kicker: '引き分け', head: `${A.uni.short}と${B.uni.short}、延長12回ドロー`, red: false };
    const W = g.teams[r.winner], L = g.teams[1 - r.winner];
    const diff = W.uni.hensachi - L.uni.hensachi;
    const margin = W.runs - L.runs;
    let kicker = '', head = '', red = false;
    if (diff <= -3) {
      head = `下剋上！${W.uni.short}、偏差値差${-diff}を覆す`; red = true;
      kicker = g.walkoff ? '劇的サヨナラ' : (margin >= 5 ? '大勝' : '大金星');
    } else if (g.walkoff) {
      head = `劇的サヨナラ勝ち！${W.uni.short}`; red = true;
      kicker = r.innings > 9 ? `延長${r.innings}回` : '9回の奇跡';
    } else if (margin >= 7) {
      head = diff >= 3 ? `格の違い　${W.uni.short}、${L.uni.short}に${W.runs}点圧勝` : `${W.uni.short}打線爆発　${W.runs}得点の大勝`;
      kicker = '大差';
    } else if (L.runs === 0) {
      head = `${W.uni.short}、完封で${L.uni.short}を零封`; kicker = '完封';
    } else if (r.innings > 9) {
      head = `${W.uni.short}、延長${r.innings}回の死闘制す`; kicker = '延長';
    } else if (margin === 1) {
      head = `${W.uni.short}、1点差の接戦をものに`; kicker = '接戦';
    } else if (diff >= 8) {
      head = `${W.uni.short}、偏差値どおりの${L.uni.short}撃破`; kicker = '順当';
    } else {
      head = `${W.uni.short}、${L.uni.short}を下す`; kicker = '快勝';
    }
    const ref = g.leagueRef;
    if (ref && ref.kind === 'cup') {
      kicker = ref.label + '・' + kicker;
      if (ref.final) head = diff <= -3 ? `下剋上で頂点！${W.uni.short}、偏差値差${-diff}を覆し優勝` : `${W.uni.short}、偏差値ワールドカップ制覇！`;
      else if (ref.noDraw && !ref.third && diff <= -3) head = `下剋上！${W.uni.short}、偏差値差${-diff}を覆し${ref.next}へ`;
      else if (ref.noDraw && !ref.third) head = `${W.uni.short}、${L.uni.short}を破り${ref.next}へ`;
    }
    if (ref && ref.kind === 'jl') {
      kicker = ref.label + '・' + kicker;
      if (ref.poFinal) head = diff <= -3 ? `下剋上！${W.uni.short}、偏差値差${-diff}を覆し${ref.up}昇格` : `${W.uni.short}、${ref.up}昇格決定！`;
      else if (ref.po) head = `${W.uni.short}、${L.uni.short}を破りプレーオフ決勝へ`;
    }
    return { kicker, head, red };
  }

  function storyOf(g) {
    const r = g.result, A = g.teams[0], B = g.teams[1];
    const parts = [];
    // 得点のあったイニングをまとめる
    const scoring = [];
    for (let i = 0; i < Math.max(A.line.length, B.line.length); i++) {
      if (A.line[i]) scoring.push(`${i + 1}回表に${A.uni.short}が${A.line[i]}点`);
      if (B.line[i]) scoring.push(`${i + 1}回裏に${B.uni.short}が${B.line[i]}点`);
    }
    parts.push(`${A.uni.name}（偏差値${A.uni.hensachi}）と${B.uni.name}（偏差値${B.uni.hensachi}）の一戦。`);
    if (scoring.length) parts.push(scoring.slice(0, 6).join('、') + (scoring.length > 6 ? 'など' : '') + 'を挙げた。');
    else parts.push('両チーム無得点のまま試合が進んだ。');
    const hr = [];
    g.teams.forEach(t => t.bat.forEach((s, i) => { if (s.hr) hr.push(`${t.uni.short}・${t.batters[i].name}${s.hr > 1 ? `（${s.hr}本）` : ''}`); }));
    if (hr.length) parts.push(`本塁打は${hr.join('、')}。`);
    if (r.winner >= 0) {
      const W = g.teams[r.winner], L = g.teams[1 - r.winner];
      const wp = W.pitchers[r.wp], lp = L.pitchers[r.lp];
      parts.push(`勝利投手は${W.uni.short}の${wp.name}（${ip(W.pit[r.wp].outs)}回${W.pit[r.wp].r}失点）、敗戦投手は${L.uni.short}の${lp.name}。`);
      if (g.xBottom) parts.push(`${B.uni.short}は9回裏の攻撃を必要としなかった。`);
    }
    return parts.join('');
  }

  function boxHtml(t) {
    const bat = t.batters.map((b, i) => { const s = t.bat[i]; return `<tr><td>${b.slot}</td><td class="nm l">${esc(b.name)} <span class="muted small">${b.pos}</span></td><td>${s.ab}</td><td class="${s.h >= 2 ? 'hl' : ''}">${s.h}</td><td class="${s.hr ? 'hl' : ''}">${s.hr}</td><td class="${s.rbi >= 2 ? 'hl' : ''}">${s.rbi}</td><td>${s.bb + s.hbp}</td><td>${s.k}</td></tr>`; }).join('');
    const pit = t.pitchers.map((p, j) => ({ p, s: t.pit[j] })).filter(x => x.s.used).sort((a, b) => a.s.order - b.s.order)
      .map(({ p, s }) => `<tr><td class="nm l">${esc(p.name)} <span class="muted small">${p.role}</span></td><td>${ip(s.outs)}</td><td>${s.bf}</td><td>${s.h}</td><td>${s.r}</td><td>${s.er}</td><td>${s.k}</td><td>${s.bb}</td></tr>`).join('');
    return `<section class="card"><h2>${esc(t.uni.name)}</h2>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>打</th><th>選手</th><th>打数</th><th>安打</th><th>本塁打</th><th>打点</th><th>四死</th><th>三振</th></tr></thead><tbody>${bat}</tbody></table></div>
      <h3>投手</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>選手</th><th>投球回</th><th>打者</th><th>被安</th><th>失点</th><th>自責</th><th>奪三振</th><th>四死</th></tr></thead><tbody>${pit}</tbody></table></div></section>`;
  }

  function renderResult() {
    const g = S.lastGame;
    if (!g) { go('home'); return; }
    const h = headlineOf(g), mvp = mvpOf(g);
    const d = new Date();
    const date = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
    let mvpTxt = '';
    if (mvp) {
      const t = g.teams[mvp.ti];
      mvpTxt = mvp.kind === 'b' ? `${t.uni.short}　${mvp.p.slot}番 ${mvp.p.name}（${mvp.s.ab}打数${mvp.s.h}安打${mvp.s.hr ? ` ${mvp.s.hr}本塁打` : ''} ${mvp.s.rbi}打点）`
        : `${t.uni.short}　${mvp.p.name}（${ip(mvp.s.outs)}回 ${mvp.s.r}失点 ${mvp.s.k}奪三振）`;
    }
    const back = g.leagueRef ? (g.leagueRef.kind === 'cup' ? `<button class="btn primary" data-act="go" data-v="cup">大会に戻る</button>` : g.leagueRef.kind === 'jl' ? `<button class="btn primary" data-act="go" data-v="jl">Jリーグに戻る</button>` : `<button class="btn primary" data-act="goLeague">リーグに戻る</button>`) :
      `<div class="btn-grid"><button class="btn primary" data-act="again">もう1試合</button><button class="btn ghost" data-act="go" data-v="home">トップへ</button></div>`;
    app.innerHTML = `
      <div class="paper">
        <div class="mast"><span class="title">偏差値スポーツ</span><span class="date">${date}　大学野球</span></div>
        <div style="margin-top:10px"><span class="kicker">${esc(h.kicker)}</span></div>
        <h1 class="headline ${h.red ? 'red' : ''}">${esc(h.head)}</h1>
        <p class="sub">${esc(g.teams[0].uni.name)} ${g.teams[0].runs}－${g.teams[1].runs} ${esc(g.teams[1].uni.name)}</p>
        <div class="board-scroll">${scoreboardHtml(g, false)}</div>
        <p class="body">${esc(storyOf(g))}</p>
        ${mvp ? `<div class="mvp"><b>MVP</b>${esc(mvpTxt)}</div>` : ''}
      </div>
      ${back}
      <h3>個人成績</h3>
      ${boxHtml(g.teams[0])}${boxHtml(g.teams[1])}
      ${back}`;
  }

  // ---------------------------------------------------------------------------
  // リーグ戦
  // ---------------------------------------------------------------------------
  function makeSchedule(n) {
    const ids = [...Array(n).keys()];
    if (n % 2) ids.push(-1);
    const m = ids.length, rounds = [];
    const arr = ids.slice();
    for (let r = 0; r < m - 1; r++) {
      const games = [];
      for (let i = 0; i < m / 2; i++) {
        const a = arr[i], b = arr[m - 1 - i];
        if (a < 0 || b < 0) continue;
        games.push(r % 2 === 0 ? { away: a, home: b } : { away: b, home: a });
      }
      rounds.push(games);
      arr.splice(1, 0, arr.pop());
    }
    const second = rounds.map(gs => gs.map(x => ({ away: x.home, home: x.away })));
    return rounds.concat(second);
  }
  function startLeague() {
    const names = [S.settings.my].concat(S.settings.leagueOpp);
    const teams = names.map(n => uniSnap(uni(n)));
    const rounds = makeSchedule(teams.length).map(gs => gs.map(x => Object.assign(x, { done: false })));
    S.league = { v: 1, effect: S.settings.effect, teams, me: 0, rounds, round: 0, players: {}, created: Date.now(), lastRound: null };
    save(KEY.league, S.league);
    go('league');
  }
  function leagueTeam(L, i) { return team(L.teams[i], L.effect); }
  function addPlayerStats(L, g) {
    g.teams.forEach((t, ti) => {
      t.bat.forEach((s, i) => {
        const p = t.batters[i];
        const r = L.players[p.id] || (L.players[p.id] = { n: p.name, t: t.uni.short, pa: 0, ab: 0, h: 0, hr: 0, rbi: 0, bb: 0, outs: 0, er: 0, k: 0 });
        r.pa += s.pa; r.ab += s.ab; r.h += s.h; r.hr += s.hr; r.rbi += s.rbi; r.bb += s.bb + s.hbp;
      });
      t.pit.forEach((s, j) => {
        if (!s.used) return;
        const p = t.pitchers[j];
        const r = L.players[p.id] || (L.players[p.id] = { n: p.name, t: t.uni.short, pa: 0, ab: 0, h: 0, hr: 0, rbi: 0, bb: 0, outs: 0, er: 0, k: 0 });
        r.outs += s.outs; r.er += s.er; r.k += s.k; r.pit = true;
      });
    });
  }
  function recordMatch(L, match, g) {
    match.done = true; match.ra = g.teams[0].runs; match.rh = g.teams[1].runs; match.inn = g.result.innings; match.wo = !!g.walkoff;
    addPlayerStats(L, g);
  }
  function simMatch(L, match) {
    const g = HL.newGame(leagueTeam(L, match.away), leagueTeam(L, match.home), { quiet: true });
    HL.simToEnd(g);
    recordMatch(L, match, g);
  }
  function finishRound(L) {
    const gs = L.rounds[L.round];
    for (const m of gs) if (!m.done) simMatch(L, m);
    L.lastRound = L.round;
    L.round++;
  }
  function recordLeagueGame(g) {
    if (g.leagueRef && g.leagueRef.kind === 'cup') { recordCupGame(g); return; }
    if (g.leagueRef && g.leagueRef.kind === 'jl') { recordJLGame(g); return; }
    const L = S.league; if (!L) return;
    const ref = g.leagueRef;
    const m = L.rounds[ref.round] && L.rounds[ref.round][ref.idx];
    if (!m || m.done) return;
    recordMatch(L, m, g);
    finishRound(L);
    save(KEY.league, L);
  }
  function myMatch(L) {
    if (L.round >= L.rounds.length) return null;
    const gs = L.rounds[L.round];
    const idx = gs.findIndex(m => m.away === L.me || m.home === L.me);
    return idx < 0 ? null : { idx, m: gs[idx] };
  }
  function standings(L) {
    const rows = L.teams.map((t, i) => ({ i, t, g: 0, w: 0, l: 0, d: 0, rs: 0, ra: 0 }));
    for (const gs of L.rounds) for (const m of gs) {
      if (!m.done) continue;
      const A = rows[m.away], H = rows[m.home];
      A.g++; H.g++; A.rs += m.ra; A.ra += m.rh; H.rs += m.rh; H.ra += m.ra;
      if (m.ra > m.rh) { A.w++; H.l++; } else if (m.rh > m.ra) { H.w++; A.l++; } else { A.d++; H.d++; }
    }
    rows.forEach(r => { r.pct = r.w + r.l ? r.w / (r.w + r.l) : 0; });
    rows.sort((a, b) => b.pct - a.pct || (b.w - b.l) - (a.w - a.l) || (b.rs - b.ra) - (a.rs - a.ra) || b.t.hensachi - a.t.hensachi);
    const top = rows[0];
    rows.forEach(r => { r.gb = ((top.w - r.w) + (r.l - top.l)) / 2; });
    return rows;
  }
  function rankings(L, kind, tg) {
    const all = Object.values(L.players);
    const teamGames = Math.max(1, tg != null ? tg : Math.max(...standings(L).map(r => r.g)));
    if (kind === 'avg') return { list: all.filter(p => p.pa >= teamGames * 3.1 && p.ab > 0).sort((a, b) => b.h / b.ab - a.h / a.ab).slice(0, 10), val: p => r3(p.h / p.ab), sub: p => `${p.ab}打数${p.h}安打`, note: `規定打席 ${Math.ceil(teamGames * 3.1)}` };
    if (kind === 'hr') return { list: all.filter(p => !p.pit).sort((a, b) => b.hr - a.hr || b.rbi - a.rbi).slice(0, 10), val: p => p.hr + '本', sub: p => `${p.rbi}打点` };
    if (kind === 'rbi') return { list: all.filter(p => !p.pit).sort((a, b) => b.rbi - a.rbi || b.hr - a.hr).slice(0, 10), val: p => p.rbi, sub: p => `${p.hr}本塁打` };
    return { list: all.filter(p => p.pit && p.outs >= teamGames * 3).sort((a, b) => a.er / a.outs - b.er / b.outs).slice(0, 10), val: p => era(p.er, p.outs), sub: p => `${ip(p.outs)}回 ${p.k}奪三振`, note: `規定投球回 ${teamGames}` };
  }

  function renderLeague() {
    const L = S.league;
    if (!L) { go('home'); return; }
    const total = L.rounds.length;
    const over = L.round >= total;
    const st = standings(L);
    const me = L.teams[L.me];
    let next = '';
    if (over) {
      const ch = st[0].t;
      next = `<div class="champion"><div class="cup">🏆</div><div class="muted">全${total}節 終了</div><h2>優勝　${esc(ch.name)}</h2>
        <p style="margin:0">${st[0].w}勝${st[0].l}敗${st[0].d}分・偏差値${ch.hensachi}${ch.name === me.name ? '<br><b style="color:var(--lamp)">おめでとうございます！</b>' : ''}</p></div>`;
    } else {
      const mm = myMatch(L);
      if (mm) {
        const a = L.teams[mm.m.away], h = L.teams[mm.m.home];
        next = `<section class="card"><h2>第${L.round + 1}節／全${total}節</h2>${vsBlock(a, h, '（先攻）', '（後攻）')}
          <div class="stack" style="margin-top:12px"><button class="btn primary" data-act="playLeague" data-play="1">采配して戦う</button>
          <div class="btn-grid"><button class="btn ghost" data-act="playLeague" data-play="0">結果だけ見る</button>
          <button class="btn ghost" data-act="roster" data-a="${esc(a.name)}" data-b="${esc(h.name)}" data-league="1">選手を見る</button></div></div>
          <p class="muted small" style="margin:8px 0 0">ほかの大学どうしの試合は自動で進みます。</p></section>`;
      } else {
        next = `<section class="card"><h2>第${L.round + 1}節／全${total}節</h2><p>${esc(me.short)}はこの節は試合がありません。</p><button class="btn primary" data-act="byeLeague">ほかの試合を進める</button></section>`;
      }
    }
    const sRows = st.map((r, k) => `<tr class="${r.i === L.me ? 'me' : ''}"><td>${k + 1}</td><td class="nm l">${esc(r.t.short)} <span class="muted small">${r.t.hensachi}</span></td><td>${r.g}</td><td>${r.w}</td><td>${r.l}</td><td>${r.d}</td><td>${r3(r.pct)}</td><td>${k === 0 ? '-' : r.gb.toFixed(1)}</td><td>${r.rs - r.ra > 0 ? '+' : ''}${r.rs - r.ra}</td></tr>`).join('');
    let last = '';
    if (L.lastRound != null) {
      last = `<section class="card"><h2>第${L.lastRound + 1}節の結果</h2>` + L.rounds[L.lastRound].map(m => {
        const a = L.teams[m.away], h = L.teams[m.home];
        const w = m.ra > m.rh ? 0 : m.rh > m.ra ? 1 : -1;
        return `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><div class="grow ${w === 0 ? 'hl' : ''}">${esc(a.short)}</div><div class="num head">${m.ra} － ${m.rh}${m.wo ? 'x' : ''}</div><div class="grow" style="text-align:right">${esc(h.short)}</div></div>`;
      }).join('') + '</section>';
    }
    const rk = rankings(L, UI.rankTab);
    const rkRows = rk.list.length ? rk.list.map((p, k) => `<tr><td>${k + 1}</td><td class="nm l">${esc(p.n)} <span class="muted small">${esc(p.t)}</span></td><td class="hl">${rk.val(p)}</td><td>${rk.sub(p)}</td></tr>`).join('') : `<tr><td colspan="4" class="muted">まだ対象の選手がいません</td></tr>`;
    app.innerHTML = `
      <div class="topbar"><button class="icon-btn" data-act="go" data-v="home" aria-label="トップへ">‹</button><h2>偏差値リーグ戦 <span class="muted small">${L.teams.length}校・効き${HL.EFFECT_LABEL[L.effect]}</span></h2></div>
      ${next}
      <section class="card"><h2>順位表</h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th>位</th><th>大学</th><th>試</th><th>勝</th><th>敗</th><th>分</th><th>勝率</th><th>差</th><th>得失</th></tr></thead><tbody>${sRows}</tbody></table></div></section>
      ${last}
      <section class="card"><h2>個人成績ランキング</h2>
        <div class="tabs">${[['avg', '打率'], ['hr', '本塁打'], ['rbi', '打点'], ['era', '防御率']].map(([k, n]) => `<button class="${UI.rankTab === k ? 'on' : ''}" data-act="rank" data-v="${k}">${n}</button>`).join('')}</div>
        ${rk.note ? `<p class="muted small" style="margin:0 0 4px">${rk.note}</p>` : ''}
        <div class="tbl-wrap"><table class="tbl"><tbody>${rkRows}</tbody></table></div></section>
      ${over ? `<div class="stack"><button class="btn primary" data-act="newLeague">新しいリーグを作る</button></div>` : ''}`;
    const mm = !over && myMatch(L);
    if (mm) fillWinProb(L.teams[mm.m.away], L.teams[mm.m.home], L.effect);
  }

  // ---------------------------------------------------------------------------
  // ワールドカップ方式（32校：4校×8グループの総当たり → 上位2校で決勝トーナメント）
  // ---------------------------------------------------------------------------
  const GROUPS = 'ABCDEFGH'.split('');
  const CUP_STAGES = ['グループ第1戦', 'グループ第2戦', 'グループ第3戦', 'ベスト16', '準々決勝', '準決勝', '3位決定戦・決勝'];
  const KO_NEXT = { 3: 'ベスト8', 4: 'ベスト4', 5: '決勝' };
  // ベスト16の組み合わせ（W杯と同じ：1位A-2位B、1位C-2位D…）
  const R16_PAIRS = [[0, 1], [2, 3], [4, 5], [6, 7], [1, 0], [3, 2], [5, 4], [7, 6]];

  function cupSetupHtml() {
    const st = S.settings;
    if (S.cup) {
      const C = S.cup;
      const stg = C.stage >= CUP_STAGES.length ? '全日程終了' : CUP_STAGES[C.stage];
      return `<h3>開催中の大会</h3><p>32校・${esc(stg)}</p>
        <div class="stack"><button class="btn primary" data-act="go" data-v="cup">大会へ</button>
        <button class="btn danger" data-act="dropCup">この大会を破棄して作り直す</button></div>`;
    }
    const my = uni(st.my);
    const opps = st.cupOpp.map(uni).filter(Boolean);
    const n = opps.length + 1;
    return `<h3>参加校（自分＋31校＝32校）</h3>
      <p class="muted small" style="margin-top:0">4校ずつ8グループに分かれて総当たり（勝ち3点・引き分け1点）。各組の上位2校がベスト16の決勝トーナメントへ。トーナメントは引き分けなし（13回からタイブレーク）。組み分けは偏差値順に4つのポットに分けて抽選します。</p>
      <div class="row" style="margin-bottom:8px"><div class="grow"><b class="num" style="font-size:1.3rem;color:var(--lamp)">${n}</b> / 32校</div>${opps.length ? '<button class="btn small danger" data-act="cupClear">全部外す</button>' : ''}</div>
      <div class="chips" style="max-height:260px;overflow-y:auto">${[my].concat(opps).map((u, i) => `<span class="chip">${esc(u.short)}（${u.hensachi}）${i ? `<button data-act="rmCup" data-name="${esc(u.name)}" aria-label="${esc(u.name)}を外す">×</button>` : '<span class="badge">自分</span>'}</span>`).join('')}</div>
      <div class="btn-grid" style="margin-top:10px">
        <button class="btn ghost" data-act="cupAdd" ${n >= 32 ? 'disabled' : ''}>＋ 大学を追加</button>
        <button class="btn ghost" data-act="cupFill" data-v="mix" ${n >= 32 ? 'disabled' : ''}>残りをおまかせ</button>
      </div>
      <div class="btn-grid" style="margin-top:8px">
        <button class="btn ghost small" data-act="cupFill" data-v="top" ${n >= 32 ? 'disabled' : ''}>偏差値上位で埋める</button>
        <button class="btn ghost small" data-act="cupFill" data-v="pref" ${n >= 32 ? 'disabled' : ''}>各地方から埋める</button>
      </div>
      <div style="margin-top:10px"><button class="btn primary" data-act="startCup" ${n !== 32 ? 'disabled' : ''}>${n === 32 ? '組み合わせ抽選・大会開始' : `あと${32 - n}校えらんでください`}</button></div>`;
  }

  // 残りの枠を自動で埋める
  function cupFill(kind) { fillTeams(S.settings.cupOpp, 31, kind); }

  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  function startCup() {
    const names = [S.settings.my].concat(S.settings.cupOpp);
    if (names.length !== 32) return;
    const teams = names.map(n => uniSnap(uni(n)));
    // ポット分け：偏差値の高い順に8校ずつ4ポット。各ポットから1校ずつ各グループへ
    const order = shuffle(teams.map((_, i) => i)).sort((a, b) => teams[b].hensachi - teams[a].hensachi);
    const pots = [0, 1, 2, 3].map(k => shuffle(order.slice(k * 8, k * 8 + 8)));
    const groups = GROUPS.map((_, gi) => pots.map(p => p[gi]));
    const matches = [];
    groups.forEach((g, gi) => {
      const [a, b, c, d] = g;
      const md = [[[b, a], [d, c]], [[a, c], [b, d]], [[d, a], [c, b]]];
      md.forEach((pairs, k) => pairs.forEach(([away, home]) => matches.push({ stage: k, group: gi, away, home, done: false })));
    });
    S.cup = { v: 1, effect: S.settings.effect, teams, me: 0, groups, matches, stage: 0, players: {}, lastStage: null, created: Date.now() };
    save(KEY.cup, S.cup);
    UI.cupTab = 'group';
    go('cup');
  }

  function groupTable(C, gi) {
    const rows = C.groups[gi].map(i => ({ i, t: C.teams[i], g: 0, w: 0, l: 0, d: 0, rs: 0, ra: 0, pts: 0 }));
    const by = new Map(rows.map(r => [r.i, r]));
    for (const m of C.matches) {
      if (m.stage > 2 || m.group !== gi || !m.done) continue;
      const A = by.get(m.away), H = by.get(m.home);
      A.g++; H.g++; A.rs += m.ra; A.ra += m.rh; H.rs += m.rh; H.ra += m.ra;
      if (m.ra > m.rh) { A.w++; H.l++; A.pts += 3; } else if (m.rh > m.ra) { H.w++; A.l++; H.pts += 3; } else { A.d++; H.d++; A.pts++; H.pts++; }
    }
    const h2h = (x, y) => { // 直接対決
      const m = C.matches.find(m => m.stage <= 2 && m.done && ((m.away === x.i && m.home === y.i) || (m.away === y.i && m.home === x.i)));
      if (!m || m.ra === m.rh) return 0;
      const wi = m.ra > m.rh ? m.away : m.home;
      return wi === x.i ? -1 : 1;
    };
    rows.sort((x, y) => y.pts - x.pts || (y.rs - y.ra) - (x.rs - x.ra) || y.rs - x.rs || h2h(x, y) || HL.hashStr(x.t.name) - HL.hashStr(y.t.name));
    return rows;
  }

  function cupWinner(m) { return m.ra > m.rh ? m.away : m.home; }
  function cupLoser(m) { return m.ra > m.rh ? m.home : m.away; }
  function koMatches(C, stage) { return C.matches.filter(m => m.stage === stage); }

  // 次のステージの組み合わせを作る
  function buildNextStage(C) {
    const s = C.stage;
    if (s === 3) {
      const tables = GROUPS.map((_, gi) => groupTable(C, gi));
      C.qualified = tables.map(t => [t[0].i, t[1].i]);
      R16_PAIRS.forEach(([g1, g2], k) => C.matches.push({ stage: 3, slot: k, home: tables[g1][0].i, away: tables[g2][1].i, done: false }));
    } else if (s === 4 || s === 5) {
      const prev = koMatches(C, s - 1).sort((a, b) => a.slot - b.slot);
      for (let k = 0; k < prev.length; k += 2) C.matches.push({ stage: s, slot: k / 2, home: cupWinner(prev[k]), away: cupWinner(prev[k + 1]), done: false });
    } else if (s === 6) {
      const sf = koMatches(C, 5).sort((a, b) => a.slot - b.slot);
      C.matches.push({ stage: 6, slot: 0, third: true, home: cupLoser(sf[0]), away: cupLoser(sf[1]), done: false });
      C.matches.push({ stage: 6, slot: 1, final: true, home: cupWinner(sf[0]), away: cupWinner(sf[1]), done: false });
    }
  }

  function cupRecord(C, m, g) {
    m.done = true; m.ra = g.teams[0].runs; m.rh = g.teams[1].runs; m.inn = g.result.innings; m.wo = !!g.walkoff;
    addPlayerStats(C, g);
  }
  function cupAdvance(C) {
    if (!C || C.stage >= CUP_STAGES.length) return;
    for (const m of C.matches) {
      if (m.stage !== C.stage || m.done) continue;
      const g = HL.newGame(team(C.teams[m.away], C.effect), team(C.teams[m.home], C.effect), { quiet: true, noDraw: C.stage >= 3 });
      HL.simToEnd(g);
      cupRecord(C, m, g);
    }
    C.lastStage = C.stage;
    C.stage++;
    if (C.stage < CUP_STAGES.length) buildNextStage(C);
    else {
      const fin = C.matches.find(m => m.final), th = C.matches.find(m => m.third);
      C.champion = cupWinner(fin); C.runnerUp = cupLoser(fin); C.third = cupWinner(th);
    }
    save(KEY.cup, C);
  }
  function cupMyMatch(C) {
    if (C.stage >= CUP_STAGES.length) return null;
    const m = C.matches.find(m => m.stage === C.stage && (m.away === C.me || m.home === C.me));
    return m || null;
  }
  function cupMatchLabel(C, m) {
    if (m.stage <= 2) return `グループ${GROUPS[m.group]} 第${m.stage + 1}戦`;
    if (m.final) return '決勝';
    if (m.third) return '3位決定戦';
    return CUP_STAGES[m.stage];
  }
  function playCup(play) {
    const C = S.cup, m = cupMyMatch(C);
    if (!m) return;
    const idx = C.matches.indexOf(m);
    if (S.game && S.game.leagueRef && S.game.leagueRef.kind === 'cup' && !S.game.over && S.game.leagueRef.idx === idx) { go('game'); return; }
    const ref = { kind: 'cup', idx, stage: m.stage, label: cupMatchLabel(C, m), noDraw: m.stage >= 3, final: !!m.final, third: !!m.third, next: KO_NEXT[m.stage] || '' };
    startGame(C.teams[m.away], C.teams[m.home], m.home === C.me ? 1 : 0, play, ref, C.effect);
  }
  function recordCupGame(g) {
    const C = S.cup; if (!C) return;
    const m = C.matches[g.leagueRef.idx];
    if (!m || m.done) return;
    cupRecord(C, m, g);
    cupAdvance(C);
  }
  // 自分の大学の成績（どこまで勝ち進んだか）
  function cupMyFate(C) {
    if (C.champion === C.me) return '優勝';
    if (C.runnerUp === C.me) return '準優勝';
    if (C.third === C.me) return '3位';
    const lost = C.matches.filter(m => m.stage >= 3 && m.done && !m.third && cupLoser(m) === C.me)[0];
    if (lost) return ['', '', '', 'ベスト16', 'ベスト8', 'ベスト4'][lost.stage];
    if (C.stage >= 3 && !C.matches.some(m => m.stage === 3 && (m.home === C.me || m.away === C.me))) return 'グループリーグ敗退';
    return null;
  }

  function matchRow(C, m) {
    const a = m.away != null ? C.teams[m.away] : null, h = m.home != null ? C.teams[m.home] : null;
    const w = m.done ? (m.ra > m.rh ? 0 : m.rh > m.ra ? 1 : -1) : -2;
    const nm = (t, i, win) => t ? `<span class="${win ? 'hl' : ''}" ${i === C.me ? 'style="text-decoration:underline"' : ''}>${esc(t.short)}</span>` : '<span class="muted">未定</span>';
    const score = m.done ? `${m.ra} － ${m.rh}${m.wo ? 'x' : ''}${m.inn > 9 ? `<span class="muted small">（${m.inn}回）</span>` : ''}` : '<span class="muted">vs</span>';
    return `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><div class="grow">${nm(a, m.away, w === 0)}</div><div class="num head" style="text-align:center">${score}</div><div class="grow" style="text-align:right">${nm(h, m.home, w === 1)}</div></div>`;
  }

  function renderCup() {
    const C = S.cup;
    if (!C) { go('home'); return; }
    const over = C.stage >= CUP_STAGES.length;
    const me = C.teams[C.me];
    const fate = cupMyFate(C);
    let next = '';
    if (over) {
      const ch = C.teams[C.champion];
      next = `<div class="champion"><div class="cup">🏆</div><div class="muted">偏差値ワールドカップ 全日程終了</div><h2>優勝　${esc(ch.name)}</h2>
        <p style="margin:0">偏差値${ch.hensachi}／準優勝 ${esc(C.teams[C.runnerUp].short)}・3位 ${esc(C.teams[C.third].short)}</p>
        <p style="margin:8px 0 0"><b style="color:var(--lamp)">${esc(me.short)}：${esc(fate || '')}</b>${C.champion === C.me ? '　おめでとうございます！' : ''}</p></div>`;
    } else {
      const m = cupMyMatch(C);
      if (m) {
        const a = C.teams[m.away], h = C.teams[m.home];
        next = `<section class="card"><h2>${esc(cupMatchLabel(C, m))}</h2>${vsBlock(a, h, '（先攻）', '（後攻）')}
          <div class="stack" style="margin-top:12px"><button class="btn primary" data-act="playCup" data-play="1">采配して戦う</button>
          <div class="btn-grid"><button class="btn ghost" data-act="playCup" data-play="0">結果だけ見る</button>
          <button class="btn ghost" data-act="roster" data-a="${esc(a.name)}" data-b="${esc(h.name)}" data-cup="1">選手を見る</button></div></div>
          <p class="muted small" style="margin:8px 0 0">${m.stage >= 3 ? '負けたら敗退。引き分けはなく、13回からは無死一・二塁のタイブレーク。' : 'ほかの組の試合は自動で進みます。'}</p></section>`;
      } else {
        next = `<section class="card"><h2>${esc(CUP_STAGES[C.stage])}</h2>
          <p>${esc(me.short)}は${esc(fate || 'この節は試合なし')}。ほかの大学の試合を見届けましょう。</p>
          <div class="stack"><button class="btn primary" data-act="cupNext">${esc(CUP_STAGES[C.stage])}を進める</button><button class="btn ghost" data-act="cupAll">優勝校が決まるまで一気に進める</button></div></section>`;
      }
    }
    let last = '';
    if (C.lastStage != null) {
      const ms = C.matches.filter(m => m.stage === C.lastStage);
      const mine = ms.filter(m => m.away === C.me || m.home === C.me);
      const others = ms.filter(m => !mine.includes(m));
      const rowsHtml = C.lastStage === 6
        ? ms.slice().sort((x, y) => (y.final ? 1 : 0) - (x.final ? 1 : 0)).map(m => `<div class="muted small" style="margin-top:6px">${m.final ? '決勝' : '3位決定戦'}</div>${matchRow(C, m)}`).join('')
        : mine.concat(others).map(m => matchRow(C, m)).join('');
      last = `<section class="card"><h2>${esc(CUP_STAGES[C.lastStage])}の結果</h2>${rowsHtml}</section>`;
    }
    let body = '';
    if (UI.cupTab === 'group') {
      const myG = C.groups.findIndex(g => g.includes(C.me));
      const order = [myG].concat(GROUPS.map((_, i) => i).filter(i => i !== myG));
      body = order.map(gi => {
        const rows = groupTable(C, gi);
        const decided = C.stage >= 3;
        return `<h3>グループ${GROUPS[gi]}${gi === myG ? '（自分の組）' : ''}</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>位</th><th>大学</th><th>試</th><th>勝</th><th>敗</th><th>分</th><th>点</th><th>得失</th></tr></thead><tbody>
          ${rows.map((r, k) => `<tr class="${r.i === C.me ? 'me' : ''}"><td>${k + 1}</td><td class="nm l">${esc(r.t.short)} <span class="muted small">${r.t.hensachi}</span>${decided && k < 2 ? ' <span class="badge" style="color:var(--lamp);border-color:var(--lamp)">通過</span>' : ''}</td><td>${r.g}</td><td>${r.w}</td><td>${r.l}</td><td>${r.d}</td><td class="hl">${r.pts}</td><td>${r.rs - r.ra > 0 ? '+' : ''}${r.rs - r.ra}</td></tr>`).join('')}
          </tbody></table></div>`;
      }).join('');
    } else if (UI.cupTab === 'ko') {
      if (C.stage < 3) {
        body = `<p class="muted">グループリーグが終わると、ベスト16の組み合わせが決まります。</p><p class="muted small">組み合わせ：${R16_PAIRS.map(([a, b]) => `${GROUPS[a]}組1位－${GROUPS[b]}組2位`).join('、')}</p>`;
      } else {
        body = [3, 4, 5, 6].map(st => {
          let ms = koMatches(C, st).sort((a, b) => a.slot - b.slot);
          if (!ms.length) {
            const n = { 4: 4, 5: 2, 6: 2 }[st];
            ms = [...Array(n)].map((_, k) => ({ away: null, home: null, done: false, third: st === 6 && k === 0, final: st === 6 && k === 1 }));
          }
          if (st === 6) return `<h3>決勝</h3>${matchRow(C, ms.find(m => m.final))}<h3>3位決定戦</h3>${matchRow(C, ms.find(m => m.third))}`;
          return `<h3>${CUP_STAGES[st]}</h3>${ms.map(m => matchRow(C, m)).join('')}`;
        }).join('');
      }
    } else {
      const groupGames = Math.min(3, C.stage);
      const rk = rankings(C, UI.rankTab, groupGames);
      const rkRows = rk.list.length ? rk.list.map((p, k) => `<tr><td>${k + 1}</td><td class="nm l">${esc(p.n)} <span class="muted small">${esc(p.t)}</span></td><td class="hl">${rk.val(p)}</td><td>${rk.sub(p)}</td></tr>`).join('') : `<tr><td colspan="4" class="muted">まだ対象の選手がいません</td></tr>`;
      body = `<div class="tabs">${[['avg', '打率'], ['hr', '本塁打'], ['rbi', '打点'], ['era', '防御率']].map(([k, n]) => `<button class="${UI.rankTab === k ? 'on' : ''}" data-act="rankCup" data-v="${k}">${n}</button>`).join('')}</div>
        ${rk.note ? `<p class="muted small" style="margin:0 0 4px">${rk.note}（グループリーグの試合数が基準）</p>` : ''}
        <div class="tbl-wrap"><table class="tbl"><tbody>${rkRows}</tbody></table></div>`;
    }
    app.innerHTML = `
      <div class="topbar"><button class="icon-btn" data-act="go" data-v="home" aria-label="トップへ">‹</button><h2>偏差値ワールドカップ <span class="muted small">32校・効き${HL.EFFECT_LABEL[C.effect]}</span></h2></div>
      ${next}
      ${last}
      <section class="card">
        <div class="tabs">${[['group', 'グループ'], ['ko', '決勝トーナメント'], ['rank', '個人成績']].map(([k, n]) => `<button class="${UI.cupTab === k ? 'on' : ''}" data-act="cupTab" data-v="${k}">${n}</button>`).join('')}</div>
        ${body}
      </section>
      ${over ? `<div class="stack"><button class="btn primary" data-act="newCup">新しい大会を作る</button></div>` : ''}`;
    const m = !over && cupMyMatch(C);
    if (m) fillWinProb(C.teams[m.away], C.teams[m.home], C.effect, m.stage >= 3);
  }

  // ---------------------------------------------------------------------------
  // 参加校を自動で埋める（リーグ・J1〜J3・W杯で共通）
  //   arr: 自分以外の参加校名の配列（その場で追加する） / total: 自分以外で何校にするか
  // ---------------------------------------------------------------------------
  const REGIONS = [['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県'], ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県'],
    ['新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県'], ['三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県'],
    ['鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県'], ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県']];
  function fillTeams(arr, total, kind) {
    const st = S.settings;
    const taken = new Set([st.my].concat(arr));
    const pool = S.unis.filter(u => !taken.has(u.name));
    const rand = a => a[Math.floor(Math.random() * a.length)];
    const need = () => total - arr.length;
    const add = u => { if (u && !taken.has(u.name) && need() > 0) { taken.add(u.name); arr.push(u.name); } };
    const free = () => pool.filter(u => !taken.has(u.name));
    let guard = 0;
    if (kind === 'top') {
      pool.slice().sort((a, b) => b.hensachi - a.hensachi || (Math.random() - 0.5)).forEach(add);
    } else if (kind === 'pref') {
      // 地方ごとに順番に、その地方で偏差値の高い大学から
      const lists = REGIONS.map(r => pool.filter(u => r.includes(u.pref)).sort((a, b) => b.hensachi - a.hensachi));
      while (need() > 0 && guard++ < 300) for (const l of lists) { while (l.length && taken.has(l[0].name)) l.shift(); add(l.shift()); }
    } else if (kind === 'near') {
      // 自分と近い偏差値を中心に、格上と格下を少しまぜる
      const my = uni(st.my);
      const hi = free().filter(u => u.hensachi >= my.hensachi + 6), lo = free().filter(u => u.hensachi <= my.hensachi - 8);
      const k = Math.max(1, Math.round(need() / 5));
      for (let i = 0; i < k; i++) { add(rand(hi)); add(rand(lo)); }
      const near = free().sort((a, b) => Math.abs(a.hensachi - my.hensachi) - Math.abs(b.hensachi - my.hensachi)).slice(0, Math.max(60, need() * 3));
      while (need() > 0 && guard++ < 500) add(rand(near.filter(u => !taken.has(u.name))) || rand(free()));
    } else {
      // 偏差値35〜70からバランスよく（ねらう偏差値を決めて、近い大学を抽選）
      while (need() > 0 && guard++ < 1000) {
        const target = 35 + Math.random() * 35;
        const near = free().filter(u => Math.abs(u.hensachi - target) <= 2);
        add(rand(near.length ? near : free()));
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 偏差値Jリーグ（J1・J2・J3、毎シーズン昇格・降格）
  // ---------------------------------------------------------------------------
  const DIVS = ['J1', 'J2', 'J3'];
  const JL_SIZES = [6, 8, 10, 12, 16, 20];
  // 8校以上：上位2校が自動昇格＋3〜6位のプレーオフ勝者が昇格、下位3校が降格（今のJリーグと同じ形）
  // 6校：上位2校が昇格、下位2校が降格（プレーオフなし）
  function jlRules(n) { return n >= 8 ? { auto: 2, down: 3, po: true } : { auto: 2, down: 2, po: false }; }

  function jlSetupHtml() {
    const st = S.settings;
    if (S.jl) {
      const J = S.jl, d = jlMyDiv(J);
      return `<h3>開催中</h3><p>第${J.season}シーズン・各部${J.size}校（${esc(uni(st.my) ? st.my : '')}は${DIVS[d]}）</p>
        <div class="stack"><button class="btn primary" data-act="go" data-v="jl">リーグへ</button>
        <button class="btn danger" data-act="dropJl">破棄して作り直す</button></div>`;
    }
    const n = st.jlSize, total = n * 3;
    const my = uni(st.my);
    const opps = st.jlTeams.map(uni).filter(Boolean);
    const cnt = opps.length + 1;
    const r = jlRules(n);
    return `<h3>J1・J2・J3の3部制（毎シーズン昇格・降格）</h3>
      <p class="muted small" style="margin-top:0">${r.po ? `上位2校が自動昇格、3〜6位で昇格プレーオフ（勝者が昇格）。下位${r.down}校が降格。` : '上位2校が昇格、下位2校が降格。'}各部とも総当たり2回戦。最初の振り分けは偏差値順（高い順にJ1）。</p>
      <div class="label muted small">1部あたりの校数</div>
      <div class="seg compact">${JL_SIZES.map(k => `<button class="${n === k ? 'on' : ''}" data-act="jlSize" data-v="${k}">${k}</button>`).join('')}</div>
      <p class="muted small">合計${total}校・1シーズン${(n - 1) * 2}節</p>
      <div class="label muted small">自分の大学のスタート</div>
      <div class="seg compact"><button class="${!st.jlStartJ3 ? 'on' : ''}" data-act="jlStart" data-v="0">偏差値どおり</button><button class="${st.jlStartJ3 ? 'on' : ''}" data-act="jlStart" data-v="1">J3から成り上がる</button></div>
      <div class="row" style="margin:10px 0 8px"><div class="grow"><b class="num" style="font-size:1.3rem;color:${cnt > total ? 'var(--bad)' : 'var(--lamp)'}">${cnt}</b> / ${total}校</div>${opps.length ? '<button class="btn small danger" data-act="jlClear">全部外す</button>' : ''}</div>
      <div class="chips" style="max-height:220px;overflow-y:auto">${[my].concat(opps).map((u, i) => `<span class="chip">${esc(u.short)}（${u.hensachi}）${i ? `<button data-act="rmJl" data-name="${esc(u.name)}" aria-label="${esc(u.name)}を外す">×</button>` : '<span class="badge">自分</span>'}</span>`).join('')}</div>
      <div class="btn-grid" style="margin-top:10px">
        <button class="btn ghost" data-act="jlAdd" ${cnt >= total ? 'disabled' : ''}>＋ 大学を追加</button>
        <button class="btn ghost" data-act="jlFill" data-v="mix" ${cnt >= total ? 'disabled' : ''}>残りをおまかせ</button>
      </div>
      <div class="btn-grid" style="margin-top:8px">
        <button class="btn ghost small" data-act="jlFill" data-v="top" ${cnt >= total ? 'disabled' : ''}>偏差値上位で埋める</button>
        <button class="btn ghost small" data-act="jlFill" data-v="pref" ${cnt >= total ? 'disabled' : ''}>各地方から埋める</button>
      </div>
      <div style="margin-top:10px"><button class="btn primary" data-act="startJl" ${cnt !== total ? 'disabled' : ''}>${cnt === total ? `開幕（${total}校）` : cnt > total ? `${cnt - total}校多いです（外してください）` : `あと${total - cnt}校えらんでください`}</button></div>`;
  }

  function jlNewDiv(snaps, effect) {
    const my = S.jl ? S.jl.my : S.settings.my;
    return {
      teams: snaps, me: snaps.findIndex(t => t.name === my), effect,
      rounds: makeSchedule(snaps.length).map(gs => gs.map(x => Object.assign(x, { done: false }))),
      round: 0, players: {}, lastRound: null,
    };
  }
  function startJL() {
    const st = S.settings, n = st.jlSize;
    const names = [st.my].concat(st.jlTeams);
    if (names.length !== n * 3) return;
    let order = shuffle(names.map(nm => uniSnap(uni(nm)))).sort((a, b) => b.hensachi - a.hensachi);
    if (st.jlStartJ3) {
      const me = order.find(t => t.name === st.my);
      order = order.filter(t => t !== me);
      order.splice(n * 2, 0, me);
    }
    S.jl = { v: 1, season: 1, effect: st.effect, size: n, my: st.my, divs: [], phase: 'season', po: null, summary: null, history: [] };
    S.jl.divs = [0, 1, 2].map(d => jlNewDiv(order.slice(d * n, d * n + n), st.effect));
    save(KEY.jl, S.jl);
    UI.jlDiv = jlMyDiv(S.jl);
    go('jl');
  }
  function jlMyDiv(J) { return J.divs.findIndex(d => d.me >= 0); }
  function jlSave() { save(KEY.jl, S.jl); }
  function jlRoundsLeft(J) { return J.divs[0].rounds.length - J.divs[0].round; }

  // 全部の節を1つ進める（自分の試合が未消化なら自動で決める）
  function jlAdvanceRound(J) {
    if (J.phase !== 'season') return;
    for (const div of J.divs) if (div.round < div.rounds.length) finishRound(div);
    if (jlRoundsLeft(J) <= 0) jlEndRegular(J);
    jlSave();
  }
  function jlEndRegular(J) {
    const r = jlRules(J.size);
    J.final = J.divs.map(div => standings(div).map(x => x.i));
    if (r.po) {
      const m = {};
      for (const d of [1, 2]) {
        const s = J.final[d];
        m[d] = [[{ home: s[2], away: s[5], seeds: [3, 6], done: false }, { home: s[3], away: s[4], seeds: [4, 5], done: false }]];
      }
      J.po = { stage: 0, m };
      J.phase = 'playoff';
    } else jlBuildSummary(J);
  }
  function poWinner(x) { return x.ra > x.rh ? x.away : x.home; }
  function jlPlayoffAdvance(J) {
    if (J.phase !== 'playoff') return;
    const st = J.po.stage;
    for (const d of [1, 2]) for (const x of J.po.m[d][st]) {
      if (x.done) continue;
      const div = J.divs[d];
      const g = HL.newGame(team(div.teams[x.away], J.effect), team(div.teams[x.home], J.effect), { quiet: true, noDraw: true });
      HL.simToEnd(g);
      x.done = true; x.ra = g.teams[0].runs; x.rh = g.teams[1].runs; x.inn = g.result.innings; x.wo = !!g.walkoff;
    }
    if (st === 0) {
      for (const d of [1, 2]) {
        const [a, b] = J.po.m[d][0];
        const wa = poWinner(a), wb = poWinner(b);
        const seedOf = i => J.final[d].indexOf(i);
        const [hi, lo] = seedOf(wa) < seedOf(wb) ? [wa, wb] : [wb, wa];
        J.po.m[d].push([{ home: hi, away: lo, done: false }]);
      }
      J.po.stage = 1;
    } else jlBuildSummary(J);
    jlSave();
  }
  function jlBuildSummary(J) {
    const r = jlRules(J.size), n = J.size;
    const names = d => J.final[d].map(i => J.divs[d].teams[i].name);
    const up = [[], [], []], down = [[], [], []], poWin = {};
    for (const d of [1, 2]) {
      const s = names(d);
      up[d] = s.slice(0, r.auto);
      if (r.po) { const fin = J.po.m[d][1][0]; poWin[d] = J.divs[d].teams[poWinner(fin)].name; up[d].push(poWin[d]); }
    }
    for (const d of [0, 1]) down[d] = names(d).slice(n - r.down);
    const md = jlMyDiv(J), myName = J.my;
    const myRank = J.final[md].findIndex(i => J.divs[md].teams[i].name === myName) + 1;
    const move = up[md].includes(myName) ? 'up' : down[md].includes(myName) ? 'down' : 'stay';
    let note = `${DIVS[md]} ${myRank}位`;
    if (md === 0 && myRank === 1) note += '・J1優勝！';
    else if (move === 'up') note += poWin[md] === myName ? '・プレーオフを制して' + DIVS[md - 1] + '昇格！' : '・' + DIVS[md - 1] + '昇格！';
    else if (move === 'down') note += '・' + DIVS[md + 1] + '降格…';
    else if (md === 2 && myRank === n) note += '・最下位';
    J.summary = { season: J.season, champs: [0, 1, 2].map(d => names(d)[0]), up, down, poWin, my: { div: md, rank: myRank, move, note } };
    J.history.push({ season: J.season, j1: names(0)[0], div: md, rank: myRank, move });
    J.phase = 'summary';
  }
  function jlNextSeason(J) {
    if (J.phase !== 'summary') return;
    const S2 = J.summary;
    const stay = d => J.divs[d].teams.map(t => t.name).filter(nm => !S2.up[d].includes(nm) && !S2.down[d].includes(nm));
    const lists = [
      stay(0).concat(S2.up[1]),
      S2.down[0].concat(stay(1), S2.up[2]),
      S2.down[1].concat(stay(2)),
    ];
    // 偏差値の書き換えを反映して作り直す
    const snap = nm => uni(nm) ? uniSnap(uni(nm)) : J.divs.flatMap(d => d.teams).find(t => t.name === nm);
    J.divs = lists.map(l => jlNewDiv(l.map(snap), J.effect));
    J.season++; J.phase = 'season'; J.po = null; J.summary = null; J.final = null;
    UI.jlDiv = jlMyDiv(J);
    jlSave();
  }
  function jlMyPO(J) {
    if (J.phase !== 'playoff') return null;
    const d = jlMyDiv(J);
    if (d < 1) return null;
    const ms = J.po.m[d][J.po.stage];
    const idx = ms.findIndex(x => !x.done && (x.home === J.divs[d].me || x.away === J.divs[d].me));
    return idx < 0 ? null : { d, idx, x: ms[idx] };
  }
  function playJL(play) {
    const J = S.jl;
    const resumable = ref => S.game && S.game.leagueRef && S.game.leagueRef.kind === 'jl' && !S.game.over && S.game.leagueRef.season === J.season && ref(S.game.leagueRef);
    if (J.phase === 'playoff') {
      const p = jlMyPO(J); if (!p) return;
      if (resumable(r => r.po && r.stage === J.po.stage)) { go('game'); return; }
      const div = J.divs[p.d];
      const ref = { kind: 'jl', po: true, season: J.season, div: p.d, stage: J.po.stage, idx: p.idx, noDraw: true, poFinal: J.po.stage === 1, up: DIVS[p.d - 1], label: `${DIVS[p.d - 1]}昇格プレーオフ${J.po.stage ? '決勝' : '準決勝'}` };
      startGame(div.teams[p.x.away], div.teams[p.x.home], p.x.home === div.me ? 1 : 0, play, ref, J.effect);
      return;
    }
    const d = jlMyDiv(J), div = J.divs[d], mm = myMatch(div);
    if (!mm) return;
    if (resumable(r => !r.po && r.round === div.round)) { go('game'); return; }
    const ref = { kind: 'jl', season: J.season, div: d, round: div.round, idx: mm.idx, label: `${DIVS[d]} 第${div.round + 1}節` };
    startGame(div.teams[mm.m.away], div.teams[mm.m.home], mm.m.home === div.me ? 1 : 0, play, ref, J.effect);
  }
  function recordJLGame(g) {
    const J = S.jl, ref = g.leagueRef;
    if (!J || ref.season !== J.season) return;
    if (ref.po) {
      if (J.phase !== 'playoff' || J.po.stage !== ref.stage) return;
      const x = J.po.m[ref.div][ref.stage][ref.idx];
      if (!x || x.done) return;
      x.done = true; x.ra = g.teams[0].runs; x.rh = g.teams[1].runs; x.inn = g.result.innings; x.wo = !!g.walkoff;
      jlPlayoffAdvance(J);
      return;
    }
    const div = J.divs[ref.div];
    const m = div.rounds[ref.round] && div.rounds[ref.round][ref.idx];
    if (!m || m.done || J.phase !== 'season') return;
    recordMatch(div, m, g);
    jlAdvanceRound(J);
  }

  function jlZone(J, d, rank) {
    const r = jlRules(J.size), n = J.size;
    if (d > 0 && rank <= r.auto) return ['up', '昇格'];
    if (d > 0 && r.po && rank >= 3 && rank <= 6) return ['po', 'PO'];
    if (d < 2 && rank > n - r.down) return ['down', '降格'];
    if (d === 0 && rank === 1) return ['up', '首位'];
    return null;
  }
  function poRow(J, d, x, label) {
    const div = J.divs[d];
    const nm = (i, win) => `<span class="${win ? 'hl' : ''}" ${i === div.me ? 'style="text-decoration:underline"' : ''}>${esc(div.teams[i].short)}<span class="muted small">（${J.final[d].indexOf(i) + 1}位）</span></span>`;
    const w = x.done ? (x.ra > x.rh ? 0 : 1) : -1;
    return `<div class="muted small" style="margin-top:6px">${label}</div><div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><div class="grow">${nm(x.away, w === 0)}</div><div class="num head">${x.done ? `${x.ra} － ${x.rh}${x.wo ? 'x' : ''}` : '<span class="muted">vs</span>'}</div><div class="grow" style="text-align:right">${nm(x.home, w === 1)}</div></div>`;
  }

  function renderJL() {
    const J = S.jl;
    if (!J) { go('home'); return; }
    const md = jlMyDiv(J);
    if (UI.jlDiv == null || !J.divs[UI.jlDiv]) UI.jlDiv = md;
    const sd = UI.jlDiv, div = J.divs[sd];
    const me = J.divs[md].teams[J.divs[md].me];
    let top = '';
    if (J.phase === 'season') {
      const mdiv = J.divs[md], mm = myMatch(mdiv);
      const R = mdiv.rounds.length;
      if (mm) {
        const a = mdiv.teams[mm.m.away], h = mdiv.teams[mm.m.home];
        top = `<section class="card"><h2>${DIVS[md]} 第${mdiv.round + 1}節／全${R}節</h2>${vsBlock(a, h, '（先攻）', '（後攻）')}
          <div class="stack" style="margin-top:12px"><button class="btn primary" data-act="playJl" data-play="1">采配して戦う</button>
          <div class="btn-grid"><button class="btn ghost" data-act="playJl" data-play="0">結果だけ見る</button>
          <button class="btn ghost" data-act="roster" data-a="${esc(a.name)}" data-b="${esc(h.name)}" data-jl="1">選手を見る</button></div>
          <button class="btn ghost small" style="width:100%" data-act="jlSeason">シーズン終了まで一気に進める</button></div></section>`;
      } else {
        top = `<section class="card"><h2>${DIVS[md]} 第${mdiv.round + 1}節／全${R}節</h2><p>${esc(me.short)}はこの節は試合がありません。</p>
          <div class="stack"><button class="btn primary" data-act="jlNext">この節を進める</button><button class="btn ghost" data-act="jlSeason">シーズン終了まで一気に進める</button></div></section>`;
      }
    } else if (J.phase === 'playoff') {
      const p = jlMyPO(J);
      if (p) {
        const pdiv = J.divs[p.d], a = pdiv.teams[p.x.away], h = pdiv.teams[p.x.home];
        top = `<section class="card"><h2>${DIVS[p.d - 1]}昇格プレーオフ ${J.po.stage ? '決勝' : '準決勝'}</h2>${vsBlock(a, h, '（先攻）', '（後攻）')}
          <div class="stack" style="margin-top:12px"><button class="btn primary" data-act="playJl" data-play="1">采配して戦う</button>
          <button class="btn ghost" data-act="playJl" data-play="0">結果だけ見る</button></div>
          <p class="muted small" style="margin:8px 0 0">負けたら終わりの一発勝負。13回からタイブレーク。</p></section>`;
      } else {
        top = `<section class="card"><h2>昇格プレーオフ ${J.po.stage ? '決勝' : '準決勝'}</h2><p>J2・J3の3〜6位による昇格プレーオフです。</p>
          <button class="btn primary" data-act="jlPo">プレーオフを進める</button></section>`;
      }
    } else {
      const s = J.summary;
      const list = (arr) => arr.length ? arr.map(nm => esc((uni(nm) || { short: nm }).short || nm)).join('・') : '－';
      top = `<div class="champion"><div class="cup">${s.my.move === 'up' || (s.my.div === 0 && s.my.rank === 1) ? '🏆' : s.my.move === 'down' ? '📉' : '⚾'}</div>
        <div class="muted">第${s.season}シーズン 終了</div><h2>${esc(me.short)}：${esc(s.my.note)}</h2>
        <p style="margin:6px 0 0">J1優勝 <b>${esc(s.champs[0])}</b></p></div>
        <section class="card"><h2>昇格・降格</h2>
          <div class="tbl-wrap"><table class="tbl"><tbody>
          <tr><td class="l">J2 → J1</td><td class="nm l ok">${list(s.up[1])}</td></tr>
          <tr><td class="l">J1 → J2</td><td class="nm l ng">${list(s.down[0])}</td></tr>
          <tr><td class="l">J3 → J2</td><td class="nm l ok">${list(s.up[2])}</td></tr>
          <tr><td class="l">J2 → J3</td><td class="nm l ng">${list(s.down[1])}</td></tr>
          </tbody></table></div>
          <p class="muted small">優勝：J1 ${esc(s.champs[0])}／J2 ${esc(s.champs[1])}／J3 ${esc(s.champs[2])}${s.poWin[1] ? `<br>プレーオフ勝者：J2 ${esc(s.poWin[1])}／J3 ${esc(s.poWin[2])}` : ''}</p>
          <button class="btn primary" data-act="jlNextSeason">第${s.season + 1}シーズンへ</button></section>`;
    }
    // 順位表
    const st = standings(div);
    const sRows = st.map((r, k) => {
      const z = jlZone(J, sd, k + 1);
      return `<tr class="${r.i === div.me ? 'me' : ''}"><td>${k + 1}</td><td class="nm l">${esc(r.t.short)} <span class="muted small">${r.t.hensachi}</span>${z ? ` <span class="badge ${z[0]}">${z[1]}</span>` : ''}</td><td>${r.g}</td><td>${r.w}</td><td>${r.l}</td><td>${r.d}</td><td>${r3(r.pct)}</td><td>${k === 0 ? '-' : r.gb.toFixed(1)}</td><td>${r.rs - r.ra > 0 ? '+' : ''}${r.rs - r.ra}</td></tr>`;
    }).join('');
    let po = '';
    if (J.po && sd > 0) {
      const m = J.po.m[sd];
      po = `<section class="card"><h2>${DIVS[sd - 1]}昇格プレーオフ</h2>${poRow(J, sd, m[0][0], '準決勝（3位－6位）')}${poRow(J, sd, m[0][1], '準決勝（4位－5位）')}${m[1] ? poRow(J, sd, m[1][0], '決勝') : '<p class="muted small">決勝は準決勝のあと</p>'}</section>`;
    }
    let last = '';
    if (div.lastRound != null && J.phase === 'season') {
      last = `<section class="card"><h2>${DIVS[sd]} 第${div.lastRound + 1}節の結果</h2>` + div.rounds[div.lastRound].map(m => {
        const a = div.teams[m.away], h = div.teams[m.home];
        const w = m.ra > m.rh ? 0 : m.rh > m.ra ? 1 : -1;
        return `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><div class="grow ${w === 0 ? 'hl' : ''}">${esc(a.short)}</div><div class="num head">${m.ra} － ${m.rh}${m.wo ? 'x' : ''}</div><div class="grow ${w === 1 ? 'hl' : ''}" style="text-align:right">${esc(h.short)}</div></div>`;
      }).join('') + '</section>';
    }
    const rk = rankings(div, UI.rankTab);
    const rkRows = rk.list.length ? rk.list.map((p, k) => `<tr><td>${k + 1}</td><td class="nm l">${esc(p.n)} <span class="muted small">${esc(p.t)}</span></td><td class="hl">${rk.val(p)}</td><td>${rk.sub(p)}</td></tr>`).join('') : `<tr><td colspan="4" class="muted">まだ対象の選手がいません</td></tr>`;
    const hist = J.history.length ? `<section class="card"><h2>歴代の記録</h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th>季</th><th>J1優勝</th><th>${esc(me.short)}</th></tr></thead><tbody>
      ${J.history.slice().reverse().map(h => `<tr><td>${h.season}</td><td class="nm l">${esc(h.j1)}</td><td class="l">${DIVS[h.div]} ${h.rank}位 ${h.move === 'up' ? '<span class="ok">↑昇格</span>' : h.move === 'down' ? '<span class="ng">↓降格</span>' : ''}</td></tr>`).join('')}</tbody></table></div></section>` : '';
    app.innerHTML = `
      <div class="topbar"><button class="icon-btn" data-act="go" data-v="home" aria-label="トップへ">‹</button><h2>偏差値Jリーグ <span class="muted small">第${J.season}シーズン・各部${J.size}校・効き${HL.EFFECT_LABEL[J.effect]}</span></h2></div>
      ${top}
      <section class="card">
        <div class="tabs">${DIVS.map((nm, d) => `<button class="${sd === d ? 'on' : ''}" data-act="jlDiv" data-v="${d}">${nm}${d === md ? '★' : ''}</button>`).join('')}</div>
        <h2>${DIVS[sd]} 順位表${sd === md ? '（自分の所属）' : ''}</h2>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>位</th><th>大学</th><th>試</th><th>勝</th><th>敗</th><th>分</th><th>勝率</th><th>差</th><th>得失</th></tr></thead><tbody>${sRows}</tbody></table></div>
        <p class="muted small" style="margin:6px 0 0">${jlRules(J.size).po ? '昇格＝自動昇格、PO＝昇格プレーオフ（3〜6位）、降格＝下の部へ' : '昇格＝上の部へ、降格＝下の部へ'}</p>
      </section>
      ${po}${last}
      <section class="card"><h2>${DIVS[sd]} 個人成績ランキング</h2>
        <div class="tabs">${[['avg', '打率'], ['hr', '本塁打'], ['rbi', '打点'], ['era', '防御率']].map(([k, n]) => `<button class="${UI.rankTab === k ? 'on' : ''}" data-act="rankJl" data-v="${k}">${n}</button>`).join('')}</div>
        ${rk.note ? `<p class="muted small" style="margin:0 0 4px">${rk.note}</p>` : ''}
        <div class="tbl-wrap"><table class="tbl"><tbody>${rkRows}</tbody></table></div></section>
      ${hist}`;
    if (J.phase === 'season') {
      const mm = myMatch(J.divs[md]);
      if (mm) fillWinProb(J.divs[md].teams[mm.m.away], J.divs[md].teams[mm.m.home], J.effect);
    } else if (J.phase === 'playoff') {
      const p = jlMyPO(J);
      if (p) fillWinProb(J.divs[p.d].teams[p.x.away], J.divs[p.d].teams[p.x.home], J.effect, true);
    }
  }

  // ---------------------------------------------------------------------------
  // 大学データ（検索・偏差値の書き換え）
  // ---------------------------------------------------------------------------
  function renderDB() {
    const q = UI.dbQuery;
    const list = filterUnis(q);
    const shown = list.slice(0, q.limit);
    const nOver = Object.keys(S.settings.overrides).length;
    app.innerHTML = `
      <div class="topbar"><button class="icon-btn" data-act="go" data-v="home" aria-label="戻る">‹</button><h2>大学データ</h2></div>
      <section class="card">
        <p class="muted small" style="margin-top:0">${esc(S.meta && S.meta.description || '')}</p>
        <div class="filters" id="dbFilters">${filtersHtml(q, 'd_')}</div>
        <div class="row"><div class="grow muted small">${list.length}校が該当${nOver ? `・書き換え ${nOver}校` : ''}</div>${nOver ? '<button class="btn small danger" data-act="resetAll">すべて元に戻す</button>' : ''}</div>
      </section>
      <section class="card tight"><div class="list" id="dbList">${shown.map(u => dbRow(u)).join('')}</div>
        ${list.length > shown.length ? `<button class="btn ghost" style="margin-top:10px" data-act="dbMore">さらに表示（残り${list.length - shown.length}校）</button>` : ''}</section>`;
  }
  function dbRow(u) {
    const changed = u.hensachi !== u.orig;
    return `<div class="list-item" style="cursor:default">
      <div class="grow"><div class="t">${esc(u.name)} <span class="muted small">${esc(u.short)}</span></div>
      <div class="muted small">${esc(u.pref)}・${esc(u.type)}・${esc(u.year)}<br>${esc(u.source)}${changed ? `<br><span class="hl">元の値 ${u.orig}</span>` : ''}</div></div>
      <input class="edit-hv num" type="number" min="25" max="80" step="0.5" value="${u.hensachi}" data-edit="${esc(u.name)}" aria-label="${esc(u.name)}の偏差値">
      ${changed ? `<button class="icon-btn" data-act="resetOne" data-name="${esc(u.name)}" aria-label="元に戻す">↺</button>` : ''}</div>`;
  }

  // ---------------------------------------------------------------------------
  // 確率の検証（1万試合）
  // ---------------------------------------------------------------------------
  let calibRun = null;
  function renderCalib() {
    const T = HL.TARGET;
    app.innerHTML = `
      <div class="topbar"><button class="icon-btn" data-act="go" data-v="home" aria-label="戻る">‹</button><h2>確率の検証</h2></div>
      <section class="card">
        <p style="margin-top:0">偏差値50どうしの試合をたくさんシミュレーションして、NPB 2025年の両リーグ平均（1チームあたり）と比べます。偏差値50の打者が平均的な投手と対戦したときに、リーグ平均とほぼ同じになるように合わせています。</p>
        <div class="seg compact" id="calibN"><button data-n="1000">1,000試合</button><button class="on" data-n="10000">10,000試合</button></div>
        <div style="margin-top:10px"><button class="btn primary" data-act="runCalib">シミュレーション開始</button></div>
        <div class="progress" style="margin-top:10px"><i id="calibBar"></i></div>
        <p class="muted small" id="calibMsg">基準値：打率${r3(T.avg)}・出塁率${r3(T.obp)}・OPS${r3(T.ops)}・三振率${pct(T.kPct)}・四球率${pct(T.bbPct)}</p>
      </section>
      <section class="card" id="calibOut"><p class="muted">まだ実行していません。</p></section>
      <section class="card"><h2>1打席の基準確率（偏差値50 × 平均的な投手）</h2>${baseTable()}</section>
      <section class="card" id="calibSweep"><h2>偏差値と強さ（相手は偏差値50）</h2><p class="muted small">シミュレーション後に表示します。</p></section>`;
  }
  function baseTable() {
    const q = HL.paProbs({ con: 0, pow: 0, eye: 0, spd: 0 }, { stf: 0, ctl: 0 }, 0);
    const names = { K: '三振', BB: '四球', HBP: '死球', S: '単打', D: '二塁打', T: '三塁打', HR: '本塁打', OUT: '凡打（ゴロ・フライ・失策を含む）' };
    return `<div class="tbl-wrap"><table class="tbl"><tbody>${Object.keys(names).map(k => `<tr><td class="l">${names[k]}</td><td>${pct(q[k], 2)}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted small">凡打は内野ゴロ${pct(HL.RUN.gbShare, 0)}（一塁走者ありで併殺あり）・外野フライ${pct(HL.RUN.fbShare, 0)}（三塁走者ありで犠飛あり）・ライナー等に分け、凡打の${pct(HL.RUN.errRate)}は失策で出塁。</p>`;
  }
  function runCalib() {
    if (calibRun) return;
    const nBtn = $('#calibN .on'); const N = +(nBtn ? nBtn.dataset.n : 10000);
    const teams = []; for (let i = 0; i < 40; i++) teams.push(HL.buildTeam({ name: '基準大学' + i, short: '基準' + i, hensachi: 50 }, 'std'));
    const agg = HL.newAgg(); let i = 0; const t0 = performance.now();
    calibRun = true;
    const chunk = () => {
      const end = Math.min(N, i + 400);
      for (; i < end; i++) {
        const a = teams[i % 40], b = teams[(i * 7 + 3) % 40 === i % 40 ? (i + 1) % 40 : (i * 7 + 3) % 40];
        const g = HL.newGame(a, b, { seed: (20251201 + i * 2654435761) >>> 0, quiet: true });
        HL.simToEnd(g); HL.aggGame(agg, g);
      }
      const bar = $('#calibBar'); if (!bar) { calibRun = null; return; }
      bar.style.width = (i / N * 100) + '%';
      $('#calibMsg').textContent = `${i.toLocaleString()} / ${N.toLocaleString()} 試合`;
      if (i < N) { setTimeout(chunk, 0); return; }
      const s = HL.aggSummary(agg), T = HL.TARGET;
      const rows = [
        ['打率', s.avg, T.avg, 3, 0.006], ['出塁率', s.obp, T.obp, 3, 0.006], ['長打率', s.slg, T.slg, 3, 0.010], ['OPS', s.ops, T.ops, 3, 0.015],
        ['三振率', s.kPct, T.kPct, 3, 0.006], ['四球率', s.bbPct, T.bbPct, 3, 0.004],
        ['本塁打/試合', s.hrPerGame, T.hrPerGame, 2, 0.05], ['得点/試合', s.runsPerGame, T.runsPerGame, 2, 0.15],
        ['盗塁/試合', s.sbPerGame, T.sbPerGame, 2, 0.08], ['盗塁成功率', s.sbPct, T.sbPct, 3, 0.03],
        ['併殺打/試合', s.gidpPerGame, T.gidpPerGame, 2, 0.08], ['犠飛/試合', s.sfPerGame, T.sfPerGame, 2, 0.05],
        ['失策/試合', s.errPerGame, T.errPerGame, 2, 0.08], ['防御率', s.era, T.era, 2, 0.2],
      ];
      const fmt = (v, d) => d === 3 ? r3(v) : v.toFixed(d);
      const ok = rows.filter(r => Math.abs(r[1] - r[2]) <= r[4]).length;
      $('#calibOut').innerHTML = `<h2>結果（${N.toLocaleString()}試合・${((performance.now() - t0) / 1000).toFixed(1)}秒）</h2>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>指標</th><th>シミュ</th><th>NPB2025</th><th>差</th><th>判定</th></tr></thead><tbody>
        ${rows.map(([n, v, t, d, tol]) => `<tr><td class="l">${n}</td><td>${fmt(v, d)}</td><td>${fmt(t, d)}</td><td>${(v - t >= 0 ? '+' : '') + (v - t).toFixed(d)}</td><td class="${Math.abs(v - t) <= tol ? 'ok' : 'ng'}">${Math.abs(v - t) <= tol ? 'OK' : 'ずれ'}</td></tr>`).join('')}
        </tbody></table></div><p class="muted small">${rows.length}項目中 ${ok}項目が許容範囲内。1チーム1試合あたり。</p>`;
      console.log('[偏差値リーグ 検証]', N, '試合', s);
      sweep();
      calibRun = null;
    };
    setTimeout(chunk, 0);
  }
  function sweep() {
    const eff = S.settings.effect;
    const rows = [];
    for (const h of [35, 40, 45, 50, 55, 60, 65, 70]) {
      let w = 0, l = 0, rs = 0, ra = 0; const A = HL.newAgg();
      for (let i = 0; i < 200; i++) {
        const ta = HL.buildTeam({ name: 'S' + h + '_' + (i % 20), hensachi: h }, eff), tb = HL.buildTeam({ name: 'S50_' + (i % 20), hensachi: 50 }, eff);
        const g = HL.newGame(i % 2 ? ta : tb, i % 2 ? tb : ta, { seed: 7 + i, quiet: true }); HL.simToEnd(g);
        const me = g.teams[i % 2 ? 0 : 1], op = g.teams[i % 2 ? 1 : 0];
        HL.aggGame(A, { teams: [me] }); rs += me.runs; ra += op.runs; if (me.runs > op.runs) w++; else if (me.runs < op.runs) l++;
      }
      const s = HL.aggSummary(A);
      rows.push(`<tr><td>${h}</td><td>${r3(s.avg)}</td><td>${(A.hr / 200).toFixed(2)}</td><td>${(rs / 200).toFixed(2)}</td><td>${(ra / 200).toFixed(2)}</td><td>${r3(w / Math.max(1, w + l))}</td></tr>`);
    }
    $('#calibSweep').innerHTML = `<h2>偏差値と強さ（相手は偏差値50・効き：${HL.EFFECT_LABEL[eff]}）</h2>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>偏差値</th><th>打率</th><th>本塁打/試</th><th>得点</th><th>失点</th><th>勝率</th></tr></thead><tbody>${rows.join('')}</tbody></table></div><p class="muted small">各200試合。</p>`;
  }

  // ---------------------------------------------------------------------------
  // 操作
  // ---------------------------------------------------------------------------
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) {
      const nb = e.target.closest('#calibN button');
      if (nb) { document.querySelectorAll('#calibN button').forEach(b => b.classList.toggle('on', b === nb)); }
      if (e.target.id === 'picker') closePicker();
      return;
    }
    if (el.disabled) return;
    const act = el.dataset.act, v = el.dataset.v;
    const st = S.settings;
    switch (act) {
      case 'go': go(v); break;
      case 'effect': st.effect = v; saveSettings(); render(); break;
      case 'mode': st.mode = v; saveSettings(); render(); break;
      case 'side': st.side = +v; saveSettings(); render(); break;
      case 'pick': {
        const tgt = el.dataset.target;
        if (tgt === 'my') openPicker('自分の大学をえらぶ', u => { st.my = u.name; st.leagueOpp = st.leagueOpp.filter(n => n !== u.name); st.cupOpp = st.cupOpp.filter(n => n !== u.name); st.jlTeams = st.jlTeams.filter(n => n !== u.name); if (st.opp === u.name) st.opp = st.my === '早稲田大学' ? '慶應義塾大学' : '早稲田大学'; });
        else if (tgt === 'opp') openPicker('対戦相手をえらぶ', u => { st.opp = u.name; }, [st.my]);
        else openPicker('リーグに加える大学', u => { if (!st.leagueOpp.includes(u.name) && st.leagueOpp.length < 19) st.leagueOpp.push(u.name); return 19 - st.leagueOpp.length; }, [st.my].concat(st.leagueOpp), true);
        break;
      }
      case 'pickUni': {
        const u = uni(el.dataset.name);
        if (P.multi && u && P.onPick) {
          // 続けて何校も選べる（W杯の参加校えらび）
          const more = P.onPick(u); P.exclude.add(u.name); saveSettings(); render();
          if (!(more > 0)) { closePicker(); toast('そろいました'); }
          else { $('#pickerTitle').textContent = `${P.title}（あと${more}校まで）`; renderPickerList(); toast(`${u.name} を追加`); }
          break;
        }
        closePicker();
        if (u && P.onPick) { P.onPick(u); saveSettings(); render(); }
        break;
      }
      case 'closePicker': closePicker(); break;
      case 'rmLeague': st.leagueOpp = st.leagueOpp.filter(n => n !== el.dataset.name); saveSettings(); render(); break;
      case 'autoLeague': st.leagueOpp = []; fillTeams(st.leagueOpp, st.leagueSize - 1, 'near'); saveSettings(); render(); break;
      case 'leagueClear': st.leagueOpp = []; saveSettings(); render(); break;
      case 'leagueSize': st.leagueSize = +v; saveSettings(); render(); break;
      case 'startSingle': {
        const my = uni(st.my), opp = uni(st.opp);
        const play = el.dataset.play === '1';
        if (st.side === 1) startGame(opp, my, 1, play); else startGame(my, opp, 0, play);
        break;
      }
      case 'roster': S.rosterA = el.dataset.a; S.rosterB = el.dataset.b; S.rosterBack = el.dataset.league ? 'league' : el.dataset.cup ? 'cup' : el.dataset.jl ? 'jl' : 'home'; S.rosterEffect = el.dataset.league && S.league ? S.league.effect : el.dataset.cup && S.cup ? S.cup.effect : el.dataset.jl && S.jl ? S.jl.effect : st.effect; go('roster'); break;
      case 'resumeGame': go('game'); break;
      case 'leaveGame': stopAuto(); saveGame(); go(S.game && S.game.leagueRef ? (S.game.leagueRef.kind || 'league') : 'home'); break;
      case 'next': doStep(); break;
      case 'auto': toggleAuto(); break;
      case 'skip': stopAuto(); HL.simToEnd(S.game, { auto: true }); onGameOver(); break;
      case 'toResult': onGameOver(); break;
      case 'off': UI.offMode = v; renderGame(); break;
      case 'steal': HL.steal(S.game); afterStep(); break;
      case 'def':
        if (v === 'normal') { UI.ibb = false; UI.showRelief = false; }
        if (v === 'ibb') { UI.ibb = !UI.ibb; UI.showRelief = false; }
        if (v === 'relief') { UI.showRelief = !UI.showRelief; }
        renderGame(); break;
      case 'relieve': { const g = S.game; HL.changePitcher(g, 1 - g.half, +el.dataset.j); UI.showRelief = false; saveGame(); renderGame(); break; }
      case 'again': go('home'); break;
      case 'startLeague': startLeague(); break;
      case 'goLeague': go('league'); break;
      case 'dropLeague': case 'newLeague':
        if (act === 'newLeague' || confirm('リーグを破棄します。よろしいですか？')) { S.league = null; save(KEY.league, null); if (S.game && S.game.leagueRef) { S.game = null; save(KEY.game, null); } st.mode = 'league'; saveSettings(); go('home'); }
        break;
      case 'playLeague': {
        const L = S.league, mm = myMatch(L);
        if (!mm) break;
        if (S.game && S.game.leagueRef && !S.game.leagueRef.kind && !S.game.over && S.game.leagueRef.round === L.round) { go('game'); break; }
        const play = el.dataset.play === '1';
        startGame(L.teams[mm.m.away], L.teams[mm.m.home], mm.m.home === L.me ? 1 : 0, play, { round: L.round, idx: mm.idx }, L.effect);
        break;
      }
      case 'byeLeague': finishRound(S.league); save(KEY.league, S.league); render(); toast(`第${S.league.round}節の試合を進めました`); break;
      case 'rank': UI.rankTab = v; renderLeague(); break;
      case 'dbMore': UI.dbQuery.limit += 150; renderDB(); break;
      case 'resetOne': delete st.overrides[el.dataset.name]; applyOverrides(); saveSettings(); S.wpCache = {}; renderDB(); break;
      case 'resetAll': if (confirm('書き換えた偏差値をすべて元に戻します。')) { st.overrides = {}; applyOverrides(); saveSettings(); S.wpCache = {}; renderDB(); } break;
      case 'runCalib': runCalib(); break;
      case 'cupAdd': openPicker('W杯に加える大学', u => { if (!st.cupOpp.includes(u.name) && st.cupOpp.length < 31) st.cupOpp.push(u.name); return 31 - st.cupOpp.length; }, [st.my].concat(st.cupOpp), true); break;
      case 'cupFill': cupFill(el.dataset.v); saveSettings(); render(); break;
      case 'cupClear': st.cupOpp = []; saveSettings(); render(); break;
      case 'rmCup': st.cupOpp = st.cupOpp.filter(n => n !== el.dataset.name); saveSettings(); render(); break;
      case 'startCup': startCup(); break;
      case 'playCup': playCup(el.dataset.play === '1'); break;
      case 'cupNext': cupAdvance(S.cup); render(); window.scrollTo(0, 0); break;
      case 'cupAll': { let k = 0; while (S.cup.stage < CUP_STAGES.length && k++ < 10) cupAdvance(S.cup); render(); window.scrollTo(0, 0); break; }
      case 'cupTab': UI.cupTab = v; renderCup(); break;
      case 'rankCup': UI.rankTab = v; renderCup(); break;
      case 'jlSize': st.jlSize = +v; saveSettings(); render(); break;
      case 'jlStart': st.jlStartJ3 = v === '1'; saveSettings(); render(); break;
      case 'jlAdd': openPicker('J1〜J3に加える大学', u => { const tot = st.jlSize * 3 - 1; if (!st.jlTeams.includes(u.name) && st.jlTeams.length < tot) st.jlTeams.push(u.name); return tot - st.jlTeams.length; }, [st.my].concat(st.jlTeams), true); break;
      case 'jlFill': fillTeams(st.jlTeams, st.jlSize * 3 - 1, v); saveSettings(); render(); break;
      case 'jlClear': st.jlTeams = []; saveSettings(); render(); break;
      case 'rmJl': st.jlTeams = st.jlTeams.filter(n => n !== el.dataset.name); saveSettings(); render(); break;
      case 'startJl': startJL(); break;
      case 'playJl': playJL(el.dataset.play === '1'); break;
      case 'jlNext': jlAdvanceRound(S.jl); render(); window.scrollTo(0, 0); break;
      case 'jlSeason': { const J = S.jl; let k = 0; while (J.phase === 'season' && k++ < 60) jlAdvanceRound(J); render(); window.scrollTo(0, 0); break; }
      case 'jlPo': jlPlayoffAdvance(S.jl); render(); window.scrollTo(0, 0); break;
      case 'jlNextSeason': jlNextSeason(S.jl); render(); window.scrollTo(0, 0); toast(`第${S.jl.season}シーズン開幕`); break;
      case 'jlDiv': UI.jlDiv = +v; renderJL(); break;
      case 'rankJl': UI.rankTab = v; renderJL(); break;
      case 'dropJl':
        if (confirm('J1〜J3のリーグを破棄します。よろしいですか？')) { S.jl = null; save(KEY.jl, null); if (S.game && S.game.leagueRef && S.game.leagueRef.kind === 'jl') { S.game = null; save(KEY.game, null); } st.mode = 'jl'; saveSettings(); go('home'); }
        break;
      case 'dropCup': case 'newCup':
        if (act === 'newCup' || confirm('大会を破棄します。よろしいですか？')) { S.cup = null; save(KEY.cup, null); if (S.game && S.game.leagueRef && S.game.leagueRef.kind === 'cup') { S.game = null; save(KEY.game, null); } st.mode = 'cup'; saveSettings(); go('home'); }
        break;
    }
  });

  // 検索・絞り込み・偏差値の書き換え
  function onFilter(e) {
    const f = e.target.dataset.f;
    if (f) {
      const isP = f.startsWith('p_'), key = f.slice(2);
      const q = isP ? P : UI.dbQuery;
      q[key] = e.target.value;
      if (isP) renderPickerList();
      else { q.limit = 100; const pos = e.target.selectionStart; renderDB(); const el = document.querySelector(`[data-f="${f}"]`); if (el) { el.focus(); if (el.setSelectionRange && pos != null) try { el.setSelectionRange(pos, pos); } catch (x) { /* select 要素など */ } } }
      return;
    }
    const name = e.target.dataset.edit;
    if (name && e.type === 'change') {
      const u = uni(name); const val = Math.round(parseFloat(e.target.value) * 2) / 2;
      if (!u || !isFinite(val) || val < 25 || val > 80) { toast('偏差値は25〜80で入力してください'); e.target.value = u ? u.hensachi : ''; return; }
      if (val === u.orig) delete S.settings.overrides[name]; else S.settings.overrides[name] = val;
      applyOverrides(); saveSettings(); S.wpCache = {};
      toast(`${u.name} の偏差値を ${val} にしました`);
      renderDB();
    }
  }
  document.addEventListener('input', e => { if (e.target.dataset.f && e.target.type === 'search') onFilter(e); });
  document.addEventListener('change', e => { if (e.target.dataset.f && e.target.type !== 'search') onFilter(e); else if (e.target.dataset.edit) onFilter(e); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#picker').hidden) closePicker(); });

  boot();
})();
