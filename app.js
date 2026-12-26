import { RULES, TEAMS, dayOf, opens, lineupDays, dayInfo, dayPoints, isHit } from './core.js';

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

let S, tab = 'tipy', day, offset = 0, mode = 'join', comp, armed, adm = {};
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
  if (r.status === 401) { S = null; draw(); return false; }
  if (r.status !== 200) { toast(r.body.error, true); return false; }
  if (r.body.me) { S = r.body; offset = S.now - Date.now(); } else S = null;
  if (ok) toast(ok);
  return true;
}
let tt;
function toast(t, bad) { const e = $('toast'); e.textContent = t; e.className = 'on' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3500); }

function draw() {
  $('nav').hidden = $('who').hidden = !S;
  if (!S) return drawLogin();
  $('who').textContent = 'Odhlásit';
  $('nav').innerHTML = [['tipy', 'Tipy'], ['sestava', 'Sestava'], ['poradi', 'Pořadí'], ...S.me.admin ? [['sprava', 'Správa']] : []]
    .map(([k, t]) => `<button data-tab="${k}"${k === tab ? ' aria-current="page"' : ''}>${t}</button>`).join('');
  ({ tipy: drawTips, sestava: drawLine, poradi: drawTable, sprava: drawAdmin })[tab]();
}

function drawLogin() {
  const j = mode === 'join';
  main.innerHTML = `<form class="login" id="login"><h2>${j ? 'Přidej se k partě' : 'Vítej zpátky'}</h2>
<div class="seg"><button type="button" data-mode="join" class="${j ? '' : 'ghost'}">Jsem tu poprvé</button><button type="button" data-mode="login" class="${j ? 'ghost' : ''}">Už mám účet</button></div>
<label>Jméno<input id="l-name" autocomplete="username" maxlength="24" required></label>
<label>PIN (aspoň 4 znaky)<input id="l-pin" type="password" autocomplete="${j ? 'new-password' : 'current-password'}" minlength="4" required></label>
${j ? '<label>Kód party<input id="l-code" autocomplete="off" required></label>' : ''}<button>${j ? 'Vstoupit' : 'Přihlásit'}</button></form>`;
}

function drawTips() {
  const cz = S.matches.filter(m => m.home === 'CZE' || m.away === 'CZE'), started = m => now() >= Date.parse(m.start);
  const ms = [...cz.filter(m => !started(m)), ...cz.filter(started).reverse()];
  main.innerHTML = `<h2>Zápasy Česka</h2><p class="dim">Počítá se jen přesný výsledek včetně prodloužení a nájezdů. Tipuje se v den zápasu, odeslaný tip už nejde změnit. Tipy ostatních uvidíš po začátku zápasu.</p>` + ms.map(m => {
    const r = S.results[m.id], mine = S.tips[m.id]?.[S.me.id], open = !started(m) && now() >= opens(m) && !mine, d = tipDraft[m.id] || { h: 0, a: 0 };
    const cell = (k, t) => `<div class="num"><button data-step="${m.id},${k},1" aria-label="Přidat gól, ${team(t)}">+</button><b>${d[k]}</b><button data-step="${m.id},${k},-1" aria-label="Ubrat gól, ${team(t)}">−</button></div>`;
    const all = started(m) ? S.users.filter(u => S.tips[m.id]?.[u.id]).map(u => { const t = S.tips[m.id][u.id]; return `<span${isHit(t, r) ? ' class="hit"' : ''}>${esc(u.name)} ${t.h}:${t.a}</span>`; }).join('') : '';
    const count = `<small class="dim">Tipovalo ${S.tipped[m.id] || 0} z ${S.users.length}</small>`, my = mine ? `Tvůj tip ${mine.h}:${mine.a}` : 'Bez tipu';
    const foot = open ? `${count}<button data-save="${m.id}"${armed === m.id ? ' class="arm"' : ''}>${armed === m.id ? `Potvrdit ${d.h}:${d.a} natrvalo` : 'Odeslat tip'}</button>`
      : !started(m) ? (mine ? `<span>${my}, odesláno</span>${count}` : `<small class="dim">Tipovat půjde ${fmt(opens(m), { day: 'numeric', month: 'numeric' })} od 0:00</small>`)
      : `<span>${my}</span>${r ? `<span class="pts">${isHit(mine, r) ? 'Přesný tip' : 'Netrefeno'}</span>` : '<span class="dim">Čeká na výsledek</span>'}<div class="others">${all}</div>`;
    return `<section class="match"><div class="top dim"><span>${fmt(m.start, { weekday: 'short', day: 'numeric', month: 'numeric' })} v ${time(m.start)}</span><span>${m.phase}</span></div>
<div class="team">${team(m.home)}</div>${open ? `<div class="step">${cell('h', m.home)}<b class="score">:</b>${cell('a', m.away)}</div>` : `<div class="score">${r ? `${r.h}:${r.a}` : '–:–'}</div>`}<div class="team r">${team(m.away)}</div><div class="foot">${foot}</div></section>`;
  }).join('');
}

const shirt = (t, code) => { const [a, b] = SHIRT[t] || ['#c9d6ee', '#fff']; return `<svg viewBox="0 0 80 70" aria-hidden="true"><path d="M26 4 4 16l6 24 11-4v30h38V36l11 4 6-24L54 4q-14 9-28 0Z" fill="${a}" stroke="#0b1a3a" stroke-width="2.5" stroke-linejoin="round"/><path d="M21 51h38v8H21ZM7.500 30l11.500-4 1 5-11 4ZM72.500 30 61 26l-1 5 11 4Z" fill="${b}"/><text x="40" y="38" text-anchor="middle" font-family="Barlow Condensed,sans-serif" font-weight="700" font-size="20" fill="#fff" stroke="#0b1a3a" stroke-width="3" paint-order="stroke">${code}</text></svg>`; };
const RINK = `<svg viewBox="0 0 200 220" preserveAspectRatio="none" aria-hidden="true" fill="none"><path d="M0 5h200" stroke="#d3122a" stroke-width="5"/><path d="M0 78h200" stroke="#1539a8" stroke-width="5"/><g stroke="#d3122a" stroke-width="1.200"><circle cx="45" cy="140" r="27"/><circle cx="155" cy="140" r="27"/><path d="M0 200h200"/></g><path d="M76 200a24 26 0 0 1 48 0Z" fill="#b9dcf8" stroke="#d3122a"/><g fill="#d3122a"><circle cx="45" cy="140" r="3"/><circle cx="155" cy="140" r="3"/></g></svg>`;

const defaultDay = () => { const ds = lineupDays(S.matches); return ds.find(d => now() < dayInfo(S.matches, d).lock) || ds.at(-1); };
function picks() {
  if (lineDraft[day]) return lineDraft[day];
  const out = Array(6).fill(null);
  for (const id of S.lineups[day]?.[S.me.id] || []) { const p = byId(id), i = SLOTS.findIndex((s, i) => s[0] === p?.pos && !out[i]); if (i >= 0) out[i] = id; }
  return lineDraft[day] = out;
}
function drawLine() {
  day ||= defaultDay();
  const ds = lineupDays(S.matches), info = dayInfo(S.matches, day), soon = now() < info.open, open = !soon && now() < info.lock, x = picks(), pts = dayPoints(S.matches, S.results, S.players, day);
  const cost = x.reduce((s, id) => s + (byId(id)?.price || 0), 0), left = RULES.budget - cost, sum = ids => ids.reduce((s, id) => s + (pts[id] || 0), 0);
  const saved = JSON.stringify(x.filter(Boolean).sort()) === JSON.stringify([...S.lineups[day]?.[S.me.id] || []].sort());
  const scroll = document.querySelector('.days')?.scrollLeft;
  main.innerHTML = `<div class="days">${ds.map(d => `<button data-day="${d}"${d === day ? ' aria-current="date"' : ''}>${dayName(d)}<small>${now() >= dayInfo(S.matches, d).lock ? 'uzavřeno' : now() < dayInfo(S.matches, d).open ? 'ještě ne' : S.lineups[d]?.[S.me.id] ? 'sestava hotová' : 'bez sestavy'}</small></button>`).join('')}</div>
<div class="line"><div class="rink">${RINK}${SLOTS.map(([pos, l, t], i) => { const p = byId(x[i]); return `<button class="slot" style="left:${l}%;top:${t}%" data-slot="${i}"${open ? '' : ' disabled'}>${shirt(p?.team, p?.team || '+')}<span>${p ? `${esc(p.name)}<em>${open ? num(p.price) + ' M' : num(pts[p.id] || 0) + ' b.'}</em>` : POS[pos]}</span></button>`; }).join('')}</div>
<div>${open ? `<h2>Sestava na ${dayName(day)}</h2><p class="dim">Měnit ji můžeš do ${time(info.lock)}, kdy začíná první zápas dne. Zítra stavíš novou.</p><div class="money">${num(left)} M</div><small class="dim">zbývá z rozpočtu ${RULES.budget} milionů</small><div class="bar${left < 0 ? ' over' : ''}"><i style="width:${Math.min(100, cost / RULES.budget * 100)}%"></i></div>
<div class="row"><button id="line-save"${saved || x.includes(null) || left < 0 ? ' disabled' : ''}>${saved && !x.includes(null) ? 'Uloženo' : 'Uložit sestavu'}</button><button id="line-clear" class="ghost">Vyprázdnit</button></div>`
      : soon ? `<h2>Sestava na ${dayName(day)}</h2><p>Postavit ji půjde ${fmt(info.open, { day: 'numeric', month: 'numeric' })} od 0:00 do ${time(info.lock)}.</p>`
      : `<h2>${num(sum(S.lineups[day]?.[S.me.id] || []))} bodů</h2><p class="dim">Kolo je uzavřené. Takhle dopadli ostatní.</p>${S.users.filter(u => S.lineups[day]?.[u.id]).map(u => [u, S.lineups[day][u.id]]).sort((a, b) => sum(b[1]) - sum(a[1])).map(([u, ids]) => `<p><b>${esc(u.name)}, ${num(sum(ids))} b.</b><br><small class="dim">${ids.map(id => `${esc(byId(id)?.name || id)} ${num(pts[id] || 0)}`).join(', ')}</small></p>`).join('') || '<p>Nikdo sestavu nepostavil.</p>'}`}
<h3 style="margin-top:22px">Hraje se</h3><p>${info.matches.map(m => `${time(m.start)} ${team(m.home)} – ${team(m.away)}${S.results[m.id] ? ` <b>${S.results[m.id].h}:${S.results[m.id].a}</b>` : ''}`).join('<br>')}</p></div></div>`;
  const de = document.querySelector('.days');
  if (scroll != null) de.scrollLeft = scroll; else { const c = de.querySelector('[aria-current]'); de.scrollLeft = c.offsetLeft - 80; }
}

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
  const ps = S.players.filter(p => p.pos === pos && info.teams.has(p.team) && (!filt.t || p.team === filt.t) && fold(p.name).includes(fold(filt.q)) && !x.some((id, i) => id === p.id && i !== slot)).sort((a, b) => b.price - a.price || a.name.localeCompare(b.name, 'cs'));
  $('plist').innerHTML = (x[slot] ? '<button data-pick="">Odebrat hráče</button>' : '') + (ps.map(p => `<button data-pick="${esc(p.id)}"${p.price > left ? ' disabled' : ''}><span>${esc(p.name)}<br><small class="dim">${team(p.team)}</small></span><b>${num(p.price)} M</b></button>`).join('') || '<p>Nikdo neodpovídá. Soupisky některých týmů ještě nejsou známé.</p>');
}

function drawTable() {
  comp ||= S.matches.some(m => !m.u20 && now() >= Date.parse(m.start)) ? 'tips' : 'u20';
  const tips = comp !== 'lineups', t = S.table[comp], top = [t[1], t[0], t[2]], v = u => tips ? u.hits : u.points, R = RULES;
  main.innerHTML = `<div class="seg">${[['tips', 'Tipy MS'], ['lineups', 'Sestavy'], ['u20', 'Junioři']].map(([k, l]) => `<button data-comp="${k}" class="${k === comp ? '' : 'ghost'}">${l}</button>`).join('')}</div>
<h2>${tips ? 'Kdo trefil nejvíc výsledků' : 'Kdo má nejlepší sestavy'}</h2>${t.length > 2 && v(t[0]) > 0 ? `<div class="podium">${top.map(u => `<div><b>${v(u)}</b>${esc(u.name)}</div>`).join('')}</div>` : ''}
<table><thead><tr><th class="n">Hráč</th><th>${tips ? 'Tipováno' : 'Kol'}</th><th>${tips ? 'Přesně' : 'Body'}</th></tr></thead><tbody>${t.map(u => `<tr${u.id === S.me.id ? ' class="me"' : ''}><td class="n">${t.findIndex(x => v(x) === v(u)) + 1}. ${esc(u.name)}</td><td>${tips ? u.tipped : u.rounds}</td><td class="tot">${v(u)}</td></tr>`).join('')}</tbody></table>
${tips ? '' : `<h2>Jak se boduje</h2><div class="rules"><p><b>Gól</b><br>Obránce ${R.goal.D}, útočník ${R.goal.F}.</p><p><b>Asistence</b><br>Obránce ${R.assist.D}, útočník ${R.assist.F}.</p><p><b>Gólman podle inkasovaných gólů</b><br>${R.goalie.map((p, i) => `${i} ${['gólů', 'gól', 'góly', 'góly'][i]}: ${p}`).join(', ')}. Každý další gól o bod míň.</p><p><b>Tresty</b><br>Dvě minuty ${R.pen2}, pět minut ${R.pen5}.</p><p><b>Nenastoupil</b><br>0 bodů.</p></div>`}`;
}

function drawAdmin() {
  const m = S.matches.find(m => m.id === adm.match) || S.matches.findLast(m => Date.parse(m.start) <= now() && !S.results[m.id]) || S.matches[0];
  adm.match = m.id;
  const r = S.results[m.id], d = dayOf(m), used = new Set(Object.values(S.lineups[d] || {}).flat());
  const ps = S.players.filter(p => (p.team === m.home || p.team === m.away) && (adm.all || used.has(p.id) || r?.stats?.[p.id]));
  const opts = sel => '<option value="">Vyber</option>' + Object.keys(TEAMS).map(t => `<option value="${t}"${t === sel ? ' selected' : ''}>${TEAMS[t]}</option>`).join('');
  const f = (p, k, l) => `<label>${l}<input data-k="${k}" type="number" inputmode="numeric" value="${r?.stats?.[p.id]?.[k] || ''}"></label>`;
  main.innerHTML = `<h2>Výsledek zápasu</h2><label>Zápas<select id="a-match">${S.matches.map(x => `<option value="${x.id}"${x === m ? ' selected' : ''}>${dayName(dayOf(x))} ${time(x.start)} ${team(x.home)} – ${team(x.away)}${S.results[x.id] ? ' ✓' : ''}</option>`).join('')}</select></label>
<div class="row"><label>${team(m.home)}<input id="a-h" type="number" inputmode="numeric" value="${r?.h ?? ''}"></label><label>${team(m.away)}<input id="a-a" type="number" inputmode="numeric" value="${r?.a ?? ''}"></label></div>
<p class="dim">Stačí vyplnit hráče, které si někdo dal do sestavy. Zaškrtni, kdo nastoupil. U trestů zadej jejich počet, ne minuty.</p>
<div id="stats">${ps.map(p => `<div class="stat" data-p="${esc(p.id)}"><div><b>${esc(p.name)} (${p.team})</b><label><input type="checkbox" data-k="on"${r?.stats?.[p.id] ? ' checked' : ''}> Hrál</label></div>${p.pos === 'G' ? f(p, 'ga', 'Inkasoval') : f(p, 'g', 'Góly') + f(p, 'a', 'Asistence')}${f(p, 'p2', 'Tresty 2 min')}${f(p, 'p5', 'Tresty 5 min')}</div>`).join('') || '<p>Z tohoto zápasu nemá zatím nikdo nikoho v sestavě.</p>'}</div>
<div class="row" style="margin-top:14px"><button id="a-save">Uložit výsledek</button><button id="a-all" class="ghost">${adm.all ? 'Jen vybraní hráči' : 'Zobrazit celé soupisky'}</button>${r ? '<button id="a-clear" class="ghost">Smazat výsledek</button>' : ''}</div>
<h2>Úprava zápasu</h2><p class="dim">Pro play off a změny v programu. Čas je český. Platí pro zápas vybraný nahoře.</p><div class="row"><label>Domácí<select id="a-th">${opts(m.home)}</select></label><label>Hosté<select id="a-ta">${opts(m.away)}</select></label><label>Začátek<input id="a-ts" type="datetime-local" value="${m.start.slice(0, 16)}"></label><button id="a-teams">Uložit zápas</button></div>
<h2>Soupisky a ceny</h2><p class="dim">Jeden hráč na řádek: TÝM;G, D nebo F;jméno;cena. Uložením nahradíš celý seznam.</p><textarea id="a-players" rows="10" aria-label="Soupisky a ceny" spellcheck="false">${esc(S.players.map(p => [p.team, p.pos, p.name, p.price].join(';')).join('\n'))}</textarea><p><button id="a-psave">Uložit soupisky</button></p>
<h2>Zapomenutý PIN</h2><div class="row"><label>Hráč<select id="a-user">${S.users.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select></label><label>Nový PIN<input id="a-pin" autocomplete="off"></label><button id="a-pinsave">Nastavit PIN</button></div>`;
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
  if (e.target.id === 'login' && await api(mode, { name: $('l-name').value, pin: $('l-pin').value, code: $('l-code')?.value })) draw();
});
document.addEventListener('input', e => {
  if (e.target.id === 'p-q' || e.target.id === 'p-t') { filt = { q: $('p-q').value, t: $('p-t').value }; drawPicker(); }
  const st = e.target.closest('.stat');
  if (st && e.target.dataset.k !== 'on' && e.target.value) st.querySelector('[data-k=on]').checked = true;
});
document.addEventListener('change', e => { if (e.target.id === 'a-match') { adm = { match: e.target.value }; draw(); } });
const actions = {
  who: () => api('logout'),
  'line-save': () => api('lineup', { day, ids: picks() }, 'Sestava uložená.').then(ok => { if (ok) delete lineDraft[day]; return ok; }),
  'line-clear': () => { lineDraft[day] = Array(6).fill(null); return true; },
  'a-save': () => api('admin/result', { match: adm.match, h: $('a-h').value === '' ? null : Number($('a-h').value), a: $('a-a').value === '' ? null : Number($('a-a').value), stats: readStats() }, 'Výsledek uložený, body přepočítané.'),
  'a-all': () => { adm.all = !adm.all; return true; },
  'a-clear': () => api('admin/result', { match: adm.match, clear: true }, 'Výsledek smazaný.'),
  'a-teams': () => api('admin/teams', { match: adm.match, home: $('a-th').value, away: $('a-ta').value, start: $('a-ts').value + S.matches.find(m => m.id === adm.match).start.slice(16) }, 'Zápas uložený.'),
  'a-psave': () => api('admin/players', { text: $('a-players').value }, 'Soupisky uložené.'),
  'a-pinsave': () => api('admin/pin', { user: $('a-user').value, pin: $('a-pin').value }, 'PIN nastavený.'),
};
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; draw(); scrollTo(0, 0); }
  else if (d.mode) { mode = d.mode; draw(); }
  else if (d.comp) { comp = d.comp; draw(); }
  else if (d.day) { day = d.day; draw(); }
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
document.addEventListener('visibilitychange', async () => { if (!document.hidden && S && tab !== 'sprava' && !$('dlg').open && await api('state')) draw(); });

await api('state');
draw();
