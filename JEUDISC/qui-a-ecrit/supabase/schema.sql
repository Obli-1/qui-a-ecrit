-- « Qui a écrit cette merde ?? » : serveur de jeu Supabase.
-- À coller une fois dans l'éditeur SQL du projet Supabase, puis « Run ». Peut être relancé sans perte.
--
-- Principe : toutes les données sont dans le schéma « jeu », que l'API publique n'expose pas.
-- Le navigateur n'a accès qu'aux fonctions public.jeu_*, qui vérifient la clé animateur ou le
-- jeton joueur, puis ne renvoient l'auteur d'un message qu'une fois la manche révélée.

create schema if not exists jeu;
revoke all on schema jeu from public;

create table if not exists jeu.admins (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists jeu.packs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references jeu.admins on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  is_demo boolean not null default false,
  updated_at timestamptz not null default now()
);
create table if not exists jeu.authors (
  id uuid primary key default gen_random_uuid(),
  pack_id uuid not null references jeu.packs on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  avatar text,
  position int not null default 0
);
create unique index if not exists authors_name on jeu.authors (pack_id, lower(name));
-- Images, GIF et vidéos, rangés par morceaux de 1 Mo.
create table if not exists jeu.media (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references jeu.admins on delete cascade,
  type text not null check (type in ('image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm')),
  size int not null check (size between 1 and 12582912),
  created_at timestamptz not null default now()
);
create table if not exists jeu.media_chunks (
  media_id uuid not null references jeu.media on delete cascade,
  n int not null check (n between 0 and 11),
  data bytea not null,
  primary key (media_id, n)
);
create table if not exists jeu.messages (
  id uuid primary key default gen_random_uuid(),
  pack_id uuid not null references jeu.packs on delete cascade,
  author_id uuid references jeu.authors on delete set null,
  content text not null default '' check (char_length(content) <= 2000),
  alias text not null check (char_length(alias) between 1 and 40),
  seed int not null default 0,
  position int not null default 0
);
create index if not exists messages_pack on jeu.messages (pack_id, position);
create table if not exists jeu.games (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z2-9]{6}$'),
  admin_id uuid not null references jeu.admins on delete cascade,
  pack_id uuid references jeu.packs on delete set null,
  pack_name text not null default '',
  status text not null default 'lobby' check (status in ('lobby','voting','reveal','finished')),
  rounds int not null, points int not null, timer int, random boolean not null, choices int,
  current int not null default 0,
  match int not null default 1,
  played uuid[] not null default '{}',
  host_seen timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create table if not exists jeu.game_authors (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references jeu.games on delete cascade,
  source_id uuid, name text not null, avatar text, position int not null
);
create index if not exists game_authors_game on jeu.game_authors (game_id, position);
create table if not exists jeu.rounds (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references jeu.games on delete cascade,
  number int not null,
  content text not null, alias text not null, seed int not null,
  author_id uuid not null,
  options uuid[] not null,
  starts_at timestamptz, ends_at timestamptz, revealed_at timestamptz,
  pct int not null default 0,
  unique (game_id, number)
);
create table if not exists jeu.players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references jeu.games on delete cascade,
  token_hash text not null unique,
  nickname text not null check (char_length(nickname) between 1 and 18),
  seed int not null default 0,
  spectator boolean not null default false,
  bot boolean not null default false,
  score int not null default 0, correct int not null default 0, seen int not null default 0,
  has_left boolean not null default false, replay boolean not null default false,
  last_seen timestamptz not null default now(),
  joined_at timestamptz not null default now()
);
alter table jeu.players add column if not exists avatar text;   -- photo Discord, si le joueur s'est connecté
create unique index if not exists players_nick on jeu.players (game_id, lower(nickname));
create table if not exists jeu.votes (
  round_id uuid not null references jeu.rounds on delete cascade,
  player_id uuid not null references jeu.players on delete cascade,
  choice uuid not null,
  correct boolean not null default false, points int not null default 0,
  created_at timestamptz not null default now(),
  primary key (round_id, player_id)          -- un seul vote par manche, garanti par la base
);
create index if not exists votes_player on jeu.votes (player_id);

alter table jeu.messages add column if not exists media_id uuid references jeu.media on delete set null;
alter table jeu.messages add column if not exists duration int not null default 0;
alter table jeu.rounds add column if not exists media_id uuid references jeu.media on delete set null;
alter table jeu.rounds add column if not exists duration int not null default 0;
create index if not exists messages_media on jeu.messages (media_id);
create index if not exists rounds_media on jeu.rounds (media_id);
-- Les premières versions rangeaient les images en texte dans la colonne « image » : on les reprend.
do $$ declare r record; i uuid; b bytea; begin
  if exists (select 1 from information_schema.columns where table_schema = 'jeu' and table_name = 'messages' and column_name = 'image') then
    for r in execute 'select ''messages'' t, m.id, m.image, p.admin_id from jeu.messages m join jeu.packs p on p.id = m.pack_id where m.image is not null
      union all select ''rounds'', x.id, x.image, g.admin_id from jeu.rounds x join jeu.games g on g.id = x.game_id where x.image is not null' loop
      b := decode(split_part(r.image, ',', 2), 'base64');
      insert into jeu.media (admin_id, type, size) values (r.admin_id, substring(r.image from '^data:([a-z]+/[a-z]+);'), octet_length(b)) returning id into i;
      insert into jeu.media_chunks values (i, 0, b);
      execute format('update jeu.%I set media_id = $1 where id = $2', r.t) using i, r.id;
    end loop;
    execute 'alter table jeu.messages drop column image'; execute 'alter table jeu.rounds drop column if exists image';
  end if;
end $$;

-- Seule table publique : un compteur par partie, pour prévenir les écrans en temps réel.
create table if not exists public.jeu_signal (
  game_id uuid primary key references jeu.games on delete cascade,
  version bigint not null default 1
);
alter table public.jeu_signal enable row level security;
drop policy if exists "lecture du signal" on public.jeu_signal;
create policy "lecture du signal" on public.jeu_signal for select to anon, authenticated using (true);
revoke all on public.jeu_signal from anon, authenticated;
grant select on public.jeu_signal to anon, authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'jeu_signal')
  then alter publication supabase_realtime add table public.jeu_signal; end if;
end $$;

-- Deuxième verrou : même si le schéma « jeu » était exposé un jour, aucune ligne ne serait lisible.
do $$ declare t text; begin
  foreach t in array array['admins','packs','authors','media','media_chunks','messages','games','game_authors','rounds','players','votes'] loop
    execute format('alter table jeu.%I enable row level security', t);
  end loop;
end $$;

-- ===================== Fonctions internes =====================
create or replace function jeu.fail(msg text, code text) returns void language plpgsql as $$
begin raise exception using errcode = 'P0001', message = msg, hint = code; end $$;

create or replace function jeu.hash(t text) returns text language sql immutable as
$$ select encode(sha256(convert_to(coalesce(t, ''), 'UTF8')), 'hex') $$;

create or replace function jeu.secret() returns text language sql volatile as
$$ select substr(encode(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())), 'hex'), 1, 36) $$;

create or replace function jeu.ms(t timestamptz) returns bigint language sql immutable as
$$ select (extract(epoch from t) * 1000)::bigint $$;

create or replace function jeu.good_image(t text, max_len int) returns boolean language sql immutable as
$$ select t is null or (length(t) <= max_len and t ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$') $$;

create or replace function jeu.admin(p_key text) returns uuid language plpgsql stable set search_path = '' as $$
declare a uuid;
begin
  select id into a from jeu.admins where key_hash = jeu.hash(p_key);
  if a is null then perform jeu.fail('Clé animateur inconnue.', 'BAD_KEY'); end if;
  return a;
end $$;

create or replace function jeu.own_pack(p_key text, p_pack uuid) returns uuid language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from jeu.packs where id = p_pack and admin_id = jeu.admin(p_key)) then
    perform jeu.fail('Cette sélection n''existe plus.', 'BAD_INPUT'); end if;
  return p_pack;
end $$;

create or replace function jeu.bump(p_game uuid) returns void language sql set search_path = '' as
$$ insert into public.jeu_signal (game_id) values (p_game)
   on conflict (game_id) do update set version = public.jeu_signal.version + 1 $$;

create or replace function jeu.open_round(p_game uuid, n int) returns void language plpgsql set search_path = '' as $$
declare t int; r jeu.rounds; s timestamptz;
begin
  select * into r from jeu.rounds where game_id = p_game and number = n;
  -- Première manche avec média : un peu plus d'avance pour le charger. Une vidéo allonge le chronomètre de sa durée.
  s := now() + make_interval(secs => 3.5 + case when n = 1 and r.media_id is not null then 2.5 else 0 end);
  update jeu.games set current = n, status = 'voting' where id = p_game returning timer into t;
  update jeu.rounds set starts_at = s, ends_at = case when t is null then null else s + make_interval(secs => t + r.duration) end
   where game_id = p_game and number = n;
end $$;

-- À appeler avec la ligne de jeu.games verrouillée.
create or replace function jeu.reveal(p_game uuid) returns void language plpgsql set search_path = '' as $$
declare g jeu.games; r jeu.rounds; active int; good int;
begin
  select * into g from jeu.games where id = p_game;
  if g.status <> 'voting' then return; end if;
  select * into r from jeu.rounds where game_id = g.id and number = g.current;
  update jeu.votes v set correct = (v.choice = r.author_id), points = case when v.choice = r.author_id then g.points else 0 end
   where v.round_id = r.id;
  update jeu.players p set score = p.score + v.points, correct = p.correct + v.correct::int
    from jeu.votes v where v.round_id = r.id and v.player_id = p.id;
  update jeu.players set seen = seen + 1 where game_id = g.id and not spectator and not has_left;
  get diagnostics active = row_count;
  select count(*) into good from jeu.votes where round_id = r.id and correct;
  update jeu.rounds set revealed_at = now(), pct = case when active > 0 then least(100, round(100.0 * good / active)) else 0 end where id = r.id;
  update jeu.games set status = 'reveal' where id = g.id;
  perform jeu.bump(g.id);
end $$;

-- Fait avancer la manche si besoin : votes des bots, fin du chronomètre, tout le monde a voté.
create or replace function jeu.tick(p_game uuid) returns void language plpgsql set search_path = '' as $$
declare g jeu.games; r jeu.rounds; added int; waiting int; votes int;
begin
  select * into g from jeu.games where id = p_game;
  if g.status is distinct from 'voting' then return; end if;
  select * into r from jeu.rounds where game_id = g.id and number = g.current;
  if now() < r.starts_at then return; end if;
  select * into g from jeu.games where id = p_game for update;
  if g.status <> 'voting' or g.current <> r.number then return; end if;

  insert into jeu.votes (round_id, player_id, choice)
  select r.id, p.id, case when random() < 0.45 then r.author_id
      else r.options[1 + floor(random() * array_length(r.options, 1))::int] end
    from jeu.players p
   where p.game_id = g.id and p.bot
     and now() >= r.starts_at + make_interval(secs => r.duration + 1.5
         + (abs(hashtext(p.id::text || r.id::text)::bigint) % 100) / 100.0 * greatest(1, least(9, coalesce(g.timer, 12) - 3)))
  on conflict do nothing;
  get diagnostics added = row_count;

  select count(*) into votes from jeu.votes where round_id = r.id;
  select count(*) into waiting from jeu.players p
   where p.game_id = g.id and not p.spectator and not p.has_left
     and (p.bot or p.last_seen > now() - interval '40 seconds')
     and not exists (select 1 from jeu.votes v where v.round_id = r.id and v.player_id = p.id);
  if (r.ends_at is not null and now() >= r.ends_at) or (waiting = 0 and votes > 0) then perform jeu.reveal(g.id);
  elsif added > 0 then perform jeu.bump(g.id); end if;
end $$;

create or replace function jeu.plain(t text) returns text language sql immutable as
$$ select lower(regexp_replace(t, '[^[:alnum:]]', '', 'g')) $$;

create or replace function jeu.start(p_game uuid) returns void language plpgsql set search_path = '' as $$
declare g jeu.games;
begin
  select * into g from jeu.games where id = p_game;
  if (select count(*) from jeu.authors where pack_id = g.pack_id) < 2 then
    perform jeu.fail('Il faut au moins deux auteurs dans la sélection.', 'NOT_READY'); end if;
  if not exists (select 1 from jeu.messages where pack_id = g.pack_id and author_id is not null) then
    perform jeu.fail('Il faut au moins un message avec son auteur.', 'NOT_READY'); end if;
  if not exists (select 1 from jeu.players where game_id = g.id and not spectator) then
    perform jeu.fail('Il faut au moins un joueur dans le lobby.', 'NOT_READY'); end if;

  delete from jeu.rounds where game_id = g.id;
  delete from jeu.game_authors where game_id = g.id;
  insert into jeu.game_authors (game_id, source_id, name, avatar, position)
    select g.id, a.id, a.name,
      -- Un suspect sans photo prend celle du joueur du même nom connecté avec Discord.
      coalesce(a.avatar, (select p.avatar from jeu.players p where p.game_id = g.id and p.avatar is not null
        and jeu.plain(a.name) <> '' and jeu.plain(p.nickname) = jeu.plain(a.name) order by p.joined_at limit 1)),
      row_number() over (order by a.position, a.id) from jeu.authors a where a.pack_id = g.pack_id;

  -- Copie figée des messages : modifier la sélection pendant la partie ne change rien à la manche en cours.
  with chosen as (
    select m.*, random() as r2 from jeu.messages m where m.pack_id = g.pack_id and m.author_id is not null
     order by case when g.random and m.id = any (g.played) then 1 else 0 end,
              case when g.random then random() else m.position end, m.id
     limit g.rounds
  ), numbered as (
    select c.*, row_number() over (order by case when g.random then c.r2 else c.position end, c.id) as n from chosen c
  ), ins as (
    insert into jeu.rounds (game_id, number, content, media_id, duration, alias, seed, author_id, options)
    select g.id, c.n, c.content, c.media_id, c.duration, c.alias, c.seed, a.id,
      (select array_agg(x.id order by x.position) from (
         select o.id, o.position from jeu.game_authors o where o.game_id = g.id
          order by case when o.id = a.id then 0 else 1 end, random(), c.n
          limit coalesce(g.choices, 1000)) x)
      from numbered c join jeu.game_authors a on a.game_id = g.id and a.source_id = c.author_id
  )
  update jeu.games set played = (select array(select distinct unnest(g.played || array(select id from numbered)))) where id = g.id;
  perform jeu.open_round(g.id, 1);
end $$;

-- Vérifie qui parle. Renvoie (est_animateur, joueur).
create or replace function jeu.who(p_game uuid, p_key text, p_token text, out host boolean, out player uuid)
language plpgsql stable set search_path = '' as $$
declare a uuid;
begin
  select admin_id into a from jeu.games where id = p_game;
  if a is null then perform jeu.fail('Cette partie n''existe plus.', 'GAME_NOT_FOUND'); end if;
  host := p_key is not null and exists (select 1 from jeu.admins where id = a and key_hash = jeu.hash(p_key));
  if p_token is not null then select id into player from jeu.players where game_id = p_game and token_hash = jeu.hash(p_token); end if;
  if p_token is not null and player is null and not host then perform jeu.fail('Tu as été retiré de cette partie.', 'KICKED'); end if;
  if not host and player is null then perform jeu.fail('Accès refusé.', 'BAD_KEY'); end if;
end $$;

create or replace function jeu.kind(p_media uuid) returns text language sql stable set search_path = '' as
$$ select case when type like 'video/%' then 'video' else 'image' end from jeu.media where id = p_media $$;

create or replace function jeu.chunk(p_media uuid, p_n int) returns jsonb language sql stable set search_path = '' as
$$ select jsonb_build_object('type', m.type, 'size', m.size, 'data', encode(c.data, 'base64'))
     from jeu.media m join jeu.media_chunks c on c.media_id = m.id and c.n = p_n where m.id = p_media $$;

create or replace function jeu.int_in(v jsonb, k text, lo int, hi int, d int) returns int language sql immutable as
$$ select case when jsonb_typeof(v -> k) = 'number' then least(hi, greatest(lo, round((v ->> k)::numeric)::int)) else d end $$;

-- ===================== Fonctions publiques : animateur =====================
create or replace function public.jeu_create_admin() returns text language plpgsql security definer set search_path = '' as $$
declare k text := jeu.secret();
begin insert into jeu.admins (key_hash) values (jeu.hash(k)); return k; end $$;

create or replace function public.jeu_check_key(p_key text) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from jeu.admins where key_hash = jeu.hash(p_key)) $$;

create or replace function public.jeu_packs(p_key text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'is_demo', p.is_demo, 'updated_at', jeu.ms(p.updated_at),
    'authors', (select count(*) from jeu.authors where pack_id = p.id),
    'messages', (select count(*) from jeu.messages where pack_id = p.id)) order by p.updated_at desc), '[]'::jsonb)
  from jeu.packs p where p.admin_id = jeu.admin(p_key) $$;

create or replace function public.jeu_pack(p_key text, p_pack uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'is_demo', p.is_demo,
    'authors', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'avatar', a.avatar, 'position', a.position) order by a.position, a.id)
       from jeu.authors a where a.pack_id = p.id), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'author_id', m.author_id, 'content', m.content, 'media', jeu.kind(m.media_id), 'duration', m.duration,
       'alias', m.alias, 'seed', m.seed, 'position', m.position) order by m.position, m.id) from jeu.messages m where m.pack_id = p.id), '[]'::jsonb))
  from jeu.packs p where p.id = jeu.own_pack(p_key, p_pack) $$;

create or replace function public.jeu_save_pack(p_key text, p_pack uuid, p_name text, p_demo boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a uuid := jeu.admin(p_key); n text := left(btrim(p_name), 60); i uuid;
begin
  if coalesce(n, '') = '' then perform jeu.fail('Donne un nom à ta sélection.', 'BAD_INPUT'); end if;
  if p_pack is not null then
    update jeu.packs set name = n, updated_at = now() where id = jeu.own_pack(p_key, p_pack); return p_pack; end if;
  if (select count(*) from jeu.packs where admin_id = a) >= 50 then perform jeu.fail('Tu as déjà 50 sélections. Supprimes-en une.', 'BAD_INPUT'); end if;
  insert into jeu.packs (admin_id, name, is_demo) values (a, n, coalesce(p_demo, false)) returning id into i;
  return i;
end $$;

create or replace function public.jeu_delete_pack(p_key text, p_pack uuid) returns void language sql security definer set search_path = '' as
$$ delete from jeu.packs where id = jeu.own_pack(p_key, p_pack) $$;

create or replace function public.jeu_save_author(p_key text, p_pack uuid, p_id uuid, p_name text, p_avatar text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare n text := left(btrim(p_name), 40); i uuid;
begin
  perform jeu.own_pack(p_key, p_pack);
  if coalesce(n, '') = '' then perform jeu.fail('Donne un nom à cet auteur.', 'BAD_INPUT'); end if;
  if not jeu.good_image(p_avatar, 120000) then perform jeu.fail('Cette photo n''est pas lisible.', 'BAD_INPUT'); end if;
  if exists (select 1 from jeu.authors where pack_id = p_pack and lower(name) = lower(n) and id is distinct from p_id) then
    perform jeu.fail(format('« %s » est déjà dans la liste.', n), 'BAD_INPUT'); end if;
  if p_id is not null then
    update jeu.authors set name = n, avatar = p_avatar where id = p_id and pack_id = p_pack returning id into i;
  else
    if (select count(*) from jeu.authors where pack_id = p_pack) >= 60 then perform jeu.fail('60 auteurs maximum.', 'BAD_INPUT'); end if;
    insert into jeu.authors (pack_id, name, avatar, position)
      values (p_pack, n, p_avatar, (select coalesce(max(position), -1) + 1 from jeu.authors where pack_id = p_pack)) returning id into i;
  end if;
  update jeu.packs set updated_at = now() where id = p_pack;
  return i;
end $$;

create or replace function public.jeu_delete_author(p_key text, p_id uuid) returns void language sql security definer set search_path = '' as
$$ delete from jeu.authors a using jeu.packs p where a.id = p_id and p.id = a.pack_id and p.admin_id = jeu.admin(p_key) $$;

drop function if exists public.jeu_save_message(text, uuid, uuid, uuid, text, text, int, text, boolean);
drop function if exists public.jeu_message_image(text, uuid);
drop function if exists public.jeu_round_image(uuid, text, text, uuid);

create or replace function public.jeu_media_new(p_key text, p_type text, p_size int) returns uuid language plpgsql security definer set search_path = '' as $$
declare a uuid := jeu.admin(p_key); i uuid;
begin
  if p_type is null or p_type not in ('image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm') or p_size is null or p_size not between 1 and 12582912 then
    perform jeu.fail('Ce fichier n''est pas lisible, ou dépasse 12 Mo.', 'BAD_INPUT'); end if;
  if (select coalesce(sum(size), 0) from jeu.media where admin_id = a) + p_size > 209715200 then
    perform jeu.fail('Tes images et vidéos dépassent 200 Mo. Supprime une ancienne sélection.', 'BAD_INPUT'); end if;
  insert into jeu.media (admin_id, type, size) values (a, p_type, p_size) returning id into i; return i;
end $$;

create or replace function public.jeu_media_put(p_key text, p_media uuid, p_n int, p_data text) returns void language plpgsql security definer set search_path = '' as $$
declare b bytea := decode(p_data, 'base64');
begin
  if not exists (select 1 from jeu.media where id = p_media and admin_id = jeu.admin(p_key)) or octet_length(b) > 1048576 then
    perform jeu.fail('Envoi du fichier refusé.', 'BAD_INPUT'); end if;
  insert into jeu.media_chunks values (p_media, p_n, b) on conflict (media_id, n) do update set data = excluded.data;
end $$;

create or replace function public.jeu_save_message(p_key text, p_pack uuid, p_id uuid, p_author uuid, p_content text, p_alias text,
  p_seed int, p_media uuid, p_keep boolean, p_duration int) returns uuid language plpgsql security definer set search_path = '' as $$
declare c text := left(btrim(coalesce(p_content, ''), E' \n\t\r'), 2000); al text := left(btrim(coalesce(p_alias, '')), 40); i uuid; has boolean; d int := least(90, greatest(0, coalesce(p_duration, 0)));
begin
  perform jeu.own_pack(p_key, p_pack);
  if p_media is not null and not exists (select 1 from jeu.media m where m.id = p_media and m.admin_id = jeu.admin(p_key)
      and m.size = (select sum(octet_length(data)) from jeu.media_chunks where media_id = m.id)) then
    perform jeu.fail('L''envoi du fichier est incomplet. Réessaie.', 'BAD_INPUT'); end if;
  has := case when p_keep then coalesce((select media_id is not null from jeu.messages where id = p_id and pack_id = p_pack), false) else p_media is not null end;
  if c = '' and not has then perform jeu.fail('Écris le message, ou ajoute une image, un GIF ou une vidéo.', 'BAD_INPUT'); end if;
  if p_author is not null and not exists (select 1 from jeu.authors where id = p_author and pack_id = p_pack) then
    perform jeu.fail('Choisis un auteur de la liste.', 'BAD_INPUT'); end if;
  if al = '' then al := 'Anonyme'; end if;
  if p_id is not null then
    update jeu.messages set author_id = p_author, content = c, alias = al, seed = coalesce(p_seed, 0),
      media_id = case when p_keep then media_id else p_media end, duration = case when p_keep then duration when p_media is null then 0 else d end where id = p_id and pack_id = p_pack returning id into i;
  else
    if (select count(*) from jeu.messages where pack_id = p_pack) >= 300 then perform jeu.fail('300 messages maximum.', 'BAD_INPUT'); end if;
    insert into jeu.messages (pack_id, author_id, content, alias, seed, media_id, duration, position) values (p_pack, p_author, c, al, coalesce(p_seed, 0), p_media, case when p_media is null then 0 else d end,
      (select coalesce(max(position), -1) + 1 from jeu.messages where pack_id = p_pack)) returning id into i;
  end if;
  update jeu.packs set updated_at = now() where id = p_pack;
  return i;
end $$;

create or replace function public.jeu_delete_message(p_key text, p_id uuid) returns void language sql security definer set search_path = '' as
$$ delete from jeu.messages m using jeu.packs p where m.id = p_id and p.id = m.pack_id and p.admin_id = jeu.admin(p_key) $$;

create or replace function public.jeu_reorder(p_key text, p_pack uuid, p_ids uuid[]) returns void language sql security definer set search_path = '' as
$$ update jeu.messages m set position = o.n - 1 from unnest(p_ids) with ordinality o(id, n)
    where m.id = o.id and m.pack_id = jeu.own_pack(p_key, p_pack) $$;

create or replace function public.jeu_message_chunk(p_key text, p_id uuid, p_n int) returns jsonb language sql stable security definer set search_path = '' as
$$ select jeu.chunk(m.media_id, p_n) from jeu.messages m join jeu.packs p on p.id = m.pack_id where m.id = p_id and p.admin_id = jeu.admin(p_key) $$;

create or replace function public.jeu_games(p_key text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb) from (
    select g.created_at, jsonb_build_object('id', g.id, 'code', g.code, 'status', g.status, 'pack', g.pack_name, 'created_at', jeu.ms(g.created_at),
      'players', (select count(*) from jeu.players where game_id = g.id and not spectator),
      'winner', case when g.status = 'finished' then (select string_agg(p.nickname, ', ' order by p.joined_at) from jeu.players p
         where p.game_id = g.id and not p.spectator and p.score > 0 and p.score = (select max(score) from jeu.players where game_id = g.id and not spectator)) end) j
      from jeu.games g where g.admin_id = jeu.admin(p_key) order by g.created_at desc limit 12) x $$;

create or replace function public.jeu_create_game(p_key text, p_pack uuid, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a uuid := jeu.admin(p_key); c text; i uuid; abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  perform jeu.own_pack(p_key, p_pack);
  delete from jeu.games where created_at < now() - interval '30 days';
  -- Médias que plus aucun message ni aucune manche n'utilise.
  delete from jeu.media m where m.created_at < now() - interval '1 hour'
    and not exists (select 1 from jeu.messages where media_id = m.id) and not exists (select 1 from jeu.rounds where media_id = m.id);
  loop
    select string_agg(substr(abc, 1 + floor(random() * length(abc))::int, 1), '') into c from generate_series(1, 6);
    exit when not exists (select 1 from jeu.games where code = c);
  end loop;
  insert into jeu.games (code, admin_id, pack_id, pack_name, rounds, points, timer, random, choices)
  select c, a, p_pack, name, jeu.int_in(p_settings, 'rounds', 1, 100, 10), jeu.int_in(p_settings, 'points', 1, 10000, 100),
    case when jsonb_typeof(p_settings -> 'timer') = 'null' then null else jeu.int_in(p_settings, 'timer', 5, 300, 30) end,
    coalesce((p_settings ->> 'random')::boolean, true), jeu.int_in(p_settings, 'choices', 2, 60, null)
    from jeu.packs where id = p_pack returning id into i;
  perform jeu.bump(i);
  return jsonb_build_object('id', i, 'code', c);
end $$;

create or replace function public.jeu_update_game(p_key text, p_game uuid, p_pack uuid, p_settings jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform jeu.own_pack(p_key, p_pack);
  update jeu.games set pack_id = p_pack, pack_name = (select name from jeu.packs where id = p_pack),
    rounds = jeu.int_in(p_settings, 'rounds', 1, 100, 10), points = jeu.int_in(p_settings, 'points', 1, 10000, 100),
    timer = case when jsonb_typeof(p_settings -> 'timer') = 'null' then null else jeu.int_in(p_settings, 'timer', 5, 300, 30) end,
    random = coalesce((p_settings ->> 'random')::boolean, true), choices = jeu.int_in(p_settings, 'choices', 2, 60, null)
   where id = p_game and admin_id = jeu.admin(p_key) and status = 'lobby';
  if not found then perform jeu.fail('Les réglages se changent dans le lobby.', 'NOT_READY'); end if;
  perform jeu.bump(p_game);
end $$;

create or replace function public.jeu_host(p_key text, p_game uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare g jeu.games; b text;
begin
  select * into g from jeu.games where id = p_game and admin_id = jeu.admin(p_key) for update;
  if g.id is null then perform jeu.fail('Cette partie n''existe plus.', 'GAME_NOT_FOUND'); end if;
  update jeu.games set host_seen = now() where id = g.id;
  if p_action = 'start' then
    if g.status = 'lobby' then perform jeu.start(g.id); end if;
  elsif p_action = 'next' then
    if g.status <> 'reveal' then return; end if;
    if exists (select 1 from jeu.rounds where game_id = g.id and number = g.current + 1) then perform jeu.open_round(g.id, g.current + 1);
    else update jeu.games set status = 'finished' where id = g.id; end if;
  elsif p_action = 'reveal' then perform jeu.reveal(g.id);
  elsif p_action = 'end' then update jeu.games set status = 'finished' where id = g.id;
  elsif p_action = 'restart' then
    delete from jeu.rounds where game_id = g.id;
    delete from jeu.players where game_id = g.id and has_left;
    update jeu.players set score = 0, correct = 0, seen = 0, replay = false where game_id = g.id;
    update jeu.games set status = 'lobby', current = 0, match = match + 1 where id = g.id;
  elsif p_action = 'bot' then
    select x into b from unnest(array['Botrand','Robotine','Mégaoctet','Clippyette','Ctrl-Alt-Suzanne','Jean-Bot','Pixelle','Toastbot']) with ordinality u(x, o)
     where not exists (select 1 from jeu.players where game_id = g.id and lower(nickname) = lower(x)) order by o limit 1;
    if b is null then perform jeu.fail('Il y a déjà assez de bots.', 'NOT_READY'); end if;
    insert into jeu.players (game_id, token_hash, nickname, seed, bot)
      values (g.id, jeu.hash(jeu.secret()), b, floor(random() * 1000000000)::int, true);
  else perform jeu.fail('Action inconnue.', 'BAD_INPUT'); end if;
  perform jeu.bump(g.id);
end $$;

create or replace function public.jeu_kick(p_key text, p_game uuid, p_player uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from jeu.games where id = p_game and admin_id = jeu.admin(p_key) for update;
  if not found then perform jeu.fail('Cette partie n''existe plus.', 'GAME_NOT_FOUND'); end if;
  delete from jeu.players where id = p_player and game_id = p_game;
  perform jeu.bump(p_game); perform jeu.tick(p_game);
end $$;

-- ===================== Fonctions publiques : joueurs =====================
drop function if exists public.jeu_join(text, text, int, boolean);
create or replace function public.jeu_join(p_code text, p_nickname text, p_seed int, p_spectator boolean, p_avatar text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g jeu.games; n text := btrim(left(btrim(regexp_replace(coalesce(p_nickname, ''), '\s+', ' ', 'g')), 18)); t text := jeu.secret(); i uuid;
begin
  select * into g from jeu.games where code = upper(btrim(coalesce(p_code, ''))) and status <> 'finished' for update;
  if g.id is null then perform jeu.fail('Aucune partie ouverte avec ce code.', 'GAME_NOT_FOUND'); end if;
  if n = '' then perform jeu.fail('Choisis un pseudo.', 'NICK_BAD'); end if;
  if g.status = 'lobby' then delete from jeu.players where game_id = g.id and has_left and lower(nickname) = lower(n); end if;
  if exists (select 1 from jeu.players where game_id = g.id and lower(nickname) = lower(n)) then
    perform jeu.fail(format('« %s » est déjà pris dans cette partie.', n), 'NICK_TAKEN'); end if;
  if (select count(*) from jeu.players where game_id = g.id) >= 60 then perform jeu.fail('La partie est complète (60 joueurs).', 'NOT_READY'); end if;
  insert into jeu.players (game_id, token_hash, nickname, seed, spectator, avatar)
    values (g.id, jeu.hash(t), n, coalesce(p_seed, 0), coalesce(p_spectator, false),
      -- Seules les photos servies par Discord sont acceptées : pas d'image venue d'ailleurs.
      case when p_avatar ~ '^https://cdn\.discordapp\.com/(avatars/\d{5,25}/[A-Za-z0-9_]{1,64}\.png\?size=128|embed/avatars/[0-5]\.png)$' then p_avatar end) returning id into i;
  perform jeu.bump(g.id);
  return jsonb_build_object('game', jsonb_build_object('id', g.id, 'code', g.code), 'player_id', i, 'token', t);
end $$;

create or replace function public.jeu_vote(p_game uuid, p_token text, p_round uuid, p_choice uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g jeu.games; r jeu.rounds; p jeu.players;
begin
  perform jeu.tick(p_game);
  select * into g from jeu.games where id = p_game for update;
  select * into p from jeu.players where game_id = p_game and token_hash = jeu.hash(p_token);
  if p.id is null then perform jeu.fail('Tu as été retiré de cette partie.', 'KICKED'); end if;
  if p.spectator then perform jeu.fail('Les spectateurs ne votent pas.', 'VOTE_CLOSED'); end if;
  select * into r from jeu.rounds where game_id = g.id and number = g.current;
  if g.status <> 'voting' or r.id is distinct from p_round or now() < r.starts_at or (r.ends_at is not null and now() >= r.ends_at) then
    perform jeu.fail('Les votes sont fermés.', 'VOTE_CLOSED'); end if;
  if exists (select 1 from jeu.votes where round_id = r.id and player_id = p.id) then
    perform jeu.fail('Tu as déjà voté pour cette manche.', 'ALREADY_VOTED'); end if;
  if p_choice is null or not p_choice = any (r.options) then perform jeu.fail('Ce choix n''existe pas.', 'BAD_CHOICE'); end if;
  insert into jeu.votes (round_id, player_id, choice) values (r.id, p.id, p_choice);
  update jeu.players set last_seen = now() where id = p.id;
  perform jeu.bump(g.id); perform jeu.tick(g.id);
end $$;

create or replace function public.jeu_replay(p_game uuid, p_token text) returns void language plpgsql security definer set search_path = '' as $$
begin update jeu.players set replay = true where id = (jeu.who(p_game, null, p_token)).player; perform jeu.bump(p_game); end $$;

create or replace function public.jeu_leave(p_game uuid, p_token text) returns void language plpgsql security definer set search_path = '' as $$
declare i uuid := (jeu.who(p_game, null, p_token)).player;
begin
  if (select status from jeu.games where id = p_game) = 'lobby' then delete from jeu.players where id = i;
  else update jeu.players set has_left = true where id = i; end if;
  perform jeu.bump(p_game); perform jeu.tick(p_game);
end $$;

-- Manche en cours, manches passées, et la suivante pour la charger d'avance.
create or replace function public.jeu_round_chunk(p_game uuid, p_key text, p_token text, p_round uuid, p_n int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform jeu.who(p_game, p_key, p_token);
  return (select jeu.chunk(r.media_id, p_n) from jeu.rounds r join jeu.games g on g.id = r.game_id where r.id = p_round and g.id = p_game
    and r.number <= g.current + case when g.status in ('voting', 'reveal') then 1 else 0 end);
end $$;

create or replace function public.jeu_avatars(p_game uuid, p_key text, p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform jeu.who(p_game, p_key, p_token);
  return coalesce((select jsonb_object_agg(id, avatar) from jeu.game_authors where game_id = p_game and avatar is not null), '{}'::jsonb);
end $$;

create or replace function public.jeu_state(p_game uuid, p_key text, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g jeu.games; r jeu.rounds; w record; n bigint; voters int; voted int;
begin
  select * into w from jeu.who(p_game, p_key, p_token);
  if w.host then update jeu.games set host_seen = now() where id = p_game and host_seen < now() - interval '4 seconds'; end if;
  if w.player is not null then
    update jeu.players set has_left = false, last_seen = now() where id = w.player and (has_left or last_seen < now() - interval '4 seconds');
  end if;
  perform jeu.tick(p_game);
  select * into g from jeu.games where id = p_game;
  select * into r from jeu.rounds where game_id = g.id and number = g.current;
  select count(*), count(v.player_id) into voters, voted from jeu.players p
    left join jeu.votes v on v.player_id = p.id and v.round_id = r.id where p.game_id = g.id and not p.spectator and not p.has_left;
  select count(*) into n from jeu.rounds where game_id = g.id;

  return jsonb_build_object(
    'now', jeu.ms(clock_timestamp()), 'is_host', w.host,
    'game', jsonb_build_object('id', g.id, 'code', g.code, 'status', g.status, 'round', g.current, 'match', g.match,
      'rounds', case when n > 0 then n else g.rounds end, 'host_online', g.host_seen > now() - interval '12 seconds',
      'settings', jsonb_build_object('rounds', g.rounds, 'points', g.points, 'timer', g.timer, 'random', g.random, 'choices', g.choices),
      'pack', case when w.host and g.pack_id is not null then jsonb_build_object('id', g.pack_id, 'name', g.pack_name,
         'playable', (select count(*) from jeu.messages where pack_id = g.pack_id and author_id is not null)) end),
    'me', (select jsonb_build_object('id', p.id, 'nickname', p.nickname, 'seed', p.seed, 'spectator', p.spectator,
         'vote', (select choice from jeu.votes where round_id = r.id and player_id = p.id)) from jeu.players p where p.id = w.player),
    'round', case when r.id is not null then jsonb_build_object('id', r.id, 'number', r.number, 'content', r.content, 'media', jeu.kind(r.media_id), 'duration', r.duration,
         'alias', r.alias, 'seed', r.seed, 'starts_at', jeu.ms(r.starts_at), 'ends_at', jeu.ms(r.ends_at), 'voted', voted, 'expected', voters,
         'options', (select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name) order by a.position) from jeu.game_authors a where a.game_id = g.id and a.id = any (r.options))) end,
    'next', case when g.status in ('voting', 'reveal') then (select id from jeu.rounds where game_id = g.id and number = g.current + 1 and media_id is not null) end,
    -- L'auteur et les votes ne quittent la base qu'ici, une fois la manche révélée.
    'reveal', case when r.revealed_at is not null then jsonb_build_object('pct', r.pct,
         'author', (select jsonb_build_object('id', id, 'name', name) from jeu.game_authors where id = r.author_id),
         'results', coalesce((select jsonb_agg(jsonb_build_object('player_id', p.id, 'choice', v.choice, 'correct', coalesce(v.correct, false), 'points', coalesce(v.points, 0)) order by p.joined_at)
            from jeu.players p left join jeu.votes v on v.player_id = p.id and v.round_id = r.id
            where p.game_id = g.id and not p.spectator and (not p.has_left or v.choice is not null)), '[]'::jsonb)) end,
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'seed', p.seed, 'avatar', p.avatar, 'spectator', p.spectator, 'bot', p.bot,
         'online', p.bot or (not p.has_left and p.last_seen > now() - interval '12 seconds'), 'score', p.score, 'correct', p.correct, 'seen', p.seen,
         'rank', case when p.spectator then 0 else 1 + (select count(*) from jeu.players q where q.game_id = g.id and not q.spectator and q.score > p.score) end,
         'voted', exists (select 1 from jeu.votes v where v.round_id = r.id and v.player_id = p.id), 'replay', p.replay) order by p.joined_at)
       from jeu.players p where p.game_id = g.id and (not p.has_left or p.seen > 0)), '[]'::jsonb));
end $$;

create or replace function public.jeu_history(p_game uuid, p_key text, p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform jeu.who(p_game, p_key, p_token);
  return coalesce((select jsonb_agg(jsonb_build_object('number', r.number, 'content', r.content, 'alias', r.alias, 'seed', r.seed, 'media', jeu.kind(r.media_id), 'duration', r.duration,
      'round_id', r.id, 'pct', r.pct, 'author', (select name from jeu.game_authors where id = r.author_id),
      'results', coalesce((select jsonb_agg(jsonb_build_object('player_id', v.player_id, 'points', v.points, 'correct', v.correct,
          'choice', (select name from jeu.game_authors where id = v.choice))) from jeu.votes v where v.round_id = r.id), '[]'::jsonb)) order by r.number)
    from jeu.rounds r where r.game_id = p_game and r.revealed_at is not null), '[]'::jsonb);
end $$;

-- ===================== Droits =====================
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'jeu' or (n.nspname = 'public' and p.proname like 'jeu\_%') loop
    execute format('revoke all on function %s from public', f.sig);
    execute format('revoke all on function %s from anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to anon, authenticated', f.sig); end if;
  end loop;
end $$;
grant usage on schema public to anon, authenticated;
notify pgrst, 'reload schema';
