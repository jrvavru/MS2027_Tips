// Server: přijme požadavek z aplikace, ověří pravidla v core.js a uloží do Supabase.
import { handle } from './core.js';
import * as data from './data.js';

// Ukládání do tabulky tipovacka v Supabase. Tajný klíč zná jen server, prohlížeč se do databáze nedostane.
const PAGE = 1000;

// Chyba nastavení: text je bezpečné ukázat, hodnoty klíčů v něm nikdy nejsou.
class Setup extends Error {}
// Hodnoty se poznají i podle obsahu, takže nevadí překlep v názvu proměnné ani prohozené hodnoty.
const isUrl = v => /^https:\/\/[a-z0-9]+\.supabase\.co(\/|$)/.test(v) || /^http:\/\/127\./.test(v);
function config(env) {
  const all = Object.entries(env).map(([k, v]) => [k, String(v ?? '').trim().replace(/^["']|["']$/g, '')]);
  const named = k => all.find(([n]) => n === k)?.[1] || '';
  return {
    url: [named('SUPABASE_URL'), ...all.map(([, v]) => v)].find(isUrl),
    key: all.find(([, v]) => v.startsWith('sb_secret_'))?.[1] || named('SUPABASE_SECRET_KEY') || named('SUPABASE_SERVICE_ROLE_KEY'),
  };
}
/** Popis jen z názvů proměnných, hodnoty se nikdy nevypisují. */
function missing(env, url, key) {
  const what = [!url && 'adresu https://něco.supabase.co', !key && 'tajný klíč sb_secret_'].filter(Boolean).join(' ani ');
  const names = Object.keys(env).filter(k => /supa/i.test(k)), where = env.VERCEL_PROJECT_PRODUCTION_URL;
  return `Server nevidí ${what}. Projekt: ${where || 'neznámý'}, prostředí: ${env.VERCEL_ENV || 'neznámé'}, nalezené proměnné: ${names.join(', ') || 'žádné'}.`;
}
function isPublic(key) {
  if (key.startsWith('sb_publishable_')) return true;
  try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'anon'; } catch { return false; }
}
function reason(status, text) {
  if (/PGRST205|42P01/.test(text)) return 'V Supabase chybí tabulka tipovacka. Spusť v SQL Editoru připravené SQL.';
  if (/42501/.test(text)) return 'Tabulka tipovacka nemá nastavená práva. Spusť v SQL Editoru znovu připravené SQL.';
  if (status === 401 || status === 403) return 'Supabase odmítla klíč. Zkontroluj SUPABASE_SECRET_KEY ve Vercelu a dej Redeploy.';
}

export function store(env = process.env, fetcher = fetch) {
  const { url, key } = config(env);
  if (!url || !key) throw new Setup(missing(env, url, key));
  if (isPublic(key)) throw new Setup('V SUPABASE_SECRET_KEY je veřejný klíč. Patří tam tajný, začíná sb_secret_. Pak dej Redeploy.');
  const base = url.replace(/\/+(rest\/v1\/*)?$/, '') + '/rest/v1/tipovacka';
  // Nové klíče sb_secret_ patří jen do apikey; starý service_role je JWT a chce i Authorization.
  const auth = { apikey: key, ...key.startsWith('eyJ') && { authorization: 'Bearer ' + key } };
  const call = async (method, query, body, prefer) => {
    let r;
    try { r = await fetcher(base + query, { method, headers: { ...auth, 'content-type': 'application/json', ...prefer && { prefer } }, body: body && JSON.stringify(body) }); }
    catch (e) { console.error(e); throw new Setup('Supabase neodpovídá. Zkontroluj SUPABASE_URL a jestli projekt není pozastavený.'); }
    const t = await r.text();
    if (!r.ok) {
      const why = reason(r.status, t);
      console.error(`Supabase ${r.status}: ${t}`);
      throw why ? new Setup(why) : new Error(`Supabase ${r.status}`);
    }
    return t ? JSON.parse(t) : null;
  };
  const eq = k => '?k=eq.' + encodeURIComponent(k);
  return {
    get: async k => (await call('GET', eq(k) + '&select=v'))[0]?.v ?? null,
    put: (k, v) => call('POST', '?on_conflict=k', { k, v }, 'resolution=merge-duplicates,return=minimal'),
    // false, když klíč už existuje: rozhoduje databáze, takže tip nejde přepsat ani dvěma požadavky naráz.
    add: async (k, v) => (await call('POST', '?on_conflict=k', { k, v }, 'resolution=ignore-duplicates,return=representation')).length > 0,
    del: k => call('DELETE', eq(k), null, 'return=minimal'),
    list: async prefix => {
      const out = [];
      for (let page; !page || page.length === PAGE;) {
        page = await call('GET', `?k=like.${encodeURIComponent(prefix)}*&select=k,v&order=k&limit=${PAGE}&offset=${out.length}`);
        out.push(...page.map(r => [r.k, r.v]));
      }
      return out;
    },
  };
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  // Denní volání z vercel.json, aby Supabase zdarma databázi neuspala. Chce několik dotazů denně, proto jich je víc.
  if (req.method === 'GET') {
    try { const db = store(); for (const k of ['user:', 'match:', 'res:', 'tip:', 'line:']) await db.list(k); return res.status(200).json({ ok: true }); }
    catch (e) { console.error(e); return res.status(500).json({ ok: false, error: e instanceof Setup ? e.message : 'Databáze neodpovídá.' }); }
  }
  // JSON hlavička a SameSite cookie: cizí stránka nemůže poslat požadavek za přihlášeného.
  if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return res.status(405).json({ error: 'Jen POST s JSON.' });
  try {
    const { path, body } = req.body || {};
    const r = await handle(store(), data, { admin: { name: 'Admin', pin: 'Admin-2026' } }, {
      path, body: body && typeof body === 'object' ? body : {}, now: Date.now(),
      token: req.headers.cookie?.match(/(?:^|; )s=([0-9a-f]+)/)?.[1],
      ip: String(req.headers['x-real-ip'] || ''),
    });
    if (r.token !== undefined) res.setHeader('set-cookie', `s=${r.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${r.token ? 200 * 86400 : 0}${process.env.VERCEL ? '; Secure' : ''}`);
    return res.status(r.status).json(r.body);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: e instanceof Setup ? e.message : 'Chyba serveru, zkus to znovu.' });
  }
}
