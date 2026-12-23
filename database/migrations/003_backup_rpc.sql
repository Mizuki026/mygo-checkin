-- 单条只读 SQL 以一致快照导出业务表，不包含平台认证、密钥或本地密码表。
CREATE FUNCTION public.band_backup() RETURNS JSONB
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  SELECT jsonb_build_object('version', 1,
    'createdAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'tables', jsonb_build_object(
      'members', (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM app.members t),
      'songs', (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM app.songs t),
      'rehearsals', (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM app.rehearsals t),
      'rehearsal_songs', (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM app.rehearsal_songs t),
      'attendance', (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM app.attendance t),
      'practices', (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM app.practices t),
      'practice_songs', (SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM app.practice_songs t)))
$$;
REVOKE ALL ON FUNCTION public.band_backup() FROM PUBLIC;
