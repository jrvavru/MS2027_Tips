// Server: přijme požadavek z aplikace, ověří pravidla v core.js a uloží do Supabase.
import { handle } from './core.js';
import * as data from './data.js';

// Ukládání do tabulky tipovacka v Supabase. Tajný klíč zná jen server, prohlížeč se do databáze nedostane.
const PAGE = 1000;

export function store(env = process.env, fetcher = fetch) {
  const key = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!env.SUPABASE_URL || !key) throw new Error('Chybí SUPABASE_URL nebo SUPABASE_SECRET_KEY.');
  const base = env.SUPABASE_URL.trim().replace(/\/+(rest\/v1\/*)?$/, '') + '/rest/v1/tipovacka';
  // Nové klíče sb_secret_ patří jen do apikey; starý service_role je JWT a chce i Authorization.
  const auth = { apikey: key.trim(), ...key.trim().startsWith('eyJ') && { authorization: 'Bearer ' + key.trim() } };
  const call = async (method, query, body, prefer) => {
    const r = await fetcher(base + query, { method, headers: { ...auth, 'content-type': 'application/json', ...prefer && { prefer } }, body: body && JSON.stringify(body) });
    if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
    const t = await r.text();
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
  // Denní dotaz z vercel.json, aby Supabase zdarma databázi neuspala.
  if (req.method === 'GET') {
    try { await store().get('pepper'); return res.status(200).json({ ok: true }); }
    catch (e) { console.error(e); return res.status(500).json({ ok: false, error: 'Databáze neodpovídá, zkontroluj proměnné a tabulku.' }); }
  }
  // JSON hlavička a SameSite cookie: cizí stránka nemůže poslat požadavek za přihlášeného.
  if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return res.status(405).json({ error: 'Jen POST s JSON.' });
  try {
    const { path, body } = req.body || {};
    const r = await handle(store(), data, { join: process.env.JOIN_CODE?.trim(), admin: process.env.ADMIN_CODE?.trim() }, {
      path, body: body && typeof body === 'object' ? body : {}, now: Date.now(),
      token: req.headers.cookie?.match(/(?:^|; )s=([0-9a-f]+)/)?.[1],
      ip: String(req.headers['x-real-ip'] || ''),
    });
    if (r.token !== undefined) res.setHeader('set-cookie', `s=${r.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${r.token ? 200 * 86400 : 0}${process.env.VERCEL ? '; Secure' : ''}`);
    return res.status(r.status).json(r.body);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Chyba serveru, zkus to znovu.' });
  }
}
