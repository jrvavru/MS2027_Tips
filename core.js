// Pravidla hry a celé API. Běží stejně na serveru (src/worker.js) i v ukázce (demo/demo.js).
export const RULES = {
  budget: 100,
  slots: { F: 3, D: 2, G: 1 },
  goal: { D: 4, F: 1 },
  assist: { D: 3, F: 1 },
  goalie: [5, 3, 2, -1], // body za 0, 1, 2 a 3 inkasované góly, každý další gól o bod míň
  pen2: -2, pen5: -10,
};
export const TEAMS = { CZE: 'Česko', CAN: 'Kanada', USA: 'USA', SVK: 'Slovensko', DEN: 'Dánsko', NOR: 'Norsko', KAZ: 'Kazachstán', HUN: 'Maďarsko', SUI: 'Švýcarsko', FIN: 'Finsko', SWE: 'Švédsko', GER: 'Německo', LAT: 'Lotyšsko', AUT: 'Rakousko', SLO: 'Slovinsko', UKR: 'Ukrajina', RUS: 'Rusko', BLR: 'Bělorusko', ITA: 'Itálie', GBR: 'Velká Británie' };

export const playerId = (team, name) => team + '-' + name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\d]+/gu, '-').replace(/^-|-$/g, '');
const offset = m => m.start.slice(19);
/** Hrací den: zápas začínající před šestou ráno patří ještě k předchozímu dni. */
export const dayOf = m => new Date(Date.parse(m.start.slice(0, 19) + 'Z') - 6 * 36e5).toISOString().slice(0, 10);
/** Tipy i sestavy se otevírají o půlnoci na začátku hracího dne. */
export const opens = m => Date.parse(dayOf(m) + 'T00:00:00' + offset(m));

export const isHit = (tip, res) => !!tip && !!res && tip.h === res.h && tip.a === res.a;

export const goaliePoints = ga => ga < RULES.goalie.length ? RULES.goalie[ga] : RULES.goalie.at(-1) - (ga - RULES.goalie.length + 1);

/** Body hráče za zápas. s = { g, a, p2, p5, ga }; chybí-li, hráč nenastoupil a má nulu. */
export function playerPoints(p, s) {
  if (!s) return 0;
  const pen = (s.p2 || 0) * RULES.pen2 + (s.p5 || 0) * RULES.pen5;
  return pen + (p.pos === 'G' ? goaliePoints(s.ga || 0) : (s.g || 0) * RULES.goal[p.pos] + (s.a || 0) * RULES.assist[p.pos]);
}

/** Hrací dny pro sestavy. Junioři mají jen tipy. */
export const lineupDays = matches => [...new Set(matches.filter(m => !m.u20).map(dayOf))];

export function dayInfo(matches, day) {
  const ms = matches.filter(m => !m.u20 && dayOf(m) === day);
  return { matches: ms, open: opens(ms[0]), lock: Math.min(...ms.map(m => Date.parse(m.start))), teams: new Set(ms.flatMap(m => [m.home, m.away]).filter(Boolean)) };
}

export function checkLineup(ids, players, info) {
  if (!Array.isArray(ids) || ids.length !== 6 || new Set(ids).size !== 6) return 'Sestava musí mít šest různých hráčů.';
  const ps = ids.map(id => players.find(p => p.id === id));
  if (ps.some(p => !p)) return 'Některý hráč už není na soupisce.';
  for (const pos in RULES.slots) if (ps.filter(p => p.pos === pos).length !== RULES.slots[pos]) return 'Sestava je gólman, dva obránci a tři útočníci.';
  const idle = ps.find(p => !info.teams.has(p.team));
  if (idle) return `${idle.name} v tento den nehraje.`;
  if (ps.reduce((s, p) => s + p.price, 0) > RULES.budget) return `Sestava stojí víc než ${RULES.budget} milionů.`;
  return null;
}

/** Body všech hráčů za den: { playerId: body } */
export function dayPoints(matches, results, players, day) {
  const out = {};
  for (const m of matches) {
    const r = results[m.id];
    if (m.u20 || dayOf(m) !== day || !r?.stats) continue;
    for (const p of players) if (r.stats[p.id]) out[p.id] = playerPoints(p, r.stats[p.id]);
  }
  return out;
}

/** Samostatná pořadí: tipy na MS, tipy na MS juniorů a body sestav. */
export function standings(users, matches, results, players, tips, lineups) {
  const days = lineupDays(matches), senior = matches.filter(m => !m.u20), junior = matches.filter(m => m.u20);
  const pts = Object.fromEntries(days.map(d => [d, dayPoints(matches, results, players, d)]));
  const count = (ms, id) => ({ hits: ms.filter(m => isHit(tips[m.id]?.[id], results[m.id])).length, tipped: ms.filter(m => tips[m.id]?.[id] && results[m.id]).length });
  const rows = users.map(({ id, name }) => ({
    id, name,
    ...count(senior, id), junior: count(junior, id),
    points: days.reduce((s, d) => s + (lineups[d]?.[id] || []).reduce((x, p) => x + (pts[d][p] || 0), 0), 0),
    rounds: days.filter(d => lineups[d]?.[id]).length,
  }));
  const by = k => [...rows].sort((a, b) => b[k] - a[k] || a.name.localeCompare(b.name, 'cs'));
  const u20 = rows.map(r => ({ ...r, ...r.junior })).sort((a, b) => b.hits - a.hits || a.name.localeCompare(b.name, 'cs'));
  return { tips: by('hits'), u20, lineups: by('points') };
}

// ---------- API ----------
// store: get(k), put(k, v), add(k, v) → false když už existuje, del(k), list(prefix) → [[k, v]]
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rnd = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
async function hmac(key, s) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(s)));
}
class Err extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const need = (ok, msg, status = 400) => { if (!ok) throw new Err(status, msg); };
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const SESSION_DAYS = 200, MAX_FAILS = 8, FAIL_WINDOW = 15 * 60e3, MAX_USERS = 60;

async function pinHash(store, salt, pin) {
  let pepper = await store.get('pepper');
  if (!pepper) { await store.add('pepper', rnd(32)); pepper = await store.get('pepper'); }
  return hmac(pepper, salt + pin);
}
async function guard(store, keys, now) {
  for (const k of keys) {
    const f = await store.get('fail:' + k);
    need(!f || f.until < now || f.n < MAX_FAILS, 'Moc pokusů. Zkus to za čtvrt hodiny.', 429);
  }
}
async function fail(store, keys, now, msg) {
  for (const k of keys) {
    const f = await store.get('fail:' + k);
    await store.put('fail:' + k, { n: f && f.until > now ? f.n + 1 : 1, until: now + FAIL_WINDOW });
  }
  throw new Err(403, msg);
}

async function load(store, data) {
  const [over, players, res] = await Promise.all([store.list('match:'), store.get('players'), store.list('res:')]);
  const o = Object.fromEntries(over.map(([k, v]) => [k.slice(6), v]));
  return { matches: data.MATCHES.map(m => ({ ...m, ...o[m.id] })).sort((a, b) => a.start.localeCompare(b.start)), players: players || data.PLAYERS, results: Object.fromEntries(res.map(([k, v]) => [k.slice(4), v])) };
}

async function state(store, data, me, now) {
  const [base, us, ts, ls] = await Promise.all([load(store, data), store.list('user:'), store.list('tip:'), store.list('line:')]);
  const users = us.map(([, u]) => ({ id: u.id, name: u.name }));
  const tips = {}, lineups = {}, tipped = {};
  const start = Object.fromEntries(base.matches.map(m => [m.id, Date.parse(m.start)]));
  const lock = Object.fromEntries(lineupDays(base.matches).map(d => [d, dayInfo(base.matches, d).lock]));
  // Cizí tipy a sestavy se posílají až po uzávěrce.
  for (const [k, v] of ts) {
    const [, m, u] = k.split(':');
    tipped[m] = (tipped[m] || 0) + 1;
    if (u === me.id || now >= start[m]) (tips[m] ||= {})[u] = v;
  }
  for (const [k, v] of ls) {
    const [, d, u] = k.split(':');
    if (u === me.id || now >= lock[d]) (lineups[d] ||= {})[u] = v.ids;
  }
  return { now, me: { id: me.id, name: me.name, admin: !!me.admin }, users, ...base, tips, tipped, lineups, table: standings(users, base.matches, base.results, base.players, tips, lineups) };
}

const STAT = { g: [0, 20], a: [0, 20], p2: [0, 15], p5: [0, 5], ga: [0, 30] };
function cleanStats(stats, m, players) {
  const out = {};
  for (const [id, s] of Object.entries(stats || {})) {
    const p = players.find(p => p.id === id);
    need(p && (p.team === m.home || p.team === m.away), `Hráč ${id} v zápase nehraje.`);
    out[id] = {};
    for (const k in STAT) if (s[k] != null) { need(int(s[k], ...STAT[k]), `${p.name}: neplatná hodnota ${k}.`); if (s[k]) out[id][k] = s[k]; }
  }
  return out;
}

/** req: { path, body, token, ip, now }, cfg: { join, admin }, vrací { status, body, token? } */
export async function handle(store, data, cfg, req) {
  try { return { status: 200, ...await route(store, data, cfg, req) }; }
  catch (e) { if (e instanceof Err) return { status: e.status, body: { error: e.message } }; throw e; }
}

async function route(store, data, cfg, { path, body = {}, token, ip = '', now }) {
  const session = async u => {
    const t = rnd(32);
    await store.put('sess:' + await sha(t), { uid: u.id, exp: now + SESSION_DAYS * 864e5 });
    return { token: t, body: await state(store, data, u, now) };
  };
  if (path === 'join' || path === 'login') {
    const name = String(body.name || '').trim().replace(/\s+/g, ' '), pin = String(body.pin || '');
    need(name.length >= 2 && name.length <= 24 && !/[:<>]/.test(name), 'Jméno má mít 2 až 24 znaků.');
    need(pin.length >= 4 && pin.length <= 40, 'PIN má mít aspoň 4 znaky.');
    const key = 'name:' + name.toLowerCase();
    if (path === 'join') {
      need(cfg.join && cfg.admin, 'Na serveru chybí JOIN_CODE nebo ADMIN_CODE.', 503);
      await guard(store, ['ip:' + ip], now);
      const code = String(body.code || '').trim(), admin = code === cfg.admin;
      if (!admin && code !== cfg.join) await fail(store, ['ip:' + ip], now, 'Kód party nesedí.');
      need((await store.list('user:')).length < MAX_USERS, 'Parta je plná.');
      const u = { id: rnd(8), name, admin, salt: rnd(16) };
      u.pin = await pinHash(store, u.salt, pin);
      need(await store.add(key, u.id), 'Tohle jméno už někdo má. Přihlas se, nebo zvol jiné.', 409);
      await store.put('user:' + u.id, u);
      return session(u);
    }
    const fk = ['ip:' + ip, key];
    await guard(store, fk, now);
    const id = await store.get(key), u = id && await store.get('user:' + id);
    if (!u || u.pin !== await pinHash(store, u.salt, pin)) await fail(store, fk, now, 'Jméno nebo PIN nesedí.');
    await store.del('fail:' + key);
    return session(u);
  }

  const sk = token && 'sess:' + await sha(token), s = sk && await store.get(sk);
  const me = s && s.exp > now && await store.get('user:' + s.uid);
  need(me, 'Přihlas se.', 401);

  if (path === 'logout') { await store.del(sk); return { token: '', body: {} }; }
  if (path === 'state') return { body: await state(store, data, me, now) };

  const { matches, players, results } = await load(store, data);
  const match = () => { const m = matches.find(m => m.id === body.match); need(m, 'Neznámý zápas.'); return m; };

  if (path === 'tip') {
    const m = match();
    need(m.home === 'CZE' || m.away === 'CZE', 'Tipují se jen zápasy Česka.');
    need(now >= opens(m), 'Tipovat jde až v den zápasu.', 409);
    need(now < Date.parse(m.start), 'Zápas už začal.', 409);
    need(int(body.h, 0, 30) && int(body.a, 0, 30), 'Zadej počet gólů.');
    need(body.h !== body.a, 'Hokej remízou nekončí. Tipni výsledek včetně prodloužení a nájezdů.');
    need(await store.add(`tip:${m.id}:${me.id}`, { h: body.h, a: body.a }), 'Tip už máš odeslaný a měnit ho nejde.', 409);
  } else if (path === 'lineup') {
    need(lineupDays(matches).includes(body.day), 'V tento den se nehraje.');
    const info = dayInfo(matches, body.day);
    need(now >= info.open, 'Sestavu jde postavit až v hrací den.', 409);
    need(now < info.lock, 'První zápas dne už začal, sestava je zamčená.', 409);
    const e = checkLineup(body.ids, players, info);
    need(!e, e);
    await store.put(`line:${body.day}:${me.id}`, { ids: body.ids });
  } else {
    need(me.admin, 'Tohle může jen správce.', 403);
    if (path === 'admin/result') {
      const m = match();
      need(m.home && m.away, 'Nejdřív doplň týmy.');
      if (body.clear) await store.del('res:' + m.id);
      else {
        need(int(body.h, 0, 40) && int(body.a, 0, 40) && body.h !== body.a, 'Zadej konečný výsledek, remíza není možná.');
        await store.put('res:' + m.id, { h: body.h, a: body.a, stats: body.stats ? cleanStats(body.stats, m, players) : results[m.id]?.stats || {} });
      }
    } else if (path === 'admin/teams') {
      const m = match();
      need(TEAMS[body.home] && TEAMS[body.away] && body.home !== body.away, 'Vyber dva různé týmy.');
      need(!results[m.id], 'Zápas už má výsledek.');
      const start = body.start || m.start;
      need(/^202[67]-\d\d-\d\dT\d\d:\d\d:00\+0[12]:00$/.test(start) && Date.parse(start), 'Neplatný čas.');
      await store.put('match:' + m.id, { home: body.home, away: body.away, start });
    } else if (path === 'admin/players') {
      const list = String(body.text || '').split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
        const [team, pos, name, price] = l.split(';').map(x => x.trim()), n = Number((price || '').replace(',', '.'));
        need(TEAMS[team] && RULES.slots[pos] && name && n > 0 && n <= 100, `Řádek ${i + 1}: čekám TÝM;G/D/F;Jméno;cena.`);
        return { id: playerId(team, name), team, pos, name, price: n };
      });
      need(list.length, 'Soupiska je prázdná.');
      need(new Set(list.map(p => p.id)).size === list.length, 'Některý hráč je v seznamu dvakrát.');
      // Hráči s body nebo v něčí sestavě nesmí ze soupisky zmizet, přišli by zpětně o body.
      const used = new Set([...(await store.list('line:')).flatMap(([, v]) => v.ids), ...Object.values(results).flatMap(r => Object.keys(r.stats || {}))]);
      const have = new Set(list.map(p => p.id));
      await store.put('players', [...list, ...players.filter(p => used.has(p.id) && !have.has(p.id))]);
    } else if (path === 'admin/pin') {
      const u = await store.get('user:' + body.user);
      need(u, 'Neznámý hráč.');
      need(String(body.pin || '').length >= 4, 'PIN má mít aspoň 4 znaky.');
      u.pin = await pinHash(store, u.salt, String(body.pin));
      await store.put('user:' + u.id, u);
      for (const [k, v] of await store.list('sess:')) if (v.uid === u.id && k !== sk) await store.del(k);
    } else throw new Err(404, 'Neznámá adresa.');
  }
  return { body: await state(store, data, me, now) };
}
