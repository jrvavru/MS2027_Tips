import { RULES, COMPS, TEAMS, plays, dayOf, lineupDays, dayInfo, dayPoints, isHit, tipPoints, cost, score, totalPoints, isTrial, TRIAL, pickPoints, lineupPoints } from './core.js';

const $ = id => document.getElementById(id), main = $('main');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = n => Number(n).toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
const fmt = (d, o) => new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', ...o }).format(new Date(d));
const time = d => fmt(d, { hour: 'numeric', minute: '2-digit' });
const dayName = d => fmt(d + 'T12:00:00+02:00', { weekday: 'short', day: 'numeric', month: 'numeric' });
const team = t => t ? TEAMS[t] || t : 'Neurčeno';
const POS = { G: 'Gólman', D: 'Obránce', F: 'Útočník' };
const SLOTS = [['F', 19, 22], ['F', 50, 15], ['F', 81, 22], ['D', 29, 53], ['D', 71, 53], ['G', 50, 82]];
const SHIRT = { CZE: ['#d3122a', '#fff'], CAN: ['#c8102e', '#111'], USA: ['#1b2a5c', '#c8102e'], SVK: ['#1f55b5', '#fff'], DEN: ['#c60c30', '#fff'], NOR: ['#ba0c2f', '#00205b'], KAZ: ['#00a3b8', '#ffd23f'], HUN: ['#c8102e', '#28734b'], SUI: ['#da291c', '#fff'], FIN: ['#1a3e8c', '#fff'], SWE: ['#ffcd00', '#0a5ca8'], GER: ['#1c1c1c', '#ffce00'], LAT: ['#8a1538', '#fff'], AUT: ['#d8232a', '#fff'], SLO: ['#2a7ab8', '#fff'], UKR: ['#ffd500', '#0a5ca8'], RUS: ['#c8102e', '#1b3f94'] };

let S, u20, tab, day, offset = 0, mode = 'login', who = '', sub = {}, roster, adm = {}, tipDraft = {}, lineDraft = {}, capDraft = {}, tot = {};
/** Rozdělaný tip i tým patří jen jednomu účtu, při přihlášení, registraci a odhlášení se zahodí. */
function fresh() { tab = day = roster = null; who = ''; sub = {}; adm = {}; tipDraft = {}; lineDraft = {}; capDraft = {}; }
const now = () => Date.now() + offset;
const byId = id => S.players.find(p => p.id === id);

async function send(path, body) {
  const r = await fetch('/api/app', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path, body }) });
  return { status: r.status, body: await r.json() };
}
async function api(path, body = {}, ok) {
  let r;
  try { r = await send(path, body); } catch { toast('Nejde spojení se serverem.', true); return false; }
  if (r.status === 401) { S = null; fresh(); draw(); return false; }
  if (r.status !== 200) { toast(r.body.error, true); return false; }
  if (r.body.me) { S = r.body; offset = S.now - Date.now(); } else S = null;
  if (ok) toast(ok);
  return true;
}
let tt;
function toast(t, bad) { const e = $('toast'); e.textContent = t; e.className = 'on' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3500); }

function draw() {
  $('nav').hidden = $('who').hidden = !S || S.me.must;
  if (!S) return drawLogin();
  if (S.me.must) return drawForced();
  if (!S.senior) u20 = true;
  u20 ??= now() < Math.max(...S.matches.filter(m => m.u20).map(m => Date.parse(m.start))) + 7 * 864e5;
  $('who').textContent = S.me.name;
  tot = totalPoints(S.matches, S.results, S.players);
  const tabs = tabsFor(S.me.admin);
  if (!tabs.some(([k]) => k === tab)) tab = tabs[0][0];
  const more = !tabs.find(([k]) => k === tab)[3];
  $('nav').innerHTML = tabs.map(([k, t, short, main]) => `<button data-tab="${k}"${main ? '' : ' class="rest"'}${k === tab ? ' aria-current="page"' : ''}>${icon(k)}<span class="long">${t}</span><span class="short">${short}</span></button>`).join('') + `<button id="more"${more ? ' aria-current="page"' : ''} aria-haspopup="dialog">${icon('more')}<span class="short">Více</span></button>`;
  ({ prehled: drawDash, info: drawInfo, tip: drawTip, fan: drawFantasy, tipy: drawTips, tabulky: drawTables, sestavy: drawLineups, vysledky: drawResults, zapasy: drawMatches, hraci: drawPlayers, lide: drawPeople })[tab]();
}
// Záložka: klíč, název, zkrácený název a jestli je na telefonu ve spodní liště. Ostatní jsou tam pod Více.
const tabsFor = admin => admin ? [['vysledky', 'Výsledky', 'Výsledky', 1], ['zapasy', 'Zápasy', 'Zápasy', 1], ['hraci', 'Hráči', 'Hráči', 1], ['lide', 'Lidé', 'Lidé', 1], ['tipy', 'Přehled tipů', 'Přehled tipů'], ['sestavy', 'Přehled soupisek', 'Přehled soupisek'], ['tabulky', 'Tabulky', 'Tabulky'], ['info', 'Informace', 'Informace']]
  : [['prehled', 'Přehled', 'Přehled', 1], ['tip', 'Tipovačka', 'Tipy', 1], ['fan', 'Fantasy tým', 'Tým', 1], ['tipy', 'Tipy soupeřů', 'Tipy soupeřů'], ['tabulky', 'Tabulky', 'Tabulky', 1], ['sestavy', 'Sestavy soupeřů', 'Sestavy soupeřů'], ['info', 'Informace', 'Informace']];
const ICONS = { prehled: 'M4 11 12 4l8 7v9h-5v-6H9v6H4Z', tip: 'M12 3a9 9 0 1 0 .01 0M12 8a4 4 0 1 0 .01 0', fan: 'M8 4 3 7l2 5 2-1v9h10v-9l2 1 2-5-5-3q-4 3-8 0Z', tabulky: 'M4 20v-7h5v7ZM9.500 20V5h5v15ZM15 20v-9h5v9Z', more: 'M5 7h14M5 12h14M5 17h14', vysledky: 'M4 5h16v14H4ZM12 5v14M7 10v4M16 10v4', zapasy: 'M4 6h16v14H4ZM4 10h16M8 3v5M16 3v5', hraci: 'M8 4 3 7l2 5 2-1v9h10v-9l2 1 2-5-5-3q-4 3-8 0Z', lide: 'M9 4a4 4 0 1 0 .01 0M2 20q1-7 7-7t7 7M16 5a3.500 3.500 0 0 1 0 7M18 14q4 1 4 6' };
const icon = k => ICONS[k] ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[k]}"/></svg>` : '';
function openMore() {
  $('dlg').innerHTML = `<div class="dh"><h3>Více</h3><button class="ghost" data-close>Zavřít</button></div><div class="plist">${tabsFor(S.me.admin).filter(t => !t[3]).map(([k, t]) => `<button data-tab="${k}"><span>${t}</span></button>`).join('')}</div>`;
  $('dlg').showModal();
}
const seg = opts => { sub[tab] ||= opts[0][0]; return `<div class="seg">${opts.map(([k, l]) => `<button data-sub="${k}" class="${k === sub[tab] ? '' : 'ghost'}">${l}</button>`).join('')}</div>`; };
// Přepínač turnaje. Junioři jsou první, dokud neuplyne týden od jejich finále.
const pickComp = v => { u20 = v; day = roster = null; adm.player = null; };
const compBar = () => !S.senior ? '' : `<div class="seg">${[[1, 'MS juniorů'], [0, 'MS 2027']].map(([k, l]) => `<button data-comp="${k}" class="${!!k === u20 ? '' : 'ghost'}">${l}</button>`).join('')}</div>`;
const place = (t, u) => t.findIndex(x => x.points === u.points) + 1;
/** Zkrácené pořadí: první tři a já. */
function rank(comp) {
  const t = S.table[comp + (u20 ? 'U20' : '')].rows, me = t.find(u => u.id === S.me.id), show = [...new Set([...t.slice(0, 3), me])];
  return `<section class="box"><h2>${comp === 'tips' ? 'Pořadí v tipech' : 'Pořadí ve Fantasy'}</h2><p>${t.some(u => u.points) ? `<b class="money">${place(t, me)}. místo</b> z ${t.length}, ${num(me.points)} b.` : 'Zatím bez bodů.'}</p><table><tbody>${show.map(u => `<tr${u === me ? ' class="me"' : ''}><td class="n">${place(t, u)}. ${esc(u.name)}</td><td class="tot">${num(u.points)}</td></tr>`).join('')}</tbody></table><p><button class="ghost" data-tab="tabulky">Celá tabulka</button></p></section>`;
}
function myLine(d, title, open) {
  const ids = S.lineups[d]?.[S.me.id] || [], cap = S.caps[d]?.[S.me.id], pts = dayPoints(S.matches, S.results, S.players, d);
  return `<section class="box"><h2>${title}</h2><p class="dim">${open ? `${ids.length ? '' : 'Tým na tenhle den ještě nemáš. '}Měnit jde do ${when(dayInfo(S.matches, d).lock)}.` : ids.length ? `Hrací den ${dayName(d)}, ${num(lineupPoints(ids, cap, pts))} b.${TRIAL.includes(d) ? ' Zkušební kolo, do soutěže se nepočítá.' : ''}` : 'Na tenhle den jsi tým nesložil.'}</p>${lineNote(d, S.me.id)}${open || ids.length ? rink(seat(ids), open ? null : pts, () => open ? `data-goline="${d}"` : 'disabled', cap) : ''}<p>${open ? `<button data-goline="${d}">${ids.length ? 'Upravit tým' : 'Složit tým'}</button>` : '<button class="ghost" data-tab="sestavy">Sestavy soupeřů</button>'}</p></section>`;
}
/** Sestavy ostatních na běžící hrací den, vidět jsou hned po začátku prvního zápasu. */
function liveLines(d) {
  const pts = dayPoints(S.matches, S.results, S.players, d), cap = u => S.caps[d]?.[u.id], sumOf = u => lineupPoints(S.lineups[d]?.[u.id], cap(u), pts);
  const us = S.users.filter(u => u.id !== S.me.id).map(u => [u, S.lineups[d]?.[u.id] || []]).sort((a, b) => !a[1].length - !b[1].length || sumOf(b[0]) - sumOf(a[0]));
  return `<section class="box"><h2>Sestavy ve hře</h2><p class="dim">Hrací den ${dayName(d)}, u hráčů jsou body za tenhle den.${TRIAL.includes(d) ? ' Zkušební kolo, do soutěže se nepočítá.' : ''}</p>${us.map(([u, ids]) => `<div class="live"><h3>${esc(u.name)}<span>${ids.length ? `${num(sumOf(u))} b.` : '–'}</span></h3><p>${ids.map(byId).filter(Boolean).sort((a, b) => 'GDF'.indexOf(a.pos) - 'GDF'.indexOf(b.pos)).map(p => `<span>${esc(p.name)}${p.id === cap(u) ? ' (C)' : ''} <b>${num(pickPoints(p.id, cap(u), pts))}</b></span>`).join(', ') || 'Bez sestavy'}</p></div>`).join('') || '<p>Zatím nikdo další nehraje.</p>'}</section>`;
}
function drawDash() {
  const ms = czech(), next = ms.find(m => !started(m)), last = ms.findLast(started), ds = lineupDays(S.matches, u20), lock = d => dayInfo(S.matches, d).lock;
  const nextDay = ds.find(d => now() < lock(d)), live = ds.findLast(d => now() >= lock(d));
  main.innerHTML = compBar() + S.msgs.slice(0, 3).map(x => `<div class="msg"><small>Zpráva od Admina, ${when(x.at)}</small><p>${esc(x.text)}</p></div>`).join('')
    + `<div class="dash"><section class="box"><h2>Nadcházející zápas</h2>${next ? matchCard(next) : '<p>Další zápas Česka zatím není v programu.</p>'}</section>
${last ? `<section class="box"><h2>Tipy na poslední zápas</h2>${tipsOf(last)}</section>` : ''}
${live && now() - lock(live) < 864e5 ? myLine(live, 'Moje sestava ve hře', false) + liveLines(live) : ''}${nextDay ? myLine(nextDay, `Moje sestava na ${dayName(nextDay)}`, true) : ''}
${rank('tips')}${rank('lineups')}</div>`;
}
// Text informací: # je nadpis, prázdný řádek odděluje odstavce.
const rich = t => t.split(/\n\s*\n/).map(b => { const ls = b.trim().split('\n'), h = /^#+\s*/.test(ls[0]) ? ls.shift().replace(/^#+\s*/, '') : ''; return `<section>${h ? `<h3>${esc(h)}</h3>` : ''}${ls.length ? `<p>${ls.map(esc).join('<br>')}</p>` : ''}</section>`; }).join('');
function drawInfo() {
  main.innerHTML = (S.me.admin ? `<h2>Zpráva všem</h2><p class="dim">Ukáže se každému nahoře v Přehledu. Vidět jsou tři nejnovější.</p><textarea id="i-msg" rows="3" maxlength="1000" aria-label="Zpráva všem"></textarea><p><button id="i-send">Poslat zprávu</button></p>
<div class="plist flat">${S.msgs.map(x => `<div><span>${esc(x.text)}<br><small class="dim">${when(x.at)}</small></span><button class="ghost" data-delmsg="${esc(x.id)}">Smazat</button></div>`).join('')}</div>
<h2>Upravit informace</h2><p class="dim">Řádek začínající # je nadpis, prázdný řádek odděluje odstavce. Změna textu nemění počítání bodů. Prázdný text vrátí původní pravidla.</p><textarea id="i-text" rows="14" aria-label="Text informací">${esc(S.info)}</textarea><p><button id="i-save">Uložit informace</button></p><h2>Takhle to vidí ostatní</h2>` : '<h2>Informace</h2>') + `<div class="info">${rich(S.info)}</div>`;
}
function drawTip() { main.innerHTML = compBar() + matchesHtml(); }
function drawFantasy() {
  day ||= defaultDay();
  const s = compBar() + seg([['tym', 'Můj tým'], ['soupisky', 'Soupisky']]);
  if (sub.fan === 'tym') drawLine(s); else main.innerHTML = s + rosterHtml();
  keepDays();
}
const started = m => now() >= Date.parse(m.start);
const when = d => `${fmt(d, { day: 'numeric', month: 'numeric' })} v ${time(d)}`;
const czech = () => S.matches.filter(m => !!m.u20 === u20 && (m.home === 'CZE' || m.away === 'CZE'));
// Poznámka u tipu nebo sestavy, kterou změnil Admin.
const tipNote = t => t?.admin ? `<small class="note">změnil Admin, původně ${t.was ? score(t.was) : 'bez tipu'}</small>` : '';
function lineNote(d, uid) {
  const e = S.edited[d]?.[uid];
  return e ? `<p class="note">Sestavu změnil Admin ${when(e.at)}. ${e.was ? `Původně: ${e.was.map(id => esc(byId(id)?.name || id) + (id === e.wasCap ? ' (C)' : '')).join(', ')}.` : 'Předtím žádná nebyla.'}</p>` : '';
}
/** Admin vybírá zápas a u každého může tip opravit nebo doplnit. */
function drawAllTips() {
  const ms = czech(), m = ms.find(m => m.id === adm.tips) || ms.findLast(started) || ms[0];
  adm.tips = m.id;
  main.innerHTML = compBar() + `<h2>Přehled tipů</h2><p class="dim">Vidíš i tipy před začátkem zápasu, ostatní až po něm. Když tip změníš, uživatel u něj uvidí poznámku a původní tip.</p><label>Zápas<select id="f-match">${ms.map(x => `<option value="${x.id}"${x === m ? ' selected' : ''}>${dayName(dayOf(x))} ${team(x.home)} – ${team(x.away)}</option>`).join('')}</select></label>${tipsOf(m)}`;
}
function openTip(uid) {
  const m = S.matches.find(m => m.id === adm.tips), t = S.tips[m.id]?.[uid], u = S.users.find(u => u.id === uid);
  $('dlg').innerHTML = `<div class="dh"><h3>Tip: ${esc(u.name)}</h3><button class="ghost" data-close>Zavřít</button></div><div class="row"><label>${team(m.home)}<input id="t-h" type="number" inputmode="numeric" value="${t?.h ?? ''}"></label><label>${team(m.away)}<input id="t-a" type="number" inputmode="numeric" value="${t?.a ?? ''}"></label></div><label><input type="checkbox" id="t-ot"${t?.ot ? ' checked' : ''}> Po prodloužení nebo nájezdech (pp)</label><p class="dim">Uživatel uvidí, že tip změnil Admin.</p><p><button id="t-save" data-user="${esc(uid)}">Uložit tip</button></p>`;
  $('dlg').showModal();
}
/** Admin skládá sestavu za uživatele stejným kluzištěm. */
function drawEditLine(u) {
  const x = picks(), left = cost([{ price: RULES.budget - cost(x.map(byId)) }]);
  main.innerHTML = `<h2>${esc(u.name)}, ${dayName(day)}</h2><p class="dim">Klepni na hráče a vyměň ho. Uživatel uvidí, že sestavu změnil Admin, a jaká byla původní.</p><div class="sum"><span>zbývá <b>${num(left)} M</b></span><button id="line-save"${x.includes(null) || left < 0 ? ' disabled' : ''}>Uložit sestavu</button><button id="line-cancel" class="ghost">Zrušit</button></div><div class="box editline">${rink(x, null, i => `data-slot="${i}"`, capOf())}${capBar()}</div>`;
}
function drawTips() {
  if (S.me.admin) return drawAllTips();
  const ms = czech(), next = ms.find(m => !started(m));
  main.innerHTML = compBar() + `<h2>Tipy soupeřů</h2><p class="dim">Tipy ostatních se ukážou vždy se začátkem zápasu.${next ? ` Příště ${when(next.start)}, ${team(next.home)} – ${team(next.away)}. Tip už poslalo ${S.tipped[next.id] || 0} z ${S.users.length}.` : ''}</p>` + (ms.filter(started).reverse().map(tipsOf).join('') || '<p>Zatím žádný zápas Česka nezačal.</p>');
}
const TRIALNOTE = '. Zkušební kolo, do soutěže se nepočítá.';
/** Přehled tipů na jeden začatý zápas. */
function tipsOf(m) {
  const r = S.results[m.id], rows = S.users.map(u => [u, S.tips[m.id]?.[u.id]]).sort((a, b) => !a[1] - !b[1] || tipPoints(b[1], r) - tipPoints(a[1], r));
  return `<h3 class="gap">${team(m.home)} – ${team(m.away)} ${r ? score(r) : ''}</h3><small class="dim">${when(m.start)}${r ? '' : started(m) ? ', čeká na výsledek' : ', ještě nezačal'}${isTrial(m) ? TRIALNOTE : ''}</small>
<table><thead><tr><th class="n">Hráč</th><th>Tip</th><th>Body</th>${S.me.admin ? '<th></th>' : ''}</tr></thead><tbody>${rows.map(([u, t]) => `<tr${u.id === S.me.id ? ' class="me"' : ''}><td class="n">${esc(u.name)}</td><td>${t ? score(t) : 'bez tipu'}${tipNote(t)}</td><td class="tot${isHit(t, r) ? ' hit' : ''}">${r ? tipPoints(t, r) : '–'}</td>${S.me.admin ? `<td><button class="ghost" data-tipof="${esc(u.id)}">${t ? 'Změnit' : 'Doplnit'}</button></td>` : ''}</tr>`).join('')}</tbody></table>`;
}
function drawTables() {
  const k = u20 ? 'U20' : '';
  main.innerHTML = compBar() + table('tips' + k) + table('lineups' + k);
}
function drawLineups() {
  const boss = S.me.admin, edit = boss && S.users.find(u => u.id === adm.line);
  if (edit) return drawEditLine(edit);
  const locked = x => now() >= dayInfo(S.matches, x).lock, all = lineupDays(S.matches, u20), ds = boss ? all : all.filter(locked), d = ds.includes(day) ? day : ds.findLast(locked) || (boss && ds[0]);
  const head = compBar() + `<h2>${boss ? 'Přehled soupisek' : 'Sestavy soupeřů'}</h2>`;
  if (!d) { main.innerHTML = head + `<p>Sestavy se ukážou, až začne první zápas dne, tedy ${when(dayInfo(S.matches, defaultDay()).lock)}.</p>`; return; }
  const pts = dayPoints(S.matches, S.results, S.players, d), cap = u => S.caps[d]?.[u.id], dayTotal = u => lineupPoints(S.lineups[d]?.[u.id], cap(u), pts);
  const us = S.users.filter(u => boss || S.lineups[d]?.[u.id]), shown = us.filter(u => !who || u.id === who).map(u => [u, S.lineups[d]?.[u.id] || []]).sort((a, b) => dayTotal(b[0]) - dayTotal(a[0])), overall = u => S.table['lineups' + (u20 ? 'U20' : '')].rows.find(x => x.id === u.id).points;
  main.innerHTML = head + `<p class="dim">${boss ? 'Vidíš i sestavy před uzávěrkou, ostatní až po ní. Když sestavu změníš, uživatel u ní uvidí poznámku a původní hráče.' : 'Sestavy ostatních uvidíš vždy po začátku prvního zápasu dne.'}</p><div class="row"><label>Hrací den<select id="f-day">${(boss ? ds : [...ds].reverse()).map(x => `<option value="${x}"${x === d ? ' selected' : ''}>${dayName(x)}</option>`).join('')}</select></label><label>Hráč<select id="f-who"><option value="">Všichni</option>${S.users.map(u => `<option value="${esc(u.id)}"${u.id === who ? ' selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label></div>
${TRIAL.includes(d) ? '<p class="note">Zkušební kolo, do soutěže se nepočítá.</p>' : ''}${shown.map(([u, ids]) => `<div class="card"><h3>${esc(u.name)}<span>${num(dayTotal(u))} b. <small class="dim">celkem ${num(overall(u))}</small></span></h3>${ids.map(byId).filter(Boolean).sort((a, b) => 'GDF'.indexOf(a.pos) - 'GDF'.indexOf(b.pos)).map(p => `<div><span>${esc(p.name)}${p.id === cap(u) ? ' <b class="c">C</b>' : ''} <small class="dim">${p.team}, ${POS[p.pos].toLowerCase()}, celkem ${num(tot[p.id] || 0)} b.</small></span><b>${num(pickPoints(p.id, cap(u), pts))} b.</b></div>`).join('') || '<p>Bez sestavy.</p>'}${lineNote(d, u.id)}${boss ? `<p><button class="ghost" data-lineof="${esc(u.id)},${d}">${ids.length ? 'Změnit sestavu' : 'Doplnit sestavu'}</button></p>` : ''}</div>`).join('') || `<p>${who ? 'Na tenhle den tým nesložil.' : 'Na tenhle den nikdo tým nesložil.'}</p>`}`;
}

function drawLogin() {
  const reg = mode === 'register';
  main.innerHTML = `<form class="login" id="login"><h2>${reg ? 'Registrace' : 'Přihlášení'}</h2>
<div class="seg"><button type="button" data-mode="login" class="${reg ? 'ghost' : ''}">Přihlásit se</button><button type="button" data-mode="register" class="${reg ? '' : 'ghost'}">Registrovat se</button></div>
<label>${reg ? 'Jméno, které uvidí ostatní' : 'Jméno'}<input id="l-name" autocomplete="username" maxlength="24" required></label>
<label>Heslo${reg ? ' (aspoň 4 znaky)' : ''}<input id="l-pin" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" minlength="4" required></label>
<button>${reg ? 'Vytvořit účet' : 'Přihlásit'}</button>${reg ? '' : '<p class="dim">Zapomenuté heslo ti resetuje Admin.</p>'}</form>`;
}
function drawForced() {
  main.innerHTML = `<form class="login" id="pw"><h2>Nastav si nové heslo</h2><p class="dim">Admin ti heslo resetoval. Nové uvidíš jen ty.</p><label>Nové heslo<input id="pw-new" type="password" autocomplete="new-password" minlength="4" required></label><button>Uložit heslo</button></form>`;
}
function openAccount() {
  $('dlg').innerHTML = `<div class="dh"><h3>${esc(S.me.name)}</h3><button class="ghost" data-close>Zavřít</button></div><form id="pw"><label>Současné heslo<input id="pw-old" type="password" autocomplete="current-password" required></label><label>Nové heslo<input id="pw-new" type="password" autocomplete="new-password" minlength="4" required></label><button>Změnit heslo</button></form><p><button id="logout" class="ghost">Odhlásit</button></p>`;
  $('dlg').showModal();
}

function matchesHtml() {
  const cz = czech();
  const ms = [...cz.filter(m => !started(m)), ...cz.filter(started).reverse()];
  return `<h2>Zápasy Česka</h2><p class="dim">Tipuj konečný výsledek včetně prodloužení a nájezdů. Přesný výsledek včetně pp je za 12 bodů, přesný počet gólů Česka nebo soupeře za 3. Když čekáš prodloužení nebo nájezdy, přidej k tipu pp. Tip můžeš měnit až do začátku zápasu, platí ten poslední.</p>` + ms.map(matchCard).join('');
}
/** Rozepsaný tip, jinak ten odeslaný. */
const draftOf = id => { const t = S.tips[id]?.[S.me.id]; return tipDraft[id] || (t ? { h: t.h, a: t.a, ...t.ot && { ot: true } } : { h: 0, a: 0 }); };
function matchCard(m) {
  const r = S.results[m.id], mine = S.tips[m.id]?.[S.me.id], open = !started(m), d = draftOf(m.id), close = Math.abs(d.h - d.a) === 1, same = isHit(mine, d);
  const cell = (k, t) => `<div class="num"><button data-step="${m.id},${k},1" aria-label="Přidat gól, ${team(t)}">+</button><b>${d[k]}</b><button data-step="${m.id},${k},-1" aria-label="Ubrat gól, ${team(t)}">−</button></div>`;
  const count = `<small class="dim">Tipovalo ${S.tipped[m.id] || 0} z ${S.users.length}</small>`, my = mine ? `Tvůj tip ${score(mine)}${mine.admin ? ` (změnil Admin, původně ${mine.was ? score(mine.was) : 'bez tipu'})` : ''}` : 'Bez tipu';
  const foot = open ? `<button data-ot="${m.id}" class="${d.ot ? '' : 'ghost'}" aria-pressed="${!!d.ot}"${close ? '' : ' disabled'}>${d.ot ? '✓ Po prodloužení (pp)' : 'Přidat prodloužení (pp)'}</button>${mine ? `<span class="mytip">${my}</span>` : ''}${count}<button data-save="${m.id}"${same ? ' disabled' : ''}>${same ? 'Tip odeslaný' : mine ? `Změnit na ${score(d)}` : 'Odeslat tip'}</button>`
    : `<span>${my}</span>${r ? `<span class="pts">${isHit(mine, r) ? 'Přesný tip, ' : ''}${tipPoints(mine, r)} b.</span>` : '<span class="dim">Čeká na výsledek</span>'}${isTrial(m) ? '<small class="dim">Zkušební kolo, nepočítá se</small>' : ''}`;
  return `<section class="match"><div class="top dim"><span>${fmt(m.start, { weekday: 'short', day: 'numeric', month: 'numeric' })} v ${time(m.start)}</span><span>${m.phase}</span></div>
<div class="team">${team(m.home)}</div>${open ? `<div class="step">${cell('h', m.home)}<b class="score">:</b>${cell('a', m.away)}</div>` : `<div class="score">${r ? score(r) : '–:–'}</div>`}<div class="team r">${team(m.away)}</div><div class="foot">${foot}</div></section>`;
}

const shirt = (t, code) => { const [a, b] = SHIRT[t] || ['#c9d6ee', '#fff']; return `<svg viewBox="0 0 80 70" aria-hidden="true"><path d="M26 4 4 16l6 24 11-4v30h38V36l11 4 6-24L54 4q-14 9-28 0Z" fill="${a}" stroke="#0b1a3a" stroke-width="2.5" stroke-linejoin="round"/><path d="M21 51h38v8H21ZM7.500 30l11.500-4 1 5-11 4ZM72.500 30 61 26l-1 5 11 4Z" fill="${b}"/><text x="40" y="38" text-anchor="middle" font-family="Barlow Condensed,sans-serif" font-weight="700" font-size="20" fill="#fff" stroke="#0b1a3a" stroke-width="3" paint-order="stroke">${code}</text></svg>`; };
const RINK = `<svg viewBox="0 0 200 220" preserveAspectRatio="none" aria-hidden="true" fill="none"><path d="M0 5h200" stroke="#d3122a" stroke-width="5"/><path d="M0 78h200" stroke="#1539a8" stroke-width="5"/><g stroke="#d3122a" stroke-width="1.200"><circle cx="45" cy="140" r="27"/><circle cx="155" cy="140" r="27"/><path d="M0 200h200"/></g><path d="M76 200a24 26 0 0 1 48 0Z" fill="#b9dcf8" stroke="#d3122a"/><g fill="#d3122a"><circle cx="45" cy="140" r="3"/><circle cx="155" cy="140" r="3"/></g></svg>`;

const defaultDay = () => { const ds = lineupDays(S.matches, u20); return ds.find(d => now() < dayInfo(S.matches, d).lock) || ds.at(-1); };
/** Hráči rozdělení na místa na ledě: tři útočníci, dva obránci, gólman. */
function seat(ids) {
  const out = Array(6).fill(null);
  for (const id of ids) { const p = byId(id), i = SLOTS.findIndex((s, i) => s[0] === p?.pos && !out[i]); if (i >= 0) out[i] = id; }
  return out;
}
const total = id => `<small>celkem ${num(tot[id] || 0)} b.</small>`;
/** Kluziště s dresy. pts = body za den; bez nich se ukazují ceny. attr(i) přidá tlačítku akci, cap je kapitán. */
const rink = (x, pts, attr, cap) => `<div class="rink">${RINK}${SLOTS.map(([pos, l, t], i) => { const p = byId(x[i]); return `<button class="slot" style="left:${l}%;top:${t}%" ${attr(i)}>${shirt(p?.team, p?.team || '+')}${p && p.id === cap ? '<b class="c">C</b>' : ''}<span>${p ? `${esc(p.name)}<em>${pts ? num(pickPoints(p.id, cap, pts)) + ' b.' : num(p.price) + ' M'}</em>${total(p.id)}` : POS[pos]}</span></button>`; }).join('')}</div>`;
function picks() {
  if (lineDraft[day]) return lineDraft[day];
  return lineDraft[day] = seat(S.lineups[day]?.[adm.line || S.me.id] || []);
}
/** Rozepsaný kapitán, jinak uložený. Platí jen hráč z pole, který je právě v týmu. */
function capOf() {
  const c = capDraft[day] ?? S.caps[day]?.[adm.line || S.me.id];
  return c && picks().includes(c) && byId(c)?.pos !== 'G' ? c : '';
}
const capBar = () => { const c = capOf(), ps = picks().map(byId).filter(p => p && p.pos !== 'G'); return `<label>Kapitán, body se mu počítají dvakrát<select id="f-cap"${ps.length ? '' : ' disabled'}><option value="">Bez kapitána</option>${ps.map(p => `<option value="${esc(p.id)}"${p.id === c ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>`; };
function drawLine(head) {
  const info = dayInfo(S.matches, day), open = now() < info.lock, x = picks(), pts = dayPoints(S.matches, S.results, S.players, day);
  const spent = cost(x.map(byId)), left = cost([{ price: RULES.budget - spent }]), cap = S.caps[day]?.[S.me.id];
  const saved = JSON.stringify(x.filter(Boolean).sort()) === JSON.stringify([...S.lineups[day]?.[S.me.id] || []].sort()) && capOf() === (cap || '');
  main.innerHTML = head + `${dayBar()}
<div class="line">${rink(x, open ? null : pts, i => open ? `data-slot="${i}"` : 'disabled', capOf())}
<div>${open ? `<h2>Sestava na ${dayName(day)}</h2><p class="dim">Měnit ji můžeš do ${fmt(info.lock, { day: 'numeric', month: 'numeric' })} ${time(info.lock)}, kdy začíná první zápas dne. Tým můžeš složit i na další dny dopředu.</p><div class="money">${num(left)} M</div><small class="dim">zbývá z rozpočtu ${RULES.budget} milionů</small><div class="bar${left < 0 ? ' over' : ''}"><i style="width:${Math.min(100, spent / RULES.budget * 100)}%"></i></div>
${capBar()}
<div class="row"><button id="line-save"${saved || x.includes(null) || left < 0 ? ' disabled' : ''}>${saved && !x.includes(null) ? 'Uloženo' : 'Uložit sestavu'}</button><button id="line-clear" class="ghost">Vyprázdnit</button></div>`
      : `<h2>${num(lineupPoints(S.lineups[day]?.[S.me.id], cap, pts))} bodů</h2><p class="dim">Kolo je uzavřené.</p><button data-tab="sestavy">Sestavy soupeřů</button>`}${lineNote(day, S.me.id)}
<h3 style="margin-top:22px">Hraje se</h3><p>${info.matches.map(m => `${time(m.start)} ${m.home ? `${team(m.home)} – ${team(m.away)}` : m.phase}${S.results[m.id] ? ` <b>${score(S.results[m.id])}</b>` : ''}`).join('<br>')}</p></div></div>`;
}
const dayBar = () => `<div class="days" id="daybar">${lineupDays(S.matches, u20).map(d => `<button data-day="${d}"${d === day ? ' aria-current="date"' : ''}>${dayName(d)}<small>${now() >= dayInfo(S.matches, d).lock ? 'uzavřeno' : S.lineups[d]?.[S.me.id] ? 'sestava hotová' : 'bez sestavy'}</small></button>`).join('')}</div>`;
// Vybraný den zůstane po překreslení v záběru.
function keepDays() { const de = $('daybar'), c = de?.querySelector('[aria-current]'); if (c) de.scrollLeft = c.offsetLeft - de.offsetLeft - 80; }

let slot, filt = { q: '', t: '' };
function openPicker(i) {
  slot = i; filt = { q: '', t: '' };
  const pos = SLOTS[i][0], info = dayInfo(S.matches, day);
  $('dlg').innerHTML = `<div class="dh"><h3>${POS[pos]}</h3><span class="left">zbývá <b id="p-left"></b></span><button class="ghost" data-close>Zavřít</button></div><div class="filt"><input id="p-q" placeholder="Hledat jméno" aria-label="Hledat jméno" autocomplete="off"><select id="p-t" aria-label="Tým"><option value="">Všechny týmy</option>${[...info.teams].map(t => `<option value="${t}">${team(t)}</option>`).join('')}</select></div><div class="plist" id="plist"></div>`;
  drawPicker(); $('dlg').showModal();
}
function drawPicker() {
  const x = picks(), pos = SLOTS[slot][0], info = dayInfo(S.matches, day), left = cost([{ price: RULES.budget - cost(x.map((id, i) => i === slot ? null : byId(id))) }]);
  $('p-left').textContent = num(left) + ' M';
  const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ps = S.players.filter(p => p.pos === pos && !!p.u20 === u20 && info.teams.has(p.team) && (!filt.t || p.team === filt.t) && fold(p.name).includes(fold(filt.q)) && !x.some((id, i) => id === p.id && i !== slot)).sort((a, b) => b.price - a.price || a.name.localeCompare(b.name, 'cs'));
  $('plist').innerHTML = (x[slot] ? '<button data-pick="">Odebrat hráče</button>' : '') + (ps.map(p => `<button data-pick="${esc(p.id)}"${p.price > left ? ' disabled' : ''}><span>${esc(p.name)}<br><small class="dim">${team(p.team)}, celkem ${num(tot[p.id] || 0)} b.</small></span><b>${num(p.price)} M</b></button>`).join('') || '<p>Nikdo neodpovídá. Soupisky některých týmů ještě nejsou známé.</p>');
}

const kc = n => `${Number(n).toLocaleString('cs-CZ')} Kč`;
function table(comp) {
  const tips = comp.startsWith('tips'), { rows: t, pot } = S.table[comp], top = [t[1], t[0], t[2]];
  return `<h2>${tips ? 'Tipovačka' : 'Fantasy'} ${comp.endsWith('U20') ? 'MS juniorů' : 'MS 2027'}</h2>${t.length > 2 && t[0].points > 0 ? `<div class="podium">${top.map(u => `<div><b>${num(u.points)}</b>${esc(u.name)}</div>`).join('')}</div>` : ''}
<table><thead><tr><th class="n">Hráč</th><th>${tips ? 'Tipů' : 'Kol'}</th>${tips ? '<th>Přesně</th>' : ''}<th>Body</th><th>Výhra</th></tr></thead><tbody>${t.map(u => `<tr${u.id === S.me.id ? ' class="me"' : ''}><td class="n">${t.findIndex(x => x.points === u.points) + 1}. ${esc(u.name)}</td><td>${u.played}</td>${tips ? `<td>${u.hits}</td>` : ''}<td class="tot">${num(u.points)}</td><td>${u.paid ? kc(u.bonus + u.prize) : '<small class="dim">bez vkladu</small>'}</td></tr>`).join('')}</tbody></table>
<p class="dim">Vklad ${kc(pot.deposit)}, zaplaceno ${pot.payers}, v banku ${kc(pot.total)}.${tips ? ` Za přesné tipy ${kc(pot.bonus)}.` : ''} Na výhry zbývá ${kc(pot.rest)}: ${RULES.shares.map((x, i) => `${i + 1}. místo ${kc(Math.floor(pot.rest * x + 1e-6))}`).join(', ')}.${pot.short ? ` <b class="hit">Odměny za přesné tipy jsou o ${kc(pot.short)} vyšší než bank.</b>` : ''} Výhry jsou průběžné.</p>`;
}
const teamOpts = sel => '<option value="">Vyber</option>' + Object.keys(TEAMS).map(t => `<option value="${t}"${t === sel ? ' selected' : ''}>${TEAMS[t]}</option>`).join('');
const teamsIn = () => [...new Set([...S.matches.filter(m => !!m.u20 === u20).flatMap(m => [m.home, m.away]).filter(Boolean), ...S.players.filter(p => !!p.u20 === u20).map(p => p.team)])].sort((a, b) => (b === 'CZE') - (a === 'CZE') || team(a).localeCompare(team(b), 'cs'));
const teamBar = () => (roster ||= teamsIn()[0], `<div class="days" id="teambar">${teamsIn().map(t => `<button data-roster="${t}"${t === roster ? ' aria-current="true"' : ''}>${team(t)}</button>`).join('')}</div>`);

function rosterHtml() {
  const info = dayInfo(S.matches, day);
  if (!roster) roster = teamsIn().find(t => info.teams.has(t)) || 'CZE';
  const open = now() < info.lock, x = picks(), inPlay = info.teams.has(roster), left = RULES.budget - cost(x.map(byId)), n = x.filter(Boolean).length;
  const ps = S.players.filter(p => !!p.u20 === u20 && p.team === roster).sort((a, b) => b.price - a.price);
  return `<h2>Soupisky týmů</h2><p class="dim">${open ? `Stavíš tým na ${dayName(day)} ${team(roster)} ten den ${inPlay ? 'hraje' : 'nehraje, vyber jiný tým'}.` : 'Vybraný den už je uzavřený.'}</p>${dayBar()}${teamBar()}
<div class="sum"><span><b>${n} z 6</b> hráčů, zbývá <b>${num(left)} M</b></span>${open && n === 6 ? '<button id="line-save">Uložit tým</button>' : '<button data-sub="tym">Můj tým</button>'}</div>
${ps.length ? ['G', 'D', 'F'].map(pos => `<h3>${{ G: 'Gólmani', D: 'Obránci', F: 'Útočníci' }[pos]}</h3><div class="plist flat">${ps.filter(p => p.pos === pos).map(p => { const inn = x.includes(p.id); return `<div><span>${esc(p.name)}<br><small class="dim">celkem ${num(tot[p.id] || 0)} b.</small></span><b>${num(p.price)} M</b>${open && inPlay ? `<button data-add="${esc(p.id)}" class="${inn ? '' : 'ghost'}">${inn ? 'V týmu' : 'Přidat'}</button>` : ''}</div>`; }).join('')}</div>`).join('') : '<p>Soupiska tohoto týmu ještě není známá.</p>'}`;
}
function addPlayer(id) {
  const x = picks(), p = byId(id), at = x.indexOf(id);
  if (at >= 0) { x[at] = null; return draw(); }
  const free = SLOTS.findIndex((s, i) => s[0] === p.pos && !x[i]);
  if (free < 0) return toast(`${POS[p.pos]}: místo je obsazené. Nejdřív někoho odeber.`, true);
  if (cost([...x.map(byId), p]) > RULES.budget) return toast('Na tohohle hráče už nezbývá rozpočet.', true);
  x[free] = id; draw();
  toast(x.includes(null) ? 'Přidáno do týmu.' : 'Tým je plný, teď ho ulož.');
}

const matchSelect = m => `<label>Zápas<select id="a-match">${S.matches.map(x => `<option value="${x.id}"${x === m ? ' selected' : ''}>${dayName(x.start.slice(0, 10))} ${time(x.start)} ${x.home ? `${team(x.home)} – ${team(x.away)}` : x.phase}${x.u20 ? ' (U20)' : ''}${S.results[x.id] ? ' ✓' : ''}</option>`).join('')}</select></label>`;
const curMatch = () => { const m = S.matches.find(m => m.id === adm.match) || S.matches.findLast(m => Date.parse(m.start) <= now() && !S.results[m.id]) || S.matches.find(m => !S.results[m.id]) || S.matches[0]; adm.match = m.id; return m; };
function drawResults() {
  const m = curMatch(), r = S.results[m.id], used = new Set(Object.values(S.lineups[dayOf(m)] || {}).flat());
  const ps = S.players.filter(p => plays(p, m) && (adm.all || used.has(p.id) || r?.stats?.[p.id]));
  const f = (p, k, l) => `<label>${l}<input data-k="${k}" type="number" inputmode="numeric" value="${r?.stats?.[p.id]?.[k] || ''}"></label>`;
  main.innerHTML = `<h2>Vložit report</h2><p class="dim">Vlož celý text ranního reportu. Doplní výsledky, góly, asistence, tresty, gólmany i týmy pro play off.</p><textarea id="a-report" rows="5" aria-label="Report" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea><p><button id="a-rsave">Uložit report</button></p>
<h2>Upravit jeden zápas</h2>${matchSelect(m)}
<div class="row"><label>${team(m.home)}<input id="a-h" type="number" inputmode="numeric" value="${r?.h ?? ''}"></label><label>${team(m.away)}<input id="a-a" type="number" inputmode="numeric" value="${r?.a ?? ''}"></label></div><label><input type="checkbox" id="a-ot"${r?.ot ? ' checked' : ''}> Rozhodlo se v prodloužení nebo nájezdech (pp)</label>
<p class="dim">Po začátku prvního zápasu dne se tu ukážou hráči, které si někdo dal do týmu. Zaškrtni, kdo nastoupil. U trestů zadej jejich počet, ne minuty. Gól nebo asistenci v přesilovce či oslabení zapiš dvakrát, mezi všechny a ještě zvlášť.</p>
<div id="stats">${ps.map(p => `<div class="stat" data-p="${esc(p.id)}"><div><b>${esc(p.name)} (${p.team})</b><label><input type="checkbox" data-k="on"${r?.stats?.[p.id] ? ' checked' : ''}> Hrál</label></div>${p.pos === 'G' ? f(p, 'ga', 'Inkasoval') + f(p, 'sv', 'Zákroky') : f(p, 'g', 'Góly') + f(p, 'a1', '1. asistence') + f(p, 'a2', '2. asistence') + f(p, 'gpp', 'Góly v přes.') + f(p, 'app', 'Asist. v přes.') + f(p, 'gsh', 'Góly v osl.') + f(p, 'ash', 'Asist. v osl.')}${f(p, 'p2', 'Tresty 2 min')}${f(p, 'p4', 'Tresty 2+2')}${f(p, 'p5', 'Tresty 5 min')}${f(p, 'p10', '10 min, do konce')}</div>`).join('')}</div>
<div class="row" style="margin-top:14px"><button id="a-save">Uložit výsledek</button><button id="a-all" class="ghost">${adm.all ? 'Jen vybraní hráči' : 'Zobrazit celé soupisky'}</button>${r ? '<button id="a-clear" class="ghost">Smazat výsledek</button>' : ''}</div>`;
}
function drawMatches() {
  const m = curMatch();
  main.innerHTML = `<h2>Úprava zápasu</h2><p class="dim">Doplnění týmů pro play off a změny v programu. Čas je český.</p>${matchSelect(m)}
<div class="row"><label>Domácí<select id="a-th">${teamOpts(m.home)}</select></label><label>Hosté<select id="a-ta">${teamOpts(m.away)}</select></label><label>Začátek<input id="a-ts" type="datetime-local" value="${m.start.slice(0, 16)}"></label></div><button id="a-teams">Uložit zápas</button>`;
}
function drawPlayers() {
  roster ||= 'CZE';
  const e = byId(adm.player), ps = S.players.filter(p => !!p.u20 === u20 && p.team === roster).sort((a, b) => 'GDF'.indexOf(a.pos) - 'GDF'.indexOf(b.pos) || b.price - a.price);
  main.innerHTML = compBar() + `<h2>${e ? 'Upravit hráče' : 'Přidat hráče'}</h2><div class="row"><label>Jméno<input id="h-name" maxlength="60" value="${esc(e?.name || '')}"></label><label>Tým<select id="h-team">${teamOpts(e?.team || roster)}</select></label><label>Pozice<select id="h-pos">${Object.entries(POS).map(([k, l]) => `<option value="${k}"${k === e?.pos ? ' selected' : ''}>${l}</option>`).join('')}</select></label><label>Cena (miliony)<input id="h-price" type="number" step="0.1" inputmode="decimal" value="${e?.price ?? ''}"></label></div>
<div class="row"><button id="h-save">${e ? 'Uložit změny' : 'Přidat hráče'}</button>${e ? '<button id="h-cancel" class="ghost">Zrušit úpravu</button><button id="h-del" class="ghost">Smazat hráče</button>' : ''}</div>
<h2>Soupisky a ceny</h2>${teamBar()}<div class="plist flat">${ps.map(p => `<div><span>${esc(p.name)}<br><small class="dim">${POS[p.pos]}</small></span><b>${num(p.price)} M</b><button class="ghost" data-edit="${esc(p.id)}">Upravit</button></div>`).join('') || '<p>Zatím bez hráčů.</p>'}</div>
<details><summary>Nahradit celý seznam najednou</summary><p class="dim">Jeden hráč na řádek: TÝM;G, D nebo F;jméno;cena. Junioři mají na konci navíc ;U20.</p><textarea id="a-players" rows="10" aria-label="Celý seznam hráčů" spellcheck="false">${esc(S.players.map(p => [p.team, p.pos, p.name, p.price, ...p.u20 ? ['U20'] : []].join(';')).join('\n'))}</textarea><p><button id="a-psave">Uložit celý seznam</button></p></details>`;
}
const PAY = { tipsU20: 'Tipy junioři', lineupsU20: 'Fantasy junioři', tips: 'Tipy MS', lineups: 'Fantasy MS' };
function drawPeople() {
  main.innerHTML = `<h2>Registrovaní uživatelé (${S.users.length})</h2><p class="dim">Lidé se registrují sami. Heslo nikdo nevidí, jde jen resetovat. Klepnutím na soutěž označíš, že dotyčný zaplatil vklad. O výhry hrají jen ti, kdo ho mají zaplacený.</p>
${S.users.map(u => `<div class="card"><h3>${esc(u.name)}</h3><div class="pay">${COMPS.filter(c => S.senior || c.endsWith('U20')).map(c => { const on = S.table[c].rows.find(x => x.id === u.id).paid; return `<button data-paid="${esc(u.id)},${c},${on ? '' : 1}" class="${on ? '' : 'ghost'}" aria-pressed="${on}">${PAY[c]}<small>${on ? 'zaplaceno' : kc(S.table[c].pot.deposit)}</small></button>`; }).join('')}</div>
<div class="row"><button class="ghost" data-reset="${esc(u.id)}">Reset hesla</button><button class="ghost" data-remove="${esc(u.id)}">${adm.del === u.id ? 'Opravdu smazat?' : 'Smazat'}</button></div></div>`).join('') || '<p>Zatím se nikdo nezaregistroval.</p>'}
<h2>Registrace</h2><p>${S.closed ? 'Registrace je zavřená, nikdo nový se nepřidá.' : 'Zaregistrovat se může každý, kdo zná adresu. Až budete všichni, zavři ji.'}</p><button id="a-closed">${S.closed ? 'Otevřít registraci' : 'Zavřít registraci'}</button>
<h2>MS 2027 mužů</h2><p>${S.senior ? 'MS 2027 teď vidí všichni vedle juniorů.' : 'MS 2027 je pro všechny skryté. Zapni ho, až skončí junioři.'}</p><button id="a-senior">${S.senior ? 'Skrýt MS 2027' : 'Zobrazit MS 2027'}</button>`;
}
function showTemp({ name, pin }) {
  $('dlg').innerHTML = `<div class="dh"><h3>Dočasné heslo</h3><button class="ghost" data-close>Zavřít</button></div><p>Pošli ho uživateli ${esc(name)}. Po přihlášení si nastaví vlastní.</p><p class="money">${esc(pin)}</p>`;
  $('dlg').showModal();
}
function readStats() {
  // Hráči, kteří nejsou vidět, si dřív uložené statistiky nechají.
  const out = { ...S.results[adm.match]?.stats };
  for (const e of document.querySelectorAll('.stat')) {
    const s = {}; let on = false;
    for (const i of e.querySelectorAll('input')) if (i.dataset.k === 'on') on = i.checked; else if (i.value !== '') s[i.dataset.k] = Number(i.value);
    if (on) out[e.dataset.p] = s; else delete out[e.dataset.p];
  }
  return out;
}

document.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'login' && await api(mode, { name: $('l-name').value, pin: $('l-pin').value })) { fresh(); draw(); }
  if (e.target.id === 'pw' && await api('password', { old: $('pw-old')?.value, pin: $('pw-new').value }, 'Heslo změněné.')) { $('dlg').close(); draw(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'p-q' || e.target.id === 'p-t') { filt = { q: $('p-q').value, t: $('p-t').value }; drawPicker(); }
  const st = e.target.closest('.stat');
  if (st && e.target.dataset.k !== 'on' && e.target.value) st.querySelector('[data-k=on]').checked = true;
});
document.addEventListener('change', e => {
  if (e.target.id === 'f-day') { day = e.target.value; draw(); }
  if (e.target.id === 'f-cap') { capDraft[day] = e.target.value; draw(); }
  if (e.target.id === 'f-match') { adm.tips = e.target.value; draw(); }
  if (e.target.id === 'f-who') { who = e.target.value; draw(); }
  if (e.target.id === 'a-match') { adm = { match: e.target.value }; draw(); }
});
const actions = {
  more: () => { openMore(); return false; },
  who: () => { openAccount(); return false; },
  logout: async () => { $('dlg').close(); const ok = await api('logout'); if (ok) { fresh(); mode = 'login'; } return ok; },
  'line-save': () => api(adm.line ? 'admin/lineup' : 'lineup', { day, ids: picks(), cap: capOf() || null, user: adm.line }, adm.line ? 'Sestava změněná.' : capOf() ? 'Tým uložený.' : 'Tým uložený, ještě můžeš vybrat kapitána.').then(ok => { if (ok) { delete lineDraft[day]; delete capDraft[day]; adm.line = null; } return ok; }),
  'line-cancel': () => { lineDraft = {}; capDraft = {}; adm.line = null; return true; },
  't-save': () => api('admin/tip', { user: $('t-save').dataset.user, match: adm.tips, h: $('t-h').value === '' ? null : Number($('t-h').value), a: $('t-a').value === '' ? null : Number($('t-a').value), ot: $('t-ot').checked }, 'Tip změněný.').then(ok => { if (ok) $('dlg').close(); return ok; }),
  'line-clear': () => { lineDraft[day] = Array(6).fill(null); capDraft[day] = ''; return true; },
  'i-send': () => api('admin/message', { text: $('i-msg').value }, 'Zpráva odeslaná všem.'),
  'i-save': () => api('admin/info', { text: $('i-text').value }, 'Informace uložené.'),
  'a-senior': () => api('admin/senior', { on: !S.senior }),
  'a-closed': () => api('admin/registration', { closed: !S.closed }),
  'h-save': () => api('admin/player', { u20, id: adm.player, name: $('h-name').value, team: $('h-team').value, pos: $('h-pos').value, price: Number($('h-price').value) }, 'Hráč uložený.').then(ok => { if (ok) adm.player = null; return ok; }),
  'h-cancel': () => { adm.player = null; return true; },
  'h-del': () => api('admin/player-remove', { id: adm.player }, 'Hráč smazaný.').then(ok => { if (ok) adm.player = null; return ok; }),
  'a-save': () => api('admin/result', { match: adm.match, h: $('a-h').value === '' ? null : Number($('a-h').value), a: $('a-a').value === '' ? null : Number($('a-a').value), ot: $('a-ot').checked, stats: readStats() }, 'Výsledek uložený, body přepočítané.'),
  'a-rsave': () => api('admin/report', { text: $('a-report').value }, 'Report uložený, body přepočítané.'),
  'a-all': () => { adm.all = !adm.all; return true; },
  'a-clear': () => api('admin/result', { match: adm.match, clear: true }, 'Výsledek smazaný.'),
  'a-teams': () => api('admin/teams', { match: adm.match, home: $('a-th').value, away: $('a-ta').value, start: $('a-ts').value + S.matches.find(m => m.id === adm.match).start.slice(16) }, 'Zápas uložený.'),
  'a-psave': () => api('admin/players', { text: $('a-players').value }, 'Soupisky uložené.'),
};
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tab) { if ($('dlg').open) $('dlg').close(); if (d.tab === 'fan') day = null; if (adm.line) { adm.line = null; lineDraft = {}; capDraft = {}; } tab = d.tab; draw(); scrollTo(0, 0); }
  else if (d.comp) { pickComp(d.comp === '1'); draw(); }
  else if (d.mode) { mode = d.mode; draw(); }
  else if (d.sub) { sub[tab] = d.sub; draw(); scrollTo(0, 0); }
  else if (d.roster) { roster = d.roster; const x = b.parentElement.scrollLeft; draw(); $('teambar').scrollLeft = x; }
  else if (d.add) { const x = $('teambar').scrollLeft; addPlayer(d.add); $('teambar').scrollLeft = x; }
  else if (d.edit) { adm.player = d.edit; draw(); scrollTo(0, 0); }
  else if (d.paid) { const [user, comp, on] = d.paid.split(','); b.disabled = true; if (await api('admin/paid', { user, comp, on: !!on })) draw(); else b.disabled = false; }
  else if (d.delmsg) { b.disabled = true; if (await api('admin/message-remove', { id: d.delmsg })) draw(); }
  else if (d.tipof) openTip(d.tipof);
  else if (d.lineof) { const [u, x] = d.lineof.split(','); adm.line = u; day = x; lineDraft = {}; capDraft = {}; draw(); scrollTo(0, 0); }
  else if (d.goline) { tab = 'fan'; day = d.goline; sub.fan = 'tym'; draw(); scrollTo(0, 0); }
  else if (d.reset) { b.disabled = true; if (await api('admin/reset', { user: d.reset })) { draw(); showTemp(S.temp); } }
  else if (d.remove) { if (adm.del !== d.remove) { adm.del = d.remove; draw(); } else { adm.del = null; if (await api('admin/remove', { user: d.remove }, 'Uživatel smazaný.')) draw(); } }
  else if (d.day) { day = d.day; roster = null; draw(); }
  else if (d.slot) openPicker(+d.slot);
  else if ('close' in d) $('dlg').close();
  else if ('pick' in d) { picks()[slot] = d.pick || null; $('dlg').close(); draw(); }
  else if (d.step) { const [m, k, n] = d.step.split(','), t = tipDraft[m] ||= draftOf(m); t[k] = Math.max(0, Math.min(30, t[k] + +n)); if (Math.abs(t.h - t.a) !== 1) delete t.ot; draw(); document.querySelector(`[data-step="${d.step}"]`)?.focus({ preventScroll: true }); }
  else if (d.ot) { const t = tipDraft[d.ot] ||= draftOf(d.ot); if (t.ot) delete t.ot; else t.ot = true; draw(); }
  else if (d.save) {
    const t = draftOf(d.save), had = S.tips[d.save]?.[S.me.id];
    if (t.h === t.a) toast('Zápas musí mít vítěze, remízu tipnout nejde.', true);
    else { b.disabled = true; if (await api('tip', { match: d.save, ...t }, had ? 'Tip změněný.' : 'Tip odeslaný.')) delete tipDraft[d.save]; draw(); }
  }
  else if (actions[b.id]) { b.disabled = true; if (await actions[b.id]()) draw(); else if (b.isConnected) b.disabled = false; }
});
// Po návratu do aplikace a každou minutu načti čerstvý stav; rozepsaná správa a otevřený výběr se nepřekreslí.
async function refresh() { if (!document.hidden && S && (!S.me.admin || ['tipy', 'tabulky', 'sestavy'].includes(tab)) && !adm.line && !S.me.must && !$('dlg').open && document.activeElement?.tagName !== 'SELECT' && await send('state').then(r => r.status === 200 && (S = r.body, offset = S.now - Date.now(), true), () => false)) draw(); }
document.addEventListener('visibilitychange', refresh);
setInterval(() => { if (['prehled', 'tipy', 'tabulky', 'sestavy'].includes(tab)) refresh(); }, 60e3);

await api('state');
draw();
