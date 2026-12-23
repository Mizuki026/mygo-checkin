import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { openLocalDatabase } from '../server/database/pglite.js';
import { migrate } from '../server/database/migrate.js';

test.each([{ roles: [] }, { roles: ['anon'] }, { roles: ['anon', 'authenticated'] }])(
  '客户端角色为 $roles 时，撤权可重复执行且保留云函数运行权限',
  async ({ roles }) => {
    const database = await openLocalDatabase();
    try {
      await migrate(database);
      await database.exec('CREATE ROLE app_runtime LOGIN;');
      for (const role of roles) {
        await database.exec(`CREATE ROLE ${role};`);
        await database.exec(`GRANT ALL ON SCHEMA app TO ${role};`);
        await database.exec(`GRANT ALL ON ALL TABLES IN SCHEMA app TO ${role};`);
      }
      await database.exec(
        'GRANT USAGE ON SCHEMA app TO PUBLIC; GRANT SELECT ON app.members TO PUBLIC;',
      );
      const revoke = await readFile(
        new URL('../database/revoke-client-access.sql', import.meta.url),
        'utf8',
      );
      const grant = await readFile(new URL('../database/permissions.sql', import.meta.url), 'utf8');
      await database.exec(revoke);
      await database.exec(grant);
      await database.exec(revoke);
      for (const role of roles) {
        const result = await database.query<{ usage: boolean; readable: boolean }>(
          "SELECT has_schema_privilege($1, 'app', 'USAGE') AS usage, has_table_privilege($1, 'app.members', 'SELECT') AS readable",
          [role],
        );
        expect(result.rows[0]).toEqual({ usage: false, readable: false });
      }
      const runtime = await database.query<{
        readable: boolean;
        writable: boolean;
        memberWrite: boolean;
        deletable: boolean;
        ddl: boolean;
      }>(
        `SELECT has_table_privilege('app_runtime', 'app.members', 'SELECT') AS readable,
          has_table_privilege('app_runtime', 'app.practices', 'INSERT') AS writable,
          has_table_privilege('app_runtime', 'app.members', 'INSERT') AS "memberWrite",
          has_table_privilege('app_runtime', 'app.practices', 'DELETE') AS deletable,
          has_schema_privilege('app_runtime', 'app', 'CREATE') AS ddl`,
      );
      expect(runtime.rows[0]).toEqual({
        readable: true,
        writable: true,
        memberWrite: false,
        deletable: false,
        ddl: false,
      });
      const publicAccess = await database.query<{ schemaPublic: boolean; tablePublic: boolean }>(
        `SELECT
          EXISTS (SELECT 1 FROM pg_namespace n, LATERAL aclexplode(n.nspacl) a WHERE n.nspname = 'app' AND a.grantee = 0) AS "schemaPublic",
          EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, LATERAL aclexplode(c.relacl) a WHERE n.nspname = 'app' AND a.grantee = 0) AS "tablePublic"`,
      );
      expect(publicAccess.rows[0]).toEqual({ schemaPublic: false, tablePublic: false });
    } finally {
      await database.close();
    }
  },
);
