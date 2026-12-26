import { RULES, COMPS, TEAMS, plays, dayOf, lineupDays, dayInfo, dayPoints, isHit, tipPoints } from './core.js';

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

let S, u20, tab, day, offset = 0, mode = 'login', who = '', sub = {}, roster, armed, adm = {};
const tipDraft = {}, lineDraft = {};
const now = () => Date.now() + offset;
const byId = id => S.players.find(p => p.id === id);

async function send(path, body) {
  const r = await fetch('/api/app', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path, body }) });
  return { status: r.status, body: await r.json() };
}
async function api(path, body = {}, ok) {
  let r;
  try { r = await send(path, body); } catch { toast('Nejde spojení se serverem.', true); return false; }
  if (r.status === 401) { S = null; tab = null; draw(); return false; }
  if (r.status !== 200) { toast(r.body.error, true); return false; }
  if (r.body.me) { S = r.body; offset = S.now - Date.now(); } else S = null;
  if (ok) toast(ok);
  return true;
}
let tt;
function toast(t, bad) { const e = $('toast'); e.textContent = t; e.className = 'on' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3500); }

const sum = xs => xs.reduce((a, b) => a + b, 0);
function draw() {
  $('nav').hidden = $('who').hidden = !S || S.me.must;
  if (!S) return drawLogin();
  if (S.me.must) return drawForced();
  u20 ??= now() < Math.max(...S.matches.filter(m => m.u20).map(m => Date.parse(m.start))) + 7 * 864e5;
  $('who').textContent = S.me.name;
  const tabs = S.me.admin ? [['vysledky', 'Výsledky'], ['zapasy', 'Zápasy'], ['hraci', 'Hráči'], ['lide', 'Lidé'], ['tabulky', 'Tabulky']]
    : [['tip', 'Tipovačka'], ['fan', 'Fantasy tým'], ['tipy', 'Tipy soupeřů'], ['tabulky', 'Tabulky'], ['sestavy', 'Sestavy soupeřů']];
  if (!tabs.some(([k]) => k === tab)) tab = tabs[0][0];
  $('nav').innerHTML = tabs.map(([k, t]) => `<button data-tab="${k}"${k === tab ? ' aria-current="page"' : ''}>${t}</button>`).join('');
  ({ tip: drawTip, fan: drawFantasy, tipy: drawTips, tabulky: drawTables, sestavy: drawLineups, vysledky: drawResults, zapasy: drawMatches, hraci: drawPlayers, lide: drawPeople })[tab]();
}
const seg = opts => { sub[tab] ||= opts[0][0]; return `<div class="seg">${opts.map(([k, l]) => `<button data-sub="${k}" class="${k === sub[tab] ? '' : 'ghost'}">${l}</button>`).join('')}</div>`; };
// Přepínač turnaje. Junioři jsou první, dokud neuplyne týden od jejich finále.
const pickComp = v => { u20 = v; day = roster = null; adm.player = null; };
const compBar = () => `<div class="seg">${[[1, 'MS juniorů'], [0, 'MS 2027']].map(([k, l]) => `<button data-comp="${k}" class="${!!k === u20 ? '' : 'ghost'}">${l}</button>`).join('')}</div>`;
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
function drawTips() {
  const ms = czech(), next = ms.find(m => !started(m));
  main.innerHTML = compBar() + `<h2>Tipy soupeřů</h2><p class="dim">Tipy ostatních se ukážou vždy se začátkem zápasu.${next ? ` Příště ${when(next.start)}, ${team(next.home)} – ${team(next.away)}. Tip už poslalo ${S.tipped[next.id] || 0} z ${S.users.length}.` : ''}</p>` + (ms.filter(started).reverse().map(m => {
    const r = S.results[m.id], rows = S.users.map(u => [u, S.tips[m.id]?.[u.id]]).sort((a, b) => !a[1] - !b[1] || tipPoints(b[1], r) - tipPoints(a[1], r));
    return `<h3 class="gap">${team(m.home)} – ${team(m.away)} ${r ? `${r.h}:${r.a}` : ''}</h3><small class="dim">${when(m.start)}${r ? '' : ', čeká na výsledek'}</small>
<table><thead><tr><th class="n">Hráč</th><th>Tip</th><th>Body</th></tr></thead><tbody>${rows.map(([u, t]) => `<tr${u.id === S.me.id ? ' class="me"' : ''}><td class="n">${esc(u.name)}</td><td>${t ? `${t.h}:${t.a}` : 'bez tipu'}</td><td class="tot${isHit(t, r) ? ' hit' : ''}">${r ? tipPoints(t, r) : '–'}</td></tr>`).join('')}</tbody></table>`;
  }).join('') || '<p>Zatím žádný zápas Česka nezačal.</p>');
}
function drawTables() {
  const k = u20 ? 'U20' : '';
  main.innerHTML = compBar() + table('tips' + k) + table('lineups' + k) + rulesHtml();
}
function drawLineups() {
  const ds = lineupDays(S.matches, u20).filter(d => now() >= dayInfo(S.matches, d).lock), d = ds.includes(day) ? day : ds.at(-1);
  const head = compBar() + '<h2>Sestavy soupeřů</h2>';
  if (!d) { main.innerHTML = head + `<p>Sestavy se ukážou, až začne první zápas dne, tedy ${when(dayInfo(S.matches, defaultDay()).lock)}.</p>`; return; }
  const pts = dayPoints(S.matches, S.results, S.players, d), total = ids => sum(ids.map(id => pts[id] || 0));
  const us = S.users.filter(u => S.lineups[d]?.[u.id]), shown = us.filter(u => !who || u.id === who).map(u => [u, S.lineups[d][u.id]]).sort((a, b) => total(b[1]) - total(a[1]));
  main.innerHTML = head + `<p class="dim">Sestavy ostatních uvidíš vždy po začátku prvního zápasu dne.</p><div class="row"><label>Hrací den<select id="f-day">${[...ds].reverse().map(x => `<option value="${x}"${x === d ? ' selected' : ''}>${dayName(x)}</option>`).join('')}</select></label><label>Hráč<select id="f-who"><option value="">Všichni</option>${S.users.map(u => `<option value="${esc(u.id)}"${u.id === who ? ' selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label></div>
${shown.map(([u, ids]) => `<div class="card"><h3>${esc(u.name)}<span>${num(total(ids))} b.</span></h3>${ids.map(byId).filter(Boolean).sort((a, b) => 'GDF'.indexOf(a.pos) - 'GDF'.indexOf(b.pos)).map(p => `<div><span>${esc(p.name)} <small class="dim">${p.team}, ${POS[p.pos].toLowerCase()}</small></span><b>${num(pts[p.id] || 0)}</b></div>`).join('')}</div>`).join('') || `<p>${who ? 'Na tenhle den tým nesložil.' : 'Na tenhle den nikdo tým nesložil.'}</p>`}`;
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
  return `<h2>Zápasy Česka</h2><p class="dim">Tipuj konečný výsledek včetně prodloužení a nájezdů. Přesný výsledek je za 6 bodů, přesný počet gólů Česka nebo soupeře za 3. Tipovat jde kdykoli do začátku zápasu, odeslaný tip už nejde změnit.</p>` + ms.map(m => {
    const r = S.results[m.id], mine = S.tips[m.id]?.[S.me.id], open = !started(m) && !mine, d = tipDraft[m.id] || { h: 0, a: 0 };
    const cell = (k, t) => `<div class="num"><button data-step="${m.id},${k},1" aria-label="Přidat gól, ${team(t)}">+</button><b>${d[k]}</b><button data-step="${m.id},${k},-1" aria-label="Ubrat gól, ${team(t)}">−</button></div>`;
    const count = `<small class="dim">Tipovalo ${S.tipped[m.id] || 0} z ${S.users.length}</small>`, my = mine ? `Tvůj tip ${mine.h}:${mine.a}` : 'Bez tipu';
    const foot = open ? `${count}<button data-save="${m.id}"${armed === m.id ? ' class="arm"' : ''}>${armed === m.id ? `Potvrdit ${d.h}:${d.a} natrvalo` : 'Odeslat tip'}</button>`
      : !started(m) ? `<span>${my}, odesláno</span>${count}`
      : `<span>${my}</span>${r ? `<span class="pts">${isHit(mine, r) ? 'Přesný tip, ' : ''}${tipPoints(mine, r)} b.</span>` : '<span class="dim">Čeká na výsledek</span>'}`;
    return `<section class="match"><div class="top dim"><span>${fmt(m.start, { weekday: 'short', day: 'numeric', month: 'numeric' })} v ${time(m.start)}</span><span>${m.phase}</span></div>
<div class="team">${team(m.home)}</div>${open ? `<div class="step">${cell('h', m.home)}<b class="score">:</b>${cell('a', m.away)}</div>` : `<div class="score">${r ? `${r.h}:${r.a}` : '–:–'}</div>`}<div class="team r">${team(m.away)}</div><div class="foot">${foot}</div></section>`;
  }).join('');
}

const shirt = (t, code) => { const [a, b] = SHIRT[t] || ['#c9d6ee', '#fff']; return `<svg viewBox="0 0 80 70" aria-hidden="true"><path d="M26 4 4 16l6 24 11-4v30h38V36l11 4 6-24L54 4q-14 9-28 0Z" fill="${a}" stroke="#0b1a3a" stroke-width="2.5" stroke-linejoin="round"/><path d="M21 51h38v8H21ZM7.500 30l11.500-4 1 5-11 4ZM72.500 30 61 26l-1 5 11 4Z" fill="${b}"/><text x="40" y="38" text-anchor="middle" font-family="Barlow Condensed,sans-serif" font-weight="700" font-size="20" fill="#fff" stroke="#0b1a3a" stroke-width="3" paint-order="stroke">${code}</text></svg>`; };
const RINK = `<svg viewBox="0 0 200 220" preserveAspectRatio="none" aria-hidden="true" fill="none"><path d="M0 5h200" stroke="#d3122a" stroke-width="5"/><path d="M0 78h200" stroke="#1539a8" stroke-width="5"/><g stroke="#d3122a" stroke-width="1.200"><circle cx="45" cy="140" r="27"/><circle cx="155" cy="140" r="27"/><path d="M0 200h200"/></g><path d="M76 200a24 26 0 0 1 48 0Z" fill="#b9dcf8" stroke="#d3122a"/><g fill="#d3122a"><circle cx="45" cy="140" r="3"/><circle cx="155" cy="140" r="3"/></g></svg>`;

const defaultDay = () => { const ds = lineupDays(S.matches, u20); return ds.find(d => now() < dayInfo(S.matches, d).lock) || ds.at(-1); };
function picks() {
  if (lineDraft[day]) return lineDraft[day];
  const out = Array(6).fill(null);
  for (const id of S.lineups[day]?.[S.me.id] || []) { const p = byId(id), i = SLOTS.findIndex((s, i) => s[0] === p?.pos && !out[i]); if (i >= 0) out[i] = id; }
  return lineDraft[day] = out;
}
function drawLine(head) {
  const info = dayInfo(S.matches, day), open = now() < info.lock, x = picks(), pts = dayPoints(S.matches, S.results, S.players, day);
  const cost = x.reduce((s, id) => s + (byId(id)?.price || 0), 0), left = RULES.budget - cost, total = ids => sum(ids.map(id => pts[id] || 0));
  const saved = JSON.stringify(x.filter(Boolean).sort()) === JSON.stringify([...S.lineups[day]?.[S.me.id] || []].sort());
  main.innerHTML = head + `${dayBar()}
<div class="line"><div class="rink">${RINK}${SLOTS.map(([pos, l, t], i) => { const p = byId(x[i]); return `<button class="slot" style="left:${l}%;top:${t}%" data-slot="${i}"${open ? '' : ' disabled'}>${shirt(p?.team, p?.team || '+')}<span>${p ? `${esc(p.name)}<em>${open ? num(p.price) + ' M' : num(pts[p.id] || 0) + ' b.'}</em>` : POS[pos]}</span></button>`; }).join('')}</div>
<div>${open ? `<h2>Sestava na ${dayName(day)}</h2><p class="dim">Měnit ji můžeš do ${fmt(info.lock, { day: 'numeric', month: 'numeric' })} ${time(info.lock)}, kdy začíná první zápas dne. Tým můžeš složit i na další dny dopředu.</p><div class="money">${num(left)} M</div><small class="dim">zbývá z rozpočtu ${RULES.budget} milionů</small><div class="bar${left < 0 ? ' over' : ''}"><i style="width:${Math.min(100, cost / RULES.budget * 100)}%"></i></div>
<div class="row"><button id="line-save"${saved || x.includes(null) || left < 0 ? ' disabled' : ''}>${saved && !x.includes(null) ? 'Uloženo' : 'Uložit sestavu'}</button><button id="line-clear" class="ghost">Vyprázdnit</button></div>`
      : `<h2>${num(total(S.lineups[day]?.[S.me.id] || []))} bodů</h2><p class="dim">Kolo je uzavřené.</p><button data-tab="sestavy">Sestavy soupeřů</button>`}
<h3 style="margin-top:22px">Hraje se</h3><p>${info.matches.map(m => `${time(m.start)} ${m.home ? `${team(m.home)} – ${team(m.away)}` : m.phase}${S.results[m.id] ? ` <b>${S.results[m.id].h}:${S.results[m.id].a}</b>` : ''}`).join('<br>')}</p></div></div>`;
}
const dayBar = () => `<div class="days" id="daybar">${lineupDays(S.matches, u20).map(d => `<button data-day="${d}"${d === day ? ' aria-current="date"' : ''}>${dayName(d)}<small>${now() >= dayInfo(S.matches, d).lock ? 'uzavřeno' : S.lineups[d]?.[S.me.id] ? 'sestava hotová' : 'bez sestavy'}</small></button>`).join('')}</div>`;
// Vybraný den zůstane po překreslení v záběru.
function keepDays() { const de = $('daybar'), c = de?.querySelector('[aria-current]'); if (c) de.scrollLeft = c.offsetLeft - de.offsetLeft - 80; }

let slot, filt = { q: '', t: '' };
function openPicker(i) {
  slot = i; filt = { q: '', t: '' };
  const pos = SLOTS[i][0], info = dayInfo(S.matches, day);
  $('dlg').innerHTML = `<div class="dh"><h3>${POS[pos]}</h3><button class="ghost" data-close>Zavřít</button></div><div class="filt"><input id="p-q" placeholder="Hledat jméno" aria-label="Hledat jméno" autocomplete="off"><select id="p-t" aria-label="Tým"><option value="">Všechny týmy</option>${[...info.teams].map(t => `<option value="${t}">${team(t)}</option>`).join('')}</select></div><div class="plist" id="plist"></div>`;
  drawPicker(); $('dlg').showModal();
}
function drawPicker() {
  const x = picks(), pos = SLOTS[slot][0], info = dayInfo(S.matches, day), left = RULES.budget - x.reduce((s, id, i) => s + (i === slot ? 0 : byId(id)?.price || 0), 0);
  const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ps = S.players.filter(p => p.pos === pos && !!p.u20 === u20 && info.teams.has(p.team) && (!filt.t || p.team === filt.t) && fold(p.name).includes(fold(filt.q)) && !x.some((id, i) => id === p.id && i !== slot)).sort((a, b) => b.price - a.price || a.name.localeCompare(b.name, 'cs'));
  $('plist').innerHTML = (x[slot] ? '<button data-pick="">Odebrat hráče</button>' : '') + (ps.map(p => `<button data-pick="${esc(p.id)}"${p.price > left ? ' disabled' : ''}><span>${esc(p.name)}<br><small class="dim">${team(p.team)}</small></span><b>${num(p.price)} M</b></button>`).join('') || '<p>Nikdo neodpovídá. Soupisky některých týmů ještě nejsou známé.</p>');
}

const kc = n => `${Number(n).toLocaleString('cs-CZ')} Kč`;
function table(comp) {
  const tips = comp.startsWith('tips'), { rows: t, pot } = S.table[comp], top = [t[1], t[0], t[2]];
  return `<h2>${tips ? 'Tipovačka' : 'Fantasy'} ${comp.endsWith('U20') ? 'MS juniorů' : 'MS 2027'}</h2>${t.length > 2 && t[0].points > 0 ? `<div class="podium">${top.map(u => `<div><b>${num(u.points)}</b>${esc(u.name)}</div>`).join('')}</div>` : ''}
<table><thead><tr><th class="n">Hráč</th><th>${tips ? 'Tipů' : 'Kol'}</th>${tips ? '<th>Přesně</th>' : ''}<th>Body</th><th>Výhra</th></tr></thead><tbody>${t.map(u => `<tr${u.id === S.me.id ? ' class="me"' : ''}><td class="n">${t.findIndex(x => x.points === u.points) + 1}. ${esc(u.name)}</td><td>${u.played}</td>${tips ? `<td>${u.hits}</td>` : ''}<td class="tot">${num(u.points)}</td><td>${u.paid ? kc(u.bonus + u.prize) : '<small class="dim">bez vkladu</small>'}</td></tr>`).join('')}</tbody></table>
<p class="dim">Vklad ${kc(pot.deposit)}, zaplaceno ${pot.payers}, v banku ${kc(pot.total)}.${tips ? ` Za přesné tipy ${kc(pot.bonus)}.` : ''} Na výhry zbývá ${kc(pot.rest)}: ${RULES.shares.map((x, i) => `${i + 1}. místo ${kc(Math.floor(pot.rest * x + 1e-6))}`).join(', ')}.${pot.short ? ` <b class="hit">Odměny za přesné tipy jsou o ${kc(pot.short)} vyšší než bank.</b>` : ''} Výhry jsou průběžné.</p>`;
}
function rulesHtml() {
  const R = RULES;
  return `<h2>Pravidla</h2><div class="rules"><p><b>Tipy</b><br>Přesný výsledek ${2 * R.tip} bodů, přesný počet gólů Česka ${R.tip}, přesný počet gólů soupeře ${R.tip}. Počítá se konečný výsledek po prodloužení i nájezdech.</p><p><b>Výhry</b><br>Kdo trefí přesný výsledek, má ${kc(R.exactBonus)} z banku tipů. Zbytek se dělí ${R.shares.map(x => x * 100 + ' %').join(', ')}. Při shodě bodů se místa dělí rovným dílem.</p><p><b>Fantasy, gól</b><br>Obránce ${R.goal.D}, útočník ${R.goal.F}.</p><p><b>Fantasy, asistence</b><br>Obránce ${R.assist.D}, útočník ${R.assist.F}.</p><p><b>Gólman podle inkasovaných gólů</b><br>${R.goalie.map((p, i) => `${i} ${['gólů', 'gól', 'góly', 'góly'][i]}: ${p}`).join(', ')}. Každý další gól o bod míň.</p><p><b>Tresty</b><br>Dvě minuty ${R.pen2}, pět minut ${R.pen5}.</p><p><b>Nenastoupil</b><br>0 bodů.</p></div>`;
}
const teamOpts = sel => '<option value="">Vyber</option>' + Object.keys(TEAMS).map(t => `<option value="${t}"${t === sel ? ' selected' : ''}>${TEAMS[t]}</option>`).join('');
const teamsIn = () => [...new Set([...S.matches.filter(m => !!m.u20 === u20).flatMap(m => [m.home, m.away]).filter(Boolean), ...S.players.filter(p => !!p.u20 === u20).map(p => p.team)])].sort((a, b) => (b === 'CZE') - (a === 'CZE') || team(a).localeCompare(team(b), 'cs'));
const teamBar = () => (roster ||= teamsIn()[0], `<div class="days" id="teambar">${teamsIn().map(t => `<button data-roster="${t}"${t === roster ? ' aria-current="true"' : ''}>${team(t)}</button>`).join('')}</div>`);

function rosterHtml() {
  const info = dayInfo(S.matches, day);
  if (!roster) roster = teamsIn().find(t => info.teams.has(t)) || 'CZE';
  const open = now() < info.lock, x = picks(), inPlay = info.teams.has(roster), left = RULES.budget - sum(x.map(id => byId(id)?.price || 0)), n = x.filter(Boolean).length;
  const ps = S.players.filter(p => !!p.u20 === u20 && p.team === roster).sort((a, b) => b.price - a.price);
  return `<h2>Soupisky týmů</h2><p class="dim">${open ? `Stavíš tým na ${dayName(day)} ${team(roster)} ten den ${inPlay ? 'hraje' : 'nehraje, vyber jiný tým'}.` : 'Vybraný den už je uzavřený.'}</p>${dayBar()}${teamBar()}
<div class="sum"><span><b>${n} z 6</b> hráčů, zbývá <b>${num(left)} M</b></span>${open && n === 6 ? '<button id="line-save">Uložit tým</button>' : '<button data-sub="tym">Můj tým</button>'}</div>
${ps.length ? ['G', 'D', 'F'].map(pos => `<h3>${{ G: 'Gólmani', D: 'Obránci', F: 'Útočníci' }[pos]}</h3><div class="plist flat">${ps.filter(p => p.pos === pos).map(p => { const inn = x.includes(p.id); return `<div><span>${esc(p.name)}</span><b>${num(p.price)} M</b>${open && inPlay ? `<button data-add="${esc(p.id)}" class="${inn ? '' : 'ghost'}">${inn ? 'V týmu' : 'Přidat'}</button>` : ''}</div>`; }).join('')}</div>`).join('') : '<p>Soupiska tohoto týmu ještě není známá.</p>'}`;
}
function addPlayer(id) {
  const x = picks(), p = byId(id), at = x.indexOf(id);
  if (at >= 0) { x[at] = null; return draw(); }
  const free = SLOTS.findIndex((s, i) => s[0] === p.pos && !x[i]);
  if (free < 0) return toast(`${POS[p.pos]}: místo je obsazené. Nejdřív někoho odeber.`, true);
  if (sum(x.map(i => byId(i)?.price || 0)) + p.price > RULES.budget) return toast('Na tohohle hráče už nezbývá rozpočet.', true);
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
<div class="row"><label>${team(m.home)}<input id="a-h" type="number" inputmode="numeric" value="${r?.h ?? ''}"></label><label>${team(m.away)}<input id="a-a" type="number" inputmode="numeric" value="${r?.a ?? ''}"></label></div>
<p class="dim">Po začátku prvního zápasu dne se tu ukážou hráči, které si někdo dal do týmu. Zaškrtni, kdo nastoupil. U trestů zadej jejich počet, ne minuty.</p>
<div id="stats">${ps.map(p => `<div class="stat" data-p="${esc(p.id)}"><div><b>${esc(p.name)} (${p.team})</b><label><input type="checkbox" data-k="on"${r?.stats?.[p.id] ? ' checked' : ''}> Hrál</label></div>${p.pos === 'G' ? f(p, 'ga', 'Inkasoval') : f(p, 'g', 'Góly') + f(p, 'a', 'Asistence')}${f(p, 'p2', 'Tresty 2 min')}${f(p, 'p5', 'Tresty 5 min')}</div>`).join('')}</div>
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
  main.innerHTML = compBar() + `<h2>${e ? 'Upravit hráče' : 'Přidat hráče'}</h2><div class="row"><label>Jméno<input id="h-name" maxlength="60" value="${esc(e?.name || '')}"></label><label>Tým<select id="h-team">${teamOpts(e?.team || roster)}</select></label><label>Pozice<select id="h-pos">${Object.entries(POS).map(([k, l]) => `<option value="${k}"${k === e?.pos ? ' selected' : ''}>${l}</option>`).join('')}</select></label><label>Cena (miliony)<input id="h-price" type="number" step="0.5" inputmode="decimal" value="${e?.price ?? ''}"></label></div>
<div class="row"><button id="h-save">${e ? 'Uložit změny' : 'Přidat hráče'}</button>${e ? '<button id="h-cancel" class="ghost">Zrušit úpravu</button><button id="h-del" class="ghost">Smazat hráče</button>' : ''}</div>
<h2>Soupisky a ceny</h2>${teamBar()}<div class="plist flat">${ps.map(p => `<div><span>${esc(p.name)}<br><small class="dim">${POS[p.pos]}</small></span><b>${num(p.price)} M</b><button class="ghost" data-edit="${esc(p.id)}">Upravit</button></div>`).join('') || '<p>Zatím bez hráčů.</p>'}</div>
<details><summary>Nahradit celý seznam najednou</summary><p class="dim">Jeden hráč na řádek: TÝM;G, D nebo F;jméno;cena. Junioři mají na konci navíc ;U20.</p><textarea id="a-players" rows="10" aria-label="Celý seznam hráčů" spellcheck="false">${esc(S.players.map(p => [p.team, p.pos, p.name, p.price, ...p.u20 ? ['U20'] : []].join(';')).join('\n'))}</textarea><p><button id="a-psave">Uložit celý seznam</button></p></details>`;
}
const PAY = { tipsU20: 'Tipy junioři', lineupsU20: 'Fantasy junioři', tips: 'Tipy MS', lineups: 'Fantasy MS' };
function drawPeople() {
  main.innerHTML = `<h2>Registrovaní uživatelé (${S.users.length})</h2><p class="dim">Lidé se registrují sami. Heslo nikdo nevidí, jde jen resetovat. Klepnutím na soutěž označíš, že dotyčný zaplatil vklad. O výhry hrají jen ti, kdo ho mají zaplacený.</p>
${S.users.map(u => `<div class="card"><h3>${esc(u.name)}</h3><div class="pay">${COMPS.map(c => { const on = S.table[c].rows.find(x => x.id === u.id).paid; return `<button data-paid="${esc(u.id)},${c},${on ? '' : 1}" class="${on ? '' : 'ghost'}" aria-pressed="${on}">${PAY[c]}<small>${on ? 'zaplaceno' : kc(S.table[c].pot.deposit)}</small></button>`; }).join('')}</div>
<div class="row"><button class="ghost" data-reset="${esc(u.id)}">Reset hesla</button><button class="ghost" data-remove="${esc(u.id)}">${adm.del === u.id ? 'Opravdu smazat?' : 'Smazat'}</button></div></div>`).join('') || '<p>Zatím se nikdo nezaregistroval.</p>'}
<h2>Registrace</h2><p>${S.closed ? 'Registrace je zavřená, nikdo nový se nepřidá.' : 'Zaregistrovat se může každý, kdo zná adresu. Až budete všichni, zavři ji.'}</p><button id="a-closed">${S.closed ? 'Otevřít registraci' : 'Zavřít registraci'}</button>`;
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
  if (e.target.id === 'login' && await api(mode, { name: $('l-name').value, pin: $('l-pin').value })) { day = null; sub = {}; draw(); }
  if (e.target.id === 'pw' && await api('password', { old: $('pw-old')?.value, pin: $('pw-new').value }, 'Heslo změněné.')) { $('dlg').close(); draw(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'p-q' || e.target.id === 'p-t') { filt = { q: $('p-q').value, t: $('p-t').value }; drawPicker(); }
  const st = e.target.closest('.stat');
  if (st && e.target.dataset.k !== 'on' && e.target.value) st.querySelector('[data-k=on]').checked = true;
});
document.addEventListener('change', e => {
  if (e.target.id === 'f-day') { day = e.target.value; draw(); }
  if (e.target.id === 'f-who') { who = e.target.value; draw(); }
  if (e.target.id === 'a-match') { adm = { match: e.target.value }; draw(); }
});
const actions = {
  who: () => { openAccount(); return false; },
  logout: async () => { $('dlg').close(); return api('logout'); },
  'line-save': () => api('lineup', { day, ids: picks() }, 'Tým uložený.').then(ok => { if (ok) delete lineDraft[day]; return ok; }),
  'line-clear': () => { lineDraft[day] = Array(6).fill(null); return true; },
  'a-closed': () => api('admin/registration', { closed: !S.closed }),
  'h-save': () => api('admin/player', { u20, id: adm.player, name: $('h-name').value, team: $('h-team').value, pos: $('h-pos').value, price: Number($('h-price').value) }, 'Hráč uložený.').then(ok => { if (ok) adm.player = null; return ok; }),
  'h-cancel': () => { adm.player = null; return true; },
  'h-del': () => api('admin/player-remove', { id: adm.player }, 'Hráč smazaný.').then(ok => { if (ok) adm.player = null; return ok; }),
  'a-save': () => api('admin/result', { match: adm.match, h: $('a-h').value === '' ? null : Number($('a-h').value), a: $('a-a').value === '' ? null : Number($('a-a').value), stats: readStats() }, 'Výsledek uložený, body přepočítané.'),
  'a-rsave': () => api('admin/report', { text: $('a-report').value }, 'Report uložený, body přepočítané.'),
  'a-all': () => { adm.all = !adm.all; return true; },
  'a-clear': () => api('admin/result', { match: adm.match, clear: true }, 'Výsledek smazaný.'),
  'a-teams': () => api('admin/teams', { match: adm.match, home: $('a-th').value, away: $('a-ta').value, start: $('a-ts').value + S.matches.find(m => m.id === adm.match).start.slice(16) }, 'Zápas uložený.'),
  'a-psave': () => api('admin/players', { text: $('a-players').value }, 'Soupisky uložené.'),
};
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tab) { if (d.tab === 'fan') day = null; tab = d.tab; draw(); scrollTo(0, 0); }
  else if (d.comp) { pickComp(d.comp === '1'); draw(); }
  else if (d.mode) { mode = d.mode; draw(); }
  else if (d.sub) { sub[tab] = d.sub; draw(); scrollTo(0, 0); }
  else if (d.roster) { roster = d.roster; const x = b.parentElement.scrollLeft; draw(); $('teambar').scrollLeft = x; }
  else if (d.add) { const x = $('teambar').scrollLeft; addPlayer(d.add); $('teambar').scrollLeft = x; }
  else if (d.edit) { adm.player = d.edit; draw(); scrollTo(0, 0); }
  else if (d.paid) { const [user, comp, on] = d.paid.split(','); b.disabled = true; if (await api('admin/paid', { user, comp, on: !!on })) draw(); else b.disabled = false; }
  else if (d.reset) { b.disabled = true; if (await api('admin/reset', { user: d.reset })) { draw(); showTemp(S.temp); } }
  else if (d.remove) { if (adm.del !== d.remove) { adm.del = d.remove; draw(); } else { adm.del = null; if (await api('admin/remove', { user: d.remove }, 'Uživatel smazaný.')) draw(); } }
  else if (d.day) { day = d.day; roster = null; draw(); }
  else if (d.slot) openPicker(+d.slot);
  else if ('close' in d) $('dlg').close();
  else if ('pick' in d) { picks()[slot] = d.pick || null; $('dlg').close(); draw(); }
  else if (d.step) { const [m, k, n] = d.step.split(','), t = tipDraft[m] ||= { h: 0, a: 0 }; armed = null; t[k] = Math.max(0, Math.min(30, t[k] + +n)); draw(); document.querySelector(`[data-step="${d.step}"]`)?.focus({ preventScroll: true }); }
  else if (d.save && armed !== d.save) {
    const t = tipDraft[d.save];
    if (!t || t.h === t.a) toast('Zápas musí mít vítěze, remízu tipnout nejde.', true); else { armed = d.save; draw(); }
  } else if (d.save) { b.disabled = true; armed = null; if (await api('tip', { match: d.save, ...tipDraft[d.save] }, 'Tip odeslaný.')) delete tipDraft[d.save]; draw(); }
  else if (actions[b.id]) { b.disabled = true; if (await actions[b.id]()) draw(); else if (b.isConnected) b.disabled = false; }
});
// Po návratu do aplikace načti čerstvý stav; rozepsaná správa a otevřený výběr se nepřekreslí.
document.addEventListener('visibilitychange', async () => { if (!document.hidden && S && !S.me.admin && !S.me.must && !$('dlg').open && await api('state')) draw(); });

await api('state');
draw();
