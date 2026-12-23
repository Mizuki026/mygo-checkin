import { readFile, readdir } from 'node:fs/promises';
import { z } from 'zod';

export const cloudMembersSchema = z
  .array(
    z
      .object({
        authUserId: z.string().trim().min(1),
        displayName: z.string().trim().min(1).max(40),
      })
      .strict(),
  )
  .length(5)
  .refine((members) => new Set(members.map((member) => member.authUserId)).size === 5);
const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;

export async function buildCloudSql(input: unknown): Promise<string> {
  const members = cloudMembersSchema.parse(input);
  const statements = [
    '-- 在已有 CloudBase 环境的 PostgreSQL SQL 编辑器中执行全文。',
    '-- 保留已有成员 ID 和记录，按迁移版本升级，配置仅服务端可调用的 HTTPS 业务接口。',
    'BEGIN;',
    'CREATE SCHEMA IF NOT EXISTS app;',
    'CREATE TABLE IF NOT EXISTS app.schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());',
  ];
  const directory = new URL('../database/migrations/', import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort()) {
    const sql = await readFile(new URL(name, directory), 'utf8');
    const tag = `$install_${name.split('_')[0]}$`;
    statements.push(
      `DO ${tag}\nBEGIN\nIF NOT EXISTS (SELECT 1 FROM app.schema_migrations WHERE name = ${literal(name)}) THEN\n${sql}\nINSERT INTO app.schema_migrations(name) VALUES (${literal(name)});\nEND IF;\nEND\n${tag};`,
    );
  }
  const values = members
    .map((member) => `(${literal(member.authUserId)}, ${literal(member.displayName)})`)
    .join(',\n');
  statements.push(`DO $members$\nBEGIN
    IF NOT EXISTS (SELECT 1 FROM app.members) THEN
      INSERT INTO app.members(id, auth_user_id, display_name)
      SELECT gen_random_uuid(), expected.auth_user_id, expected.display_name
      FROM (VALUES ${values}) expected(auth_user_id, display_name);
    ELSIF (SELECT count(*) FROM app.members) <> 5 OR
      (SELECT count(*) FROM app.members JOIN (VALUES ${values}) expected(auth_user_id, display_name) USING (auth_user_id, display_name)) <> 5 THEN
      RAISE EXCEPTION '现有成员与导入名单不一致，已取消，不覆盖原数据。';
    END IF;
END\n$members$;`);
  statements.push(
    "INSERT INTO app.songs(id, title, normalized_title) VALUES (gen_random_uuid(), '春日影', '春日影'), (gen_random_uuid(), '迷星叫', '迷星叫'), (gen_random_uuid(), '壱雫空', '壱雫空') ON CONFLICT(normalized_title) DO NOTHING;",
  );
  statements.push(
    await readFile(new URL('../database/cloud-permissions.sql', import.meta.url), 'utf8'),
  );
  statements.push('COMMIT;');
  statements.push(`SELECT rolname AS "角色",
    has_function_privilege(oid, 'public.band_api(text,text,jsonb)', 'EXECUTE') AS "可调用业务RPC",
    has_function_privilege(oid, 'public.band_backup()', 'EXECUTE') AS "可调用备份RPC",
    has_schema_privilege(oid, 'app', 'USAGE') AS "可直接访问业务Schema"
    FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role') ORDER BY rolname;`);
  return statements.join('\n\n') + '\n';
}
