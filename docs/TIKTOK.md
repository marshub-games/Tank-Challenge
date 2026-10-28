# TikTok 小游戏发布

目标为海外 **TikTok Mini Games** 原生运行时。Creator 3.8.8 工程先构建 `bytedance-mini-game`，再用可重复执行的导出脚本生成 TikTok 配置。TikTok 官方允许以微信或抖音小游戏引擎产物作为兼容基础；普通 HTML / H5 页面不能直接上传。

## 项目与账号配置

- 引擎：Cocos Creator 3.8.8。
- 入口：`db://assets/scenes/Main.scene`。
- 设计尺寸：1152 × 648，Landscape。
- Cocos 构建配置：`tools/build-minigame.json`。
- App ID / Client Key：稍后填到 `tiktok.config.json`；Client Secret 不放在客户端。
- 游戏存储优先调用 `TTMinis.game`，兼容 `tt` / `wx`，网页预览使用 `sys.localStorage`。后台事件暂停战斗并释放输入。
- 音频在本地 `resources` 资源 Bundle 中，首次用户操作后按需加载。地图和 UI 为代码绘制，无外部图片或网络服务依赖。

## 构建、导出、检查

```powershell
cd E:\GAME\tank-cocos
npm run typecheck
npm test
npm run build:base
Copy-Item tiktok.config.example.json tiktok.config.json
# 编辑 tiktok.config.json，填写 TikTok App ID / Client Key
npm run export:tiktok
npm run verify:tiktok
```

`build/tiktok-mini-game` 是候选发布包。`tools/export-tiktok.cjs` 保留 Cocos 引擎和启动代码，处理 TikTok 横屏配置、项目标识、分包字段及 `TTMinis.game` / `tt` 命名空间。Client Key 留在本地开发配置中，按 DevTool 提示输入。不要手工改生成目录里的业务代码。

导出会拒绝空 App ID / Client Key，并检查：

- `game.js`、`game.json`、`project.config.json` 存在。
- `deviceOrientation` 为 `landscape`。
- 使用小写 `subpackages`，所有分包根目录实际存在。
- 当前非 Unity 包总大小 ≤ 30 MiB，主包 ≤ 4 MiB，独立分包分别 ≤ 4 MiB。

当前裁剪后的基础包约 3.53 MiB，音频与引擎均在主包中，符合 4 MiB 主包限制。检查报告在 `temp/tiktok-package-report.json`。扩展资源导致主包超过限额时，在 Creator 中确认音频的 `resources` Bundle 采用小游戏分包，并裁剪未使用的 3D、物理、骨骼、视频等模块后重新构建。分包配置须与实际输出目录一致。

## TikTok DevTool 与发布

使用 Node.js 20.19.5 或以上；安装官方 CLI：

```powershell
npm install -g @ttmg/cli --registry=https://registry.npmjs.org/
ttmg login
cd E:\GAME\tank-cocos\build\tiktok-mini-game
ttmg dev
```

首次调试按提示提供本应用的 Client Key。TikTok 测试账号须在该应用的测试权限中登记。先远程调试，再用手机 TikTok 真机预览，检查首屏、资源、操作和性能。完成 DevTool 检查与测试版本验证后，再在开发者门户上传相同版本、创建预览、提交审核及发布。

本地预览和静态包检查不能证明 TikTok 真机运行通过。当前 App ID / Client Key 未填写，未上传、未提交审核、未发布。实际引擎构建与真机验证结果记录在 `VALIDATION.md`。

## 侧边栏和添加首页奖励

- 支持的平台在首页显示 `PROFILE REWARD` 和 `ADD HOME`，首次显示一张可关闭的引导；不支持的平台隐藏对应入口。
- 游戏调用 TikTok 静默登录，并在启动和返回前台时检查平台任务资格。玩家也可以在任务说明中手动检查。两个任务各发放一次 100 金币，金额可在 `assets/scripts/data/garage.ts` 中调整；只有 `canReceiveReward: true` 才发奖。
- 金币及领奖标记保存在同一份游戏本地存档中，重复回调不会重复发奖。当前未接账号服务，清除本地数据或跨设备时无法保证账号级去重；如需可靠的跨设备一次性奖励，应使用服务端账户和幂等记录。登录授权码目前未发送到服务端，不能视为完成服务端身份登录。
- 填写 App ID / Client Key 后，在 TikTok DevTool 分别使用 `Revisit From Profile` 和 `Home Screen Shortcut` 启动模式，并用已加入测试的账号在真机验证首次提示、失败提示、返回发奖、重复进入不再发奖以及点击不穿透。测试 iOS 手动添加流程和实际支持地区；浏览器模拟不代表真实平台验证通过。

## 必测触摸场景

| 场景 | 预期 |
| --- | --- |
| 左手拖动，右手长按开火 | 同时移动和射击，互不抢占 |
| 松开开火手指，保持摇杆 | 停止射击，继续移动 |
| 松开摇杆，保持开火手指 | 停止移动，继续射击 |
| 第三指按住已有按钮或摇杆 | 不改变原手指的占用 |
| 点击暂停、技能、菜单 | 不触发摇杆；只触发原按钮 |
| 从按钮拖出后松手 | 不产生普通点击 |
| 系统取消触摸、切后台、锁屏 | 释放所有输入，暂停战斗 |
| 返回前台、点击继续 | 不恢复旧手指或旧按键 |
| 16:9、宽屏、平板与刘海屏 | 控件可点击且不超出安全区 |
| 竖屏进入、横竖屏切换 | 始终显示横向游戏画面，切换后重新触摸并检查按钮、摇杆与安全区 |

## 官方资料

- [TikTok：Build Mini Games With Cocos](https://developers.tiktok.com/docs/en/build-mini-games-with-cocos)
- [TikTok：Debug Your Mini Game](https://developers.tiktok.com/docs/en/debug-your-mini-game)
- [TikTok：Technical Overview](https://developers.tiktok.com/docs/en/mini-games-technical-overview)
- [Cocos：命令行构建](https://docs.cocos.com/creator/3.8/manual/en/editor/publish/publish-in-command-line.html)

核对日期：2026-10-20。上传时以官方 DevTool 最新检查结果为准。
