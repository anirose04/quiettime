-- quiet time: accounts, friends and times. Paste the whole file into Supabase's SQL editor and run it.
-- Safe to run again: it keeps existing data and only replaces the functions.
--
-- The tables are closed to the website. Everything goes through the qt_ functions below, which
-- check who is asking; that is how a friend's time stays hidden until you have finished too.

create table if not exists public.qt_players (
  id uuid primary key references auth.users on delete cascade,
  name text not null unique check (name ~ '^[a-z0-9_]{2,20}$'),
  created_at timestamptz not null default now()
);
create table if not exists public.qt_friends (
  asker uuid not null references public.qt_players on delete cascade,
  asked uuid not null references public.qt_players on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (asker, asked),
  check (asker <> asked)
);
create unique index if not exists qt_friends_pair on public.qt_friends (least(asker, asked), greatest(asker, asked));
create table if not exists public.qt_rounds (
  code text primary key,
  game text not null,
  puzzle jsonb not null,
  made_by uuid not null references public.qt_players on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists qt_rounds_maker on public.qt_rounds (made_by, created_at);
-- one row per player per puzzle: the first try is the only try
create table if not exists public.qt_plays (
  key text not null,
  player uuid not null references public.qt_players on delete cascade,
  joined_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  seconds integer,
  hinted boolean not null default false,  -- from before hints were counted; only read once, below
  primary key (key, player)
);
alter table public.qt_plays add column if not exists hints integer not null default 0;
update public.qt_plays set hints = 1 where hinted and hints = 0;
-- games that end in a score rather than a time, and games that can be lost or given up
alter table public.qt_plays add column if not exists score integer;
alter table public.qt_plays add column if not exists lost boolean not null default false;

-- friends asked to join a round; the row stays until they decline or the round is deleted
create table if not exists public.qt_invites (
  code text not null references public.qt_rounds on delete cascade,
  player uuid not null references public.qt_players on delete cascade,
  asker uuid not null references public.qt_players on delete cascade,
  created_at timestamptz not null default now(),
  primary key (code, player)
);
create index if not exists qt_invites_player on public.qt_invites (player, created_at);

-- the games that can be shared
create or replace function public.qt_is_game(g text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(g in ('catnap', 'sudoku', 'minesweeper', 'solitaire', 'fruitmerge', 'dominoes', '2048', 'patchwork'), false);
$$;

alter table public.qt_players enable row level security;
alter table public.qt_friends enable row level security;
alter table public.qt_rounds enable row level security;
alter table public.qt_plays enable row level security;
alter table public.qt_invites enable row level security;
revoke all on public.qt_players, public.qt_friends, public.qt_rounds, public.qt_plays, public.qt_invites from public, anon, authenticated;

-- who is asking. The first call after signing up claims the name.
create or replace function public.qt_whoami() returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); wanted text;
begin
  if me is null then raise exception 'signed_out'; end if;
  if exists (select 1 from public.qt_players where id = me) then return me; end if;
  select split_part(lower(email), '@', 1) into wanted from auth.users where id = me;
  if wanted is null or wanted !~ '^[a-z0-9_]{2,20}$' then raise exception 'bad_name'; end if;
  insert into public.qt_players (id, name) values (me, wanted) on conflict do nothing;
  if not exists (select 1 from public.qt_players where id = me) then raise exception 'name_taken'; end if;
  return me;
end $$;

create or replace function public.qt_me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.qt_whoami();
begin
  return jsonb_build_object(
    'name', (select name from public.qt_players where id = me),
    'friends', (select coalesce(jsonb_agg(p.name order by p.name), '[]') from public.qt_friends f
      join public.qt_players p on p.id = case when f.asker = me then f.asked else f.asker end
      where f.accepted and me in (f.asker, f.asked)),
    'incoming', (select coalesce(jsonb_agg(p.name order by p.name), '[]') from public.qt_friends f
      join public.qt_players p on p.id = f.asker where f.asked = me and not f.accepted),
    'outgoing', (select coalesce(jsonb_agg(p.name order by p.name), '[]') from public.qt_friends f
      join public.qt_players p on p.id = f.asked where f.asker = me and not f.accepted));
end $$;

-- asks someone to be friends, or accepts if they already asked
create or replace function public.qt_friend_add(who text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.qt_whoami(); them uuid;
begin
  select id into them from public.qt_players where name = lower(trim(who));
  if them is null then raise exception 'no_such_player'; end if;
  if them = me then raise exception 'thats_you'; end if;
  update public.qt_friends set accepted = true where asker = them and asked = me;
  if not found then
    if (select count(*) from public.qt_friends where me in (asker, asked)) >= 100 then raise exception 'too_many'; end if;
    insert into public.qt_friends (asker, asked) values (me, them) on conflict do nothing;
  end if;
  return public.qt_me();
end $$;

-- ends a friendship, turns a request down, or takes one back
create or replace function public.qt_friend_remove(who text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.qt_whoami(); them uuid;
begin
  select id into them from public.qt_players where name = lower(trim(who));
  delete from public.qt_friends where (asker = me and asked = them) or (asker = them and asked = me);
  return public.qt_me();
end $$;

-- a puzzle to play together, found by its code
create or replace function public.qt_round_new(game text, puzzle jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.qt_whoami(); c text;
begin
  if not public.qt_is_game(game) or puzzle is null or jsonb_typeof(puzzle) <> 'object' or length(puzzle::text) > 4000 then raise exception 'bad_puzzle'; end if;
  if (select count(*) from public.qt_rounds r where r.made_by = me and r.created_at > now() - interval '1 day') >= 100 then raise exception 'too_many'; end if;
  c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  insert into public.qt_rounds (code, game, puzzle, made_by) values (c, game, puzzle, me);
  insert into public.qt_plays (key, player) values ('round:' || c, me);
  return c;
end $$;

create or replace function public.qt_round_open(code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.qt_whoami(); r public.qt_rounds;
begin
  select * into r from public.qt_rounds x where x.code = qt_round_open.code;
  if not found then raise exception 'no_such_round'; end if;
  insert into public.qt_plays (key, player) values ('round:' || r.code, me) on conflict do nothing;
  return jsonb_build_object('game', r.game, 'puzzle', r.puzzle, 'by', (select name from public.qt_players where id = r.made_by));
end $$;

-- asks a friend to join a round you're in yourself
create or replace function public.qt_invite(round_code text, who text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.qt_whoami(); them uuid;
begin
  if not exists (select 1 from public.qt_plays where key = 'round:' || round_code and player = me) then raise exception 'no_such_round'; end if;
  select p.id into them from public.qt_players p join public.qt_friends f on f.accepted
    and ((f.asker = me and f.asked = p.id) or (f.asked = me and f.asker = p.id)) where p.name = lower(trim(who));
  if them is null then raise exception 'not_friends'; end if;
  insert into public.qt_invites (code, player, asker) values (round_code, them, me)
    on conflict (code, player) do update set asker = excluded.asker, created_at = now();
end $$;

-- the rounds friends have asked you to in the last week that you haven't opened
create or replace function public.qt_invites_mine() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.qt_whoami();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'game', x.game, 'by', x.name) order by x.created_at desc), '[]') from (
    select i.code, r.game, n.name, i.created_at from public.qt_invites i
      join public.qt_rounds r on r.code = i.code join public.qt_players n on n.id = i.asker
    where i.player = me and i.created_at > now() - interval '7 days'
      and not exists (select 1 from public.qt_plays p where p.key = 'round:' || i.code and p.player = me)
      and exists (select 1 from public.qt_friends f where f.accepted and ((f.asker = me and f.asked = i.asker) or (f.asked = me and f.asker = i.asker)))
    order by i.created_at desc limit 5) x);
end $$;

create or replace function public.qt_invite_decline(round_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.qt_whoami();
begin
  delete from public.qt_invites where code = round_code and player = me;
end $$;

-- starts the clock, once. Starting again (a reload, another device) carries on from the first start.
create or replace function public.qt_start(puzzle_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.qt_whoami(); p public.qt_plays; today date := (now() at time zone 'America/New_York')::date; d text;
begin
  if puzzle_key ~ '^round:' then
    if not exists (select 1 from public.qt_plays where key = puzzle_key and player = me) then raise exception 'no_such_round'; end if;
  elsif puzzle_key ~ '^[a-z0-9]+:\d{4}-\d{2}-\d{2}:[a-z-]{1,20}$' and public.qt_is_game(split_part(puzzle_key, ':', 1)) then
    d := split_part(puzzle_key, ':', 2);
    -- yesterday's is still allowed, for a page left open over midnight
    if d not in (today::text, (today - 1)::text) then raise exception 'wrong_day'; end if;
  else raise exception 'bad_puzzle';
  end if;
  insert into public.qt_plays (key, player, started_at) values (puzzle_key, me, now())
    on conflict (key, player) do update set started_at = coalesce(public.qt_plays.started_at, now())
    returning * into p;
  return jsonb_build_object('age', extract(epoch from now() - p.started_at), 'seconds', p.seconds, 'hints', p.hints, 'hinted', p.hints > 0);
end $$;

-- everyone you can compare with on a puzzle: friends for a daily one, whoever opened or was invited
-- to a round. Times are left out until you have finished yourself.
create or replace function public.qt_times(puzzle_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.qt_whoami(); mine public.qt_plays; done boolean; is_round boolean := puzzle_key ~ '^round:';
begin
  select * into mine from public.qt_plays where key = puzzle_key and player = me;
  done := mine.seconds is not null;
  if is_round and mine.player is null then raise exception 'no_such_round'; end if;
  return jsonb_build_object('done', done, 'started', mine.started_at is not null, 'players', (
    select coalesce(jsonb_agg(jsonb_build_object(
        'name', n.name, 'you', p.player = me,
        'state', case when p.seconds is not null then 'done' when p.started_at is not null then 'playing' else 'here' end,
        'seconds', case when done then p.seconds end,
        'score', case when done then p.score end,
        'lost', case when done then p.lost end,
        'hints', case when done then p.hints end,
        'hinted', case when done then p.hints > 0 end)
      order by case when done then p.seconds is null end, case when done then p.lost end, case when done then p.score end desc nulls last, case when done then p.seconds end, n.name), '[]')
    from public.qt_plays p join public.qt_players n on n.id = p.player
    where p.key = puzzle_key and (is_round or p.player = me or exists (
      select 1 from public.qt_friends f where f.accepted and ((f.asker = me and f.asked = p.player) or (f.asked = me and f.asker = p.player)))))
    || (select coalesce(jsonb_agg(jsonb_build_object('name', n.name, 'you', false, 'state', 'invited') order by n.name), '[]')
      from public.qt_invites i join public.qt_players n on n.id = i.player
      where is_round and 'round:' || i.code = puzzle_key
        and not exists (select 1 from public.qt_plays p where p.key = puzzle_key and p.player = i.player)));
end $$;

-- how many hints have been used so far, saved as each one is taken so that changing device doesn't
-- lose them. The count only ever goes up.
create or replace function public.qt_hint(puzzle_key text, hint_count integer) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.qt_whoami();
begin
  update public.qt_plays set hints = greatest(hints, least(coalesce(hint_count, 0), 999))
    where key = puzzle_key and player = me and started_at is not null and seconds is null;
end $$;

drop function if exists public.qt_finish(text, integer, boolean);
drop function if exists public.qt_finish(text, integer, boolean, integer);
create or replace function public.qt_finish(puzzle_key text, secs integer, used_hint boolean default false, hint_count integer default 0,
  final_score integer default null, gave_out boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.qt_whoami(); p public.qt_plays;
begin
  select * into p from public.qt_plays where key = puzzle_key and player = me for update;
  if p.started_at is null then raise exception 'not_started'; end if;
  if p.seconds is null then
    -- the page's own clock is used, so a slow connection costs nothing, but it can't claim to have
    -- played for longer than the puzzle has been open
    if secs is null or secs < 1 or secs > extract(epoch from now() - p.started_at) + 10 then raise exception 'bad_time'; end if;
    update public.qt_plays set seconds = secs, finished_at = now(), score = case when final_score >= 0 then final_score end, lost = coalesce(gave_out, false),
      hints = greatest(hints, least(coalesce(hint_count, 0), 999), case when used_hint then 1 else 0 end)
      where key = puzzle_key and player = me;
  end if;
  return public.qt_times(puzzle_key);
end $$;

-- signed-in players only
revoke execute on function public.qt_whoami(), public.qt_is_game(text) from public, anon, authenticated;
revoke execute on function public.qt_me(), public.qt_friend_add(text), public.qt_friend_remove(text),
  public.qt_round_new(text, jsonb), public.qt_round_open(text), public.qt_start(text), public.qt_times(text),
  public.qt_invite(text, text), public.qt_invites_mine(), public.qt_invite_decline(text),
  public.qt_hint(text, integer), public.qt_finish(text, integer, boolean, integer, integer, boolean) from public, anon;
grant execute on function public.qt_me(), public.qt_friend_add(text), public.qt_friend_remove(text),
  public.qt_round_new(text, jsonb), public.qt_round_open(text), public.qt_start(text), public.qt_times(text),
  public.qt_invite(text, text), public.qt_invites_mine(), public.qt_invite_decline(text),
  public.qt_hint(text, integer), public.qt_finish(text, integer, boolean, integer, integer, boolean) to authenticated;

notify pgrst, 'reload schema';
