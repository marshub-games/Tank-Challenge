# Iron Vector — Cocos Creator

从 `E:\GAME\tank` 的 Phaser 4 项目迁移到 Cocos Creator **3.8.8**，目标为 TikTok 原生小游戏。入口是 `assets/scenes/Main.scene`，Canvas 上挂载 `GameApp`，直接打开该场景运行。

保留 50 关独立地图、5 类敌人、巡逻/追击/攻击/躲避 AI、最多 3 个活动敌人与后续增援、可破坏墙、装备购买、弹匣装填、护盾/隐身/维修、9 类掉落、金币与战役存档。坦克、地图、HUD 用 Cocos Graphics 和 Label 渲染；游戏代码不依赖 Phaser、HTML 或 DOM。

## 运行与验证

```powershell
cd E:\GAME\tank-cocos
npm install
npm run typecheck
npm test
```

在 Creator 3.8.8 中打开工程，打开 `assets/scenes/Main.scene` 并预览。工程首次打开会生成 `temp/tsconfig.cocos.json` 和资源导入缓存。完成网页构建后，用 `npm run preview:web` 在 `http://127.0.0.1:7457` 检查实际构建产物。网页预览包不能作为 TikTok 发布包上传。

命令行构建：

```powershell
npm run build:web
npm run build:base
```

默认 Creator 路径为 `C:\ProgramData\cocos\editors\Creator\3.8.8\CocosCreator.exe`；其他安装位置设置 `COCOS_CREATOR`。构建只在 Creator 返回成功码 36 时报告成功。启动失败时请在桌面 Creator 的构建面板加载 `tools/build-web.json` 或 `tools/build-minigame.json`，构建相同配置。

## 横屏与触摸

- 设计分辨率 1152 × 648，小游戏包请求横屏，宽屏扩展视野；如果宿主仍提供竖向画布，游戏画面自动旋转为横向，触控与安全区同步适配。
- 左下方浮动摇杆带死区、半径限制；按下时以手指位置为中心，轻点不产生位移。仅接受最先占用的触摸 ID。
- 开火、技能、暂停与菜单先命中独立区域；摇杆和开火分别跟踪手指，第三根手指不能抢占。
- 普通按钮在原触摸抬起、仍位于按钮内且拖动不超过阈值时点击；开火支持长按。取消事件不会点击。
- 暂停、切后台、切场景和窗口变化清除所有触摸与按键，避免持续移动或开火。恢复前台保留暂停，需点击继续。
- 键盘：WASD / 方向键移动，Space 开火，Q 护盾，E 隐身，R 维修，Esc 暂停。

## TikTok 导出

1. 构建 Cocos 的 `bytedance-mini-game` 基础包到 `build/tiktok-base`（`npm run build:base`）。该基础平台用于 TikTok 兼容适配，正式包按 TikTok 的配置导出。
2. 复制 `tiktok.config.example.json` 为 `tiktok.config.json`，补填 TikTok **App ID / Client Key**；不用填写 Client Secret。
3. 执行 `npm run export:tiktok`。产物为 `build/tiktok-mini-game`。导出工具设置 `deviceOrientation: landscape`、规范小写 `subpackages`、写入项目 App ID 并检查包体。之前的导出保留为同目录备份。
4. 执行 `npm run verify:tiktok`。静态检查通过后，在导出目录运行 `ttmg dev`，按提示填写 Client Key，进行 DevTool 和 TikTok 真机验证。

详细步骤与验证范围见 [docs/TIKTOK.md](docs/TIKTOK.md)。App ID、Client Key 按用户要求稍后填写；当前不包含广告、内购或登录服务。原浏览器存档不会自动转移到另一运行环境。

## 结构

```text
assets/scenes/Main.scene       Cocos 场景入口
assets/scripts/GameApp.ts      场景生命周期、HUD、菜单、战斗表现
assets/scripts/core/          无引擎依赖的战斗、寻路、AI、实体逻辑
assets/scripts/data/          原关卡、地图、装备与存档数据
assets/scripts/ui/            绘图组件与独立触摸路由
assets/scripts/platform/      TikTok / Cocos 存储、音频、安全区适配
assets/resources/audio/       原游戏音频资源 Bundle
tools/                        构建、预览、TikTok 导出和包体检查
tests/                        战役、战斗、存档、触摸与导出回归检查
```
