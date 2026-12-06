begin;

-- One row per available weekday, with optional local wall-clock periods.
-- A NULL hours column preserves weekday-only availability for existing rooms.
create or replace function public.valid_room_hours(periods jsonb)
returns boolean
language plpgsql immutable strict
set search_path = ''
as $$
declare
  period jsonb;
  opens text;
  closes text;
  previous_end text;
begin
  if jsonb_typeof(periods) <> 'array' then return false; end if;
  if jsonb_array_length(periods) = 0 then return false; end if;

  for period in select value from jsonb_array_elements(periods) order by (value->>'start') collate "C"
  loop
    opens := period->>'start';
    closes := period->>'end';
    if opens is null or closes is null
       or opens !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or closes !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'
       or opens collate "C" >= closes
       or opens collate "C" < previous_end then
      return false;
    end if;
    previous_end := closes;
  end loop;
  return true;
end;
$$;

alter table public.room_day add column if not exists hours jsonb;
alter table public.room_day drop constraint if exists room_day_hours_check;
alter table public.room_day add constraint room_day_hours_check
  check (hours is null or public.valid_room_hours(hours));

create or replace function public.save_room_schedule(
  p_room_id bigint, p_building text, p_room_number text, p_capacity integer, p_schedule jsonb
) returns bigint
language plpgsql security invoker
set search_path = ''
as $$
declare
  saved_id bigint;
  entry jsonb;
  weekday integer;
  kept_days integer[] := '{}';
begin
  if not public.is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if nullif(trim(p_building), '') is null or nullif(trim(p_room_number), '') is null
     or p_capacity is null or p_capacity < 1 then
    raise exception 'Enter a building, room number and positive capacity.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_schedule) is distinct from 'array' then
    raise exception 'Enter a weekly room schedule.' using errcode = '22023';
  end if;

  if p_room_id is null then
    insert into public.room (building, room_number, group_capacity)
    values (trim(p_building), trim(p_room_number), p_capacity) returning id into saved_id;
  else
    -- Updating the parent also serializes concurrent schedule edits for this room.
    update public.room set building = trim(p_building), room_number = trim(p_room_number),
      group_capacity = p_capacity where id = p_room_id returning id into strict saved_id;
  end if;

  for entry in select value from jsonb_array_elements(p_schedule)
  loop
    if jsonb_typeof(entry->'day') is distinct from 'number'
       or (entry->>'day') !~ '^[0-4]$' then
      raise exception 'Choose a weekday from Monday to Friday.' using errcode = '22023';
    end if;
    weekday := (entry->>'day')::integer;
    if weekday = any(kept_days) then
      raise exception 'List each weekday once.' using errcode = '22023';
    end if;
    kept_days := array_append(kept_days, weekday);

    if entry ? 'hours' then
      -- Explicit null means the full weekday; an omitted key preserves saved hours.
      insert into public.room_day (room_id, day, hours)
      values (saved_id, weekday, nullif(entry->'hours', 'null'::jsonb))
      on conflict (room_id, day) do update set hours = excluded.hours;
    else
      insert into public.room_day (room_id, day) values (saved_id, weekday)
      on conflict (room_id, day) do nothing;
    end if;
  end loop;

  delete from public.room_day where room_id = saved_id and not (day = any(kept_days));
  return saved_id;
end;
$$;

revoke all on function public.save_room_schedule(bigint,text,text,integer,jsonb) from public, anon;
grant execute on function public.save_room_schedule(bigint,text,text,integer,jsonb) to authenticated;

commit;
