-- Run on a disposable database after applying the schema or migration 3.
-- Execute as the database owner so the two test identities can be created.
begin;
insert into auth.users (id, email) values
  ('2527a588-25d2-4751-ae77-a0b600000206', 'admin-206@example.invalid'),
  ('2527a588-25d2-4751-ae77-a0b600000209', 'student-209@example.invalid');
delete from public.profile where user_id = '2527a588-25d2-4751-ae77-a0b600000206';
insert into public.profile (user_id, role)
  values ('2527a588-25d2-4751-ae77-a0b600000206', 'admin');
set local role authenticated;
set local request.jwt.claim.sub = '2527a588-25d2-4751-ae77-a0b600000206';

do $$
declare
  room_a bigint;
  room_b bigint;
  mon jsonb := '[{"start":"09:00","end":"10:00"},{"start":"10:00","end":"11:30"}]';
  tue jsonb := '[{"start":"13:00","end":"14:00"}]';
  schedule jsonb;
  invalid jsonb;
  result jsonb;
begin
  room_a := public.save_room_schedule(null,'Lab','A',2,'[{"day":0},{"day":1}]');
  room_b := public.save_room_schedule(null,'Lab','B',1,'[{"day":4}]');
  schedule := jsonb_build_array(jsonb_build_object('day',0,'hours',mon),
                                jsonb_build_object('day',1,'hours',tue));
  perform public.save_room_schedule(room_a,'Lab','A',3,schedule);
  perform public.save_room_schedule(room_a,'Lab','A',3,'[{"day":0},{"day":1}]');
  select jsonb_agg(jsonb_build_object('day',day,'hours',hours) order by day)
    into result from public.room_day where room_id = room_a;
  if result is distinct from schedule then raise exception 'Saved hours did not round-trip'; end if;

  for invalid in select value from jsonb_array_elements('[
    [{"day":0,"hours":[]}],
    [{"day":0,"hours":[{"start":"09:00"}]}],
    [{"day":0,"hours":[{"end":"10:00"}]}],
    [{"day":0,"hours":[{"start":"09:00","end":"09:00"}]}],
    [{"day":0,"hours":[{"start":"17:00","end":"09:00"}]}],
    [{"day":0,"hours":[{"start":"09:00","end":"11:00"},{"start":"08:00","end":"10:00"}]}],
    [{"day":0,"hours":[{"start":"09:60","end":"11:00"}]}],
    [{"day":1,"hours":null},{"day":0,"hours":[]}],
    [{"day":0},{"day":0}], [{"day":5}], [{"day":"0"}]
  ]')
  loop
    begin
      perform public.save_room_schedule(room_a,'Changed','Z',9,invalid);
      raise exception 'Unexpectedly saved invalid schedule: %', invalid;
    exception when check_violation or invalid_parameter_value then null;
    end;
  end loop;
  select jsonb_agg(jsonb_build_object('day',day,'hours',hours) order by day)
    into result from public.room_day where room_id = room_a;
  if result is distinct from schedule
     or (select building from public.room where id = room_a) <> 'Lab' then
    raise exception 'Failed edit changed a saved room';
  end if;

  begin
    perform public.save_room_schedule(null,'Lab','Invalid',1,'[{"day":0,"hours":[]}]');
    raise exception 'Accepted a room with invalid hours';
  exception when check_violation then null;
  end;
  if exists (select from public.room where building = 'Lab' and room_number = 'Invalid') then
    raise exception 'Failed creation left a partial room';
  end if;

  perform public.save_room_schedule(room_a,'Lab','A',3,'[{"day":0,"hours":null}]');
  if (select count(*) from public.room_day where room_id = room_a) <> 1
     or not exists (select from public.room_day where room_id = room_a and day = 0 and hours is null)
     then raise exception 'Removing hours or days failed'; end if;
  perform public.save_room_schedule(room_a,'Lab','A',3,'[]');
  if exists (select from public.room_day where room_id = room_a)
     or not exists (select from public.room_day where room_id = room_b and day = 4 and hours is null)
     then raise exception 'Clearing one room affected another room'; end if;

  if not public.valid_room_hours('[{"start":"22:00","end":"24:00"}]') then
    raise exception 'Explicit end-of-day boundary failed';
  end if;
end;
$$;

set local request.jwt.claim.sub = '2527a588-25d2-4751-ae77-a0b600000209';
do $$
begin
  perform public.save_room_schedule(null,'Lab','C',1,'[]');
  raise exception 'Student saved a room';
exception when insufficient_privilege then null;
end;
$$;
rollback;
