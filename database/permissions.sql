-- 仅用于 CloudBase，先在控制台创建带独立密码的 app_runtime 登录角色。
-- 使用建表角色执行本文件；密码仅放云函数环境变量，不写进此文件。
REVOKE ALL ON SCHEMA app FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA app TO app_runtime;
GRANT SELECT ON app.members TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON app.songs, app.rehearsals, app.attendance, app.practices TO app_runtime;
GRANT SELECT, INSERT, DELETE ON app.rehearsal_songs, app.practice_songs TO app_runtime;
-- 不向运行角色授予成员管理、建表、删表或删除业务主记录的权限。
