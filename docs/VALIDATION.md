# 迁移验收记录

日期：2026-10-20。工程：`E:\GAME\tank-cocos`，Cocos Creator 3.8.8。

## 已通过

- `npm run typecheck`：严格 TypeScript 检查通过。
- `npm test`：35 项通过，涵盖 50 张地图、战斗、增援、装备存档、技能、弹匣、触摸占用与取消、TikTok 包检查及运行时命名空间。
- `npm run build:web`：Creator 成功退出码 36。
- `npm run build:base`：Creator 成功退出码 36。
- 两个构建均通过真实转译脚本检查：地图尺寸和唯一性、战斗、增益、车库存档、多指按钮占用。
- 网页正式产物已在浏览器运行，验证主菜单进入战斗、车库、摇杆拖动和松手、开火、暂停与继续。
- 1280 × 720、844 × 390、1024 × 768 横屏检查通过；390 × 844 竖屏冷启动和横竖屏切换显示旋转提示，停止战斗输入。
- 正式网页产物的音频资源加载未产生缺失资源错误。

## 小游戏基础包

- 路径：`build/tiktok-base`。
- `game.json`：`deviceOrientation: landscape`。
- 引擎已裁剪为本项目所需模块。
- 当前全部资源放在主包，无分包：**3,698,820 bytes / 3.527 MiB**，低于 4 MiB 主包限制。
- 机器可读结果：`temp/migration-validation.json`。

## 尚未执行

App ID 和 Client Key 按用户安排稍后填写。`tiktok.config.json` 已留空；导出工具会拒绝使用空值或占位 App ID 生成正式候选包。

未进行 TikTok DevTool 登录、TikTok 真机预览、账号地区验证、上传、提交审核或发布。网页的鼠标拖动与多指单元检查不能代替手机上双指操作验收。正式发布前按 [TIKTOK.md](TIKTOK.md) 中的触摸场景完成真机验证。

## 构建兼容处理

Cocos 的脚本转译使用数组展开的宽松规则。字符串拆分显式使用 `split('')`，Map / Set 转数组使用 `Array.from`，避免仅在源码检查中正常、实际构建发生地图或存档错误。构建脚本现在会自动运行实际产物的模块回归检查。

![横屏战斗验收](screenshots/battle-landscape.jpg)
