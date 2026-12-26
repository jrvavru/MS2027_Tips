create table if not exists public.tipovacka (k text primary key, v jsonb not null);
alter table public.tipovacka enable row level security;
revoke all on public.tipovacka from anon, authenticated;
grant select, insert, update, delete on public.tipovacka to service_role;
