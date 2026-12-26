# Tipovačka

Vite + Vercel + Supabase, vše v kořeni repozitáře.

- `index.html`, `app.js`, `style.css` obrazovky
- `core.js` pravidla, bodování a kontrola uzávěrek (běží na serveru)
- `data.js` program, hráči a ceny
- `server.js` přijímá požadavky a ukládá do Supabase; `api/app.js` je jeho vstup a obsahuje jediný řádek: `export { default } from '../server.js';`
- `supabase.sql` založení tabulky

Proměnné ve Vercelu: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`.

Uživatelé se registrují sami. Účet Admin vznikne sám při první registraci nebo přihlášení, výchozí heslo je v `server.js`; po změně v aplikaci už neplatí.
