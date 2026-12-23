# CloudBase 部署说明

当前交付为本地可运行版本。以下是云环境就绪后的接入流程，尚未在真实 CloudBase 环境执行验收。

## 当前接入进度

- 上海 PostgreSQL 免费体验环境已创建，控制台显示数据库为运行中的微型实例。
- 用户名密码登录已启用，5个成员账号已创建。已用项目固定的 JS SDK v3 验证其中1个账号可登录，返回用户 ID 与成员映射一致，测试会话已退出。其余账号、浏览器登录与完整业务调用待验收。
- 环境 ID 与用户提供的 Publishable Key 已填写到 Git 忽略的 `.env`。未登录的 `band-api` 探测请求收到云端 `ACCESS_DENIED` 策略响应，证明请求可达，不代表后端已部署。登录接口对本地4173端口的 OPTIONS 请求返回204及对应 Origin，完整浏览器请求仍待验证。
- 已根据控制台用户 ID 生成本地 `.local/members.json` 和 `.local/cloudbase-init.sql`，不含账号密码。这些文件由 Git 忽略，不进入仓库。
- 初始化 SQL 已通过 PGlite 验证，包括建表、成员映射、重复执行保留 ID，以及成员配置冲突时拒绝覆盖。云端 SQL 编辑器的执行结果已返回5个预期成员及其用户 ID。
- 用户根据 SQL 编辑器的预设角色兼容提醒将撤权目标改成了 `PUBLIC`。此提醒尚不能替代实际角色查询。已修正本地 SQL，先撤销 `PUBLIC` 权限，再仅对 `pg_roles` 中实际存在的客户端角色撤权，云端仍需执行并核验。
- 云端只读诊断已确认 `anon`、`authenticated` 实际存在，数据库 SSL 状态为 `off`。预检查提醒不等于执行失败，也不能证明角色缺失。当前显示的角色为平台管理身份，不作为业务云函数的数据库账号。
- 角色兼容修复已通过无预设角色、仅一个预设角色、两个预设角色三种回归测试。全量24项测试及生产构建通过。构建仍有 CloudBase SDK 分块体积提示。
- 官方文档说明 SSL 加密仅标准规格实例支持，当前微型实例与现有 TLS 直连实现不兼容，且可用直连网络路径尚未确认。后端尚不能原样上线。
- 接入路线待用户选择。保留微型实例时，需要适配 CloudBase HTTPS 数据库接口，以受限的业务 RPC 保留事务和权限约束，不能把管理员任意 SQL 接口作为业务接口。保留 `pg` 直连实现时，需要确认标准规格费用、SSL、连接路径和运行账号后再部署。两条路线都需实际云端验收，未执行付费升级。

## 1. 准备环境与账号

1. 在腾讯云创建上海地域、PostgreSQL 模式的 CloudBase 环境；开发测试数据和正式数据隔离。
2. 开启账号密码登录，初始化5个正式账号，记录平台用户 ID。项目固定使用稳定版 JS SDK v3，不使用 v4 Beta 的不同登录接口。
3. 复制根目录 `.env.example` 为 `.env`。填写环境 ID、Publishable Key、数据库连接信息。`VITE_` 配置会公开到浏览器，不能填写管理员 API Key 或数据库密码。
   浏览器本地联调使用4173端口时，在 HTTP 网关的跨域设置中核对 `127.0.0.1:4173` 或 `localhost:4173`，正式域名上线时同样核对其实际 Origin。当前环境的本地端口预检已通过。
4. 配置已备案自有域名及 HTTPS。默认域名仅用于开发测试；浏览器安装 PWA 的支持和操作方式需在成员实际手机上验收。

官方参考：[PG 模式](https://docs.cloudbase.net/quick-start/pg-overview) · [稳定版与 Beta 区别](https://docs.cloudbase.net/changelog/updates/js-sdk-v4-beta) · [域名要求](https://docs.cloudbase.net/service/introduce)。

## 2. 初始化数据库与权限

本次接入已准备控制台初始化文件，可先在目标环境的 PostgreSQL SQL 编辑器中粘贴 `.local/cloudbase-init.sql` 全文并执行。它在一个事务中创建业务表、记录迁移版本并关联5个成员，不修改平台认证表。成功后最后一个查询应返回5个成员及其用户 ID。此方式可先完成数据结构初始化，后端运行账号、云函数授权和连接验证仍需另行完成。

下列命令适用于已验证能够直连数据库的环境。若已通过控制台初始化，迁移版本会被识别，不能再次运行成员导入命令，因为成员导入会拒绝覆盖现有成员。

使用有建表权限的维护账号设置 `.env` 中的 PG 连接参数，然后运行：

```powershell
npm run db:migrate
npm run members:import -- .local/members.json
```

成员文件格式如下，必须有5项、用户 ID 不重复，已有成员时脚本拒绝覆盖：

```json
[
  { "authUserId": "平台用户ID-1", "displayName": "成员1" },
  { "authUserId": "平台用户ID-2", "displayName": "成员2" },
  { "authUserId": "平台用户ID-3", "displayName": "成员3" },
  { "authUserId": "平台用户ID-4", "displayName": "成员4" },
  { "authUserId": "平台用户ID-5", "displayName": "成员5" }
]
```

在确认环境支持后端所需的直连方式后，在控制台创建独立的 `app_runtime` 数据库登录角色，先执行 [revoke-client-access.sql](../../database/revoke-client-access.sql)，再执行 [permissions.sql](../../database/permissions.sql)。撤权脚本始终处理 `PUBLIC`，再查询 `pg_roles`，仅处理实际存在的 `anon`、`authenticated`，不会创建平台角色。把运行角色的数据库连接信息配置到云函数环境变量，不能使用建表管理员运行日常业务。

业务表位于 `app` schema，客户端角色无业务表权限。云函数 OPA 策略只允许已登录用户调用 `band-api`，默认拒绝其他客户端业务访问；函数内部再次检查5人成员白名单及记录所有权。参考：[授权模型](https://docs.cloudbase.net/database/postgresql/authorization-model)。

## 3. 构建与发布

```powershell
npm ci
npm test
npm run build
```

- 将 `dist-cloud` 上传为 `band-api` 云函数，安装其中 `package.json` 声明的生产依赖，入口为 `index.main`。选择平台支持的 Node.js 22 或更新的受支持运行时。
- 配置 PGHOST、PGPORT、PGDATABASE、PGUSER、PGPASSWORD，保持 TLS 证书校验开启。若平台提供 CA，配置 `PGSSL_CA_FILE` 指向部署的证书文件。
- 将 `dist` 上传到静态网站托管，配置前端路径回退至 `/index.html`，API 请求不做静态页回退。
- 云函数连接池每实例最多3个连接；结合数据库连接上限限制函数实例并发，并设置用量与错误提醒。
- 管理员操作、函数角色和数据库角色分别授权，不能把运行在云函数中当作已获得用户或数据库权限。

参考：[云函数连接数据库](https://docs.cloudbase.net/database/postgresql/nodejs-cloud-function) · [Vue 静态托管](https://docs.cloudbase.net/recipes/add-hosting-vue)。

## 4. 上线前验证

- 用5个正式账号验证跨成员读取；非成员、未登录以及伪造成员 ID 的请求被拒绝。
- 验证禁止代签到、代请假和代改练习；排练日期及歌单仅创建者可改。
- 验证 PRD 的补记统计、上海跨日、未来排练、同日多次及单曲去重场景。
- 在成员实际手机上检查安装、登录持久化、缓存更新和联网失败提示。
- 使用 `npm run db:backup -- --cloud` 导出业务快照，并在空数据库恢复验证。云端每日定时备份、独立私有存储及7日保留策略需在部署阶段接入，完成前不视为正式上线。
- 备份平台账号、权限策略和环境配置的恢复步骤，确认业务成员身份映射可以恢复。个人版不按自带时间点回档规划。

正式使用成本包括套餐、域名、备份存储和可能的超额用量，以[官方计费](https://cloud.tencent.com/document/product/876/127357)和下单页为准。
