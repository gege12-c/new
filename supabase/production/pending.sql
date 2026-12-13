-- TriCoach : mise à jour de la base de production.
-- Généré par scripts/production-sql.mjs à partir de supabase/migrations : ne pas modifier à la main.
-- Migrations incluses : 20261031100000_intervals_planned.sql, 20261213000000_auto_plans.sql.
-- Mode d'emploi : Supabase > SQL Editor > New query, coller tout le fichier, puis Run.
-- Tout ou rien : en cas d'erreur, la transaction est annulée et la base reste inchangée.

begin;

-- Collé une seconde fois : refusé d'emblée, rien n'est modifié (même pour une migration rejouable).
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version in ('20261031100000', '20261213000000')) then
    raise exception 'TriCoach : migration already exists (déjà appliquée) : 20261031100000, 20261213000000. Rien n''a été modifié.';
  end if;
end;
$$;

-- ===== 20261031100000_intervals_planned.sql =====

-- Séances prévues dans intervals.icu (par le coach de l'athlète, ou par l'athlète lui-même), reprises
-- dans TriCoach : calendrier, prévu contre réalisé, statistiques. intervals.icu en reste la source :
-- elles ne se modifient que là-bas (TriCoach suit à chaque réception), ne repartent pas vers la
-- montre (intervals.icu s'en charge déjà) et ne déclenchent aucune notification de TriCoach.

alter table public.planned_sessions
  add column source text not null default 'tricoach' check (source in ('tricoach', 'intervals')),
  add column external_id text check (char_length(external_id) <= 100),
  add column external_updated_at timestamptz,
  add column import_notes text[] check (cardinality(import_notes) <= 20);
alter table public.planned_sessions add constraint planned_sessions_external_rules
  check ((source = 'tricoach') = (external_id is null));
-- Index complet (et non partiel) : les séances de TriCoach, sans identifiant externe, ne s'y gênent pas.
create unique index planned_sessions_external on public.planned_sessions (athlete_id, source, external_id);

comment on column public.planned_sessions.source is
  'tricoach : séance planifiée dans TriCoach. intervals : séance reprise du calendrier intervals.icu (lecture seule, écrite par le serveur).';
comment on column public.planned_sessions.external_id is
  'Identifiant de la séance chez intervals.icu (source intervals) ; null pour une séance de TriCoach.';
comment on column public.planned_sessions.external_updated_at is
  'Dernière modification connue chez intervals.icu : la séance n''est réécrite que si elle a changé.';
comment on column public.planned_sessions.import_notes is
  'Ce qui n''a pas pu être repris tel quel du déroulé d''intervals.icu (montré à l''athlète, jamais deviné).';

/**
 * Garde des séances : comme avant (auteur et athlète immuables, l'athlète ne fait que déplacer une
 * séance planifiée par un autre), et une séance reprise d'intervals.icu ne change que par le serveur.
 */
create or replace function private.guard_planned_session()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    if new.source <> 'tricoach' and v_actor is not null then
      raise exception 'imported_session_read_only' using errcode = '42501';
    end if;
    if new.state = 'published' then
      new.published_at := now();
    end if;
    new.version := 1;
    return new;
  end if;

  -- Séance d'intervals.icu : elle se modifie là-bas, TriCoach suit.
  if old.source <> 'tricoach' and v_actor is not null then
    raise exception 'imported_session_read_only' using errcode = '42501';
  end if;
  if new.source <> old.source or new.external_id is distinct from old.external_id then
    raise exception 'immutable_field' using errcode = '42501';
  end if;

  -- created_by peut seulement passer à null (suppression du compte auteur, via la clé étrangère).
  if new.athlete_id <> old.athlete_id
     or (new.created_by is not null and new.created_by is distinct from old.created_by) then
    raise exception 'immutable_field' using errcode = '42501';
  end if;

  -- L'athlète peut seulement déplacer une séance planifiée par quelqu'un d'autre.
  if v_actor = old.athlete_id and old.created_by is distinct from v_actor then
    if (to_jsonb(new) - array['scheduled_date', 'start_time', 'updated_at', 'updated_by', 'version'])
       is distinct from (to_jsonb(old) - array['scheduled_date', 'start_time', 'updated_at', 'updated_by', 'version']) then
      raise exception 'athlete_can_only_reschedule' using errcode = '42501';
    end if;
  end if;

  if new.state = 'published' and old.state is distinct from 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  new.updated_by := (select p.id from public.profiles p where p.id = v_actor);
  new.version := old.version + 1;
  return new;
end;
$$;

-- Une séance d'intervals.icu ne se supprime pas depuis TriCoach (elle disparaît quand elle est retirée
-- là-bas) ; la suppression du compte, elle, passe par la cascade, hors de ces règles.
drop policy planned_sessions_delete on public.planned_sessions;
create policy planned_sessions_delete on public.planned_sessions for delete to authenticated
using (
  source = 'tricoach'
  and (
    private.coach_can_plan(athlete_id)
    or (athlete_id = (select auth.uid()) and created_by = (select auth.uid()))
  )
);

/** Notifications de TriCoach : seulement pour ses propres séances (intervals.icu prévient déjà des siennes). */
create or replace function private.notify_session_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_kind text;
  v_payload jsonb;
  v_recipient uuid;
begin
  if new.source <> 'tricoach' then
    return null;
  end if;
  if tg_op = 'INSERT' then
    if new.state <> 'published' then
      return null;
    end if;
    v_kind := 'session_published';
  elsif new.state = 'published' and old.state <> 'published' then
    v_kind := 'session_published';
  elsif new.state = 'cancelled' and old.state = 'published' then
    v_kind := 'session_cancelled';
  elsif new.state = 'published' and old.state = 'published'
    and (new.scheduled_date, new.start_time, new.title, new.content, new.description, new.nutrition_notes, new.sport)
      is distinct from (old.scheduled_date, old.start_time, old.title, old.content, old.description, old.nutrition_notes, old.sport) then
    v_kind := 'session_updated';
  else
    return null;
  end if;
  v_payload := jsonb_build_object(
    'title', new.title,
    'date', new.scheduled_date,
    'previous_date', case when tg_op = 'UPDATE' and new.scheduled_date <> old.scheduled_date then old.scheduled_date end
  );
  for v_recipient in select private.session_audience(new.athlete_id) loop
    perform private.notify(v_recipient, v_kind, new.athlete_id, new.id, v_actor, v_payload);
  end loop;
  return null;
end;
$$;

/** Ce que la montre affiche change ; une séance d'intervals.icu y est déjà, par intervals.icu. */
create or replace function private.device_session_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.state = 'published' and new.source = 'tricoach' then
      perform private.enqueue_device_sync(new.athlete_id);
    end if;
  elsif tg_op = 'DELETE' then
    if old.state = 'published' and old.source = 'tricoach' then
      perform private.enqueue_device_sync(old.athlete_id);
    end if;
  elsif new.source = 'tricoach'
    and (old.state = 'published' or new.state = 'published')
    and (new.state, new.version, new.scheduled_date, new.athlete_id) is distinct from (old.state, old.version, old.scheduled_date, old.athlete_id) then
    perform private.enqueue_device_sync(new.athlete_id);
    if new.athlete_id <> old.athlete_id then
      perform private.enqueue_device_sync(old.athlete_id);
    end if;
  end if;
  return null;
end;
$$;

/** Duplique une séance, comme avant ; une séance d'intervals.icu se duplique là-bas. */
create or replace function public.duplicate_planned_session(p_session uuid, p_date date)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if exists (select 1 from public.planned_sessions where id = p_session and source <> 'tricoach') then
    raise exception 'imported_session_read_only' using errcode = '42501';
  end if;
  insert into public.planned_sessions (
    athlete_id, scheduled_date, start_time, sport, title, objective, description, nutrition_notes,
    content, planned_duration_s, planned_distance_m, state, template_id
  )
  select athlete_id, p_date, start_time, sport, title, objective, description, nutrition_notes,
         content, planned_duration_s, planned_distance_m,
         case when state = 'cancelled' then 'draft' else state end, template_id
  from public.planned_sessions
  where id = p_session
  returning id into v_id;
  if v_id is null then
    raise exception 'session_not_found' using errcode = 'P0002';
  end if;
  return v_id;
end;
$$;

/**
 * Copie les séances (non annulées) d'une semaine vers une autre, jour pour jour, comme avant ; les
 * séances prévues dans intervals.icu n'en font pas partie (elles se copient là-bas).
 * p_state : null garde l'état de chaque séance ; 'draft' ou 'published' l'impose.
 */
create or replace function public.copy_planned_week(p_athlete uuid, p_from date, p_to date, p_state text default null)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  if extract(isodow from p_from) <> 1 or extract(isodow from p_to) <> 1 then
    raise exception 'week_must_start_monday' using errcode = '22023';
  end if;
  if p_from = p_to then
    raise exception 'same_week' using errcode = '22023';
  end if;
  if p_state is not null and p_state not in ('draft', 'published') then
    raise exception 'invalid_state' using errcode = '22023';
  end if;
  insert into public.planned_sessions (
    athlete_id, scheduled_date, start_time, sport, title, objective, description, nutrition_notes,
    content, planned_duration_s, planned_distance_m, state, template_id
  )
  select athlete_id, scheduled_date + (p_to - p_from), start_time, sport, title, objective, description, nutrition_notes,
         content, planned_duration_s, planned_distance_m, coalesce(p_state, state), template_id
  from public.planned_sessions
  where athlete_id = p_athlete
    and scheduled_date >= p_from
    and scheduled_date < p_from + 7
    and state <> 'cancelled'
    and source = 'tricoach'
  order by scheduled_date, start_time nulls last, created_at;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

/**
 * Enregistre en plan les semaines d'un athlète, comme avant, avec les seules séances de TriCoach :
 * un plan sert à planifier dans TriCoach, les séances d'intervals.icu restent à leur auteur.
 */
create or replace function public.save_training_plan(p_athlete uuid, p_from date, p_weeks integer, p_name text, p_description text default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_plan uuid;
  v_count integer;
begin
  if extract(isodow from p_from) <> 1 then
    raise exception 'week_must_start_monday' using errcode = '22023';
  end if;
  if p_weeks is null or p_weeks < 1 or p_weeks > 26 then
    raise exception 'invalid_plan_weeks' using errcode = '22023';
  end if;
  if not private.has_athlete_access(p_athlete) then
    raise exception 'athlete_not_found' using errcode = '42501';
  end if;
  insert into public.training_plans (name, description, weeks)
  values (btrim(p_name), nullif(btrim(coalesce(p_description, '')), ''), p_weeks)
  returning id into v_plan;

  insert into public.training_plan_sessions (
    plan_id, day_offset, start_time, sport, title, objective, description, nutrition_notes,
    content, planned_duration_s, planned_distance_m, position
  )
  select v_plan, s.scheduled_date - p_from, s.start_time, s.sport, s.title, s.objective, s.description, s.nutrition_notes,
         s.content, s.planned_duration_s, s.planned_distance_m,
         (row_number() over (partition by s.scheduled_date order by s.start_time nulls last, s.created_at))::smallint
  from public.planned_sessions s
  where s.athlete_id = p_athlete
    and s.scheduled_date >= p_from
    and s.scheduled_date < p_from + 7 * p_weeks
    and s.state <> 'cancelled'
    and s.source = 'tricoach';
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'empty_plan' using errcode = '22023';
  end if;
  return v_plan;
end;
$$;

-- ===== 20261213000000_auto_plans.sql =====

-- Plans automatiques : un plan complet jusqu'à la course (course à pied, trail, triathlon), que
-- l'athlète crée lui-même et dont les séances à venir s'adaptent chaque semaine à ses retours.
-- Le moteur tourne dans l'application (src/lib/autoplan) ; la base garde le plan, la place de
-- chaque séance (« slot ») et l'empreinte de ce que le plan a écrit (voir docs/AUTO_PLANS.md).
--
-- Les séances du plan sont des séances ordinaires (publiées, créées par l'athlète) : calendrier,
-- montre, rapprochement, statistiques et droits des coachs s'appliquent comme aux autres. Une
-- séance modifiée, commentée, déclarée, rapprochée ou supprimée par quelqu'un n'est plus jamais
-- réécrite ni recréée par le plan : rien ne se perd en silence. Les écritures passent par des
-- fonctions « security invoker » : la RLS et les déclencheurs des séances s'appliquent.

-- ---------------------------------------------------------------------------
-- 1. Plans et places des séances
-- ---------------------------------------------------------------------------

create table public.auto_plans (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'stopped', 'finished')),
  -- Paramètres saisis (objectif, niveau, jours, volume…), validés par l'application.
  params jsonb not null check (jsonb_typeof(params) = 'object' and octet_length(params::text) <= 4000),
  start_date date not null,
  race_date date not null,
  event_id uuid references public.athlete_events (id) on delete set null,
  -- Empreinte des retours pris en compte au dernier calcul : rien à refaire tant qu'elle ne change pas.
  inputs_digest text check (char_length(inputs_digest) <= 64),
  synced_at timestamptz,
  stopped_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint auto_plans_dates check (race_date >= start_date + 14 and race_date <= start_date + 371)
);
comment on table public.auto_plans is
  'Plan automatique d''un athlète jusqu''à sa course ; ses séances à venir s''adaptent à ses retours.';
-- Un seul plan en cours par athlète.
create unique index auto_plans_one_active on public.auto_plans (athlete_id) where status = 'active';
create index auto_plans_athlete on public.auto_plans (athlete_id, created_at desc);
create index auto_plans_event on public.auto_plans (event_id);

create table public.auto_plan_sessions (
  plan_id uuid not null references public.auto_plans (id) on delete cascade,
  -- Semaine et rôle de la séance dans le plan : « w03-q1-1 », « w15-race ».
  slot text not null check (slot ~ '^w[0-9]{2}-[a-z0-9-]{1,30}$'),
  -- Null : la séance a été supprimée par quelqu'un ; le plan ne la recrée jamais.
  session_id uuid references public.planned_sessions (id) on delete set null,
  scheduled_date date not null,
  -- Empreinte de la séance telle que le plan l'a écrite : différente, quelqu'un l'a modifiée.
  digest text not null check (char_length(digest) = 32),
  -- Ce que prévoyait la séance écrite : les retours se lisent par rapport à elle.
  planned_minutes smallint check (planned_minutes between 0 and 1440),
  expected_rpe numeric(3, 1) check (expected_rpe between 1 and 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (plan_id, slot)
);
comment on table public.auto_plan_sessions is
  'Séances écrites par un plan automatique : place dans le plan, séance, empreinte de ce qui a été écrit.';
create unique index auto_plan_sessions_session on public.auto_plan_sessions (session_id);
create index auto_plan_sessions_plan_date on public.auto_plan_sessions (plan_id, scheduled_date);

create trigger auto_plans_updated_at before update on public.auto_plans
for each row execute function private.set_updated_at();
create trigger auto_plan_sessions_updated_at before update on public.auto_plan_sessions
for each row execute function private.set_updated_at();

alter table public.auto_plans enable row level security;
alter table public.auto_plan_sessions enable row level security;
revoke all on public.auto_plans, public.auto_plan_sessions from anon, authenticated;

-- Lecture : l'athlète et ses coachs ; écriture : l'athlète seul (les fonctions ci-dessous).
grant select on public.auto_plans to authenticated;
grant insert (athlete_id, params, start_date, race_date, event_id, inputs_digest, synced_at) on public.auto_plans to authenticated;
grant update (status, inputs_digest, synced_at, stopped_at) on public.auto_plans to authenticated;
create policy auto_plans_select on public.auto_plans for select to authenticated
using (private.has_athlete_access(athlete_id));
create policy auto_plans_insert on public.auto_plans for insert to authenticated
with check (athlete_id = (select auth.uid()));
create policy auto_plans_update on public.auto_plans for update to authenticated
using (athlete_id = (select auth.uid()))
with check (athlete_id = (select auth.uid()));

grant select, delete on public.auto_plan_sessions to authenticated;
grant insert (plan_id, slot, session_id, scheduled_date, digest, planned_minutes, expected_rpe) on public.auto_plan_sessions to authenticated;
grant update (session_id, scheduled_date, digest, planned_minutes, expected_rpe) on public.auto_plan_sessions to authenticated;
create policy auto_plan_sessions_select on public.auto_plan_sessions for select to authenticated
using (exists (select 1 from public.auto_plans p where p.id = plan_id and private.has_athlete_access(p.athlete_id)));
create policy auto_plan_sessions_insert on public.auto_plan_sessions for insert to authenticated
with check (exists (select 1 from public.auto_plans p where p.id = plan_id and p.athlete_id = (select auth.uid())));
create policy auto_plan_sessions_update on public.auto_plan_sessions for update to authenticated
using (exists (select 1 from public.auto_plans p where p.id = plan_id and p.athlete_id = (select auth.uid())))
with check (exists (select 1 from public.auto_plans p where p.id = plan_id and p.athlete_id = (select auth.uid())));
create policy auto_plan_sessions_delete on public.auto_plan_sessions for delete to authenticated
using (exists (select 1 from public.auto_plans p where p.id = plan_id and p.athlete_id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- 2. Envois vers la montre : un seul par opération groupée
-- ---------------------------------------------------------------------------

/**
 * Comme avant (un envoi en file par changement visible sur la montre), sauf pendant une écriture
 * groupée d'un plan automatique (réglage de transaction « tricoach.defer_device_sync ») : la
 * fonction qui écrit met alors un seul envoi en file, à la fin.
 */
create or replace function private.device_session_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('tricoach.defer_device_sync', true), '') = 'on' then
    return null;
  end if;
  if tg_op = 'INSERT' then
    if new.state = 'published' and new.source = 'tricoach' then
      perform private.enqueue_device_sync(new.athlete_id);
    end if;
  elsif tg_op = 'DELETE' then
    if old.state = 'published' and old.source = 'tricoach' then
      perform private.enqueue_device_sync(old.athlete_id);
    end if;
  elsif new.source = 'tricoach'
    and (old.state = 'published' or new.state = 'published')
    and (new.state, new.version, new.scheduled_date, new.athlete_id) is distinct from (old.state, old.version, old.scheduled_date, old.athlete_id) then
    perform private.enqueue_device_sync(new.athlete_id);
    if new.athlete_id <> old.athlete_id then
      perform private.enqueue_device_sync(old.athlete_id);
    end if;
  end if;
  return null;
end;
$$;

/** Un envoi vers la montre pour l'utilisateur connecté (fin d'une écriture groupée). */
create function private.enqueue_own_device_sync()
returns void
language sql
security definer
set search_path = ''
as $$
  select private.enqueue_device_sync((select auth.uid()));
$$;

-- ---------------------------------------------------------------------------
-- 3. Écriture des séances d'un plan
-- ---------------------------------------------------------------------------

/** Empreinte d'une séance : tout ce qui, s'il change, signale une modification par quelqu'un. */
create function private.auto_session_digest(
  p_date date, p_start time, p_sport text, p_title text, p_objective text, p_description text,
  p_nutrition text, p_content jsonb, p_state text, p_duration integer, p_distance numeric
)
returns text
language sql
immutable
set search_path = ''
as $$
  select md5(jsonb_build_array(p_date, p_start, p_sport, p_title, p_objective, p_description, p_nutrition, p_content, p_state, p_duration, p_distance)::text);
$$;

/** Empreinte d'une séance voulue par le plan (élément envoyé par l'application), typée comme la table. */
create function private.auto_item_digest(p_item jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select private.auto_session_digest(
    (p_item ->> 'date')::date, null::time, p_item ->> 'sport', p_item ->> 'title', p_item ->> 'objective',
    p_item ->> 'description', null::text, p_item -> 'content', 'published',
    (p_item ->> 'planned_duration_s')::integer, (p_item ->> 'planned_distance_m')::numeric(9, 1)
  );
$$;

/**
 * La séance porte-t-elle quelque chose que le plan ne doit pas effacer : déclaration de l'athlète,
 * commentaire, modification en attente, activité rattachée ou proposée ?
 */
create function private.auto_session_locked(p_session uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.session_completions c where c.session_id = p_session)
    or exists (select 1 from public.session_comments c where c.session_id = p_session)
    or exists (select 1 from public.planned_session_drafts d where d.session_id = p_session)
    or exists (select 1 from public.session_activity_matches m where m.session_id = p_session and m.status <> 'rejected');
$$;

/** Contrôle d'un élément envoyé par l'application (le contenu est contrôlé par la table). */
create function private.check_auto_item(p_item jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if jsonb_typeof(p_item) <> 'object'
     or coalesce(p_item ->> 'slot', '') !~ '^w[0-9]{2}-[a-z0-9-]{1,30}$'
     or (p_item ->> 'date') is null
     or jsonb_typeof(p_item -> 'content') <> 'object' then
    raise exception 'invalid_session_payload' using errcode = '22023';
  end if;
end;
$$;

/** Écrit une séance du plan (publiée, au nom de l'appelant) et sa place dans le plan. */
create function private.write_auto_session(p_plan uuid, p_athlete uuid, p_item jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session uuid;
  v_digest text;
begin
  perform private.check_auto_item(p_item);
  insert into public.planned_sessions (
    athlete_id, scheduled_date, sport, title, objective, description, content, planned_duration_s, planned_distance_m, state
  )
  values (
    p_athlete, (p_item ->> 'date')::date, p_item ->> 'sport', p_item ->> 'title', p_item ->> 'objective', p_item ->> 'description',
    p_item -> 'content', (p_item ->> 'planned_duration_s')::integer, (p_item ->> 'planned_distance_m')::numeric(9, 1), 'published'
  )
  returning id, private.auto_session_digest(
    scheduled_date, start_time, sport, title, objective, description, nutrition_notes, content, state, planned_duration_s, planned_distance_m
  )
  into v_session, v_digest;

  insert into public.auto_plan_sessions (plan_id, slot, session_id, scheduled_date, digest, planned_minutes, expected_rpe)
  values (
    p_plan, p_item ->> 'slot', v_session, (p_item ->> 'date')::date, v_digest,
    least(1440, greatest(0, round((p_item ->> 'minutes')::numeric)))::smallint, (p_item ->> 'expected_rpe')::numeric(3, 1)
  )
  on conflict (plan_id, slot) do update
    set session_id = excluded.session_id,
        scheduled_date = excluded.scheduled_date,
        digest = excluded.digest,
        planned_minutes = excluded.planned_minutes,
        expected_rpe = excluded.expected_rpe;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Fonctions appelées par l'application
-- ---------------------------------------------------------------------------

/**
 * Crée le plan de l'appelant et ses séances, en une transaction. Un plan en cours dont la course
 * est passée (p_today, date locale de l'athlète) est d'abord marqué terminé. p_event : la
 * compétition (nom, discipline, distance), reprise si une compétition existe déjà ce jour-là.
 */
create function public.create_auto_plan(
  p_params jsonb,
  p_start date,
  p_race date,
  p_today date,
  p_event jsonb,
  p_sessions jsonb,
  p_inputs text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_athlete uuid := (select auth.uid());
  v_plan uuid;
  v_event uuid;
  v_item jsonb;
begin
  if v_athlete is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if jsonb_typeof(p_sessions) is distinct from 'array' or jsonb_array_length(p_sessions) = 0 or jsonb_array_length(p_sessions) > 600 then
    raise exception 'invalid_session_payload' using errcode = '22023';
  end if;

  update public.auto_plans
  set status = 'finished'
  where athlete_id = v_athlete and status = 'active' and race_date < p_today;
  if exists (select 1 from public.auto_plans where athlete_id = v_athlete and status = 'active') then
    raise exception 'auto_plan_exists' using errcode = '23505';
  end if;

  if p_event is not null then
    select e.id into v_event
    from public.athlete_events e
    where e.athlete_id = v_athlete and e.event_date = p_race
    order by e.priority, e.created_at
    limit 1;
    if v_event is null then
      insert into public.athlete_events (athlete_id, name, event_date, priority, sport, distance_label)
      values (
        v_athlete, left(btrim(p_event ->> 'name'), 120), p_race, 'A', p_event ->> 'sport',
        nullif(left(btrim(coalesce(p_event ->> 'distance', '')), 60), '')
      )
      returning id into v_event;
    end if;
  end if;

  insert into public.auto_plans (athlete_id, params, start_date, race_date, event_id, inputs_digest, synced_at)
  values (v_athlete, p_params, p_start, p_race, v_event, p_inputs, now())
  returning id into v_plan;

  -- Une seule mise en file vers la montre pour tout le plan.
  perform set_config('tricoach.defer_device_sync', 'on', true);
  for v_item in select value from jsonb_array_elements(p_sessions) loop
    if (v_item ->> 'date')::date < p_start or (v_item ->> 'date')::date > p_race then
      raise exception 'invalid_session_payload' using errcode = '22023';
    end if;
    perform private.write_auto_session(v_plan, v_athlete, v_item);
  end loop;
  perform set_config('tricoach.defer_device_sync', '', true);
  perform private.enqueue_own_device_sync();
  return v_plan;
end;
$$;

/**
 * Met les séances à venir (à partir de p_from) au niveau de ce que veut le plan (p_sessions) :
 * - séance intacte que le plan veut autrement : remplacée ; qu'il ne veut plus : supprimée ;
 * - séance modifiée, commentée, déclarée, rapprochée, ou supprimée par quelqu'un : laissée telle
 *   quelle, et jamais recréée ;
 * - place nouvelle (jour redevenu disponible…) : séance créée.
 * Idempotente : rien ne change si le plan veut ce qui est déjà au calendrier.
 * Rend le nombre de séances créées, remplacées, retirées et laissées en place.
 */
create function public.sync_auto_plan(p_plan uuid, p_from date, p_sessions jsonb, p_inputs text default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_plan public.auto_plans%rowtype;
  v_slot public.auto_plan_sessions%rowtype;
  v_row public.planned_sessions%rowtype;
  v_wanted jsonb := '{}'::jsonb;
  v_item jsonb;
  v_inserted integer := 0;
  v_replaced integer := 0;
  v_removed integer := 0;
  v_kept integer := 0;
begin
  if jsonb_typeof(p_sessions) is distinct from 'array' or jsonb_array_length(p_sessions) > 600 then
    raise exception 'invalid_session_payload' using errcode = '22023';
  end if;
  select * into v_plan from public.auto_plans where id = p_plan for update;
  if not found or v_plan.athlete_id is distinct from (select auth.uid()) then
    raise exception 'auto_plan_not_found' using errcode = '42501';
  end if;
  if v_plan.status <> 'active' then
    raise exception 'auto_plan_not_active' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_sessions) loop
    perform private.check_auto_item(v_item);
    if (v_item ->> 'date')::date >= p_from and (v_item ->> 'date')::date <= v_plan.race_date then
      v_wanted := v_wanted || jsonb_build_object(v_item ->> 'slot', v_item);
    end if;
  end loop;

  perform set_config('tricoach.defer_device_sync', 'on', true);
  for v_slot in
    select * from public.auto_plan_sessions s
    where s.plan_id = p_plan and s.scheduled_date >= p_from
    order by s.slot
    for update
  loop
    if v_slot.session_id is null then
      -- Supprimée par quelqu'un : jamais recréée.
      v_wanted := v_wanted - v_slot.slot;
      v_kept := v_kept + 1;
      continue;
    end if;
    select * into v_row from public.planned_sessions where id = v_slot.session_id;
    if not found
       or private.auto_session_digest(
            v_row.scheduled_date, v_row.start_time, v_row.sport, v_row.title, v_row.objective, v_row.description,
            v_row.nutrition_notes, v_row.content, v_row.state, v_row.planned_duration_s, v_row.planned_distance_m
          ) <> v_slot.digest
       or private.auto_session_locked(v_slot.session_id) then
      v_wanted := v_wanted - v_slot.slot;
      v_kept := v_kept + 1;
      continue;
    end if;
    if not (v_wanted ? v_slot.slot) then
      delete from public.planned_sessions where id = v_slot.session_id;
      delete from public.auto_plan_sessions where plan_id = p_plan and slot = v_slot.slot;
      v_removed := v_removed + 1;
    elsif private.auto_item_digest(v_wanted -> v_slot.slot) <> v_slot.digest then
      delete from public.planned_sessions where id = v_slot.session_id;
      perform private.write_auto_session(p_plan, v_plan.athlete_id, v_wanted -> v_slot.slot);
      v_wanted := v_wanted - v_slot.slot;
      v_replaced := v_replaced + 1;
    else
      v_wanted := v_wanted - v_slot.slot;
    end if;
  end loop;

  for v_item in select value from jsonb_each(v_wanted) order by key loop
    -- Place déjà connue (avant p_from) : le plan ne revient pas sur le passé.
    if exists (select 1 from public.auto_plan_sessions s where s.plan_id = p_plan and s.slot = v_item ->> 'slot') then
      continue;
    end if;
    perform private.write_auto_session(p_plan, v_plan.athlete_id, v_item);
    v_inserted := v_inserted + 1;
  end loop;
  perform set_config('tricoach.defer_device_sync', '', true);
  if v_inserted + v_replaced + v_removed > 0 then
    perform private.enqueue_own_device_sync();
  end if;

  update public.auto_plans
  set synced_at = now(), inputs_digest = coalesce(p_inputs, inputs_digest)
  where id = p_plan;
  return jsonb_build_object('inserted', v_inserted, 'replaced', v_replaced, 'removed', v_removed, 'kept', v_kept);
end;
$$;

/**
 * Arrête le plan de l'appelant : ses séances à venir (à partir de p_from) encore intactes sont
 * retirées du calendrier ; les autres restent. Rend le nombre de séances retirées.
 */
create function public.stop_auto_plan(p_plan uuid, p_from date)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_plan public.auto_plans%rowtype;
  v_slot public.auto_plan_sessions%rowtype;
  v_row public.planned_sessions%rowtype;
  v_removed integer := 0;
begin
  select * into v_plan from public.auto_plans where id = p_plan for update;
  if not found or v_plan.athlete_id is distinct from (select auth.uid()) then
    raise exception 'auto_plan_not_found' using errcode = '42501';
  end if;
  if v_plan.status <> 'active' then
    raise exception 'auto_plan_not_active' using errcode = '22023';
  end if;
  perform set_config('tricoach.defer_device_sync', 'on', true);
  for v_slot in
    select * from public.auto_plan_sessions s
    where s.plan_id = p_plan and s.scheduled_date >= p_from and s.session_id is not null
    for update
  loop
    select * into v_row from public.planned_sessions where id = v_slot.session_id;
    if found
       and private.auto_session_digest(
             v_row.scheduled_date, v_row.start_time, v_row.sport, v_row.title, v_row.objective, v_row.description,
             v_row.nutrition_notes, v_row.content, v_row.state, v_row.planned_duration_s, v_row.planned_distance_m
           ) = v_slot.digest
       and not private.auto_session_locked(v_slot.session_id) then
      delete from public.planned_sessions where id = v_slot.session_id;
      v_removed := v_removed + 1;
    end if;
  end loop;
  perform set_config('tricoach.defer_device_sync', '', true);
  if v_removed > 0 then
    perform private.enqueue_own_device_sync();
  end if;
  update public.auto_plans set status = 'stopped', stopped_at = now() where id = p_plan;
  return v_removed;
end;
$$;

revoke all on function
  private.enqueue_own_device_sync(),
  private.auto_session_digest(date, time, text, text, text, text, text, jsonb, text, integer, numeric),
  private.auto_item_digest(jsonb),
  private.auto_session_locked(uuid),
  private.check_auto_item(jsonb),
  private.write_auto_session(uuid, uuid, jsonb)
from public, anon, authenticated;
grant execute on function
  private.enqueue_own_device_sync(),
  private.auto_session_digest(date, time, text, text, text, text, text, jsonb, text, integer, numeric),
  private.auto_item_digest(jsonb),
  private.auto_session_locked(uuid),
  private.check_auto_item(jsonb),
  private.write_auto_session(uuid, uuid, jsonb)
to authenticated, service_role;

revoke all on function
  public.create_auto_plan(jsonb, date, date, date, jsonb, jsonb, text),
  public.sync_auto_plan(uuid, date, jsonb, text),
  public.stop_auto_plan(uuid, date)
from public, anon;
grant execute on function
  public.create_auto_plan(jsonb, date, date, date, jsonb, jsonb, text),
  public.sync_auto_plan(uuid, date, jsonb, text),
  public.stop_auto_plan(uuid, date)
to authenticated;

-- ===== Inscription des migrations appliquées =====

insert into supabase_migrations.schema_migrations (version, name)
values ('20261031100000', 'intervals_planned'), ('20261213000000', 'auto_plans')
on conflict (version) do nothing;

commit;
