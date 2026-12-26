# CloudBase 部署说明

采用上海免费微型 PostgreSQL、Node.js 云函数、静态网站托管。云函数通过 HTTPS 调用固定业务 RPC，不需要数据库公网地址、PG 密码或数据库 SSL。免费体验环境有期限和配额，正式使用的域名及套餐按平台当时规则确认。

## 1. 当前进度与边界

- 云环境、用户名密码登录及5个成员账号已创建，已有成员初始化成功，用户 ID 按字符串保存。
- 已验证5个账号均可通过固定版本的 CloudBase JS SDK 登录并调用云函数，返回成员身份分别与名单匹配。Publishable Key 在本地 `.env`，未提交 Git。
- 云端诊断已确认 `anon`、`authenticated` 存在，SSL 为 `off`。SQL 编辑器预检查提示不能替代实际角色查询。
- HTTPS 改版已实现并生成部署文件，覆盖固定业务动作、事务、权限、HTTP 错误和 HTTPS 备份。本地验证与云端部署分别验收。
- 云端已执行 HTTPS 升级 SQL。控制台权限检查显示 `anon`、`authenticated` 的业务 RPC、备份 RPC 和业务 schema 访问权均为 `false`；`service_role` 的两项 RPC 执行权为 `true`，业务 schema 访问权为 `false`，符合通过 SECURITY DEFINER 包装访问的设计。
- CLI 已经由用户完成网页授权。写入前的只读查询确认引擎为 `opa`，自定义策略和单独的平台注入策略均为空，原状态保存在 Git 忽略的 `.local/cloudbase-policy-before.json`。现已通过 CLI 写入项目策略，回读确认 `configured=true` 且内容与 `dist-deploy/band-api.rego` 一致，回读结果保存在 `.local/cloudbase-policy-after.json`。平台默认策略仍参与鉴权。
- `band-api` 已通过 CLI 部署到上海环境，Node.js 24.11、入口 `index.main`、超时30秒、内存1024MB。专用服务端 API Key `band-api-runtime` 已创建，并通过私有配置注入 `CLOUDBASE_APIKEY`。密钥及部署配置只保存在 Git 忽略的 `.local/`，包含密钥的文件已限制为当前 Windows 用户访问。
- 已登录调用真实云函数成功读取五位成员、三首歌曲、排练、个人练习和统计。V2 入口通过 SDK `getUserInfo()` 读取当前请求身份，修复旧版 SCF context 解析在真实环境中失败的问题。验证过程没有写入虚构业务记录。
- 部署后复查无凭证函数调用返回401。此前带 Publishable Key 的未登录函数调用被 OPA 拒绝；当前使用 Publishable Key 直接调用业务及备份 RPC 均返回403，并命中 `band RPC requires a backend credential` 规则。
- 39项后端测试与类型检查通过，新增两项 V2 入口身份回归测试。完整部署包解压到仓库外可独立加载，包含锁定的生产依赖，前端产物与函数入口未包含服务端密钥。此前6项 OPA 策略用例、4项手机浏览器流程及生产构建通过，SDK 分块仍有体积提示。
- 前端已上传并通过 CLI 校验16个文件，测试地址为 https://mygo-checkin-d5g0w7h82b8963a34-1474021564.tcloudbaseapp.com/ 。网站域名已在跨域白名单。当前是共享静态托管，不能修改桶级错误文档；构建已为三个业务页面生成目录入口，直接访问均返回200。更新前的静态文件已由安全发布保存到 `.cloudbase-backup/1798016767223/`，该备份不包含业务数据库。
- 本轮40项测试、4项本地手机浏览器流程、类型检查和生产构建通过。线上390及1440宽度验证两个账号登录、三个页面完整加载、无 Service Worker 时直接打开及刷新、退出登录均成功；PWA 已验证安全上下文、Service Worker 接管、离线提示及恢复，静态缓存未包含云端 API 数据。未写入虚构业务记录。
- 默认域名仍用于测试。五人真实写入流程、实机安装、正式域名和自动异机备份尚待完成，当前不视为正式上线。后续回归按用户要求收紧，仅覆盖当次变更及必要上线检查。

### 练习内容增量发布（2026-12-24）

- 发布代码为 `main`，业务实现来自已验证的 `947d9b0`，合并提交为 `69b40a0`；月度排练时长实现未纳入本次发布。
- 发布前在独立主分支工作树重新通过62项测试、类型检查和云端生产构建，生成包含锁定生产依赖的函数包。前端 CloudBase SDK 仍有分块体积提示。
- 已导出业务备份 `.local/backups/practice-content-before-2026-12-24T10-40-07-102Z.json`，并成功恢复到隔离数据库。原有5名成员、5首歌曲、1次排练、3条个人练习及其歌曲/出勤关联已逐项比对保留。
- 云端已执行 `005_practice_content.sql`，迁移记录为001、002、003、005；本次不执行月度时长的004迁移。两张主表增加内容字段，原记录内容默认为空。
- 通过真实云端业务RPC验证两类记录的仅内容保存、漏传字段保留、空组合拒绝、歌曲与内容切换及越权拒绝。验证写入在同一事务中回滚，复查确认没有遗留测试业务数据。
- `band-api` 已更新并回读为 `Active`。云端下载的入口、包清单与锁文件和本地构建逐字节一致，函数ID、运行时、入口、超时、内存与环境变量保持原值。
- 升级后的 `anon`、`authenticated` 仍无业务/备份RPC及业务schema权限；`service_role` 仍只经公开RPC访问。未登录调用继续被OPA拒绝。本次没有修改鉴权策略或账号。
- 旧函数代码、完整配置及升级记录保存在 Git 忽略的 `.local/releases/practice-content-2026-12-24T10-40-07-102Z/`；该目录仅当前Windows用户可访问。服务端密钥未进入代码或前端产物。
- 前端发布由本次 `main` 推送触发 [Deploy CloudBase Website](https://github.com/Mizuki026/mygo-checkin/actions/workflows/deploy.yml)，执行顺序为测试、构建、安全上传及文件校验。真实五账号写入、实机安装和正式域名不因本次发布自动视为完成。

### 月度排练时长与练习内容整合发布（2026-12-24）

- 发布代码为已验证的 `9520c56`，对应PR #1。发布前已导出当前7张业务表、数据库函数定义、旧函数完整代码及配置，保存在仅当前Windows用户可访问的 `.local/releases/monthly-duration-2026-12-24T12-20-15-059Z/`，不提交Git。
- 业务备份恢复验证通过：保留5名成员、5首歌曲、1次排练、3条个人练习，以及全部歌曲关联和3条出勤记录。
- 在保留已部署005的基础上，004与006同一事务升级完成，当前迁移为001—006。原有业务数据逐项比对未变，历史起止时间保持空。
- 真实云端业务RPC以临时事务覆盖时长与练习内容组合、时间修改、跨月/结束边界、取消/恢复、出勤限制、所有权、旧字段缺省及空内容拒绝；验证事务全部回滚，复查全表无残留。
- 云函数代码已更新并回读Active，下载的入口、清单及锁文件与本地发布包一致，函数配置和环境变量保持原值；没有创建新账号、密钥或修改OPA策略。
- 五位成员对应身份可通过服务端RPC读取时长；客户端角色仍无业务Schema与两项RPC权限，服务端角色仍只经公开RPC访问，未登录调用继续被拒绝。此检查不等同于五名成员在真实浏览器完成写入。
- 前端发布入口仍为PR合并触发的 `Deploy CloudBase Website`，采用 `--safe --verify` 上传；发布完成状态以PR记录和对应Actions运行结果为准。

### 云函数自动发布首次运行与失败排查（2026-12-26）

- 目标：在现有 `main` 推送发布中依次执行测试、构建、安装函数生产依赖、更新已有 `band-api`、确认 `Active` 和发布前端。通过仅更新代码保留云端运行配置和服务端 API Key；数据库迁移仍由维护者独立执行。本次不调整账号、密钥、OPA 或数据库。
- `f6283eb` 已接入 `cloudbaserc.ci.json` 和代码更新步骤。首次 [Actions #4](https://github.com/Mizuki026/mygo-checkin/actions/runs/51873307887) 的91项测试、类型检查、构建及生产依赖安装通过，CLI 于北京时间08:51:17报告代码上传成功，平台随后于08:51:20进入 `UpdateFailed`，最终作业失败。前端发布未执行，不能将本次运行记为自动部署成功。
- 已通过 CLI 和登录后的控制台核对：运行时、入口、内存、超时及环境变量配置仍保留；控制台明确说明更新失败时继续调用更新前的函数。下载接口返回旧版本代码，不可用它验证失败的新代码包。
- 当前阻塞：`StatusDesc`、`CodeError`、`CodeResult` 为空，`StatusReasons` 为空数组，控制台错误详情也为空，函数日志页在最近一小时无记录。尚未确定平台更新失败的根因，不能据此认定为密钥权限、依赖或 COS 上传错误。需结合平台进一步的部署诊断或工单定位；[官方排查说明](https://docs.cloudbase.net/cloud-function/v2/troubleshooting)要求提供环境 ID、函数名称和请求 ID，另应附本次运行链接及时间。
- 已修复可独立验证的问题：原内联循环把 `UpdateFailed` 当成仍在更新而持续等待30次。工作流改用 `scripts/wait-cloud-function.ts`，仅在创建、更新或版本发布中等待，终止状态立即失败；查询失败、异常响应和未知状态同样阻止前端发布。只输出已知状态，不打印函数完整详情、环境变量或 CLI 原始错误。
- 验收：15项状态检查回归测试、类型检查、Prettier检查及工作流3个多行脚本的 `bash -n` 语法检查通过；实际发布仍须在根因解决后由新的 Actions 运行确认代码更新、平台 `Active`、前端上传校验和登录后的业务读取。本次诊断不自动重试、重新发布或推送提交。

### 完整重试结果（2026-12-26，Actions #5）

- 用户授权重新执行完整部署尝试，包括此前手动完成的配置、提交与推送环节，并明确暂不提交工单。本轮核对并复用已有公开函数配置和部署凭证，不修改数据库或重新创建密钥。
- 本地重新执行 `npm ci`、106项测试、类型检查、前后端生产构建及 `dist-cloud` 生产依赖安装，全部通过；将函数包复制到仓库外的临时目录后，入口和依赖可独立加载。格式检查通过。
- 已将 `07c2da9` 推送到远程 `main`，触发 [Actions #5](https://github.com/Mizuki026/mygo-checkin/actions/runs/51875760114)。该运行重新安装依赖，14个测试文件、106项测试、构建及函数生产依赖安装均通过，CLI于北京时间09:13:18登录成功。
- 本次于09:19:30明确失败：`COS 上传失败: network timeout`。发生在 GitHub runner 向上海 COS 上传函数代码包的阶段，CLI没有报告代码更新成功，后续状态检查和前端发布均未执行。错误中的临时签名 URL 不写入文档。
- 发布后只读复核：函数状态仍为上一轮的 `UpdateFailed`，修改时间仍是08:51:20；函数ID、运行时、入口、超时、内存、依赖安装选项和环境变量内容与重试前一致。本次未使云函数进入新的更新状态。
- 结论：自动部署配置已推送且真实触发，但完整发布验收未通过。本轮上传网络超时已有明确证据；上一轮上传成功后平台进入 `UpdateFailed` 的具体原因仍未查明，不能由本轮错误推定。未提交工单，也未在失败后自动发起第三次发布。本文档记录提交使用 `[skip ci]`，避免仅同步记录再次触发部署。

### V2 限制与部署产物核对（2026-12-26）

- 结论：已核对的包大小、文件数量、运行时、入口、依赖安装方式和环境变量均符合当前 V2 要求，未发现代码包超限证据。此结论不代表发布已成功，也不能解释首次上传完成后的 `UpdateFailed`。
- 官方 [V2 配额与限制](https://docs.cloudbase.net/cloud-function/v2/limits)规定压缩包不超过100 MB、解压后不超过500 MB、文件不超过20,000个。对当前 `dist-cloud` 在本机重新生成 ZIP 后实测为11,887,019字节（约11.9 MB）、解压文件合计40,714,972字节（约40.7 MB）、6,125个文件。测量产物和结果保存在 Git 忽略的 `.local/automation-retry-20261226/package-audit/`。失败的 Actions 未留存原始 ZIP，因此本地测量不能视为该次 CI 包的逐字节审计；不同平台或压缩器可能产生差异。
- ZIP根目录仅包含 `index.js`、`package.json`、`package-lock.json` 和 `node_modules/`，与[普通云函数入口约定](https://docs.cloudbase.net/cloud-function/v2/event-function)一致。生产依赖由77个锁定包构成，实际SDK为 `@cloudbase/node-sdk@4.2.3`，函数包中未发现 `.node` 原生插件；此前仓库外隔离加载已通过。当前普通函数不是HTTP函数，不适用HTTP函数的9000端口及 `scf_bootstrap` 要求。
- 云端读取为 `Nodejs24.11`、普通函数 `Event`、入口 `index.main`、1024 MB内存、30秒执行超时；环境变量名和值共1,330字节，小于8 KB，只有 `CLOUDBASE_APIKEY` 与 `CLOUDBASE_ENV_ID` 两项。层和触发器数量均为0，未绑定VPC。运行时和SDK要求见 [V2说明](https://docs.cloudbase.net/cloud-function/v2)，变量限制见[环境变量](https://docs.cloudbase.net/cloud-function/v2/env-vars)。API返回的兼容字段 `InitTimeout`、`CpuSize` 为0，未将这两个值当作控制台实际初始化超时或CPU规格的审计依据。
- 该轮排查时工作流使用 `--deployMode cos`，不受CLI直接ZIP传输的1.5 MB上限约束；不能只把参数改成 `zip`，因为当时包超过该传输模式的限制。依赖已经本地安装并随包上传，`installDependency=false` 与[CLI部署说明](https://docs.cloudbase.net/cli-v1/functions/deploy)一致。更新代码的参数见[命令说明](https://docs.cloudbase.net/cli-v1/functions/code-update)。
- 本机读取固定CLI `3.10.1` 的上传实现：COS PUT单次超时120,000毫秒，最多3次尝试，每次重新取得上传地址，并显式发送 `Content-Length`。同日npm查询的CLI最新版也是3.10.1。该客户端超时不同于平台代码包容量限制，也不同于函数30秒执行超时。本次约6分钟的上传失败与3次120秒尝试相符，但具体链路慢、不可达或其他网络故障仍未区分。
- 依赖中包含63个source map文件，存在后续减包空间；本轮仅查询规则、只读核对云端配置及测量本地产物，不提交工单。

### CI 上传 COS 超时修复（2026-12-26）

- 根因：自动部署把 `@cloudbase/node-sdk` 作为外部依赖，运行时把完整生产依赖树安装进 `dist-cloud/node_modules`，共 6,125 个文件、解压后约 40.7 MB、ZIP 约 11.9 MB，其中约 19.2 MB 是 source map。GitHub runner 上传到上海 COS 时触发 CLI 的固定超时，运行约 6 分钟后报 `COS 上传失败: network timeout`。该错误不是函数执行 30 秒超时，也不是代码包超过 V2 配额。
- 修复：`scripts/build-cloud.mjs` 改为用 esbuild 将 `@cloudbase/node-sdk` 及其传递依赖全部打入 `dist-cloud/index.js`，并在构建前删除旧 `dist-cloud`，避免残留的 `node_modules` 混入新包。`deployment/band-api/package.json` 与锁文件只保留启动时确实会被探测的可选依赖 `ws`；其余依赖、source map、测试和文档不再进入函数包。
- 工作流改为 `--deployMode zip`，通过 CloudBase API 直接传输 ZIP，彻底绕开 COS 上传路径。zip 直传上限为 1.5 MB，工作流与本地 `scripts/package-cloud.ps1` 都会校验实际 ZIP 大小，超限时提前失败。`cloudbaserc.ci.json` 仍保持 `installDependency=false`，只更新已有函数代码，不修改运行时、入口、内存、超时、环境变量或数据库。
- 本机验证：重新构建并安装函数依赖后，`dist-cloud` 共 23 个文件、解压约 3.6 MB。用与 CLI 同源的 manager-node 5.10.9 打包实现按 `zip` 模式实测代码包为 812,171 字节，base64 长度 1,082,896 字节，低于 1.5 MB（1,572,864 字节）直传上限；Windows `Compress-Archive` 生成的包为 652,255 字节。复制到仓库外的独立目录后，入口可正常加载并返回未登录结果 `UNAUTHENTICATED`，启动时不再提示缺少 `ws`；完整测试（107 项）、类型检查与生产构建均通过。
- 待完成验收：本分支合并到 `main` 后，由新的 Actions 运行确认 `tcb fn code update --deployMode zip` 成功、平台状态回到 `Active`、前端 `--safe --verify` 完成，并在登录后读取真实业务数据。本分支不直接推送或触发发布；首次平台 `UpdateFailed` 的具体原因仍待平台诊断，本次上传超时修复不能推定该问题已经解决。

## 2. 生成部署文件

根目录 `.env` 配置 `VITE_APP_MODE=cloud`、`VITE_CLOUDBASE_ENV_ID`、`VITE_CLOUDBASE_PUBLISHABLE_KEY`、`VITE_CLOUDBASE_FUNCTION=band-api`。使用稳定版 JS SDK v3 的账号密码接口。`VITE_` 值公开到浏览器，只填写 Publishable Key。

成员文件使用 `.local/members.json`，每项为 `authUserId` 和 `displayName`，必须5项且 UID 不重复。当前文件已经按控制台名单生成，不含密码。

```powershell
npm ci
npm test
npm run cloud:prepare -- .local/members.json
```

生成的 `dist-deploy/` 由 Git 忽略，包含以下文件。

| 文件                  | 用途                                                                               |
| --------------------- | ---------------------------------------------------------------------------------- |
| `cloudbase-https.sql` | 自动应用未执行的迁移，保留原成员 ID 和历史记录，安装业务与备份 RPC、配置数据库权限 |
| `band-api.rego`       | 云函数与 RPC 的 OPA 策略，使用 Rego v1                                             |
| `band-api.zip`        | 普通云函数，含入口、清单、锁文件与 `node_modules/ws`，Windows 下自动生成           |
| `web.zip`             | 前端静态资源，根目录含 `index.html`，Windows 下自动生成                            |

生成脚本将 `@cloudbase/node-sdk` 及其传递依赖打入 `dist-cloud/index.js`；`deployment/band-api/package.json` 与锁文件只锁定运行时可选依赖 `ws`，打包前执行 `npm ci --omit=dev`。Node.js 22及以上不支持云端自动安装依赖，部署时关闭该选项。非 Windows 环境可将 `dist-cloud/` 和 `dist/` 的内容压缩，保持文件位于 ZIP 根目录，并确认函数包不超过 1.5 MB。后续统一使用新版部署 SQL，旧 `.local/cloudbase-init.sql` 不作为 HTTPS 改版部署入口。

## 3. 第一步，执行数据库升级 SQL

在目标环境的 PostgreSQL → SQL 编辑器中，新建查询，粘贴 `dist-deploy/cloudbase-https.sql` 全文，以管理员身份执行。

- 按 `app.schema_migrations` 跳过已执行的版本，重复执行不会重复建表或修改成员 ID。
- 名单不一致时整个事务回滚，不覆盖原数据。保留已有记录，补充春日影、迷星叫、壱雫空三首默认歌曲，不创建虚构出勤。
- 客户端 `PUBLIC`、`anon`、`authenticated` 无业务 schema、表和内部函数权限。公开 RPC 仅对服务端角色 `service_role` 授权。
- 最后的检查应显示 `anon`、`authenticated` 的两项 RPC 执行权为 `false`，业务 schema 访问权为 `false`。`service_role` 的两项 RPC 执行权为 `true`，其 schema 权限以平台默认授权为准。
- 若预检查仍提示内置角色兼容问题，先核对实际诊断结果。本环境已经查到上述角色，脚本中的撤权也只处理实际存在的角色，不能继续删除权限检查语句。

此阶段只应用数据库迁移，不需要重建账号或成员。函数的 SECURITY DEFINER 包装以安装者身份执行，入口固定、显式 schema、固定 `search_path`，不接收 SQL 文本。服务端 API Key 本身拥有较高平台权限，必须保存在函数配置中，不能交给前端用户。

参考 [RPC 接口](https://docs.cloudbase.net/http-api/pgdb/rpc-call) 与 [授权模型](https://docs.cloudbase.net/database/postgresql/authorization-model)。

## 4. 第二步，配置 OPA 和云函数

当前控制台截图中的 HTTP 网关和环境管理均未提供「鉴权策略」入口，因此使用官方 CLI 管理，避免继续按未经确认的菜单指引操作。CLI 3.10.1 有多个可执行入口，使用 `--package` 显式指定 `tcb`，直接运行 `npx @cloudbase/cli` 可能报无法确定执行入口。

登录后按环境 ID 只读查询现有策略。

```powershell
npx --yes --package @cloudbase/cli@3.10.1 tcb gateway policy get -e mygo-checkin-d5g0w7h82b8963a34 --scope all --json
```

本次在确认原自定义策略为空后已完成写入和回读校验，下列命令保留为后续部署的复现步骤。若环境已有其他业务策略，先合并到同一个 `authz.user` 包，不能直接覆盖。

```powershell
npx --yes --package @cloudbase/cli@3.10.1 tcb gateway policy set --file dist-deploy/band-api.rego -e mygo-checkin-d5g0w7h82b8963a34
```

命令将要求确认目标环境，保存后立即生效。此文件允许已登录用户调用 `band-api`，明确拒绝访客访问，以及客户端直接调用业务/备份 RPC。函数和数据库共同完成登录上下文及5人成员白名单检查。参考 [查看策略](https://docs.cloudbase.net/cli-v1/http-gateway/gateway/policy/get) 和 [设置策略](https://docs.cloudbase.net/cli-v1/http-gateway/gateway/policy/set)。

本项目通过 SDK 调用普通云函数，不为它额外绑定 HTTP 网关路由。若以后绑定路由，需要同时补充该路由的访问策略。平台默认策略与用户策略共同生效，只有 `default allow=false` 并不能收紧平台默认放行，必须保留文件中的显式 `deny`。

本环境的函数与服务端密钥已经部署完成，无需再次创建。下表保留为控制台核对或重新部署时的配置。

| 配置       | 取值                                                             |
| ---------- | ---------------------------------------------------------------- |
| 名称       | `band-api`                                                       |
| 类型       | 普通云函数，通过 SDK 调用                                        |
| 运行时     | Node.js 24，云函数 V2 使用平台支持的24版本                       |
| 入口       | `index.main`                                                     |
| 超时       | 30秒，代码的 HTTPS 请求超时为12秒                                |
| 内存       | 1024MB                                                           |
| 上传文件   | `dist-deploy/band-api.zip`                                       |
| 依赖       | 包内包含生产 `node_modules/`，关闭云端安装依赖                   |
| 服务端凭证 | `CLOUDBASE_APIKEY` 已配置为专用服务端 API Key `band-api-runtime` |
| 环境 ID    | 优先读取平台 `TCB_ENV`，平台未注入时设置 `CLOUDBASE_ENV_ID`      |

本次通过 CLI 的函数环境变量配置注入服务端凭证。控制台也可使用「API Key 设置」选择服务端密钥并由平台注入同名变量，最终以运行时 `CLOUDBASE_APIKEY` 为准。服务端 API Key 与前端 Publishable Key 是不同凭证。无需填写 `PGHOST`、`PGUSER`、`PGPASSWORD` 或关闭 TLS 校验。不要将 `.local/cloudbase-runtime-key.json` 或 `.local/cloudbaserc.runtime.json` 发到聊天、提交 Git 或上传到静态网站。

维护者在当前本机重新打包并更新函数时，可复用已有私有配置。

```powershell
npm run cloud:prepare -- .local/members.json
npx --yes --package @cloudbase/cli@3.10.1 tcb fn deploy band-api --config-file .local/cloudbaserc.runtime.json --dir dist-cloud --deployMode zip --install-dependency false -e mygo-checkin-d5g0w7h82b8963a34 --force
```

用户身份使用当前 SDK 的 `app.auth().getUserInfo().uid`，每次请求重新读取，不在模块初始化时缓存，不从客户端请求体取得。参考 [Node.js 身份接口](https://docs.cloudbase.net/api-reference/webv3/authentication#getuserinfo)。

参考 [云函数 V2](https://docs.cloudbase.net/cloud-function/v2)、[环境变量](https://docs.cloudbase.net/cloud-function/v2/env-vars)、[OPA 配置](https://docs.cloudbase.net/database/postgresql/opa-policy)。

## 5. 第三步，发布前端

在「静态网站托管 → 文件管理」上传已经构建好的文件，选择 `dist/` 中全部内容，或先解压 `dist-deploy/web.zip` 再上传其中全部内容。上传后的根目录直接包含 `index.html` 与 `assets/`，不要多包一层 `dist/` 或将 ZIP 本身当成网页文件。构建自动生成 `rehearsals/index.html`、`practices/index.html`、`statistics/index.html`，这三个目录也必须上传。页面路径共用 `shared/pages.ts`，构建生成的入口与最终资源版本一致。本共享环境使用静态目录入口，不设置桶级 SPA 回退。参考 [静态托管快速开始](https://docs.cloudbase.net/hosting/quick-start) 与 [共享桶配置限制](https://docs.cloudbase.net/api-reference/manager/node/hosting#setwebsitedocument)。

在 HTTP 网关的跨域设置中核对实际网页 Origin。本地生产预览用 `npm run preview`，默认 `127.0.0.1:4173`，正式网页则使用其实际域名。当前环境已验证本地4173端口的登录接口 OPTIONS 预检，完整浏览器请求仍需上线后验证。

默认域名用于开发测试。正式浏览器访问按平台要求绑定自有域名和 HTTPS，中国大陆域名备案按平台流程办理。默认域名限制和个人版域名权益不会因为数据库改用 HTTPS 而改变。参考 [域名要求](https://docs.cloudbase.net/service/introduce)。

## 6. 联调与故障定位

- 5个账号分别登录，能查看其他成员的记录。非成员和未登录用户不能进入业务。
- 新建集体排练、本人签到/请假、补记、修改歌单，验证其他成员不可代改。用2次出勤、1次请假和缺席补记检查统计。
- 个人练习验证同日多次、不同练习日和每首歌曲次数，检查上海跨日及未来排练不计入缺席。
- 保存超时后先刷新查看，确认是否已经写入再决定重试。代码不会自动重试写操作。
- `ACCESS_DENIED` 先检查 OPA、当前登录态和 API Key 设置。`PGRST202` 检查是否执行迁移及函数缓存。RPC执行权失败检查 SQL 最后的角色结果。查看函数日志时不输出令牌或密码。
- 验证手机 PWA 安装、缓存更新、断网失败提示和联网后的数据同步。

## 7. 备份与上线标准

手动云端备份使用同一套 HTTPS 接口。仅在本机私有环境中设置 `CLOUDBASE_APIKEY`，环境 ID 读取 `CLOUDBASE_ENV_ID` 或 `VITE_CLOUDBASE_ENV_ID`，然后执行以下命令。

```powershell
npm run db:backup -- --cloud
npm run db:restore -- .local/backups/备份文件.json .local/recovered-cloud
```

导出是数据库单条只读语句的一致快照，只包含7张业务表及成员映射，没有平台认证或密钥。恢复到新的本地目录可验证数据完整性，带云端成员身份的恢复库不会作为本地体验账号启动。恢复到新云环境还需管理员迁移和身份恢复流程，不能直接覆盖现有成员或历史记录。

每日自动备份、独立私有存储、7日保留和真实云端恢复演练仍需接入后验收。云函数 V2 当前不提供原生定时触发器，需使用适配的平台调度能力或外部定时任务，不能假定本地每日备份等同于云端保护。

正式上线要求包括5账号业务联调、手机检查和备份恢复。当前免费环境的到期时间和资源点需要持续关注，正式使用成本以 [官方计费](https://cloud.tencent.com/document/product/876/127357) 和控制台为准。
