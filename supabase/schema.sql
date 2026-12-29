-- Run once in a new Supabase project. If a table already exists, stop rather than replace it.
begin;

create table public.playbook_boards (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  revision uuid,
  columns jsonb not null default '[]' check (jsonb_typeof(columns) = 'array'),
  members jsonb not null default '[]' check (jsonb_typeof(members) = 'array'),
  labels jsonb not null default '[]' check (jsonb_typeof(labels) = 'array')
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  description text not null default '' check (length(description) <= 3000),
  status text not null default 'todo' check (status in ('todo','in_progress','in_review','done')),
  custom_column_id uuid,
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  due_date date,
  member_ids uuid[] not null default '{}',
  label_ids uuid[] not null default '{}',
  cover boolean not null default false,
  created_at timestamptz not null default now(),
  unique(user_id, id),
  check (custom_column_id is null or status = 'todo')
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  task_id uuid not null,
  body text not null check (length(btrim(body)) between 1 and 1500),
  created_at timestamptz not null default now(),
  -- The task and the person writing the comment have to belong to the same board.
  foreign key (user_id, task_id) references public.tasks(user_id, id) on delete cascade
);
create index tasks_user_created on public.tasks(user_id, created_at desc);
create index comments_user_task_created on public.comments(user_id, task_id, created_at);

alter table public.playbook_boards enable row level security;
alter table public.tasks enable row level security;
alter table public.comments enable row level security;
revoke all on public.playbook_boards, public.tasks, public.comments from public, anon, authenticated;
grant select, insert, update, delete on public.playbook_boards, public.tasks, public.comments to authenticated;

-- Even a guest gets an ID. The browser doesn't get to choose whose board it opens.
create policy own_board on public.playbook_boards for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_tasks on public.tasks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_comments on public.comments for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create function public.load_playbook(expected_owner uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
  result jsonb;
begin
  if me is null or me is distinct from expected_owner then raise exception 'session_changed'; end if;
  select jsonb_build_object(
    'revision', b.revision,
    'columns', coalesce(b.columns, '[]'::jsonb),
    'members', coalesce(b.members, '[]'::jsonb),
    'labels', coalesce(b.labels, '[]'::jsonb),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object(
      'id', t.id, 'title', t.title, 'description', t.description, 'priority', t.priority,
      'columnId', coalesce(t.custom_column_id::text, t.status), 'dueDate', coalesce(to_char(t.due_date,'YYYY-MM-DD'),''),
      'members', t.member_ids, 'labels', t.label_ids, 'cover', t.cover, 'createdAt', t.created_at
    ) order by t.created_at desc, t.id) from public.tasks t where t.user_id = me), '[]'::jsonb),
    'comments', coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id, 'taskId', c.task_id, 'body', c.body, 'createdAt', c.created_at
    ) order by c.created_at, c.id) from public.comments c where c.user_id = me), '[]'::jsonb)
  ) into result
  from (select me as user_id) viewer left join public.playbook_boards b on b.user_id = viewer.user_id;
  return result;
end;
$$;

-- The board is small. Save a change in one go so a failed request can't leave half a move.
create function public.save_playbook(expected_owner uuid, previous_revision uuid, payload jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
  current_revision uuid;
  next_revision uuid := (payload->>'revision')::uuid;
  field_name text;
begin
  if me is null or me is distinct from expected_owner then raise exception 'session_changed'; end if;
  if next_revision is null then raise exception 'invalid_revision'; end if;
  foreach field_name in array array['columns','labels','members','tasks','comments'] loop
    if jsonb_typeof(payload->field_name) is distinct from 'array' then raise exception 'invalid_board'; end if;
  end loop;
  insert into public.playbook_boards(user_id) values(me) on conflict (user_id) do nothing;
  select revision into current_revision from public.playbook_boards where user_id = me for update;
  if current_revision = next_revision then return next_revision; end if;
  if current_revision is distinct from previous_revision then raise exception 'stale_board'; end if;

  if exists (
    select 1 from (
      select lower(regexp_replace(btrim(col->>'name'), '[[:space:]]+', ' ', 'g')) as name
      from jsonb_array_elements(payload->'columns') col
    ) names group by name
    having count(*)>1 or name is null or length(name) not between 1 and 40
       or name in ('to do','in progress','in review','done')
  ) then raise exception 'invalid_column'; end if;
  if exists (
    select 1 from jsonb_array_elements(payload->'tasks') task
    where task->>'columnId' not in ('todo','in_progress','in_review','done')
      and not exists (select 1 from jsonb_array_elements(payload->'columns') col
                      where col->>'id' = task->>'columnId')
  ) then raise exception 'unknown_column'; end if;

  update public.playbook_boards set revision=next_revision, columns=payload->'columns',
    members=payload->'members', labels=payload->'labels' where user_id=me;

  delete from public.tasks t where t.user_id=me and not exists (
    select 1 from jsonb_array_elements(payload->'tasks') x where (x->>'id')::uuid=t.id
  );
  -- Custom lanes hold open work. Moving it back to To Do only clears the custom ID.
  insert into public.tasks as t(id,user_id,title,description,status,custom_column_id,priority,due_date,
    member_ids,label_ids,cover,created_at)
  select (x->>'id')::uuid,me,btrim(x->>'title'),x->>'description',
    case when x->>'columnId' in ('todo','in_progress','in_review','done') then x->>'columnId' else 'todo' end,
    case when x->>'columnId' not in ('todo','in_progress','in_review','done') then (x->>'columnId')::uuid end,
    x->>'priority',nullif(x->>'dueDate','')::date,
    array(select jsonb_array_elements_text(x->'members')::uuid),
    array(select jsonb_array_elements_text(x->'labels')::uuid),
    (x->>'cover')::boolean,(x->>'createdAt')::timestamptz
  from jsonb_array_elements(payload->'tasks') x
  on conflict (user_id,id) do update set title=excluded.title,description=excluded.description,
    status=excluded.status,custom_column_id=excluded.custom_column_id,priority=excluded.priority,
    due_date=excluded.due_date,member_ids=excluded.member_ids,label_ids=excluded.label_ids,cover=excluded.cover
  where (t.title,t.description,t.status,t.custom_column_id,t.priority,t.due_date,t.member_ids,t.label_ids,t.cover)
    is distinct from (excluded.title,excluded.description,excluded.status,excluded.custom_column_id,
      excluded.priority,excluded.due_date,excluded.member_ids,excluded.label_ids,excluded.cover);

  -- Comments stay with their task. Deleting that task removes its comments as well.
  insert into public.comments(id,user_id,task_id,body,created_at)
  select (x->>'id')::uuid,me,(x->>'taskId')::uuid,btrim(x->>'body'),(x->>'createdAt')::timestamptz
  from jsonb_array_elements(payload->'comments') x
  on conflict (id) do nothing;
  return next_revision;
end;
$$;
revoke execute on function public.load_playbook(uuid), public.save_playbook(uuid,uuid,jsonb) from public, anon;
grant execute on function public.load_playbook(uuid), public.save_playbook(uuid,uuid,jsonb) to authenticated;
commit;
