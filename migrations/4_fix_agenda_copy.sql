begin;

-- Resource rows live in agenda with large negative weeks. Copying an agenda
-- must not renumber those rows. Later agendas move to the next week in two
-- statements so each row is updated once. The copy also keeps the source unit.
alter table public.agenda
  add column if not exists "unitValue" integer;

create or replace function public.copy_agenda(source_agenda_id integer)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  new_agenda_id integer;
  source_week integer;
  source_section record;
  new_section_id integer;
  shifted_ids bigint[];
begin
  if not public.is_admin() then
    raise exception 'Admin only';
  end if;

  select week
  into source_week
  from public.agenda
  where id = source_agenda_id;

  if source_week is null then
    raise exception 'Cannot copy agenda without a week';
  end if;

  -- Shift later agendas to the next week. Negate the selected rows first so
  -- the unique week constraint cannot collide, then restore only those rows.
  -- Separate statements are required: one statement applies a single
  -- modification when it targets the same row twice, and that left later
  -- agendas negative. Resource rows are not selected.
  with shifted as (
    update public.agenda
    set week = -week
    where week > source_week
    returning id
  )
  select coalesce(array_agg(shifted.id), '{}'::bigint[])
  into shifted_ids
  from shifted;

  update public.agenda
  set week = -week + 1
  where id = any(shifted_ids);

  insert into public.agenda (
    title,
    description,
    week,
    start_date,
    end_date,
    enabled,
    "unitValue"
  )
  select
    title || ' Copy',
    description,
    source_week + 1,
    start_date,
    end_date,
    false,
    "unitValue"
  from public.agenda
  where id = source_agenda_id
  returning id into new_agenda_id;

  for source_section in
    select *
    from public.section
    where agenda_id = source_agenda_id
    order by "order"
  loop
    insert into public.section (
      agenda_id,
      title,
      description,
      type,
      "order"
    )
    values (
      new_agenda_id,
      source_section.title,
      source_section.description,
      source_section.type,
      source_section."order"
    )
    returning id into new_section_id;

    insert into public.task (
      section_id,
      title,
      description,
      link,
      "order"
    )
    select
      new_section_id,
      title,
      description,
      link,
      "order"
    from public.task
    where section_id = source_section.id;
  end loop;

  return new_agenda_id;
end;
$$;

commit;
