-- 使用业务表拥有者执行。各环境的预设角色可能不同，以 pg_roles 为准。
REVOKE ALL ON SCHEMA app FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC;
DO $client_access$
DECLARE
  client_role TEXT;
BEGIN
  FOR client_role IN
    SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL ON SCHEMA app FROM %I', client_role);
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA app FROM %I', client_role);
  END LOOP;
END
$client_access$;
