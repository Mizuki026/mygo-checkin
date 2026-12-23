-- 在迁移 002 完成后由维护者执行。仅服务端 API Key 对应角色能调用公开 RPC。
REVOKE ALL ON SCHEMA app FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
REVOKE ALL ON FUNCTION public.band_api(TEXT, TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.band_backup() FROM PUBLIC;
DO $permissions$
DECLARE client_role TEXT;
BEGIN
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON SCHEMA app FROM %I', client_role);
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA app FROM %I', client_role);
    EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM %I', client_role);
    EXECUTE format('REVOKE ALL ON FUNCTION public.band_api(TEXT, TEXT, JSONB) FROM %I', client_role);
    EXECUTE format('REVOKE ALL ON FUNCTION public.band_backup() FROM %I', client_role);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    RAISE EXCEPTION '缺少 service_role，请先核实平台服务端 API Key 的数据库角色。';
  END IF;
END
$permissions$;
GRANT USAGE ON SCHEMA public TO service_role;
GRANT EXECUTE ON FUNCTION public.band_api(TEXT, TEXT, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.band_backup() TO service_role;
-- 若网关缓存了旧函数列表，通知 PostgREST 刷新 schema。
NOTIFY pgrst, 'reload schema';
