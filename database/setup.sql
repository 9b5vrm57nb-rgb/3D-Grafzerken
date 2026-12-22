-- Database voor de Grafmonument-editor (Supabase / PostgreSQL).
-- Plak dit hele bestand in Supabase > SQL Editor en klik op Run.
-- Opnieuw uitvoeren kan geen kwaad: bestaande gegevens blijven staan.

-- ---------- Medewerkers: wie mag erin ----------
create table if not exists public.medewerkers (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null default '',
  naam       text not null default '',
  actief     boolean not null default false,   -- pas toegang als dit aangevinkt is
  aangemaakt timestamptz not null default now()
);

-- ---------- Gegevens ----------
create table if not exists public.stenen (         -- eigen steensoorten van het team, met foto
  id text primary key check (id ~ '^[A-Za-z0-9]{1,40}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 600000),
  bijgewerkt timestamptz not null default now()
);
create table if not exists public.instellingen (   -- kleuren, naam van het atelier, standaardstenen
  id text primary key check (id in ('general', 'colors', 'stones')),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 600000),
  bijgewerkt timestamptz not null default now()
);
create table if not exists public.zerken (         -- "Veelgebruikte zerken", gedeeld met het team
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 600000),
  bijgewerkt timestamptz not null default now()
);
create table if not exists public.ontwerpen (      -- "Mijn ontwerpen", privé per medewerker
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  eigenaar uuid default auth.uid() references auth.users (id) on delete set null,
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 600000),
  bijgewerkt timestamptz not null default now()
);
create index if not exists ontwerpen_eigenaar on public.ontwerpen (eigenaar);

-- ---------- Hulpfuncties ----------
create schema if not exists intern;
grant usage on schema intern to anon, authenticated;

create or replace function intern.is_actief() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.medewerkers where id = (select auth.uid()) and actief) $$;

create or replace function intern.zet_bijgewerkt() returns trigger
language plpgsql set search_path = ''
as $$ begin new.bijgewerkt := now(); return new; end $$;

-- Elke nieuwe gebruiker komt in "medewerkers", zonder toegang. De beheerder vinkt "actief" aan
-- in Supabase > Table Editor > medewerkers. Zo krijgt niemand toegang door zich zelf te registreren.
create or replace function intern.nieuwe_gebruiker() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.medewerkers (id, email, naam)
  values (new.id, coalesce(new.email, ''), split_part(coalesce(new.email, ''), '@', 1))
  on conflict (id) do nothing;
  return new;
end $$;
revoke all on function intern.nieuwe_gebruiker() from public;

-- Voegt een wijziging samen met wat er al staat, ook in geneste velden.
create or replace function intern.samenvoegen(a jsonb, b jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare k text; v jsonb;
begin
  if jsonb_typeof(a) is distinct from 'object' or jsonb_typeof(b) is distinct from 'object' then return b; end if;
  for k, v in select * from jsonb_each(b) loop
    a := jsonb_set(a, array[k], intern.samenvoegen(a -> k, v), true);
  end loop;
  return a;
end $$;

-- Draait met de rechten van de gebruiker zelf, dus de regels hieronder blijven gelden.
create or replace function public.document_bijwerken(tabel text, doc_id text, patch jsonb) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare uit jsonb;
begin
  if tabel not in ('stenen', 'instellingen', 'zerken', 'ontwerpen') then
    raise exception 'onbekende tabel' using errcode = '42501';
  end if;
  execute format('update public.%I set data = intern.samenvoegen(data, $1) where id = $2 returning data', tabel)
    into uit using patch, doc_id;
  if uit is null then raise exception 'niet gevonden' using errcode = 'P0002'; end if;
  return uit;
end $$;
revoke all on function public.document_bijwerken(text, text, jsonb) from public, anon;
grant execute on function public.document_bijwerken(text, text, jsonb) to authenticated;

-- ---------- Triggers ----------
drop trigger if exists grafmonument_nieuwe_gebruiker on auth.users;
create trigger grafmonument_nieuwe_gebruiker after insert on auth.users
  for each row execute function intern.nieuwe_gebruiker();

do $$ declare t text; begin
  foreach t in array array['stenen', 'instellingen', 'zerken', 'ontwerpen'] loop
    execute format('drop trigger if exists bijgewerkt on public.%I', t);
    execute format('create trigger bijgewerkt before update on public.%I for each row execute function intern.zet_bijgewerkt()', t);
  end loop;
end $$;

-- Gebruikers die al bestonden voor dit script liep
insert into public.medewerkers (id, email, naam)
  select id, coalesce(email, ''), split_part(coalesce(email, ''), '@', 1) from auth.users
  on conflict (id) do nothing;

-- ---------- Rechten (Row Level Security) ----------
alter table public.medewerkers  enable row level security;
alter table public.stenen       enable row level security;
alter table public.instellingen enable row level security;
alter table public.zerken       enable row level security;
alter table public.ontwerpen    enable row level security;

revoke all on public.medewerkers, public.stenen, public.instellingen, public.zerken, public.ontwerpen from anon, authenticated;
grant select on public.stenen, public.instellingen to anon;   -- nodig om een deellink met eigen stenen juist te tonen
grant select on public.medewerkers to authenticated;
grant select, insert, update, delete on public.stenen, public.instellingen, public.zerken, public.ontwerpen to authenticated;

drop policy if exists lezen on public.medewerkers;
create policy lezen on public.medewerkers for select to authenticated
  using (id = (select auth.uid()) or (select intern.is_actief()));

drop policy if exists iedereen_leest on public.stenen;
create policy iedereen_leest on public.stenen for select to anon, authenticated using (true);
drop policy if exists iedereen_leest on public.instellingen;
create policy iedereen_leest on public.instellingen for select to anon, authenticated using (true);

drop policy if exists team on public.stenen;
create policy team on public.stenen for all to authenticated
  using ((select intern.is_actief())) with check ((select intern.is_actief()));
drop policy if exists team on public.instellingen;
create policy team on public.instellingen for all to authenticated
  using ((select intern.is_actief())) with check ((select intern.is_actief()));
drop policy if exists team on public.zerken;
create policy team on public.zerken for all to authenticated
  using ((select intern.is_actief())) with check ((select intern.is_actief()));

drop policy if exists eigen on public.ontwerpen;
create policy eigen on public.ontwerpen for all to authenticated
  using (eigenaar = (select auth.uid()) and (select intern.is_actief()))
  with check (eigenaar = (select auth.uid()) and (select intern.is_actief()));

-- ---------- Live meekijken: wijzigingen van collega's verschijnen meteen ----------
do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['stenen', 'instellingen', 'zerken', 'ontwerpen'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
