# 合拍 · 乐队练习记录

5人乐队的排练与个人练习打卡工具。手机界面，支持记录歌单、自行签到或请假、事后补记和按日期统计。

## 本地启动

安装 Node.js 22.12 或更新的受支持版本，然后在项目目录运行：

```powershell
npm ci
npm run dev
```

打开 **http://127.0.0.1:5173**。首次启动会初始化数据库和示例数据，可能需要几十秒；页面地址会在初始化完成后显示。

登录页可直接选择体验成员，再点击“进入排练室”。也可以手动登录：

| 账号    | 初始密码     | 示例成员 |
| ------- | ------------ | -------- |
| member1 | BandLocal!01 | 千早爱音 |
| member2 | BandLocal!02 | 长崎素世 |
| member3 | BandLocal!03 | 高松灯   |
| member4 | BandLocal!04 | 椎名立希 |
| member5 | BandLocal!05 | 要乐奈   |

以上账号仅用于本地体验。开发服务只监听本机回环地址，不能当作正式服务对外发布。数据保存在 `.local/pgdata`，重启后保留；登录会话在服务重启后失效，重新登录即可。所有时间统计按上海日期解释。

### 安装到本机桌面

如需体验安装和离线页面，先停止 `npm run dev`，再运行：

```powershell
npm run build:local
npm run start:local
```

打开 **http://127.0.0.1:4010**，使用 Chrome 或 Edge 菜单中的“安装应用”。此模式包含 Service Worker，离线时可打开页面，但业务记录仍需联网提交。开发模式和安装预览不能同时使用同一数据库目录。

## 已实现

- MyGO!!!!! 蓝白主题与成员头像。升级后仅替换原有本地体验账号的默认姓名，账号密码、历史记录和自定义姓名保留。
- 创建集体排练，记录日期和歌单；仅创建者可以修改。
- 每人自行登记出勤或请假，允许补记和修改，禁止代操作。
- 记录个人练习，支持同一天多次；仅本人能修改，所有成员可查看。
- 按月或自选日期查看出勤、请假、缺席，以及个人练习天数、次数、单曲次数。
- PWA 安装信息、静态资源缓存、离线提示和版本更新提示。离线不能提交业务记录。
- 持久化 PostgreSQL 开发数据库、每日业务备份、独立 CloudBase 云函数构建产物。

## 检查与构建

```powershell
npm test
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

浏览器测试使用独立数据目录及5174/4011端口，不修改正常体验数据。`dist/` 是前端产物，`dist-cloud/` 是后端云函数产物。前端正式构建默认使用 CloudBase，不包含本地登录通道。

OPA 策略使用 Rego v1，可安装 OPA 1.x 后运行 `opa check --strict database/band-api.rego` 和 `opa test database/band-api.rego tests/band-api-policy_test.rego -v`。这些测试只在本地验证策略逻辑，真实云端配置仍需按部署说明验收。

## 备份与恢复

本地服务在每天首次运行时生成业务快照，运行中每半小时检查日期，在 `.local/pgdata-backups` 保留最近7个备份。账号密码不写入业务备份。CloudBase 账号需由平台管理和恢复。

手动备份前先停止本地服务，防止同时打开同一数据目录：

```powershell
npm run db:backup
npm run db:restore -- .local/backups/你的备份文件.json .local/recovered
```

恢复只允许使用不存在的新目录，不覆盖原数据库。可设置 `BAND_DATA_DIR` 指向恢复目录后启动。本地备份只保护当前电脑上的数据，重要记录应另外保留异机副本。

## 后续接入 CloudBase

当前已创建免费微型云环境及5个账号，成员数据已初始化，业务部署和真机访问尚待联调。云函数通过 HTTPS 调用固定业务 RPC，本地与云端共用 SQL 业务规则，保留事务与本人权限。具体步骤见 [CloudBase 部署说明](docs/technical/CLOUDBASE_DEPLOYMENT.md)。

填写本地 `.env` 中的环境 ID 和 Publishable Key 后，运行 `npm run cloud:prepare -- .local/members.json`，生成 `dist-deploy/` 中的数据库升级 SQL、OPA 策略及 Windows ZIP 部署包。服务端 API Key 在云函数控制台配置，不能写入 `VITE_` 变量。云端手动备份 `npm run db:backup -- --cloud` 同样走 HTTPS。

需求与设计：[产品需求](docs/product/PRD.md) · [技术概要](docs/technical/TECHNICAL_DESIGN.md) · [选型决策](docs/decisions-tech-stack.md)。
