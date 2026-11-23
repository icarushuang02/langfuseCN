# Langfuse 中文翻译扩展

## 功能
- 页面悬浮窗：右下角「中 / EN」按钮一键切换中英文（无需刷新，关闭时还原英文原文）
  - 悬停/右键展开菜单：翻译开关、复制未翻译文案、翻译设置、隐藏悬浮窗
  - 可拖拽，位置自动记住
- 离线词典翻译（`translations/zh.js`），覆盖文本及 `placeholder`/`title`/`aria-label` 属性
- 动态渲染翻译（MutationObserver 增量处理，按帧合并）
- 自动识别 Langfuse 页面（页面标题/资源含 langfuse），也可手动加入域名
- 词典导入/导出

## 安装
- 打开 `chrome://extensions`（Edge 为 `edge://extensions`）
- 启用“开发者模式”
- 点击“加载已解压的扩展程序”，选择本目录（包含 `manifest.json` 的目录）
- **已打开的 Langfuse 标签页需要刷新一次**，扩展才会注入

## 使用
- 打开 Langfuse 页面（例如 `http://192.168.101.16:3000/`），右下角出现悬浮按钮
- 蓝色「中」= 中文，灰色「EN」= 英文；点击切换
- 没有出现悬浮按钮：在该页面点击浏览器工具栏中的扩展图标，会把当前域名加入列表并启用
- 悬浮窗被隐藏后：点击工具栏扩展图标，或在选项页勾选“在页面上显示悬浮窗”
- 补充词典：悬浮菜单 →“复制未翻译文案”，得到 `{"exact": {"English": ""}}` 格式的 JSON，
  填好中文后在选项页“导入词典”（译文为空的条目会被忽略）

## 已覆盖页面要点
- 提示词（Prompts）：导航、引导卡片、按钮与搜索/筛选、表格列与分页
- 演练场（Playground）：模型与连接提示、顶部操作、消息角色与占位、提交区

## 词典文件说明
- 内置词典为 `translations/zh.js`，以普通脚本加载，赋值给 `globalThis.LANGFUSE_ZH_DICT`
- 正则写在 JS 字符串里，反斜杠必须双写（`\\b`、`\\s`、`\\.`）；`translations/zh.json` 同理
- 不希望翻译某区域：给元素加 `data-no-translate` 属性

## 调试
- 选项页勾选“控制台调试日志”，页面控制台可见 `langfuse-zh: ...` 日志
- 控制台执行 `window.langfuseZhDump()` 返回词典未覆盖的英文片段

## 常见问题
- 未翻译：用悬浮菜单“复制未翻译文案”补充词典，或修改 `translations/zh.js` 后在扩展页点击“重新加载”并刷新页面
- 修改 `manifest.json` 请保存为无 BOM 的 UTF-8；用 PowerShell 处理时务必加 `-Encoding UTF8`，否则中文会变成乱码

## 版本与发布
- 建议每次修改词典或逻辑后：
  - `git commit -m "chore: update dictionary and translations"`
  - `git tag vX.Y.Z`，`git push origin --tags`

## 许可
- MIT（可按需自定义）
