-- 本月排练时长及可恢复取消状态；历史记录保留空时间。
ALTER TABLE app.rehearsals
  ADD COLUMN starts_at TIMESTAMPTZ,
  ADD COLUMN ends_at TIMESTAMPTZ,
  ADD COLUMN cancelled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD CONSTRAINT rehearsals_time_check CHECK (
    (starts_at IS NULL AND ends_at IS NULL) OR
    (starts_at IS NOT NULL AND ends_at IS NOT NULL AND ends_at > starts_at
      AND date_trunc('minute', starts_at) = starts_at AND date_trunc('minute', ends_at) = ends_at
      AND (starts_at AT TIME ZONE 'Asia/Shanghai')::date = rehearsal_date)
  );

CREATE FUNCTION app.band_time(p_value TEXT) RETURNS TIMESTAMPTZ
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE result TIMESTAMPTZ;
BEGIN
  IF p_value IS NULL OR p_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?(Z|[+-][0-9]{2}:[0-9]{2})$' THEN
    RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '请填写带时区的有效排练时间。';
  END IF;
  result := p_value::timestamptz;
  IF date_trunc('minute', result) <> result THEN
    RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '排练时间精度须为分钟。';
  END IF;
  RETURN result;
EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
  RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '排练时间不正确。';
END
$$;

CREATE FUNCTION app.band_monthly_rehearsal_duration(p_now TIMESTAMPTZ) RETURNS JSONB
LANGUAGE SQL STABLE SET search_path = pg_catalog, app AS $$
  WITH bounds AS (
    SELECT date_trunc('month', p_now AT TIME ZONE 'Asia/Shanghai') AS local_start
  ), month_bounds AS (
    SELECT local_start AT TIME ZONE 'Asia/Shanghai' AS start_at,
      (local_start + interval '1 month') AT TIME ZONE 'Asia/Shanghai' AS next_at,
      to_char(local_start, 'YYYY-MM') AS month FROM bounds
  ), eligible AS (
    SELECT r.starts_at, r.ends_at FROM app.rehearsals r, month_bounds b
    WHERE NOT r.cancelled AND r.starts_at >= b.start_at AND r.starts_at < b.next_at AND r.ends_at IS NOT NULL
  )
  SELECT jsonb_build_object('month', b.month,
    'totalMinutes', COALESCE((SELECT sum(extract(epoch FROM (ends_at - starts_at)) / 60)::bigint FROM eligible WHERE ends_at <= p_now), 0),
    'serverNow', p_now,
    'nextRefreshAt', LEAST(b.next_at, COALESCE((SELECT min(ends_at) FROM eligible WHERE ends_at > p_now), b.next_at)))
  FROM month_bounds b
$$;

CREATE OR REPLACE FUNCTION app.band_rehearsals(p_id UUID DEFAULT NULL) RETURNS JSONB
LANGUAGE SQL STABLE SET search_path = pg_catalog, app AS $$
  SELECT COALESCE(jsonb_agg(row_data ORDER BY rehearsal_date DESC, created_at DESC, id), '[]'::jsonb)
  FROM (
    SELECT r.id, r.rehearsal_date, r.created_at,
      jsonb_build_object('id', r.id, 'date', r.rehearsal_date::text, 'createdBy', r.created_by,
        'startsAt', r.starts_at, 'endsAt', r.ends_at, 'cancelled', r.cancelled,
        'songs', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title) ORDER BY rs.position)
          FROM app.rehearsal_songs rs JOIN app.songs s ON s.id = rs.song_id WHERE rs.rehearsal_id = r.id), '[]'::jsonb),
        'attendance', COALESCE((SELECT jsonb_agg(jsonb_build_object('memberId', a.member_id, 'status', a.status) ORDER BY a.member_id)
          FROM app.attendance a WHERE a.rehearsal_id = r.id), '[]'::jsonb)) AS row_data
    FROM app.rehearsals r WHERE p_id IS NULL OR r.id = p_id
  ) records
$$;

CREATE OR REPLACE FUNCTION app.band_dispatch(p_action TEXT, p_data JSONB, p_member_id UUID, p_today DATE)
RETURNS JSONB LANGUAGE plpgsql SET search_path = pg_catalog, app AS $$
DECLARE
  record_id UUID;
  owner_id UUID;
  created_id UUID;
  song_id UUID;
  record_date DATE;
  start_date DATE;
  end_date DATE;
  song JSONB;
  song_position INTEGER := 0;
  result JSONB;
  record_start TIMESTAMPTZ;
  record_end TIMESTAMPTZ;
  has_times BOOLEAN;
  is_cancelled BOOLEAN;
BEGIN
  IF p_member_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM app.members WHERE id = p_member_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P1011', MESSAGE = '此账号尚未加入乐队。';
  END IF;
  CASE p_action
    WHEN 'bootstrap' THEN
      IF p_member_id IS NULL THEN RAISE EXCEPTION USING ERRCODE = 'P1010', MESSAGE = '请先登录。'; END IF;
      RETURN jsonb_build_object(
        'currentMember', (SELECT jsonb_build_object('id', id, 'displayName', display_name) FROM app.members WHERE id = p_member_id),
        'members', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'displayName', display_name) ORDER BY display_name, id), '[]'::jsonb) FROM app.members),
        'songs', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'title', title) ORDER BY title, id), '[]'::jsonb) FROM app.songs),
        'today', p_today::text);
    WHEN 'rehearsals.list' THEN RETURN app.band_rehearsals();
    WHEN 'rehearsals.monthly-duration' THEN
      IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR p_data <> '{}'::jsonb THEN
        RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '统计请求不正确。';
      END IF;
      RETURN app.band_monthly_rehearsal_duration(now());
    WHEN 'rehearsals.set-cancelled' THEN
      IF p_member_id IS NULL THEN RAISE EXCEPTION USING ERRCODE = 'P1010', MESSAGE = '请先登录。'; END IF;
      IF jsonb_typeof(p_data) IS DISTINCT FROM 'object'
        OR (p_data - ARRAY['rehearsalId', 'cancelled']) <> '{}'::jsonb
        OR jsonb_typeof(p_data->'rehearsalId') IS DISTINCT FROM 'string'
        OR jsonb_typeof(p_data->'cancelled') IS DISTINCT FROM 'boolean' THEN
        RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '取消状态不正确。';
      END IF;
      record_id := (p_data->>'rehearsalId')::uuid;
      SELECT created_by INTO owner_id FROM app.rehearsals WHERE id = record_id FOR UPDATE;
      IF owner_id IS NULL THEN RAISE EXCEPTION USING ERRCODE = 'P1013', MESSAGE = '这次排练不存在。'; END IF;
      IF owner_id <> p_member_id THEN RAISE EXCEPTION USING ERRCODE = 'P1011', MESSAGE = '只有创建者可以取消或恢复排练。'; END IF;
      UPDATE app.rehearsals SET cancelled = (p_data->>'cancelled')::boolean, updated_at = now() WHERE id = record_id;
      RETURN app.band_rehearsals(record_id)->0;
    WHEN 'practices.list' THEN RETURN app.band_practices();
    WHEN 'rehearsals.save', 'practices.save' THEN
      IF p_member_id IS NULL THEN RAISE EXCEPTION USING ERRCODE = 'P1010', MESSAGE = '请先登录。'; END IF;
      IF jsonb_typeof(p_data) IS DISTINCT FROM 'object'
        OR (p_data - CASE WHEN p_action = 'rehearsals.save'
          THEN ARRAY['id', 'date', 'songs', 'create', 'startsAt', 'endsAt']
          ELSE ARRAY['id', 'date', 'songs', 'create'] END) <> '{}'::jsonb
        OR jsonb_typeof(p_data->'create') IS DISTINCT FROM 'boolean'
        OR jsonb_typeof(p_data->'songs') IS DISTINCT FROM 'array'
        OR jsonb_typeof(p_data->'id') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '记录内容不正确。';
      END IF;
      IF jsonb_array_length(p_data->'songs') NOT BETWEEN 1 AND 30 THEN
        RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '请填写1到30首歌曲。';
      END IF;
      record_id := (p_data->>'id')::uuid;
      record_date := app.band_date(p_data->>'date');
      IF p_action = 'rehearsals.save' THEN
        has_times := p_data ? 'startsAt' OR p_data ? 'endsAt';
        IF has_times THEN
          IF jsonb_typeof(p_data->'startsAt') IS DISTINCT FROM 'string'
            OR jsonb_typeof(p_data->'endsAt') IS DISTINCT FROM 'string' THEN
            RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '请同时填写开始和结束时间。';
          END IF;
          record_start := app.band_time(p_data->>'startsAt');
          record_end := app.band_time(p_data->>'endsAt');
          IF record_end <= record_start OR (record_start AT TIME ZONE 'Asia/Shanghai')::date <> record_date THEN
            RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '结束须晚于开始，排练日期须为开始日期。';
          END IF;
        ELSIF (p_data->>'create')::boolean THEN
          RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '请填写排练开始和结束时间；若正在使用旧版本，请刷新应用。';
        END IF;
      END IF;
      IF (p_data->>'create')::boolean THEN
        IF p_action = 'rehearsals.save' THEN
          INSERT INTO app.rehearsals(id, rehearsal_date, created_by, starts_at, ends_at) VALUES (record_id, record_date, p_member_id, record_start, record_end)
            ON CONFLICT(id) DO NOTHING RETURNING id INTO created_id;
          SELECT created_by INTO owner_id FROM app.rehearsals WHERE id = record_id FOR UPDATE;
        ELSE
          INSERT INTO app.practices(id, practice_date, member_id) VALUES (record_id, record_date, p_member_id)
            ON CONFLICT(id) DO NOTHING RETURNING id INTO created_id;
          SELECT member_id INTO owner_id FROM app.practices WHERE id = record_id FOR UPDATE;
        END IF;
        IF owner_id IS DISTINCT FROM p_member_id THEN
          RAISE EXCEPTION USING ERRCODE = 'P1014', MESSAGE = '记录编号已存在，请重新创建。';
        END IF;
        IF created_id IS NULL THEN
          IF p_action = 'rehearsals.save' THEN RETURN app.band_rehearsals(record_id)->0;
          ELSE RETURN app.band_practices(record_id)->0; END IF;
        END IF;
      ELSE
        IF p_action = 'rehearsals.save' THEN
          SELECT created_by INTO owner_id FROM app.rehearsals WHERE id = record_id FOR UPDATE;
        ELSE
          SELECT member_id INTO owner_id FROM app.practices WHERE id = record_id FOR UPDATE;
        END IF;
        IF owner_id IS NULL THEN RAISE EXCEPTION USING ERRCODE = 'P1013', MESSAGE = '这条记录不存在。'; END IF;
        IF owner_id <> p_member_id THEN
          RAISE EXCEPTION USING ERRCODE = 'P1011', MESSAGE = '这条记录只能由本人或创建者修改。';
        END IF;
        IF p_action = 'rehearsals.save' THEN
          IF NOT has_times AND EXISTS (
            SELECT 1 FROM app.rehearsals WHERE id = record_id AND starts_at IS NOT NULL
              AND (starts_at AT TIME ZONE 'Asia/Shanghai')::date <> record_date
          ) THEN
            RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '修改日期时请同步更新排练起止时间，刷新应用后重试。';
          END IF;
          UPDATE app.rehearsals SET rehearsal_date = record_date,
            starts_at = CASE WHEN has_times THEN record_start ELSE starts_at END,
            ends_at = CASE WHEN has_times THEN record_end ELSE ends_at END,
            updated_at = now() WHERE id = record_id;
        ELSE
          UPDATE app.practices SET practice_date = record_date, updated_at = now() WHERE id = record_id;
        END IF;
      END IF;
      IF p_action = 'rehearsals.save' THEN DELETE FROM app.rehearsal_songs WHERE rehearsal_id = record_id;
      ELSE DELETE FROM app.practice_songs WHERE practice_id = record_id; END IF;
      FOR song IN SELECT value FROM jsonb_array_elements(p_data->'songs') LOOP
        IF jsonb_typeof(song) IS DISTINCT FROM 'object'
          OR (song - ARRAY['title', 'normalized']) <> '{}'::jsonb
          OR jsonb_typeof(song->'title') IS DISTINCT FROM 'string'
          OR jsonb_typeof(song->'normalized') IS DISTINCT FROM 'string'
          OR length(trim(song->>'title')) NOT BETWEEN 1 AND 100
          OR length(song->>'normalized') = 0 THEN
          RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '歌曲内容不正确。';
        END IF;
        INSERT INTO app.songs(id, title, normalized_title) VALUES (gen_random_uuid(), song->>'title', song->>'normalized')
          ON CONFLICT(normalized_title) DO UPDATE SET normalized_title = EXCLUDED.normalized_title RETURNING id INTO song_id;
        IF p_action = 'rehearsals.save' THEN
          INSERT INTO app.rehearsal_songs(rehearsal_id, song_id, position) VALUES (record_id, song_id, song_position);
        ELSE
          INSERT INTO app.practice_songs(practice_id, song_id, position) VALUES (record_id, song_id, song_position);
        END IF;
        song_position := song_position + 1;
      END LOOP;
      IF p_action = 'rehearsals.save' THEN RETURN app.band_rehearsals(record_id)->0;
      ELSE RETURN app.band_practices(record_id)->0; END IF;
    WHEN 'attendance.set' THEN
      IF p_member_id IS NULL THEN RAISE EXCEPTION USING ERRCODE = 'P1010', MESSAGE = '请先登录。'; END IF;
      IF jsonb_typeof(p_data) IS DISTINCT FROM 'object'
        OR (p_data - ARRAY['rehearsalId', 'status']) <> '{}'::jsonb
        OR jsonb_typeof(p_data->'rehearsalId') IS DISTINCT FROM 'string'
        OR (p_data->>'status') IS NULL OR p_data->>'status' NOT IN ('present', 'leave') THEN
        RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '出勤内容不正确。';
      END IF;
      record_id := (p_data->>'rehearsalId')::uuid;
      SELECT cancelled INTO is_cancelled FROM app.rehearsals WHERE id = record_id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P1013', MESSAGE = '这次排练不存在。';
      END IF;
      IF is_cancelled THEN RAISE EXCEPTION USING ERRCODE = 'P1014', MESSAGE = '这次排练已取消，恢复后才能登记出勤或请假。'; END IF;
      INSERT INTO app.attendance(rehearsal_id, member_id, status) VALUES (record_id, p_member_id, p_data->>'status')
        ON CONFLICT(rehearsal_id, member_id) DO UPDATE SET status = EXCLUDED.status, updated_at = now();
      RETURN app.band_rehearsals(record_id)->0;
    WHEN 'statistics' THEN
      IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR (p_data - ARRAY['from', 'to']) <> '{}'::jsonb THEN
        RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '统计区间不正确。';
      END IF;
      start_date := app.band_date(p_data->>'from');
      end_date := app.band_date(p_data->>'to');
      IF start_date > end_date THEN RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '统计区间不正确。'; END IF;
      WITH eligible AS (
        SELECT id FROM app.rehearsals WHERE rehearsal_date BETWEEN start_date AND end_date AND rehearsal_date <= p_today AND NOT cancelled
      ), group_counts AS (
        SELECT a.member_id, count(*) FILTER (WHERE status = 'present')::int AS present,
          count(*) FILTER (WHERE status = 'leave')::int AS leave
        FROM app.attendance a JOIN eligible e ON e.id = a.rehearsal_id GROUP BY a.member_id
      ), individual AS (
        SELECT id, member_id, practice_date FROM app.practices WHERE practice_date BETWEEN start_date AND end_date
      ), practice_counts AS (
        SELECT member_id, count(*)::int AS count, count(DISTINCT practice_date)::int AS days FROM individual GROUP BY member_id
      ), song_counts AS (
        SELECT p.member_id, s.id, s.title, count(DISTINCT p.id)::int AS count FROM individual p
        JOIN app.practice_songs ps ON ps.practice_id = p.id JOIN app.songs s ON s.id = ps.song_id
        GROUP BY p.member_id, s.id, s.title
      ), counts AS (SELECT count(*)::int AS total FROM eligible)
      SELECT jsonb_build_object('from', start_date::text, 'to', end_date::text, 'today', p_today::text,
        'rehearsalCount', (SELECT total FROM counts),
        'members', COALESCE(jsonb_agg(jsonb_build_object('memberId', m.id,
          'present', COALESCE(g.present, 0), 'leave', COALESCE(g.leave, 0),
          'absent', (SELECT total FROM counts) - COALESCE(g.present, 0) - COALESCE(g.leave, 0),
          'practiceDays', COALESCE(p.days, 0), 'practiceCount', COALESCE(p.count, 0),
          'songs', COALESCE((SELECT jsonb_agg(jsonb_build_object('songId', sc.id, 'title', sc.title, 'count', sc.count) ORDER BY sc.count DESC, sc.title, sc.id)
            FROM song_counts sc WHERE sc.member_id = m.id), '[]'::jsonb)) ORDER BY m.display_name, m.id), '[]'::jsonb))
      INTO result FROM app.members m LEFT JOIN group_counts g ON g.member_id = m.id LEFT JOIN practice_counts p ON p.member_id = m.id;
      RETURN result;
    ELSE RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '请求内容不正确。';
  END CASE;
EXCEPTION WHEN invalid_text_representation OR check_violation THEN
  RAISE EXCEPTION USING ERRCODE = 'P1012', MESSAGE = '记录内容不正确。';
END
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
