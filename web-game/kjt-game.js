// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
/* KJT Practice World — invest play money at real prices (web version of the KJT Finance practice game)
   Knowing Jesus Today · free, no account, no tracking. Everything a visitor does is kept in their own browser (localStorage) only.
   Prices come through the site's own price relay (see kjt-practice-game.php), never from the visitor's browser to other sites.
   Mount: <div id="kjt-practice-game" data-api="/wp-json/kjt/v1/game-price" data-img="/path/to/images/"></div> + this script + kjt-game.css
   All words shown to visitors are in KJTG_TEXT below, ready to translate. */
(function () {
  'use strict';
  const VERSION = '1.57';
  const T = window.KJTG_TEXT = Object.assign({
    title: 'Practice World', sub: 'Play money: nothing here is real money',
    introH: 'Try yourself with play money', intro: 'See how you would do as an investor, without risking a cent. Buy and sell real stocks, ETFs and funds, and gold and silver, at their real prices, pay realistic fees, and watch how your choices do over the weeks and months.',
    pts: ['Real prices', 'Real costs: a fee per trade, and a charge to change currency', 'Time machine: start in the past (1, 5, 10, 20 years ago) and see how you would have done', 'Compared with simply holding one broad index fund', 'Kept only in this browser: no account, nothing sent to anyone'],
    tryLuck: '🎲 Try your luck', soundOn: '🔊 Sound on', soundOff: '🔇 Sound off',
    portfolio: 'Your practice portfolio', started: 'Started with {cash} on {date}', cash: 'Cash', upDown: 'Up or down', change: 'Change',
    ifReal: '<b>If this had been real money</b>, you would be {updown} {amt}, after {fees} in fees, before tax.', up: 'up', down: 'down',
    nothingYet: 'Nothing bought yet: press <b>+ Buy</b> to make your first trade.', missing: 'A price could not be loaded: it counts at what you paid until then.',
    compare: 'Compared with the index', yours: 'Your choices', allIn: 'All in {sym}', diff: 'Difference', pts2: 'pts',
    ahead: '<b>You are ahead of the index by {d} points.</b> Well done. Keep watching whether it lasts over months and years: that is the real test.',
    behind: '<b>The index is ahead by {d} points.</b> That is normal: over the years most professional fund managers do no better than the index. Holding a broad index fund is a sound choice too.',
    even: '<b>About even with the index.</b>', noBench: 'The comparison appears once prices load.',
    best: 'Best choice', worst: 'Weakest choice', hold: 'What you hold', nothing: 'Nothing yet.', buy: '+ Buy', trades: 'Trades',
    settings: 'Settings, or start over', foot: 'Play money only. Costs used: {fee} per trade{fx}{metal}. Index: {bench}. Taxes are not counted. Tap a trade to take it back.',
    fxFoot: ', {p}% to change currency', metalFoot: ', metals {p}% over the spot price to buy and under it to sell',
    setupH: 'Practice settings', startCash: 'Play money to start with', currency: 'Your currency', startDate: 'Start date',
    startHint: 'Pick an earlier start date to see how you would have done, buying at the prices of that time.',
    feeL: 'Fee per buy or sell', fxL: 'Charge to change currency (%)', feeHint: 'Banks charge about $9.95 per trade and 1.5% to 2.5% to change currency; some online brokers charge $0 per trade.',
    metalL: 'Precious metals: dealer margin over and under the spot price (%)', metalHint: 'Dealers sell coins and bars a few percent above the spot price and buy them back a little below it.',
    benchL: 'Compare with this index fund (symbol)', save: 'Save', cancel: 'Cancel', close: 'Close', startOver: 'Start over', reset: 'Start over? All practice trades are removed.',
    buyH: 'Buy (play money)', buyMore: 'Buy more {s}', find: 'Find it: symbol or name', findPh: 'e.g. XEQT, VFV, Apple, Shopify', search: 'Search', searching: 'Searching…',
    noConn: 'Prices could not be reached. Try again in a moment.', notFound: 'Nothing found. Try the symbol.', chosen: 'Chosen:',
    orMetals: 'Or precious metals, at today\'s price:', byAmt: 'An amount to spend', byQty: 'A number of {u}', shares: 'shares', ounces: 'ounces',
    howMuch: 'How much to spend ({c})', howMany: 'How many {u}', day: 'Day', cashYou: 'Cash you have: {c}', earlier: '. An earlier day buys at that day\'s closing price.',
    enterAmt: 'Enter an amount.', enterQty: 'Enter how many {u}.', whole: 'Whole shares only.', getting: 'Getting the price…',
    noPrice: 'No price for that day. Try another day.', notOne: 'Not enough for one share: one costs {c} with the fee.', notOz: 'Not enough for 0.01 oz.',
    fee: 'fee', fxc: 'currency', margin: 'dealer margin', spot: 'spot', closeOf: 'close of {d}', moreThanCash: 'more than your cash',
    buyBtn: 'Buy', sellBtn: 'Sell', sellH: 'Sell {s} (play money)', howManySell: 'How many{u} (you hold {n})', gain: 'gain', loss: 'loss',
    noCash: 'Not enough play cash for that.', noHold: 'You did not hold that many on {d}.', takeBack: 'Take back this trade: {k} {n} {s} on {d}?', laterFirst: 'Take back the later sales of it first.',
    bought: 'Bought', sold: 'Sold', youHold: 'You hold', priceNow: 'Price now', value: 'Value', cost: 'What it cost (average, with fees)', fromSales: 'From sales',
    buyMoreBtn: '+ Buy more', watchH: '📈 Market watch', watchSub: 'real prices', watchHint: 'Small line: the last year. Tap one for its full chart, then buy it with play money if you like.',
    watchEmpty: 'Follow any stock, ETF, fund or market here, to see how it does before you buy it.', watchAdd: '+ Add a stock, ETF or fund', markets: 'Markets:', watchStop: 'Stop watching',
    buyPlay: '🎮 Buy with play money', addWatchH: 'Add to Market watch', index: 'index', lookH: 'Its price', lookAll: 'All', lookChg: '{p} over this time', lookHi: 'high {h} · low {l}', lookNo: 'No price history to show.', yes: 'Yes', no: 'No', metals: { gold: 'Gold', silver: 'Silver', platinum: 'Platinum', palladium: 'Palladium' },
    tmH: '⏳ Time machine', tmSub: 'What if I had bought it years ago? See what it would be worth today.', tmIntro: 'Choose what, how much and when: see what it would be worth today.',
    tmAmt: 'Amount', tmDay: 'Bought on', tmYears: ['1 year ago', '5 years', '10 years', '20 years'], tmTravel: 'Travelling back in time… (getting the prices)',
    tmBought: 'On {d}, {amt} bought {n} at {p}.', tmToday: 'Today', tmYear: 'a year on average', tmInstead: '{x} instead', tmGold: 'In gold', tmNote: 'Price only: dividends, fees and taxes are not counted.',
    tmNoPrice: 'No price for that day: it may not have existed yet. Try a later day.', tmPast: 'Enter an amount and a day in the past.', startYears: ['Today', '1 year ago', '5 years', '10 years', '20 years'],
    verse: '“He that is faithful in that which is least is faithful also in much.” Luke 16:10', checkCheck: 'Check the amount and the day.', badCash: 'How much play money to start with?', badFees: 'Check the fees.', badBench: 'Which index fund to compare with?'
  }, window.KJTG_TEXT || {});
  const fill = (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => o[k] != null ? o[k] : m);
  const METALS = [{ sym: 'GC=F', key: 'gold' }, { sym: 'SI=F', key: 'silver' }, { sym: 'PL=F', key: 'platinum' }, { sym: 'PA=F', key: 'palladium' }];
  const isMetal = s => METALS.some(m => m.sym === s), metalName = s => T.metals[METALS.find(m => m.sym === s).key];
  const CURS = ['CAD', 'USD', 'EUR', 'GBP', 'AUD'];
  const root = document.getElementById('kjt-practice-game'); if (!root) return;
  const API = root.dataset.api || '/wp-json/kjt/v1/game-price', IMG = (root.dataset.img || '').replace(/\/?$/, '/');
  root.classList.add('kjtg'); root.style.setProperty('--kjtg-quiet', `url("${IMG}play-quiet.webp")`); root.style.setProperty('--kjtg-busy', `url("${IMG}play-busy.webp")`); root.style.setProperty('--kjtg-busy-s', `url("${IMG}play-busy-s.webp")`);

  /* ---------- the visitor's game, in this browser only ---------- */
  const KEY = 'kjtPracticeGame', PKEY = 'kjtPracticePrices';
  let G = load(KEY) || null; const P = load(PKEY) || { h: {}, c: {}, t: {} };   /* price history [[date, close]], currency, fetched time */
  function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function store() { try { localStorage.setItem(KEY, JSON.stringify(G)); } catch (e) {} }
  function storeP() { try { localStorage.setItem(PKEY, JSON.stringify(P)); } catch (e) {} }
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const dnum = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5), dstr = n => new Date(n * 864e5).toISOString().slice(0, 10);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lang = document.documentElement.lang || 'en';
  const money = (v, c) => { const hm = G ? G.home : 'USD'; c = c || hm; try { return new Intl.NumberFormat(lang, { style: 'currency', currency: c, currencyDisplay: c === hm ? 'narrowSymbol' : 'code', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v); } catch (e) { return (c || '') + ' ' + (+v).toFixed(2); } };
  const sgn = (v, c) => (v >= 0 ? '+' : '−') + money(Math.abs(v), c);
  const pct = v => v == null || !isFinite(v) ? '—' : (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(1) + '%';
  const cls = v => v == null ? '' : v > 0.00001 ? 'up' : v < -0.00001 ? 'down' : '';
  const fmtN = v => (+v).toLocaleString(lang, { maximumFractionDigits: 4 });
  const fmtD = s => { try { return new Date(s + 'T12:00:00').toLocaleDateString(lang, { year: 'numeric', month: 'short', day: 'numeric' }); } catch (e) { return s; } };
  const num = s => { const v = parseFloat(String(s || '').replace(/[^\d.\-]/g, '')); return isFinite(v) ? v : NaN; };

  /* ---------- prices through the site's relay ---------- */
  async function api(params) {
    const u = API + (API.includes('?') ? '&' : '?') + new URLSearchParams(params);
    const r = await fetch(u, { credentials: 'omit' }); if (!r.ok) throw new Error('http ' + r.status); return r.json();
  }
  async function history(sym, long) {   /* daily for a year, weekly for five years ('max': monthly, the whole history) */
    const tk = sym + (long === 'max' ? 'M' : long ? 'L' : ''), t = Date.now(); if (P.t[tk] && t - P.t[tk] < (long === 'max' ? 72 : long ? 6 : 0.25) * 3600e3) return true;
    try { const j = await api({ type: 'chart', symbol: sym, range: long === 'max' ? 'max' : long ? '5y' : '1y', interval: long === 'max' ? '1mo' : long ? '1wk' : '1d' }), r = j.chart.result[0], q = r.indicators.quote[0];
      const m = new Map(P.h[sym] || []); r.timestamp.forEach((ts, i) => { const v = q.close[i]; if (v != null) m.set(new Date((ts + (r.meta.gmtoffset || 0)) * 1000).toISOString().slice(0, 10), v); });
      if (r.meta.regularMarketPrice) m.set(today(), r.meta.regularMarketPrice);
      P.h[sym] = [...m.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1); P.c[sym] = isMetal(sym) ? 'USD' : r.meta.currency; P.t[tk] = t; storeP(); return true;
    } catch (e) { return false; }
  }
  const fresh = async sym => { const a = await history(sym, false); if (!P.t[sym + 'L']) await history(sym, true); return a; };
  function px(sym, date) {   /* the price on a day: the last close on or before it (not more than 10 days before) */
    const h = P.h[sym]; if (!h || !h.length) return null; const d = date || today(); let lo = 0, hi = h.length - 1, k = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (h[m][0] <= d) { k = m; lo = m + 1; } else hi = m - 1; }
    if (k < 0 || dnum(d) - dnum(h[k][0]) > (dnum(today()) - dnum(d) > 1500 ? 40 : 10)) return null; return { price: h[k][1], cur: P.c[sym], date: h[k][0] };
  }
  const fxSym = cur => cur + G.home + '=X';
  function fx(cur, date) { if (!cur || cur === G.home) return 1; const p = px(fxSym(cur), date) || px(fxSym(cur)); return p ? p.price : null; }
  async function needFx(cur) { if (cur && cur !== G.home && !P.h[fxSym(cur)]) await fresh(fxSym(cur)); }

  /* ---------- the game's arithmetic (the same as in KJT Finance) ---------- */
  const trades = () => G.trades.slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id);
  const began = () => { const t = trades()[0]; return t && t.date < G.began ? t.date : G.began; };
  function sim(trs, upTo) {
    const pos = {}; let cash = G.cash, real = 0, fees = 0, bad = null;
    for (const t of trs) { if (upTo && t.date > upTo) break;
      const p = pos[t.symbol] = pos[t.symbol] || { sym: t.symbol, name: t.name, cur: t.currency, qty: 0, cost: 0, real: 0, paid: 0 };
      const gross = t.qty * t.price * t.fx;
      if (t.kind === 'buy') { cash -= gross + t.fees; p.qty += t.qty; p.cost += gross + t.fees; p.paid += gross + t.fees; if (cash < -0.005 && !bad) bad = [t, 'cash']; }
      else { if (t.qty > p.qty + 1e-9 && !bad) bad = [t, 'qty']; const n = Math.min(t.qty, p.qty), avg = p.qty ? p.cost / p.qty : 0, g = n * t.price * t.fx - t.fees - avg * n;
        cash += n * t.price * t.fx - t.fees; p.cost -= avg * n; p.qty -= n; p.real += g; real += g; if (p.qty < 1e-9) { p.qty = 0; p.cost = 0; } }
      fees += t.fees; }
    return { cash, pos, real, fees, bad };
  }
  function valueOn(trs, d) {
    const s = sim(trs, d); let v = s.cash, missing = false;
    for (const p of Object.values(s.pos)) { if (p.qty <= 0) continue; const q = px(p.sym, d), f = q && fx(q.cur || p.cur, d);
      if (!q || !f) { missing = true; v += p.cost; continue; } p.price = q.price; p.value = p.qty * q.price * f; v += p.value; }
    return { v, s, missing };
  }
  function bench(d) { const b = began(), p0 = px(G.bench, b), p1 = px(G.bench, d); if (!p0 || !p1) return null; const f0 = fx(p0.cur, b), f1 = fx(p1.cur || p0.cur, d); if (!f0 || !f1) return null;
    return (G.cash - G.fee) / (p0.price * f0) * p1.price * f1; }

  /* ---------- Market watch: real prices to look at before buying (kept in this browser) ---------- */
  const WKEY = 'kjtPracticeWatch', QUICK = [['^GSPC', 'S&P 500 (US)'], ['^GSPTSE', 'Toronto (TSX)'], ['^IXIC', 'Nasdaq'], ['^DJI', 'Dow Jones']];
  let WL = load(WKEY) || []; const saveW = () => { try { localStorage.setItem(WKEY, JSON.stringify(WL)); } catch (e) {} };
  function spark(sym) { const from = dstr(dnum(today()) - 366), v = (P.h[sym] || []).filter(x => x[0] >= from).map(x => x[1]); if (v.length < 5) return '<span class="kjtg-spark"></span>';
    const st = Math.max(1, Math.floor(v.length / 80)), u = v.filter((x, i) => i % st === 0 || i === v.length - 1), lo = Math.min(...u), hi = Math.max(...u);
    const pts = u.map((x, i) => (i * 100 / (u.length - 1)).toFixed(1) + ',' + (28 - (hi > lo ? (x - lo) / (hi - lo) : .5) * 26).toFixed(1)).join(' ');
    return `<span class="kjtg-spark ${u[u.length - 1] >= u[0] ? 'up' : 'down'}"><svg viewBox="0 0 100 30" preserveAspectRatio="none"><polyline points="${pts}"/></svg></span>`; }
  function watchHtml() {
    const rows = WL.map(w => { const h = P.h[w.s] || [], last = h[h.length - 1], prev = h[h.length - 2], ch = last && prev ? last[1] / prev[1] - 1 : null, idx = w.s.startsWith('^');
      return `<button class="kjtg-row kjtg-wrow" data-watch="${esc(w.s)}"><span class="kjtg-wsym">${esc(w.s.replace(/^\^/, ''))}</span><span class="kjtg-l"><b>${esc(w.n || w.s)}</b><small>${idx ? esc(T.index) : esc(w.t || '')}</small></span>${spark(w.s)}
        <span class="kjtg-r"><b>${last ? (idx ? fmtN(+last[1].toFixed(2)) : money(last[1], P.c[w.s])) : '—'}</b><small class="${cls(ch)}">${ch != null ? (ch > 0 ? '▲' : ch < 0 ? '▼' : '') + Math.abs(ch * 100).toFixed(2) + '%' : ''}</small></span><span class="kjtg-go">›</span></button>`; }).join('');
    const quick = QUICK.filter(x => !WL.some(w => w.s === x[0]));
    return `<h2 class="kjtg-h">${esc(T.watchH)} <small>${esc(T.watchSub)}</small></h2><div class="kjtg-card">${WL.length ? `<p class="kjtg-sub" style="margin-top:0">${esc(T.watchHint)}</p>${rows}` : `<p class="kjtg-sub" style="margin-top:0">${esc(T.watchEmpty)}</p>`}
      <div class="kjtg-btns"><button class="kjtg-btn light" data-a="wadd">${esc(T.watchAdd)}</button></div>${quick.length ? `<p class="kjtg-sub">${esc(T.markets)}</p><div class="kjtg-segs">${quick.map(x => `<button data-wq="${esc(x[0])}|${esc(x[1])}">+ ${esc(x[1])}</button>`).join('')}</div>` : ''}</div>`;
  }
  async function watchPut(sym, name, type) { if (WL.some(w => w.s === sym)) return; WL.push({ s: sym, n: name, t: type }); saveW(); render(); if (await fresh(sym)) render(); }
  function watchAdd() {
    open(`<h2>${esc(T.addWatchH)}</h2><label class="kjtg-f"><span>${esc(T.find)}</span><div class="kjtg-srow"><input name="find" autocomplete="off" placeholder="${esc(T.findPh)}"><button class="kjtg-btn light" data-f="find" type="button">${esc(T.search)}</button></div></label><div class="kjtg-res"></div>
      <div class="kjtg-btns"><button class="kjtg-btn light" data-f="cancel">${esc(T.close)}</button></div>`, box => {
      const find = async () => { const v = (box.querySelector('[name=find]').value || '').trim(); if (!v) return; const res = box.querySelector('.kjtg-res'); res.innerHTML = `<p>${esc(T.searching)}</p>`;
        let r; try { const j = await api({ type: 'search', q: v }); r = (j.quotes || []).filter(x => x.symbol && ['EQUITY', 'ETF', 'MUTUALFUND', 'INDEX'].includes(x.quoteType)).slice(0, 8); } catch (e) { res.innerHTML = `<p class="kjtg-warn">${esc(T.noConn)}</p>`; return; }
        res.innerHTML = r.length ? r.map((x, k) => `<button type="button" class="kjtg-row" data-k="${k}"><span class="kjtg-l"><b>${esc(x.symbol)}</b><small>${esc(x.longname || x.shortname || '')}</small></span><span class="kjtg-r"><small>${esc(x.typeDisp || x.quoteType)} · ${esc(x.exchDisp || x.exchange || '')}</small></span></button>`).join('') : `<p>${esc(T.notFound)}</p>`;
        res.querySelectorAll('[data-k]').forEach(bn => bn.onclick = () => { const x = r[+bn.dataset.k]; closeSheet(); watchPut(x.symbol, x.longname || x.shortname || x.symbol, x.typeDisp || x.quoteType); }); };
      box.querySelector('[name=find]').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); find(); } });
      box.onclick = e => { const f = e.target.dataset.f; if (f === 'cancel') closeSheet(); else if (f === 'find') find(); };
    });
  }
  function watchSheet(sym) {
    const w = WL.find(x => x.s === sym); if (!w) return;
    open(`<h2>${esc(w.n || sym)}</h2><p class="kjtg-sub">${esc(sym)}${w.t ? ' · ' + esc(w.t) : ''}</p><div class="kjtg-look"></div>
      <div class="kjtg-btns">${sym.startsWith('^') ? '' : `<button class="kjtg-btn" data-f="buy">${esc(T.buyPlay)}</button>`}<button class="kjtg-btn light" data-f="del">${esc(T.watchStop)}</button></div>
      <div class="kjtg-btns"><button class="kjtg-btn light" data-f="x">${esc(T.close)}</button></div>`, box => {
      look(box, sym);
      box.onclick = e => { if (e.target.dataset.rg) return look(box, sym, e.target.dataset.rg); const f = e.target.dataset.f; if (!f) return; closeSheet();
        if (f === 'del') { WL = WL.filter(x => x.s !== sym); saveW(); render(); } else if (f === 'buy') { if (!G) setup(); else buy(sym, w.n); } };
    });
  }

  /* ---------- screens ---------- */
  const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
  const banner = big => `<div class="kjtg-banner${big ? ' big' : ''}"><div><span class="kjtg-bt">🎮 ${esc(T.title)}</span><small>${esc(T.sub)}</small></div><button class="kjtg-sound" data-a="sound">${snd() ? T.soundOn : T.soundOff}</button></div>
    <button class="kjtg-tm" data-a="tm"><span class="kjtg-tm1">⏳</span><span><b>${esc(T.tmH.replace(/^⏳\s*/, ''))}</b><small>${esc(T.tmSub)}</small></span><span>›</span></button>`;
  function render() {
    if (!G) { root.innerHTML = `<div class="kjtg-page">${banner(true)}<div class="kjtg-card"><h3>🎯 ${esc(T.introH)}</h3><p>${esc(T.intro)}</p><ul>${T.pts.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <button class="kjtg-btn wide" data-a="setup">${T.tryLuck}</button><p class="kjtg-verse">${esc(T.verse)}</p></div>${watchHtml()}</div>`; return; }
    const trs = trades(), now = valueOn(trs), s = now.s, gain = now.v - G.cash, bv = bench(), b = began();
    const held = Object.values(s.pos).filter(p => p.qty > 0).sort((x, y) => (y.value || 0) - (x.value || 0));
    let h = `<div class="kjtg-page">${banner(false)}<div class="kjtg-card kjtg-sum"><div class="kjtg-k">${esc(T.portfolio)}</div><div class="kjtg-big">${money(now.v)}</div>
      <div class="kjtg-sub">${fill(esc(T.started), { cash: money(G.cash), date: fmtD(b) })}</div>
      <div class="kjtg-stats"><div><span>${esc(T.cash)}</span><b>${money(s.cash)}</b></div><div><span>${esc(T.upDown)}</span><b class="${cls(gain)}">${sgn(gain)}</b></div><div><span>${esc(T.change)}</span><b class="${cls(gain)}">${pct(gain / G.cash)}</b></div></div>
      <p>${trs.length ? fill(T.ifReal, { updown: gain >= 0 ? T.up : T.down, amt: money(Math.abs(gain)), fees: money(s.fees) }) : T.nothingYet}</p>${now.missing ? `<p class="kjtg-warn">${esc(T.missing)}</p>` : ''}</div>` + watchHtml();
    if (trs.length) { const bp = bv != null ? bv / G.cash - 1 : null, yp = gain / G.cash, d = bp != null ? yp - bp : null;
      h += `<h2 class="kjtg-h">${esc(T.compare)}</h2><div class="kjtg-card"><div class="kjtg-stats"><div><span>${esc(T.yours)}</span><b class="${cls(yp)}">${pct(yp)}</b><small>${money(now.v)}</small></div>
        <div><span>${esc(fill(T.allIn, { sym: G.bench }))}</span><b class="${cls(bp)}">${pct(bp)}</b><small>${bv != null ? money(bv) : '—'}</small></div>
        <div><span>${esc(T.diff)}</span><b class="${cls(d)}">${d != null ? (d >= 0 ? '+' : '−') + Math.abs(d * 100).toFixed(1) + ' ' + T.pts2 : '—'}</b></div></div>
        <p>${d == null ? esc(T.noBench) : d > 0.005 ? fill(T.ahead, { d: (d * 100).toFixed(1) }) : d < -0.005 ? fill(T.behind, { d: (-d * 100).toFixed(1) }) : T.even}</p>${chart(trs)}</div>`;
      const all = Object.values(s.pos).map(p => { const g = (p.value != null ? p.value - p.cost : 0) + p.real; return { p, g, r: p.paid ? g / p.paid : 0 }; }).sort((x, y) => y.r - x.r);
      if (all.length > 1) { const nm = p => isMetal(p.sym) ? metalName(p.sym) : p.sym, b0 = all[0], w0 = all[all.length - 1];
        h += `<div class="kjtg-card kjtg-rows"><div><span>${esc(T.best)}</span><b class="${cls(b0.g)}">${esc(nm(b0.p))} · ${pct(b0.r)} (${sgn(b0.g)})</b></div><div><span>${esc(T.worst)}</span><b class="${cls(w0.g)}">${esc(nm(w0.p))} · ${pct(w0.r)} (${sgn(w0.g)})</b></div></div>`; } }
    h += `<h2 class="kjtg-h">${esc(T.hold)}</h2><div class="kjtg-card">${held.length ? held.map(p => { const g = p.value != null ? p.value - p.cost : null, mt = isMetal(p.sym);
      return `<button class="kjtg-row" data-hold="${esc(p.sym)}"><span class="kjtg-l"><b>${esc(mt ? metalName(p.sym) : p.sym)}</b><small>${mt ? '' : esc(p.name || '')}</small><small>${fmtN(p.qty)}${mt ? ' oz' : ''} × ${p.price != null ? money(p.price, p.cur) : '—'}</small></span>
        <span class="kjtg-r"><b>${p.value != null ? money(p.value) : '—'}</b><small class="${cls(g)}">${g != null && p.cost ? pct(g / p.cost) : ''}</small></span></button>`; }).join('') : `<p class="kjtg-sub">${esc(T.nothing)}</p>`}
      <div class="kjtg-btns"><button class="kjtg-btn" data-a="buy">${esc(T.buy)}</button></div></div>`;
    if (trs.length) h += `<h2 class="kjtg-h">${esc(T.trades)} <small>${trs.length}</small></h2><div class="kjtg-card">${trs.slice().reverse().map(t => `<button class="kjtg-row" data-tr="${t.id}"><span class="kjtg-l"><b>${t.kind === 'buy' ? esc(T.bought) : esc(T.sold)} ${fmtN(t.qty)}${isMetal(t.symbol) ? ' oz ' + esc(metalName(t.symbol)) : ' ' + esc(t.symbol)}</b><small>${fmtD(t.date)} · @ ${money(t.price, t.currency)}${t.fees ? ' · ' + esc(T.fee) + ' ' + money(t.fees) : ''}</small></span>
      <span class="kjtg-r"><b>${money(t.qty * t.price * t.fx + (t.kind === 'buy' ? 1 : -1) * t.fees)}</b></span></button>`).join('')}</div>`;
    h += `<button class="kjtg-btn light wide" data-a="setup">${esc(T.settings)}</button>
      <p class="kjtg-foot">${esc(fill(T.foot, { fee: money(G.fee), fx: G.fxfee ? fill(T.fxFoot, { p: G.fxfee }) : '', metal: G.metal ? fill(T.metalFoot, { p: G.metal }) : '', bench: G.bench }))}</p><p class="kjtg-verse">${esc(T.verse)}</p></div>`;
    root.innerHTML = h; bindChart();
  }
  /* the chart: your choices against the index, from the first day */
  function chart(trs) {
    const b = began(), span = dnum(today()) - dnum(b); if (span < 3) return '';
    const step = Math.max(1, Math.round(span / 120)), pts = [];
    for (let d = dnum(b); d <= dnum(today()); d += step) { const ds = dstr(d); pts.push([ds, valueOn(trs, ds).v, bench(ds)]); }
    if (pts[pts.length - 1][0] !== today()) pts.push([today(), valueOn(trs).v, bench()]);
    const vals = pts.flatMap(p => [p[1], p[2]]).filter(v => v != null); let lo = Math.min(...vals), hi = Math.max(...vals); if (hi - lo < 1) { hi += 1; lo -= 1; } const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const W = 600, H = 220, L = 6, R = 6, X = i => L + i * (W - L - R) / (pts.length - 1), Y = v => 10 + (hi - v) / (hi - lo) * (H - 30);
    const path = k => { let d = '', pen = false; pts.forEach((p, i) => { if (p[k] == null) { pen = false; return; } d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p[k]).toFixed(1); pen = true; }); return d; };
    const grid = [0, 1, 2, 3].map(k => { const v = lo + (hi - lo) * (k + 0.5) / 4; return `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="g"/><text x="${L + 2}" y="${Y(v) - 3}">${esc(money(v).replace(/[.,]\d\d(?!\d)/, ''))}</text>`; }).join('');
    root._pts = pts;
    return `<div class="kjtg-legend"><span class="l1">${esc(T.yours)}</span><span class="l2">${esc(fill(T.allIn, { sym: G.bench }))}</span></div>
      <div class="kjtg-chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${grid}<path d="${path(2)}" class="p2"/><path d="${path(1)}" class="p1"/><line class="cx" x1="0" x2="0" y1="6" y2="${H - 18}" style="display:none"/></svg>
      <div class="kjtg-dates"><span>${fmtD(pts[0][0])}</span><span>${fmtD(pts[pts.length - 1][0])}</span></div><div class="kjtg-tip" hidden></div></div>`;
  }
  function bindChart() {
    const c = root.querySelector('.kjtg-chart'); if (!c) return; const svg = c.querySelector('svg'), tip = c.querySelector('.kjtg-tip'), cx = c.querySelector('.cx'), pts = root._pts;
    const show = e => { const r = svg.getBoundingClientRect(), x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left, i = Math.max(0, Math.min(pts.length - 1, Math.round(x / r.width * (pts.length - 1)))), p = pts[i];
      const vx = 6 + i * (600 - 12) / (pts.length - 1); cx.setAttribute('x1', vx); cx.setAttribute('x2', vx); cx.style.display = '';
      tip.hidden = false; tip.innerHTML = `<b>${fmtD(p[0])}</b><br>${esc(T.yours)}: ${money(p[1])}${p[2] != null ? `<br>${esc(G.bench)}: ${money(p[2])}` : ''}`;
      tip.style.left = Math.min(r.width - 150, Math.max(0, x - 75)) + 'px'; };
    const hide = () => { tip.hidden = true; cx.style.display = 'none'; };
    svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show); svg.addEventListener('pointerleave', hide);
  }

  /* ---------- a look at the price before you buy (only the one you are looking at is loaded) ---------- */
  const LOOK = [['1M', 31], ['6M', 183], ['1Y', 366], ['5Y', 1827], ['10Y', 3653], ['20Y', 7305], ['Max', 0]];
  async function look(box, sym, rg) {
    const w = box.querySelector('.kjtg-look'); if (!w) return; rg = rg || w.dataset.rg || '1Y'; w.dataset.rg = rg; w.dataset.sym = sym;
    if (!P.h[sym] || !P.t[sym + 'L']) { w.innerHTML = `<p class="kjtg-sub">${esc(T.getting)}</p>`; await fresh(sym); await history(sym, true); if (w.dataset.sym !== sym) return; }
    if (['10Y', '20Y', 'Max'].includes(rg) && !P.t[sym + 'M']) { w.innerHTML = `<p class="kjtg-sub">${esc(T.getting)}</p>`; await history(sym, 'max'); if (w.dataset.sym !== sym || w.dataset.rg !== rg) return; }
    const days = LOOK.find(x => x[0] === rg)[1], from = days ? dstr(dnum(today()) - days) : '0000', h = (P.h[sym] || []).filter(x => x[0] >= from);
    const chips = `<div class="kjtg-segs">${LOOK.map(x => `<button type="button" data-rg="${x[0]}"${x[0] === rg ? ' class="on"' : ''}>${x[0]}</button>`).join('')}</div>`;
    if (h.length < 2) { w.innerHTML = chips + `<p class="kjtg-sub">${esc(T.lookNo)}</p>`; return; }
    const cur = P.c[sym], v = h.map(x => x[1]), lo0 = Math.min(...v), hi0 = Math.max(...v), ch = v[v.length - 1] / v[0] - 1, pad = (hi0 - lo0) * 0.08 || 1, lo = lo0 - pad, hi = hi0 + pad;
    const W = 600, H = 150, X = i => 4 + i * (W - 8) / (h.length - 1), Y = x => 6 + (hi - x) / (hi - lo) * (H - 12);
    const d = h.map((x, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(x[1]).toFixed(1)).join('');
    const unit = isMetal(sym) ? ' /oz' : '';
    w.innerHTML = `<div class="kjtg-lookh"><b>${esc(T.lookH)}: ${money(v[v.length - 1], cur)}${unit}</b><span class="${cls(ch)}">${esc(fill(T.lookChg, { p: pct(ch) }))}</span></div>${chips}
      <div class="kjtg-chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${d}" class="p1"/><line class="cx" x1="0" x2="0" y1="0" y2="${H}" style="display:none"/></svg>
      <div class="kjtg-dates"><span>${fmtD(h[0][0])}</span><span class="kjtg-sub">${esc(fill(T.lookHi, { h: money(hi0, cur), l: money(lo0, cur) }))}</span><span>${fmtD(h[h.length - 1][0])}</span></div><div class="kjtg-tip" hidden></div></div>`;
    const svg = w.querySelector('svg'), tip = w.querySelector('.kjtg-tip'), cx = w.querySelector('.cx');
    const show = e => { const r = svg.getBoundingClientRect(), x = e.clientX - r.left, i = Math.max(0, Math.min(h.length - 1, Math.round(x / r.width * (h.length - 1)))); cx.setAttribute('x1', X(i)); cx.setAttribute('x2', X(i)); cx.style.display = '';
      tip.hidden = false; tip.innerHTML = `<b>${fmtD(h[i][0])}</b><br>${money(h[i][1], cur)}${unit}`; tip.style.left = Math.min(r.width - 150, Math.max(0, x - 75)) + 'px'; };
    svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show); svg.addEventListener('pointerleave', () => { tip.hidden = true; cx.style.display = 'none'; });
  }

  /* ---------- sheets ---------- */
  let sheet = null;
  function open(h, init) { closeSheet(); sheet = el(`<div class="kjtg kjtg-ov"><div class="kjtg-sheet" role="dialog">${h}</div></div>`); document.body.appendChild(sheet); sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); }); init && init(sheet.firstChild);
    const f = sheet.querySelector('input'); if (f) setTimeout(() => f.focus(), 50); }
  function closeSheet() { if (sheet) sheet.remove(); sheet = null; }
  const field = (n, l, v, x) => `<label class="kjtg-f"><span>${esc(l)}</span><input name="${n}" value="${esc(v == null ? '' : v)}" ${x || 'inputmode="decimal" autocomplete="off"'}></label>`;
  const form = box => Object.fromEntries([...box.querySelectorAll('input,select')].map(i => [i.name, i.value]));
  let toastT; function toast(m) { let t = document.querySelector('.kjtg-toast'); if (!t) { t = el('<div class="kjtg kjtg-toast"></div>'); document.body.appendChild(t); } t.innerHTML = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
  function ask(m) { return new Promise(res => open(`<p>${esc(m)}</p><div class="kjtg-btns"><button class="kjtg-btn danger" data-y>${esc(T.yes)}</button><button class="kjtg-btn light" data-n>${esc(T.no)}</button></div>`, b => { b.querySelector('[data-y]').onclick = () => { closeSheet(); res(true); }; b.querySelector('[data-n]').onclick = () => { closeSheet(); res(false); }; })); }

  /* the time machine: what if I had bought it back then? (nothing is saved) */
  function timeMachine() {
    const H = G ? G.home : ((navigator.language || '').endsWith('US') ? 'USD' : 'CAD'), ago = y => { const d = new Date(); d.setFullYear(d.getFullYear() - y); return d.toISOString().slice(0, 10); };
    const fxH = (cur, d) => { if (!cur || cur === H) return 1; const p = px(cur + H + '=X', d) || px(cur + H + '=X'); return p ? p.price : null; };
    const fmtH = v => { try { return new Intl.NumberFormat(lang, { style: 'currency', currency: H, maximumFractionDigits: 0 }).format(v); } catch (e) { return H + ' ' + Math.round(v); } };
    let pick = null;
    open(`<h2>${esc(T.tmH)}</h2><p class="kjtg-hint">${esc(T.tmIntro)}</p>
      <label class="kjtg-f"><span>${esc(T.find)}</span><div class="kjtg-srow"><input name="find" autocomplete="off" placeholder="${esc(T.findPh)}"><button class="kjtg-btn light" data-f="find" type="button">${esc(T.search)}</button></div></label><div class="kjtg-res"></div>
      <div class="kjtg-segs">${METALS.map(m => `<button type="button" data-tmm="${m.sym}">${esc(T.metals[m.key])}</button>`).join('')}</div>
      <div class="kjtg-tmp" hidden><p class="kjtg-tmn"></p><div class="kjtg-2">${field('amt', T.tmAmt + ' (' + H + ')', fmtN(10000))}${field('date', T.tmDay, ago(10), `type="date" max="${today()}"`)}</div>
      <div class="kjtg-segs">${[1, 5, 10, 20].map((y, i) => `<button type="button" data-tmy="${y}"${y === 10 ? ' class="on"' : ''}>${esc(T.tmYears[i])}</button>`).join('')}</div><div class="kjtg-card kjtg-tmres"></div></div>
      <div class="kjtg-btns"><button class="kjtg-btn light" data-f="cancel">${esc(T.close)}</button></div>`, box => {
      const out = box.querySelector('.kjtg-tmres');
      const worth = async (sym, d, amt) => { await fresh(sym); if (dnum(today()) - dnum(d) > 1500) await history(sym, 'max'); const p0 = px(sym, d), p1 = px(sym); if (!p0 || !p1) return null;
        const cur = P.c[sym]; if (cur && cur !== H) { await fresh(cur + H + '=X'); if (dnum(today()) - dnum(d) > 1500) await history(cur + H + '=X', 'max'); }
        const f0 = fxH(cur, d), f1 = fxH(cur); if (!f0 || !f1) return null; const n = amt / (p0.price * f0); return { n, now: n * p1.price * f1, p0, cur }; };
      const calc = async () => { if (!pick) return; const d = form(box), amt = num(d.amt), day = d.date; if (!(amt > 0) || !day || day >= today()) { out.innerHTML = `<p>${esc(T.tmPast)}</p>`; return; }
        out.innerHTML = `<p>${esc(T.tmTravel)}</p>`; let r; try { r = await worth(pick.symbol, day, amt); } catch (e) { out.innerHTML = `<p class="kjtg-warn">${esc(T.noConn)}</p>`; return; }
        if (!r) { out.innerHTML = `<p class="kjtg-warn">${esc(T.tmNoPrice)}</p>`; return; }
        const g = r.now - amt, yrs = (dnum(today()) - dnum(day)) / 365.25, cagr = yrs > 0.9 ? Math.pow(r.now / amt, 1 / yrs) - 1 : null, cmp = [];
        for (const [sym, l] of [[(G && G.bench) || (H === 'CAD' ? 'XEQT.TO' : 'VT'), fill(T.allIn, { sym: (G && G.bench) || (H === 'CAD' ? 'XEQT.TO' : 'VT') })], ['GC=F', T.tmGold]]) { if (sym === pick.symbol) continue; try { const c = await worth(sym, day, amt); if (c) cmp.push([l, c.now]); } catch (e) {} }
        out.innerHTML = `<p>${fill(esc(T.tmBought), { d: fmtD(r.p0.date), amt: fmtH(amt), n: '<b>' + fmtN(Math.round(r.n * 1000) / 1000) + (isMetal(pick.symbol) ? ' oz' : '') + '</b>', p: money(r.p0.price, r.cur || H) })}</p>
          <div class="kjtg-big ${cls(g)}">${fmtH(r.now)}</div><p>${esc(T.tmToday)}: <b class="${cls(g)}">${g >= 0 ? '+' : '−'}${fmtH(Math.abs(g))} (${pct(g / amt)})</b>${cagr != null ? ` · <b>${pct(cagr)}</b> ${esc(T.tmYear)}` : ''}</p>
          ${cmp.map(([l, v]) => `<p>${esc(fill(T.tmInstead, { x: l }))}: <b class="${cls(v - amt)}">${fmtH(v)} (${pct(v / amt - 1)})</b></p>`).join('')}<p class="kjtg-hint">${esc(T.tmNote)}</p>`; };
      const choose = x => { pick = x; box.querySelector('.kjtg-tmp').hidden = false; box.querySelector('.kjtg-tmn').innerHTML = `${esc(T.chosen)} <b>${esc(x.name)}</b>`; calc(); };
      const find = async () => { const v = (box.querySelector('[name=find]').value || '').trim(); if (!v) return; const res = box.querySelector('.kjtg-res'); res.innerHTML = `<p>${esc(T.searching)}</p>`;
        let r; try { const j = await api({ type: 'search', q: v }); r = (j.quotes || []).filter(x => x.symbol && ['EQUITY', 'ETF', 'MUTUALFUND', 'INDEX'].includes(x.quoteType)).slice(0, 8); } catch (e) { res.innerHTML = `<p class="kjtg-warn">${esc(T.noConn)}</p>`; return; }
        res.innerHTML = r.length ? r.map((x, k) => `<button type="button" class="kjtg-row" data-k="${k}"><span class="kjtg-l"><b>${esc(x.symbol)}</b><small>${esc(x.longname || x.shortname || '')}</small></span></button>`).join('') : `<p>${esc(T.notFound)}</p>`;
        res.querySelectorAll('[data-k]').forEach(bn => bn.onclick = () => { const x = r[+bn.dataset.k]; res.innerHTML = ''; choose({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol }); }); };
      box.querySelector('[name=find]').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); find(); } });
      let tmr; box.addEventListener('input', e => { if (e.target.name === 'find') return; clearTimeout(tmr); tmr = setTimeout(calc, 600); });
      box.onclick = e => { const t = e.target;
        if (t.dataset.tmm) { box.querySelectorAll('[data-tmm]').forEach(x => x.classList.toggle('on', x === t)); return choose({ symbol: t.dataset.tmm, name: metalName(t.dataset.tmm) }); }
        if (t.dataset.tmy) { box.querySelector('[name=date]').value = ago(+t.dataset.tmy); box.querySelectorAll('[data-tmy]').forEach(x => x.classList.toggle('on', x === t)); return calc(); }
        const f = t.dataset.f; if (f === 'cancel') closeSheet(); else if (f === 'find') find(); };
    });
  }

  function setup() {
    const on = !!G, c = G || { cash: 10000, home: (navigator.language || '').endsWith('US') ? 'USD' : 'CAD', fee: 9.95, fxfee: 1.5, metal: 3, bench: '', began: today() };
    open(`<h2>${esc(on ? T.setupH : T.introH)}</h2>
      <div class="kjtg-2">${field('cash', T.startCash, fmtN(c.cash))}<label class="kjtg-f"><span>${esc(T.currency)}</span><select name="home"${on && G.trades.length ? ' disabled' : ''}>${CURS.map(x => `<option${x === c.home ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>
      ${field('began', T.startDate, on ? began() : today(), `type="date" max="${today()}" min="${dstr(dnum(today()) - 11000)}"`)}<div class="kjtg-segs">${[0, 1, 5, 10, 20].map((y, i) => `<button type="button" data-yago="${y}">${esc(T.startYears[i])}</button>`).join('')}</div><p class="kjtg-hint">${esc(T.startHint)}</p>
      <div class="kjtg-2">${field('fee', T.feeL, fmtN(c.fee))}${field('fxfee', T.fxL, fmtN(c.fxfee))}</div><p class="kjtg-hint">${esc(T.feeHint)}</p>
      ${field('metal', T.metalL, fmtN(c.metal))}<p class="kjtg-hint">${esc(T.metalHint)}</p>
      ${field('bench', T.benchL, c.bench, 'autocomplete="off" placeholder="XEQT.TO / VT"')}
      <div class="kjtg-btns"><button class="kjtg-btn" data-f="save">${on ? esc(T.save) : T.tryLuck}</button><button class="kjtg-btn light" data-f="cancel">${esc(T.cancel)}</button></div>
      ${on ? `<div class="kjtg-btns"><button class="kjtg-btn danger" data-f="reset">${esc(T.startOver)}</button></div>` : ''}`, box => {
      box.onclick = async e => { const ya = e.target.dataset.yago; if (ya != null) { const d0 = new Date(); d0.setFullYear(d0.getFullYear() - +ya); box.querySelector('[name=began]').value = ya === '0' ? today() : d0.toISOString().slice(0, 10); box.querySelectorAll('[data-yago]').forEach(x => x.classList.toggle('on', x === e.target)); return; }
        const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
        if (f === 'reset') { closeSheet(); if (await ask(T.reset)) { G.trades = []; G.began = today(); store(); render(); } return; }
        const d = form(box), cash = num(d.cash), fee = num(d.fee || '0'), fxf = num(d.fxfee || '0'), mg = num(d.metal || '0'), home = d.home || c.home;
        const bench = (d.bench || '').trim().toUpperCase() || (home === 'CAD' ? 'XEQT.TO' : home === 'USD' ? 'VT' : 'VT');
        if (!(cash > 0)) return toast(esc(T.badCash)); if (!(fee >= 0) || !(fxf >= 0) || fxf > 10 || !(mg >= 0) || mg > 20) return toast(esc(T.badFees));
        const first = on && trades()[0]; if (first && d.began > first.date) return toast(esc(fmtD(first.date)));
        const old = G ? Object.assign({}, G) : null; G = Object.assign(G || { trades: [], seq: 1 }, { cash, home, fee, fxfee: fxf, metal: mg, bench, began: d.began || today() });
        if (sim(trades()).bad) { G = old; return toast(esc(T.noCash)); }
        store(); closeSheet(); render(); musicStart(); refresh(); };
    });
  }
  function buy(sym0, name0) {
    let pick = sym0 ? { symbol: sym0, name: (G.trades.find(t => t.symbol === sym0) || {}).name || name0 || sym0 } : null, plan = null, by = 'amt';
    const cashNow = sim(trades()).cash, b = began(), unit = () => pick && isMetal(pick.symbol) ? T.ounces : T.shares;
    open(`<h2>${sym0 ? esc(fill(T.buyMore, { s: isMetal(sym0) ? metalName(sym0) : sym0 })) : esc(T.buyH)}</h2>
      ${sym0 ? '' : `<label class="kjtg-f"><span>${esc(T.find)}</span><div class="kjtg-srow"><input name="find" autocomplete="off" placeholder="${esc(T.findPh)}"><button class="kjtg-btn light" data-f="find" type="button">${esc(T.search)}</button></div></label><div class="kjtg-res"></div>
      <p class="kjtg-hint">${esc(T.orMetals)}</p><div class="kjtg-segs">${METALS.map(m => `<button type="button" data-metal="${m.sym}">${esc(T.metals[m.key])}</button>`).join('')}</div>`}
      <div class="kjtg-picked"${sym0 ? '' : ' hidden'}><div class="kjtg-look"></div><div class="kjtg-segs"><button type="button" class="on" data-by="amt">${esc(T.byAmt)}</button><button type="button" data-by="qty">${esc(fill(T.byQty, { u: unit() }))}</button></div>
        <div class="kjtg-2">${field('amt', fill(T.howMuch, { c: G.home }), '')}${field('date', T.day, !G.trades.length && b < today() ? b : today(), `type="date" max="${today()}" min="${b}"`)}</div>
        <p class="kjtg-hint">${esc(fill(T.cashYou, { c: money(cashNow) }))}${b < today() ? esc(T.earlier) : ''}</p><div class="kjtg-prev"><p>${esc(T.enterAmt)}</p></div>
        <div class="kjtg-btns"><button class="kjtg-btn" data-f="save">${esc(T.buyBtn)}</button><button class="kjtg-btn light" data-f="cancel">${esc(T.cancel)}</button></div></div>
      ${sym0 ? '' : `<div class="kjtg-btns kjtg-iclose"><button class="kjtg-btn light" data-f="cancel">${esc(T.cancel)}</button></div>`}`, box => {
      const prev = box.querySelector('.kjtg-prev'), dIn = box.querySelector('[name=date]'), aIn = box.querySelector('[name=amt]');
      const setBy = m => { by = m; box.querySelectorAll('[data-by]').forEach(x => x.classList.toggle('on', x.dataset.by === m)); box.querySelector('[data-by=qty]').textContent = fill(T.byQty, { u: unit() });
        aIn.closest('label').querySelector('span').textContent = m === 'amt' ? fill(T.howMuch, { c: G.home }) : fill(T.howMany, { u: unit() }); };
      const lockDay = () => { const mt = pick && isMetal(pick.symbol); dIn.closest('label').hidden = mt; if (mt) dIn.value = today(); };
      const calc = async () => { plan = null; if (!pick) return; const amt = num(aIn.value), day = dIn.value || today(), c = G;
        if (!(amt > 0)) { prev.innerHTML = `<p>${esc(by === 'amt' ? T.enterAmt : fill(T.enterQty, { u: unit() }))}</p>`; return; }
        if (by === 'qty' && !isMetal(pick.symbol) && Math.round(amt) !== amt) { prev.innerHTML = `<p class="kjtg-warn">${esc(T.whole)}</p>`; return; }
        let q = px(pick.symbol, day); if (!q || (day >= today() && q.date < today())) { prev.innerHTML = `<p>${esc(T.getting)}</p>`; await fresh(pick.symbol); if (day < dstr(dnum(today()) - 360)) await history(pick.symbol, true); q = px(pick.symbol, day); }
        if (!q) { prev.innerHTML = `<p class="kjtg-warn">${esc(T.noPrice)}</p>`; return; }
        const cur = q.cur || G.home; await needFx(cur); const fx0 = fx(cur, day); if (!fx0) { prev.innerHTML = `<p class="kjtg-warn">${esc(T.noConn)}</p>`; return; }
        if (isMetal(pick.symbol)) { const per = q.price * fx0, n = by === 'qty' ? Math.round(amt * 100) / 100 : Math.floor(amt / (per * (1 + c.metal / 100)) * 100) / 100;
          if (n < 0.01) { prev.innerHTML = `<p class="kjtg-warn">${esc(T.notOz)}</p>`; return; }
          const gross = n * per, mg = gross * c.metal / 100; plan = { date: today(), symbol: pick.symbol, name: pick.name, currency: 'USD', qty: n, price: q.price, fx: fx0, fees: mg };
          prev.innerHTML = `<p><b>${fmtN(n)} oz</b> ${esc(metalName(pick.symbol))} × ${money(per)} (${esc(T.spot)}) = ${money(gross)}</p><p class="kjtg-sub">+ ${esc(T.margin)} ${money(mg)} = <b>${money(gross + mg)}</b>${gross + mg > cashNow + 0.005 ? ` <span class="kjtg-warn">· ${esc(T.moreThanCash)}</span>` : ''}</p>`; return; }
        const f = cur === G.home ? 1 : fx0 * (1 + c.fxfee / 100), n = by === 'qty' ? amt : Math.floor((amt - c.fee) / (q.price * f) + 1e-9);
        if (n < 1) { prev.innerHTML = `<p class="kjtg-warn">${esc(fill(T.notOne, { c: money(q.price * f + c.fee) }))}</p>`; return; }
        const gross = n * q.price * fx0, fxc = n * q.price * (f - fx0), tot = gross + fxc + c.fee;
        plan = { date: day, symbol: pick.symbol, name: pick.name, currency: cur, qty: n, price: q.price, fx: fx0, fees: c.fee + fxc };
        prev.innerHTML = `<p><b>${n} ${esc(T.shares)}</b> × ${money(q.price, cur)}${q.date < day ? ` <small>(${esc(fill(T.closeOf, { d: fmtD(q.date) }))})</small>` : ''} = ${money(gross)}</p>
          <p class="kjtg-sub">+ ${esc(T.fee)} ${money(c.fee)}${fxc ? ` + ${esc(T.fxc)} ${money(fxc)}` : ''} = <b>${money(tot)}</b>${tot > cashNow + 0.005 ? ` <span class="kjtg-warn">· ${esc(T.moreThanCash)}</span>` : ''}</p>`; };
      const picked = p => { pick = p; box.querySelector('.kjtg-picked').hidden = false; const ic = box.querySelector('.kjtg-iclose'); if (ic) ic.hidden = true; lockDay(); setBy(by); look(box, p.symbol); aIn.focus(); calc(); };
      const find = async () => { const v = (box.querySelector('[name=find]').value || '').trim(); if (!v) return; const res = box.querySelector('.kjtg-res'); res.innerHTML = `<p>${esc(T.searching)}</p>`;
        let r; try { const j = await api({ type: 'search', q: v }); r = (j.quotes || []).filter(x => x.symbol && ['EQUITY', 'ETF', 'MUTUALFUND', 'INDEX'].includes(x.quoteType)).slice(0, 8); } catch (e) { res.innerHTML = `<p class="kjtg-warn">${esc(T.noConn)}</p>`; return; }
        res.innerHTML = r.length ? r.map((x, k) => `<button type="button" class="kjtg-row" data-k="${k}"><span class="kjtg-l"><b>${esc(x.symbol)}</b><small>${esc(x.longname || x.shortname || '')}</small></span><span class="kjtg-r"><small>${esc(x.typeDisp || x.quoteType)} · ${esc(x.exchDisp || x.exchange || '')}</small></span></button>`).join('') : `<p>${esc(T.notFound)}</p>`;
        res.querySelectorAll('[data-k]').forEach(bn => bn.onclick = () => { const x = r[+bn.dataset.k]; res.innerHTML = `<p>${esc(T.chosen)} <b>${esc(x.symbol)}</b> · ${esc(x.longname || x.shortname || '')}</p>`; picked({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol }); }); };
      const fi = box.querySelector('[name=find]'); if (fi) fi.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); find(); } });
      let tm; box.addEventListener('input', e => { if (e.target === aIn || e.target === dIn) { clearTimeout(tm); tm = setTimeout(calc, 300); } });
      if (sym0) { lockDay(); setBy('amt'); look(box, sym0); }
      box.onclick = async e => { const t = e.target.closest('button'); if (!t) return;
        if (t.dataset.rg) return look(box, pick.symbol, t.dataset.rg);
        if (t.dataset.by) { setBy(t.dataset.by); aIn.value = ''; aIn.focus(); return calc(); }
        if (t.dataset.metal) { box.querySelectorAll('[data-metal]').forEach(x => x.classList.toggle('on', x === t)); return picked({ symbol: t.dataset.metal, name: metalName(t.dataset.metal) }); }
        const f = t.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet(); if (f === 'find') return find();
        if (f === 'save') { await calc(); if (!plan) return toast(esc(T.checkCheck)); add(Object.assign({ kind: 'buy' }, plan)); } };
    });
  }
  function sell(sym) {
    const p = sim(trades()).pos[sym]; if (!p || p.qty <= 0) return; let plan = null; const mt = isMetal(sym), b = began();
    open(`<h2>${esc(fill(T.sellH, { s: mt ? metalName(sym) : sym }))}</h2>
      <div class="kjtg-2">${field('qty', fill(T.howManySell, { u: mt ? ' ' + T.ounces : '', n: fmtN(p.qty) }), fmtN(p.qty))}${mt ? '' : field('date', T.day, today(), `type="date" max="${today()}" min="${b}"`)}</div>
      <div class="kjtg-prev"></div><div class="kjtg-btns"><button class="kjtg-btn" data-f="save">${esc(T.sellBtn)}</button><button class="kjtg-btn light" data-f="cancel">${esc(T.cancel)}</button></div>`, box => {
      const prev = box.querySelector('.kjtg-prev');
      const calc = async () => { plan = null; const d = form(box), n = num(d.qty), day = d.date || today();
        if (!(n > 0) || (!mt && Math.round(n) !== n)) { prev.innerHTML = `<p>${esc(mt ? fill(T.enterQty, { u: T.ounces }) : T.whole)}</p>`; return; }
        let q = px(sym, day); if (!q || (day >= today() && q.date < today())) { prev.innerHTML = `<p>${esc(T.getting)}</p>`; await fresh(sym); q = px(sym, day); }
        if (!q) { prev.innerHTML = `<p class="kjtg-warn">${esc(T.noPrice)}</p>`; return; }
        const cur = q.cur || p.cur || G.home; await needFx(cur); const fx0 = fx(cur, day); if (!fx0) { prev.innerHTML = `<p class="kjtg-warn">${esc(T.noConn)}</p>`; return; }
        const gross = n * q.price * fx0, fxc = mt ? gross * G.metal / 100 : cur === G.home ? 0 : gross * G.fxfee / 100, fee = mt ? 0 : G.fee, net = gross - fxc - fee, g = net - p.cost / p.qty * Math.min(n, p.qty);
        plan = { date: day, symbol: sym, name: p.name, currency: cur, qty: n, price: q.price, fx: fx0, fees: fee + fxc };
        prev.innerHTML = `<p>${fmtN(n)}${mt ? ' oz' : ''} × ${money(q.price * (mt ? fx0 : 1), mt ? G.home : cur)}${mt ? ` (${esc(T.spot)})` : ''} = ${money(gross)}</p>
          <p class="kjtg-sub">${fee ? `− ${esc(T.fee)} ${money(fee)} ` : ''}${fxc ? `− ${esc(mt ? T.margin : T.fxc)} ${money(fxc)} ` : ''}= <b>${money(net)}</b> · <span class="${cls(g)}">${esc(g >= 0 ? T.gain : T.loss)} ${money(Math.abs(g))}</span></p>`; };
      let tm; box.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(calc, 300); }); calc();
      box.onclick = async e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet(); if (f === 'save') { await calc(); if (!plan) return toast(esc(T.checkCheck)); add(Object.assign({ kind: 'sell' }, plan)); } };
    });
  }
  function add(t) {
    t.id = G.seq = (G.seq || 1) + 1; const trs = trades().concat([t]).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id), r = sim(trs).bad;
    if (r) return toast(esc(r[1] === 'cash' ? T.noCash : fill(T.noHold, { d: fmtD(r[0].date) })));
    const p = sim(trades(), t.date).pos[t.symbol], g = t.kind === 'sell' && p && p.qty ? t.qty * t.price * t.fx - t.fees - p.cost / p.qty * t.qty : 0;
    sfx(t.kind === 'buy' ? 'buy' : g >= 0 ? 'gain' : 'loss');
    G.trades.push(t); store(); closeSheet(); toast(`${esc(t.kind === 'buy' ? T.bought : T.sold)} ${fmtN(t.qty)}${isMetal(t.symbol) ? ' oz ' + esc(metalName(t.symbol)) : ' ' + esc(t.symbol)}`); render();
  }
  async function takeBack(id) {
    const t = G.trades.find(x => x.id === id); if (!t) return;
    if (!await ask(fill(T.takeBack, { k: t.kind === 'buy' ? T.bought : T.sold, n: fmtN(t.qty), s: isMetal(t.symbol) ? metalName(t.symbol) : t.symbol, d: fmtD(t.date) }))) return;
    const rest = G.trades.filter(x => x.id !== id); const keep = G.trades; G.trades = rest; if (sim(trades()).bad) { G.trades = keep; return toast(esc(T.laterFirst)); } store(); render();
  }
  function holding(sym) {
    const s = valueOn(trades()).s, p = s.pos[sym]; if (!p) return; const g = p.value != null ? p.value - p.cost : null, mt = isMetal(sym);
    open(`<h2>${esc(mt ? metalName(sym) : sym)}</h2><p class="kjtg-sub">${mt ? '' : esc(p.name || '')}</p><div class="kjtg-look"></div><div class="kjtg-rows">
      <div><span>${esc(T.youHold)}</span><b>${fmtN(p.qty)}${mt ? ' oz' : ''}</b></div><div><span>${esc(T.priceNow)}</span><b>${p.price != null ? money(p.price, p.cur) : '—'}</b></div>
      <div><span>${esc(T.value)}</span><b>${p.value != null ? money(p.value) : '—'}</b></div><div><span>${esc(T.cost)}</span><b>${money(p.cost)}</b></div>
      ${g != null ? `<div><span>${esc(T.upDown)}</span><b class="${cls(g)}">${sgn(g)} (${pct(p.cost ? g / p.cost : null)})</b></div>` : ''}${p.real ? `<div><span>${esc(T.fromSales)}</span><b class="${cls(p.real)}">${sgn(p.real)}</b></div>` : ''}</div>
      <div class="kjtg-btns"><button class="kjtg-btn" data-f="buy">${esc(T.buyMoreBtn)}</button><button class="kjtg-btn light" data-f="sell">${esc(T.sellBtn)}</button></div><div class="kjtg-btns"><button class="kjtg-btn light" data-f="x">${esc(T.close)}</button></div>`, box => {
      look(box, sym);
      box.onclick = e => { if (e.target.dataset.rg) return look(box, sym, e.target.dataset.rg); const f = e.target.dataset.f; if (!f) return; closeSheet(); if (f === 'buy') buy(sym); else if (f === 'sell') sell(sym); };
    });
  }
  let refreshing = false;
  async function refresh() {   /* today's prices for everything held, the index and the exchange rates */
    if (refreshing) return; refreshing = true; const syms = [...new Set(G ? [G.bench, ...G.trades.map(t => t.symbol), ...WL.map(w => w.s)] : WL.map(w => w.s))]; let ok = false;
    for (const s of syms) ok = (await fresh(s)) || ok;
    if (G) { for (const c of new Set(syms.map(s => P.c[s]).filter(c => c && c !== G.home))) await fresh(fxSym(c));
      if (began() < dstr(dnum(today()) - 360)) for (const s of syms) await history(s, true); }
    refreshing = false; if (ok) render();
  }
  root.addEventListener('click', e => { const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.watch) return watchSheet(t.dataset.watch); if (t.dataset.a === 'wadd') return watchAdd();
    if (t.dataset.wq) { const [sy, nm] = t.dataset.wq.split('|'); return watchPut(sy, nm, 'Index'); }
    if (t.dataset.a === 'tm') return timeMachine();
    if (t.dataset.a === 'setup') setup(); else if (t.dataset.a === 'buy') buy(); else if (t.dataset.hold) holding(t.dataset.hold); else if (t.dataset.tr) takeBack(+t.dataset.tr);
    else if (t.dataset.a === 'sound') { try { localStorage.setItem('kjtPracticeSound', snd() ? '0' : '1'); } catch (e) {} if (snd()) musicStart(); else musicStop(); t.textContent = snd() ? T.soundOn : T.soundOff; } });

  /* ---------- music: a sneaky, cartoonish spy-and-newsroom tune made in the browser (no sound files) ---------- */
  const PM = { ctx: null, master: null, on: false, timer: null, step: 0, next: 0 };
  function snd() { try { return localStorage.getItem('kjtPracticeSound') !== '0'; } catch (e) { return true; } }
  const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
  function ctx() { if (!PM.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; PM.ctx = new AC(); PM.master = PM.ctx.createGain(); PM.master.gain.value = 0; PM.master.connect(PM.ctx.destination);
      const n = PM.ctx.createBuffer(1, PM.ctx.sampleRate * 0.5, PM.ctx.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; PM.noise = n; }
    if (PM.ctx.state === 'suspended') PM.ctx.resume().catch(() => {}); return PM.ctx; }
  function tone(t, f, dur, type, vol, o) { o = o || {}; const c = PM.ctx, osc = c.createOscillator(), g = c.createGain(), out = o.out || PM.master; osc.type = type; osc.frequency.setValueAtTime(f, t); if (o.glide) osc.frequency.exponentialRampToValueAtTime(o.glide, t + dur);
    let node = osc; if (o.lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(o.lp, t); if (o.lp2) fl.frequency.exponentialRampToValueAtTime(o.lp2, t + dur); osc.connect(fl); node = fl; }
    node.connect(g); g.connect(out); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); osc.start(t); osc.stop(t + dur + 0.05); }
  function noise(t, dur, vol, type, f) { const c = PM.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = PM.noise; fl.type = type; fl.frequency.value = f; s.connect(fl); fl.connect(g); g.connect(PM.master);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.start(t); s.stop(t + dur + 0.02); }
  const BASS = [[40, 0, 43, 0, 45, 46, 47, 0], [40, 0, 43, 0, 47, 46, 45, 0], [48, 0, 52, 0, 43, 44, 45, 0], [35, 0, 39, 0, 42, 0, 47, 0]];
  const TUNE = [[76, 0, 79, 0, 78, 76, 0, 0], [74, 0, 76, 71, 0, 0, 0, 0], [72, 76, 79, 0, 83, 0, 81, 0], [79, 78, 0, 75, 0, 0, 0, 0]];
  const TICK = [1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 1, 0, 0, 0, 1, 0], FORM = ['A', 'A', 'B', 'B', 'C', 'B', 'A', 'C'];
  function schedule() { const c = PM.ctx, sd = 60 / 118 / 4;
    while (PM.next < c.currentTime + 0.15) { const st = PM.step, s16 = st % 16, bar = Math.floor(st / 16) % 4, sect = FORM[Math.floor(st / 64) % FORM.length], t = PM.next + (s16 % 4 === 2 ? sd * 0.3 : 0);
      if (s16 % 2 === 0) { const m = BASS[bar][s16 / 2]; if (m) tone(t, midiHz(m), 0.22, 'triangle', 0.5, { lp: 900 }); }
      if (s16 === 4 || s16 === 12) noise(t, 0.06, 0.35, 'bandpass', 2200); if (s16 % 4 === 2) noise(t, 0.03, 0.06, 'highpass', 7000);
      if (sect === 'B' && s16 % 2 === 0) { const m = TUNE[bar][s16 / 2]; if (m) { tone(t, midiHz(m), 0.7, 'sine', 0.22); tone(t, midiHz(m) * 4, 0.25, 'sine', 0.04); } }
      if (sect === 'C' && TICK[s16]) tone(t, 1250, 0.045, 'square', 0.035, { lp: 3000 });
      if (sect === 'C' && bar === 3 && s16 === 8) { tone(t, midiHz(55), 0.35, 'sawtooth', 0.12, { lp: 1400, lp2: 400 }); tone(t + 0.3, midiHz(54), 0.6, 'sawtooth', 0.12, { lp: 1400, lp2: 300 }); }
      if (st % 128 === 120) { tone(t, 1976, 0.12, 'square', 0.05, { lp: 5000 }); tone(t + 0.08, 2637, 0.35, 'square', 0.05, { lp: 5000 }); }
      PM.next += sd; PM.step++; } }
  function musicStart() { if (PM.on || !snd() || !G) return; const c = ctx(); if (!c) return; PM.on = true; PM.step = 0; PM.next = c.currentTime + 0.1;
    PM.master.gain.cancelScheduledValues(c.currentTime); PM.master.gain.setValueAtTime(PM.master.gain.value, c.currentTime); PM.master.gain.linearRampToValueAtTime(0.16, c.currentTime + 1.5); PM.timer = setInterval(schedule, 40); schedule(); }
  function musicStop() { if (!PM.on) return; PM.on = false; clearInterval(PM.timer); const c = PM.ctx; PM.master.gain.cancelScheduledValues(c.currentTime); PM.master.gain.setValueAtTime(PM.master.gain.value, c.currentTime); PM.master.gain.linearRampToValueAtTime(0, c.currentTime + 0.4); }
  function sfx(k) { if (!snd()) return; const c = ctx(); if (!c) return; const t = c.currentTime + 0.02, out = c.createGain(); out.gain.value = 0.25; out.connect(c.destination);
    if (k === 'buy') { tone(t, 1976, 0.1, 'square', 0.3, { lp: 6000, out }); tone(t + 0.07, 2637, 0.45, 'square', 0.3, { lp: 6000, out }); }
    else if (k === 'gain') { [72, 76, 79, 84].forEach((m, i) => tone(t + i * 0.07, midiHz(m), 0.25, 'square', 0.25, { lp: 5000, out })); tone(t + 0.3, 2637, 0.6, 'sine', 0.4, { out }); }
    else { [[58, 0], [57, 0.35], [56, 0.7]].forEach(([m, d]) => tone(t + d, midiHz(m), 0.32, 'sawtooth', 0.35, { lp: 1200, lp2: 500, out })); tone(t + 1.05, midiHz(55), 0.9, 'sawtooth', 0.35, { lp: 1200, lp2: 250, glide: midiHz(54), out }); } }
  /* browsers only allow sound after the visitor touches the page: the music starts with their first tap in the game */
  root.addEventListener('pointerdown', () => { if (G && snd() && !PM.on) musicStart(); else if (PM.ctx && PM.ctx.state === 'suspended') PM.ctx.resume().catch(() => {}); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) musicStop(); });
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { if (!es[0].isIntersecting) musicStop(); }).observe(root);

  window.KJTPracticeGame = { version: VERSION, render, refresh };
  render(); refresh();
})();
