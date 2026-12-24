# 合拍 · MyGO!!!!! 乐队练习记录

为5人乐队记录集体排练与个人练习：管理日期、歌单和练习内容，自行签到或请假，支持补记，并按月或自选日期统计出勤、练习天数、次数和曲目。歌曲与练习内容至少填写一项，无歌曲也可记录节奏配合、音阶等练习。MyGO!!!!! 蓝白主题，适配手机和电脑，支持 PWA 安装。

基于 Vue 3、TypeScript 和 CloudBase，提供独立的本地体验模式；云端版本支持成员跨设备登录与数据同步。

## 本地运行

安装 Node.js 22.12 或更新版本，在项目目录执行：

```bash
npm ci
npm run dev
```

打开 <http://127.0.0.1:5173>，在登录页选择体验成员即可进入。首次启动会自动创建数据库和演示数据，数据保存在 `.local/pgdata`，重启后保留。

云端发布、权限与备份配置见 [CloudBase 部署说明](docs/technical/CLOUDBASE_DEPLOYMENT.md)。

## 页面预览

以下截图使用本地演示数据。

![集体排练：日期、歌单与成员出勤](docs/screenshots/rehearsals.png)

![个人练习：成员练习日记与本月积累](docs/screenshots/practices.png)

![练习统计：日期筛选与成员出勤汇总](docs/screenshots/statistics.png)
