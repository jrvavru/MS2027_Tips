// Pravidla hry a celé API. Běží stejně na serveru (src/worker.js) i v ukázce (demo/demo.js).
export const RULES = {
  budget: 100,
  slots: { F: 3, D: 2, G: 1 },
  goal: { D: 4, F: 3 },
  assist1: { D: 3, F: 2 }, // první asistence, poslední přihrávka před gólem
  assist2: { D: 2, F: 1 },
  pp: { g: 2, a: 1 }, sh: { g: 3, a: 2 }, // příplatek za gól a asistenci v přesilovce a v oslabení, stejný pro obránce i útočníka
  goalie: { zero: 5, one: 2, goal: -1, saves: 5 }, // čisté konto, jeden gól, od dvou gólů bod dolů za každý, bod za každých 5 zákroků
  captain: 2, // násobek bodů kapitána, gólman jím být nesmí
  pen2: -2, pen4: -5, pen5: -10, pen10: -8, // 2 min, 2+2 min, 5 min, osobní trest 10 min nebo do konce utkání
  tip: 3, exact: 6, // za přesný počet gólů Česka a stejně tolik za soupeře; přesný výsledek má obojí a k tomu exact, tedy 12
  deposit: { tips: 250, lineups: 100 }, exactBonus: 200, shares: [0.5, 0.3, 0.2],
};
export const TEAMS = { CZE: 'Česko', CAN: 'Kanada', USA: 'USA', SVK: 'Slovensko', DEN: 'Dánsko', NOR: 'Norsko', KAZ: 'Kazachstán', HUN: 'Maďarsko', SUI: 'Švýcarsko', FIN: 'Finsko', SWE: 'Švédsko', GER: 'Německo', LAT: 'Lotyšsko', AUT: 'Rakousko', SLO: 'Slovinsko', UKR: 'Ukrajina', RUS: 'Rusko', BLR: 'Bělorusko', ITA: 'Itálie', GBR: 'Velká Británie' };

const player = (p, u20) => ({ id: (u20 ? 'J-' : '') + playerId(p.team, p.name), ...p, ...u20 && { u20 } });
export const playerId = (team, name) => team + '-' + name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\d]+/gu, '-').replace(/^-|-$/g, '');
/** Hrací den: zápas začínající před šestou ráno patří ještě k předchozímu dni. */
export const dayOf = m => new Date(Date.parse(m.start.slice(0, 19) + 'Z') - 6 * 36e5).toISOString().slice(0, 10);
/** Přesný výsledek: sedí skóre i to, jestli se rozhodlo až v prodloužení nebo nájezdech (ot). */
export const isHit = (tip, res) => !!tip && !!res && tip.h === res.h && tip.a === res.a && !!tip.ot === !!res.ot;
/** Skóre jako text, například 3:2 pp. */
export const score = r => `${r.h}:${r.a}${r.ot ? ' pp' : ''}`;
// Po prodloužení i nájezdech je rozdíl vždy jeden gól.
const checkOt = r => need(!r.ot || Math.abs(r.h - r.a) === 1, 'Po prodloužení nebo nájezdech je rozdíl vždy jeden gól.');

/** Body za tip: 3 za přesné góly Česka, 3 za přesné góly soupeře a dalších 6 za přesný výsledek včetně pp. */
export const tipPoints = (tip, res) => tip && res ? (tip.h === res.h ? RULES.tip : 0) + (tip.a === res.a ? RULES.tip : 0) + (isHit(tip, res) ? RULES.exact : 0) : 0;

export const goaliePoints = (ga, sv = 0) => Math.floor(sv / RULES.goalie.saves) + (ga === 0 ? RULES.goalie.zero : ga === 1 ? RULES.goalie.one : ga * RULES.goalie.goal);

/** Body hráče za zápas. s = { g, a1, a2, gpp, app, gsh, ash, p2, p4, p5, p10, ga, sv }, kde gpp a gsh jsou góly v přesilovce a oslabení (už započtené v g), app a ash asistence, p4 je počet trestů 2+2, sv zákroky; chybí-li, hráč nenastoupil a má nulu. */
export function playerPoints(p, s) {
  if (!s) return 0;
  const pen = (s.p2 || 0) * RULES.pen2 + (s.p4 || 0) * RULES.pen4 + (s.p5 || 0) * RULES.pen5 + (s.p10 || 0) * RULES.pen10;
  return pen + (p.pos === 'G' ? goaliePoints(s.ga || 0, s.sv) : (s.g || 0) * RULES.goal[p.pos] + (s.a1 || 0) * RULES.assist1[p.pos] + (s.a2 || 0) * RULES.assist2[p.pos]
    + (s.gpp || 0) * RULES.pp.g + (s.app || 0) * RULES.pp.a + (s.gsh || 0) * RULES.sh.g + (s.ash || 0) * RULES.sh.a);
}

/** Body hráče v sestavě, kapitánovi se násobí i záporné. */
export const pickPoints = (id, cap, pts) => (pts[id] || 0) * (id === cap ? RULES.captain : 1);
export const lineupPoints = (ids, cap, pts) => (ids || []).reduce((s, id) => s + pickPoints(id, cap, pts), 0);

/** Hráč patří k zápasu, když sedí turnaj (junioři a dospělí mají vlastní soupisky) i tým. */
export const plays = (p, m) => !!p.u20 === !!m.u20 && (p.team === m.home || p.team === m.away);

/** Hrací dny jednoho turnaje: MS juniorů, nebo MS. */
export const lineupDays = (matches, u20) => [...new Set(matches.filter(m => !!m.u20 === !!u20).map(dayOf))].sort();

/** Zkušební hrací dny: výsledky, tipy i sestavy jdou zobrazit, ale do soutěží, odměn ani bodů hráčů se nepočítají. */
export const TRIAL = ['2026-12-26'];
export const isTrial = m => TRIAL.includes(dayOf(m));

export function dayInfo(matches, day) {
  const ms = matches.filter(m => dayOf(m) === day);
  // Tým jde skládat na kterýkoli den dopředu, zamkne se začátkem prvního zápasu dne.
  return { matches: ms, u20: !!ms[0]?.u20, lock: Math.min(...ms.map(m => Date.parse(m.start))), teams: new Set(ms.flatMap(m => [m.home, m.away]).filter(Boolean)) };
}

/** Součet cen na desetiny, bez chyb desetinných čísel. */
export const cost = ps => Math.round(ps.reduce((s, p) => s + (p?.price || 0), 0) * 10) / 10;

export function checkLineup(ids, players, info, cap) {
  if (!Array.isArray(ids) || ids.length !== 6 || new Set(ids).size !== 6) return 'Sestava musí mít šest různých hráčů.';
  const ps = ids.map(id => players.find(p => p.id === id));
  if (ps.some(p => !p)) return 'Některý hráč už není na soupisce.';
  for (const pos in RULES.slots) if (ps.filter(p => p.pos === pos).length !== RULES.slots[pos]) return 'Sestava je gólman, dva obránci a tři útočníci.';
  const idle = ps.find(p => !!p.u20 !== info.u20 || !info.teams.has(p.team));
  if (idle) return `${idle.name} v tento den nehraje.`;
  if (cap && !ps.some(p => p.id === cap && p.pos !== 'G')) return 'Kapitán musí být obránce nebo útočník ze sestavy.';
  if (cost(ps) > RULES.budget) return `Sestava stojí víc než ${RULES.budget} milionů.`;
  return null;
}

/** Body všech hráčů za den: { playerId: body } */
export function dayPoints(matches, results, players, day) {
  const out = {};
  for (const m of matches) {
    const r = results[m.id];
    if (dayOf(m) !== day || !r?.stats) continue;
    for (const p of players) if (r.stats[p.id]) out[p.id] = playerPoints(p, r.stats[p.id]);
  }
  return out;
}

/** Body každého hráče za všechny odehrané soutěžní zápasy dohromady: { playerId: body } */
export function totalPoints(matches, results, players) {
  const out = {};
  for (const m of matches.filter(m => !isTrial(m))) for (const [id, st] of Object.entries(results[m.id]?.stats || {})) { const p = players.find(p => p.id === id); if (p) out[id] = (out[id] || 0) + playerPoints(p, st); }
  return out;
}

/**
 * Rozdělení banku mezi ty, kdo zaplatili vklad. Přesné tipy se vyplácejí z banku tipů jako první, zbytek jde 50/30/20.
 * Kdo má stejně bodů, dělí se o svá místa rovným dílem. Bez bodů není výhra.
 */
export function payouts(rows, deposit, bonus) {
  const payers = rows.filter(r => r.paid).sort((a, b) => b.points - a.points), total = payers.length * deposit;
  for (const r of rows) { r.bonus = r.paid ? r.hits * bonus : 0; r.prize = 0; }
  const paidOut = payers.reduce((s, r) => s + r.bonus, 0), rest = Math.max(0, total - paidOut);
  for (let i = 0; i < payers.length;) {
    const tied = payers.filter(r => r.points === payers[i].points), share = RULES.shares.slice(i, i + tied.length).reduce((s, x) => s + x, 0);
    if (payers[i].points > 0) for (const r of tied) r.prize = Math.floor(rest * share / tied.length + 1e-6);
    i += tied.length;
  }
  return { payers: payers.length, deposit, total, bonus: paidOut, rest, short: Math.max(0, paidOut - total) };
}

/** Čtyři samostatná pořadí: tipy a Fantasy, každé zvlášť pro MS a pro MS juniorů. paid = { userId: { [pořadí]: true } } */
export function standings(users, matches, results, players, tips, lineups, paid = {}, caps = {}) {
  const ranking = (comp, u20) => {
    const key = comp + (u20 ? 'U20' : ''), ms = matches.filter(m => !!m.u20 === u20 && results[m.id] && !isTrial(m)), days = [...new Set(ms.map(dayOf))];
    const pts = Object.fromEntries(days.map(d => [d, dayPoints(matches, results, players, d)])), sum = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
    const rows = users.map(({ id, name }) => ({ id, name, paid: !!paid[id]?.[key], hits: 0, ...comp === 'tips' ? {
      hits: ms.filter(m => isHit(tips[m.id]?.[id], results[m.id])).length,
      played: ms.filter(m => tips[m.id]?.[id]).length,
      points: sum(ms, m => tipPoints(tips[m.id]?.[id], results[m.id])),
    } : {
      played: days.filter(d => lineups[d]?.[id]).length,
      points: sum(days, d => lineupPoints(lineups[d]?.[id], caps[d]?.[id], pts[d])),
    } })).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'cs'));
    return { pot: payouts(rows, RULES.deposit[comp], comp === 'tips' ? RULES.exactBonus : 0), rows };
  };
  return { tips: ranking('tips', false), tipsU20: ranking('tips', true), lineups: ranking('lineups', false), lineupsU20: ranking('lineups', true) };
}
export const COMPS = ['tipsU20', 'lineupsU20', 'tips', 'lineups'];

/** Výchozí text záložky Informace. Řádek s # je nadpis, prázdný řádek odděluje odstavce. */
export const defaultInfo = () => {
  const R = RULES, czk = n => `${n} Kč`;
  return `# Tipovačka
Tipuje se konečný výsledek zápasů Česka. Tip jde poslat i měnit až do začátku zápasu, platí ten poslední. Tipy ostatních se ukážou po začátku zápasu.
Přesný počet gólů Česka: ${R.tip} body. Přesný počet gólů soupeře: ${R.tip} body. Za přesný výsledek včetně pp je k tomu dalších ${R.exact} bodů, celkem tedy ${2 * R.tip + R.exact}.
Když čekáš rozhodnutí v prodloužení nebo nájezdech, přidej k tipu pp, například 3:2 pp.

# Odměna za přesný výsledek
Kdo trefí přesný výsledek včetně pp, má ${czk(R.exactBonus)} z banku tipovačky. Když sedí jen skóre a pp ne, body platí, odměna ne.

# Fantasy tým
Na každý hrací den složíš gólmana, 2 obránce a 3 útočníky do ${R.budget} milionů. Tým jde měnit do začátku prvního zápasu dne, hned potom se všem ukážou sestavy ostatních.
Gól: obránce ${R.goal.D}, útočník ${R.goal.F}. První asistence: obránce ${R.assist1.D}, útočník ${R.assist1.F}. Druhá asistence: obránce ${R.assist2.D}, útočník ${R.assist2.F}.
V přesilovce navíc: gól +${R.pp.g}, asistence +${R.pp.a}. V oslabení navíc: gól +${R.sh.g}, asistence +${R.sh.a}. Příplatek je stejný pro obránce i útočníky a pro první i druhou asistenci.
Gólman: za každých ${R.goalie.saves} zákroků +1. K tomu čisté konto +${R.goalie.zero}, jeden inkasovaný gól +${R.goalie.one}, od dvou gólů ${R.goalie.goal} za každý inkasovaný gól (dva góly ${2 * R.goalie.goal}, tři ${3 * R.goalie.goal}).
Trest 2 minuty ${R.pen2}, trest 2+2 minuty ${R.pen4}, trest 5 minut ${R.pen5}, osobní trest na 10 minut nebo do konce utkání ${R.pen10}. Kdo nenastoupí, má 0.
Kapitán: u jednoho obránce nebo útočníka se body násobí dvěma, i ty záporné. Gólman kapitánem být nemůže. Kapitán jde měnit stejně dlouho jako tým.

# Vklady a výhry
Vklad do tipovačky je ${czk(R.deposit.tips)}, do Fantasy ${czk(R.deposit.lineups)}. Hraje se o ně zvlášť.
Bank se po odečtení odměn dělí ${R.shares.map(x => x * 100 + ' %').join(', ')} pro první tři. Při shodě bodů se místa dělí rovným dílem.

# Zkušební kolo
První hrací den 26. 12. byl zkušební. Do tabulek, odměn ani bodů hráčů se nepočítá.

# Admin
Admin vidí tipy a sestavy i před začátkem zápasu a může je opravit. Každá taková změna je u tipu nebo sestavy označená i s původní hodnotou.`;
};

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

// Seznam uložený z dřívější verze: chybějící junioři se doplní a kdo má ještě původní cenu, dostane novou. Ceny upravené Adminem zůstanou.
function withJuniors(saved, all, old = {}) {
  if (!saved) return all;
  const fresh = Object.fromEntries(all.map(p => [p.id, p.price]));
  return [...saved.some(p => p.u20) ? [] : all.filter(p => p.u20), ...saved].map(p => old[p.id]?.includes(p.price) && fresh[p.id] ? { ...p, price: fresh[p.id] } : p);
}

async function load(store, data) {
  const [over, players, res] = await Promise.all([store.list('match:'), store.get('players'), store.list('res:')]);
  const o = Object.fromEntries(over.map(([k, v]) => [k.slice(6), v]));
  return { matches: data.MATCHES.map(m => ({ ...m, ...o[m.id] })).sort((a, b) => a.start.localeCompare(b.start)), players: withJuniors(players, data.PLAYERS, data.OLD_PRICES), results: Object.fromEntries(res.map(([k, v]) => [k.slice(4), v])) };
}

async function state(store, data, me, now) {
  const [base, us, ts, ls, ps, closed] = await Promise.all([load(store, data), store.list('user:'), store.list('tip:'), store.list('line:'), store.list('paid:'), store.get('closed')]);
  const [info, msgs, senior] = await Promise.all([store.get('info'), store.get('msgs'), store.get('senior')]);
  const users = us.filter(([, u]) => !u.admin).map(([, u]) => ({ id: u.id, name: u.name })).sort((a, b) => a.name.localeCompare(b.name, 'cs'));
  const tips = {}, lineups = {}, tipped = {}, edited = {}, caps = {};
  const start = Object.fromEntries(base.matches.map(m => [m.id, Date.parse(m.start)]));
  const lock = Object.fromEntries([...lineupDays(base.matches, true), ...lineupDays(base.matches, false)].map(d => [d, dayInfo(base.matches, d).lock]));
  // Cizí tipy a sestavy se posílají až po uzávěrce, Admin vidí všechny hned.
  for (const [k, v] of ts) {
    const [, m, u] = k.split(':');
    tipped[m] = (tipped[m] || 0) + 1;
    if (me.admin || u === me.id || now >= start[m]) (tips[m] ||= {})[u] = v;
  }
  for (const [k, v] of ls) {
    const [, d, u] = k.split(':');
    if (!me.admin && u !== me.id && !(now >= lock[d])) continue;
    (lineups[d] ||= {})[u] = v.ids;
    if (v.cap) (caps[d] ||= {})[u] = v.cap;
    if (v.admin) (edited[d] ||= {})[u] = { at: v.at, was: v.was, wasCap: v.wasCap };
  }
  return { now, me: { id: me.id, name: me.name, admin: !!me.admin, must: !!me.must }, closed: !!closed, senior: !!senior, info: info || defaultInfo(), msgs: msgs || [], users, ...base,
    // Dokud Admin nezapne MS 2027, nikdo z něj nic nevidí.
    ...!senior && { matches: base.matches.filter(m => m.u20), players: base.players.filter(p => p.u20) },
    tips, tipped, lineups, caps, edited, table: standings(users, base.matches, base.results, base.players, tips, lineups, Object.fromEntries(ps.map(([k, v]) => [k.slice(5), v])), caps) };
}

const STAT = { g: [0, 20], a1: [0, 20], a2: [0, 20], gpp: [0, 20], app: [0, 20], gsh: [0, 20], ash: [0, 20], p2: [0, 15], p4: [0, 5], p5: [0, 5], p10: [0, 5], ga: [0, 30], sv: [0, 150] };
function cleanStats(stats, m, players) {
  const out = {};
  for (const [id, s] of Object.entries(stats || {})) {
    const p = players.find(p => p.id === id);
    need(p && plays(p, m), `Hráč ${id} v zápase nehraje.`);
    out[id] = {};
    for (const k in STAT) if (s[k] != null) { need(int(s[k], ...STAT[k]), `${p.name}: neplatná hodnota ${k}.`); if (s[k]) out[id][k] = s[k]; }
    const n = k => out[id][k] || 0;
    need(n('gpp') + n('gsh') <= n('g'), `${p.name}: gólů v přesilovce a oslabení je víc než všech gólů.`);
    need(n('app') + n('ash') <= n('a1') + n('a2'), `${p.name}: asistencí v přesilovce a oslabení je víc než všech asistencí.`);
  }
  return out;
}

/**
 * Report po hracím dnu. Řádek zápasu je `id skóre` nebo `id DOM-HOS [skóre]`, skóre 5:1 nebo 3:2pp, pod ním hráči `id g1 a1=1 a2=1 p2=1 p5=1` (a1 a a2 jsou první a druhé asistence; z toho góly gpp=1 a asistence app=1 v přesilovce, gsh=1 a ash=1 v oslabení) trest 2+2 je p4=1, osobní trest 10 min nebo do konce utkání p10=1, a gólmani `id ga2 sv=23` (sv jsou zákroky).
 * Každý zápas se ukládá celý, takže opravený report stačí vložit znovu.
 */
export function parseReport(text, matches, players) {
  const out = [];
  String(text || '').split('\n').map(l => l.trim()).filter(Boolean).forEach((line, i) => {
    const [id, ...rest] = line.split(/\s+/), at = `Řádek ${i + 1}: `, m = matches.find(m => m.id === id);
    if (m) {
      const pair = rest[0]?.match(/^([A-Z]{3})-([A-Z]{3})$/), score = (pair ? rest[1] : rest[0])?.match(/^(\d+):(\d+)(pp)?$/);
      const x = { m: pair ? { ...m, home: pair[1], away: pair[2] } : m, pair: !!pair, stats: {} };
      need(rest.length === !!pair + !!score && rest.length, at + 'nerozumím zápasu.');
      need(TEAMS[x.m.home] && TEAMS[x.m.away] && x.m.home !== x.m.away, at + 'chybí týmy.');
      if (score) { x.h = +score[1]; x.a = +score[2]; if (score[3]) x.ot = true; checkOt(x); need(int(x.h, 0, 40) && int(x.a, 0, 40) && x.h !== x.a, at + 'neplatný výsledek.'); }
      need(!out.some(o => o.m.id === id), at + 'zápas je v reportu dvakrát.');
      return out.push(x);
    }
    const x = out.at(-1), p = players.find(p => p.id === id), s = {};
    need(p, at + `neznámý zápas nebo hráč ${id}.`);
    need(x && x.h != null, at + 'hráč nemá nad sebou zápas s výsledkem.');
    need(!x.stats[id], at + `${p.name} je u zápasu dvakrát.`);
    for (const part of rest) {
      const [, k, v] = part.match(/^(ga|g)(\d+)$/) || part.match(/^(a1|a2|gpp|app|gsh|ash|p2|p4|p5|p10|sv)=(\d+)$/) || [];
      need(k && !(k in s), at + `nerozumím „${part}“.`);
      s[k] = +v;
    }
    need(rest.length && (p.pos !== 'G' || 'ga' in s), at + `u hráče ${p.name} chybí čísla.`);
    x.stats[id] = s;
  });
  need(out.length, 'Report je prázdný.');
  return out.map(x => ({ ...x, stats: cleanStats(x.stats, x.m, players) }));
}

/** cfg: { admin: { name, pin } }, req: { path, body, token, ip, now }, vrací { status, body, token? } */
export async function handle(store, data, cfg, req) {
  try { return { status: 200, ...await route(store, data, cfg, req) }; }
  catch (e) { if (e instanceof Err) return { status: e.status, body: { error: e.message } }; throw e; }
}

function credentials(body) {
  const name = String(body.name || '').trim().replace(/\s+/g, ' '), pin = String(body.pin || '');
  need(name.length >= 2 && name.length <= 24 && !/[:<>]/.test(name), 'Jméno má mít 2 až 24 znaků.');
  need(pin.length >= 4 && pin.length <= 40, 'Heslo má mít aspoň 4 znaky.');
  return { name, pin, key: 'name:' + name.toLowerCase() };
}
async function addUser(store, { name, pin, key }, admin) {
  need((await store.list('user:')).length < MAX_USERS, 'Uživatelů už je moc.');
  const u = { id: rnd(8), name, admin, salt: rnd(16) };
  u.pin = await pinHash(store, u.salt, pin);
  need(await store.add(key, u.id), 'Tohle jméno už někdo má.', 409);
  await store.put('user:' + u.id, u);
  return u;
}
async function dropSessions(store, id, keep) {
  for (const [k, v] of await store.list('sess:')) if (v.uid === id && k !== keep) await store.del(k);
}

async function route(store, data, cfg, { path, body = {}, token, ip = '', now }) {
  const session = async u => {
    const t = rnd(32);
    await store.put('sess:' + await sha(t), { uid: u.id, exp: now + SESSION_DAYS * 864e5 });
    return { token: t, body: await state(store, data, u, now) };
  };
  // Účet Admin vznikne sám při prvním použití aplikace.
  const ensureAdmin = async () => { if (!await store.get(credentials(cfg.admin).key)) await addUser(store, credentials(cfg.admin), true).catch(e => { if (e.status !== 409) throw e; }); };
  if (path === 'register') {
    await ensureAdmin();
    need(!await store.get('closed'), 'Registrace je zavřená, napiš správci.', 403);
    return session(await addUser(store, credentials(body), false));
  }
  if (path === 'login') {
    await ensureAdmin();
    const { key, pin } = credentials(body), fk = ['ip:' + ip, key];
    await guard(store, fk, now);
    const id = await store.get(key), u = id && await store.get('user:' + id);
    if (!u || u.pin !== await pinHash(store, u.salt, pin)) await fail(store, fk, now, 'Jméno nebo heslo nesedí.');
    await store.del('fail:' + key);
    return session(u);
  }

  const sk = token && 'sess:' + await sha(token), s = sk && await store.get(sk);
  const me = s && s.exp > now && await store.get('user:' + s.uid);
  need(me, 'Přihlas se.', 401);

  if (path === 'logout') { await store.del(sk); return { token: '', body: {} }; }
  if (path === 'state') return { body: await state(store, data, me, now) };

  if (path === 'password') {
    await guard(store, ['pw:' + me.id], now);
    if (!me.must && me.pin !== await pinHash(store, me.salt, String(body.old || ''))) await fail(store, ['pw:' + me.id], now, 'Současné heslo nesedí.');
    me.pin = await pinHash(store, me.salt, credentials({ name: me.name, pin: body.pin }).pin);
    delete me.must;
    await store.put('user:' + me.id, me);
    await dropSessions(store, me.id, sk);
    return { body: await state(store, data, me, now) };
  }

  need(!me.must, 'Nejdřív si nastav nové heslo.', 403);

  const { matches, players, results } = await load(store, data);
  const match = () => { const m = matches.find(m => m.id === body.match); need(m, 'Neznámý zápas.'); return m; };

  if (path === 'tip' || path === 'lineup') need(!me.admin, 'Admin nehraje. Zaregistruj si vlastní účet.', 403);
  if (path === 'tip') {
    const m = match();
    need(m.home === 'CZE' || m.away === 'CZE', 'Tipují se jen zápasy Česka.');
    need(now < Date.parse(m.start), 'Zápas už začal.', 409);
    need(int(body.h, 0, 30) && int(body.a, 0, 30), 'Zadej počet gólů.');
    need(body.h !== body.a, 'Hokej remízou nekončí. Tipni výsledek včetně prodloužení a nájezdů.');
    checkOt(body);
    await store.put(`tip:${m.id}:${me.id}`, { h: body.h, a: body.a, ...body.ot && { ot: true } });
  } else if (path === 'lineup') {
    need(matches.some(m => dayOf(m) === body.day), 'V tento den se nehraje.');
    const info = dayInfo(matches, body.day);
    need(now < info.lock, 'První zápas dne už začal, sestava je zamčená.', 409);
    const e = checkLineup(body.ids, players, info, body.cap);
    need(!e, e);
    await store.put(`line:${body.day}:${me.id}`, { ids: body.ids, ...body.cap && { cap: body.cap } });
  } else {
    need(me.admin, 'Tohle může jen správce.', 403);
    if (path === 'admin/result') {
      const m = match();
      need(m.home && m.away, 'Nejdřív doplň týmy.');
      if (body.clear) await store.del('res:' + m.id);
      else {
        need(int(body.h, 0, 40) && int(body.a, 0, 40) && body.h !== body.a, 'Zadej konečný výsledek, remíza není možná.');
        checkOt(body);
        await store.put('res:' + m.id, { h: body.h, a: body.a, ...body.ot && { ot: true }, stats: body.stats ? cleanStats(body.stats, m, players) : results[m.id]?.stats || {} });
      }
    } else if (path === 'admin/report') {
      for (const x of parseReport(body.text, matches, players)) {
        if (x.pair) await store.put('match:' + x.m.id, { home: x.m.home, away: x.m.away, start: x.m.start });
        if (x.h != null) await store.put('res:' + x.m.id, { h: x.h, a: x.a, ...x.ot && { ot: true }, stats: x.stats });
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
        const [team, pos, name, price, cup] = l.split(';').map(x => x.trim()), n = Number((price || '').replace(',', '.'));
        need(TEAMS[team] && RULES.slots[pos] && name && n > 0 && n <= 100 && (!cup || cup === 'U20'), `Řádek ${i + 1}: čekám TÝM;G/D/F;Jméno;cena, u juniorů ještě ;U20.`);
        return player({ team, pos, name, price: n }, !!cup);
      });
      need(list.length, 'Soupiska je prázdná.');
      need(new Set(list.map(p => p.id)).size === list.length, 'Některý hráč je v seznamu dvakrát.');
      // Hráči s body nebo v něčí sestavě nesmí ze soupisky zmizet, přišli by zpětně o body.
      const used = new Set([...(await store.list('line:')).flatMap(([, v]) => v.ids), ...Object.values(results).flatMap(r => Object.keys(r.stats || {}))]);
      const have = new Set(list.map(p => p.id));
      // Turnaj, který v seznamu vůbec není (třeba skryté MS 2027), zůstane beze změny.
      const whole = u20 => !list.some(p => !!p.u20 === u20);
      await store.put('players', [...list, ...players.filter(p => !have.has(p.id) && (used.has(p.id) || whole(!!p.u20)))]);
    } else if (path === 'admin/registration') {
      if (body.closed) await store.put('closed', true); else await store.del('closed');
    } else if (path === 'admin/player') {
      const f = { team: body.team, pos: body.pos, name: String(body.name || '').trim(), price: Number(body.price) };
      need(TEAMS[f.team] && RULES.slots[f.pos] && f.name && f.name.length <= 60 && f.price > 0 && f.price <= 100, 'Vyplň tým, pozici, jméno a cenu do 100 milionů.');
      // Upravený hráč si nechává původní id, aby sestavy a body zůstaly u něj.
      const old = body.id && players.find(x => x.id === body.id), p = old ? { ...old, ...f } : player(f, !!body.u20);
      need(old || !players.some(x => x.id === p.id), 'Tenhle hráč už na soupisce je.', 409);
      await store.put('players', old ? players.map(x => x.id === p.id ? p : x) : [...players, p]);
    } else if (path === 'admin/player-remove') {
      need(players.some(p => p.id === body.id), 'Neznámý hráč.');
      need(!(await store.list('line:')).some(([, v]) => v.ids.includes(body.id)) && !Object.values(results).some(r => r.stats?.[body.id]), 'Hráč už je v něčí sestavě nebo má body, smazat nejde.', 409);
      await store.put('players', players.filter(p => p.id !== body.id));
    } else if (path === 'admin/tip' || path === 'admin/lineup') {
      // Zásah Admina se ukládá s příznakem a původní hodnotou, uživatel to u svého tipu nebo sestavy uvidí.
      const u = await store.get('user:' + body.user);
      need(u && !u.admin, 'Neznámý uživatel.');
      let k, v, old;
      if (path === 'admin/tip') {
        const m = match();
        need(m.home === 'CZE' || m.away === 'CZE', 'Tipují se jen zápasy Česka.');
        need(int(body.h, 0, 30) && int(body.a, 0, 30) && body.h !== body.a, 'Zadej počet gólů, remíza není možná.');
        checkOt(body);
        old = await store.get(k = `tip:${m.id}:${u.id}`);
        v = { h: body.h, a: body.a, ...body.ot && { ot: true } };
        need(!old || !isHit(old, v), 'Tip je stejný jako dosud.');
        v.was = old?.admin ? old.was : old && { h: old.h, a: old.a, ...old.ot && { ot: true } };
      } else {
        need(matches.some(m => dayOf(m) === body.day), 'V tento den se nehraje.');
        const e = checkLineup(body.ids, players, dayInfo(matches, body.day), body.cap);
        need(!e, e);
        old = await store.get(k = `line:${body.day}:${u.id}`);
        need(!old || [...old.ids].sort().join() !== [...body.ids].sort().join() || (old.cap || '') !== (body.cap || ''), 'Sestava je stejná jako dosud.');
        const orig = old?.admin ? { was: old.was, wasCap: old.wasCap } : { was: old?.ids, wasCap: old?.cap };
        v = { ids: body.ids, ...body.cap && { cap: body.cap }, ...orig };
      }
      await store.put(k, { ...v, was: v.was || null, admin: true, at: now });
    } else if (path === 'admin/senior') {
      if (body.on) await store.put('senior', true); else await store.del('senior');
    } else if (path === 'admin/info') {
      const text = String(body.text || '').trim();
      need(text.length <= 8000, 'Text je moc dlouhý.');
      if (text) await store.put('info', text); else await store.del('info');
    } else if (path === 'admin/message') {
      const text = String(body.text || '').trim();
      need(text && text.length <= 1000, 'Napiš zprávu do 1000 znaků.');
      await store.put('msgs', [{ id: rnd(6), at: now, text }, ...await store.get('msgs') || []].slice(0, 20));
    } else if (path === 'admin/message-remove') {
      await store.put('msgs', (await store.get('msgs') || []).filter(x => x.id !== body.id));
    } else if (path === 'admin/paid') {
      need(await store.get('user:' + body.user) && COMPS.includes(body.comp), 'Neznámý uživatel nebo soutěž.');
      await store.put('paid:' + body.user, { ...await store.get('paid:' + body.user), [body.comp]: !!body.on });
    } else if (path === 'admin/remove') {
      const u = await store.get('user:' + body.user);
      need(u && !u.admin, 'Neznámý uživatel.');
      await store.del('user:' + u.id);
      await store.del('paid:' + u.id);
      await store.del('name:' + u.name.toLowerCase());
      await dropSessions(store, u.id);
      for (const p of ['tip:', 'line:']) for (const [k] of await store.list(p)) if (k.endsWith(':' + u.id)) await store.del(k);
    } else if (path === 'admin/reset') {
      // Admin heslo nevidí: dostane jen dočasné, které si uživatel po přihlášení musí změnit.
      const u = await store.get('user:' + body.user);
      need(u && !u.admin, 'Neznámý uživatel.');
      const temp = [...crypto.getRandomValues(new Uint8Array(8))].map(x => 'abcdefghkmnpqrstuvwxyz23456789'[x % 30]).join('');
      u.pin = await pinHash(store, u.salt, temp);
      u.must = true;
      await store.put('user:' + u.id, u);
      await store.del('fail:name:' + u.name.toLowerCase());
      await dropSessions(store, u.id);
      return { body: { ...await state(store, data, me, now), temp: { name: u.name, pin: temp } } };
    } else throw new Err(404, 'Neznámá adresa.');
  }
  return { body: await state(store, data, me, now) };
}
