# 秋声 · 一声鸟去

一件宋画风格的互动作品：画面停在枝头一只鸟上，**你用手指点它的头**，鸟便振翅飞去、花叶凋零，诗句缓缓浮现，随后被秋风吹散成粒子，古琴声贯穿始终。

摄像头只用来识别手部，**屏幕里不会出现人脸或任何背景**，圆窗内只有你自己的手形剪影与关节节点。

## 交互流程

```
停在画面（宋画静态图）
  ↓ 食指指尖停在鸟头上约 0.2 秒
鸟叫 + 涟漪 → 鸟振翅 → 播放「飞走」视频
  ↓ 视频播放到 3.5 秒（鸟已离枝）
竖排诗句缓缓浮现 + 古琴转为较快的节奏
  ↓ 视频播放到 10 秒
秋风起，诗句被吹散成约 380 个粒子
  ↓ 视频播完
画面定格，古琴回到舒缓，出现「再看一次」
```

## 技术

- 纯原生 ES Module，无框架、无构建步骤
- 手部识别：MediaPipe Hands（本地模型，离线可用）
- 音乐：Web Audio API 实时合成五声音阶古琴（三角波 + 泛音 + 卷积混响），不依赖任何音频文件
- 交互时序由 `<video>` 的 `timeupdate` 驱动，与实际动画帧严格同步
- 诗句排版用 CSS `writing-mode: vertical-rl` 实现竖排右起

## 目录

```
.
├── index.html            入口（GitHub Pages 自动跳转到作品）
├── autumn-voice/
│   ├── index.html        作品页面
│   ├── app.js            时序、粒子、古琴、命中判定
│   ├── hand-tracker.js   手部追踪封装 + 圆形手部画面绘制
│   ├── bird.jpg          初始宋画
│   └── ref.mp4           鸟飞走动效
├── vendor/hands/         MediaPipe Hands 模型（离线）
├── serve.ps1             本地静态服务器（PowerShell，无需依赖）
├── start.bat             Windows 一键启动（服务器 + 浏览器）
└── docs/需求提示词.md      完整的实现需求说明
```

## 本地运行

摄像头 API 需要在 `http://localhost` 或 `https://` 下才能授权，**不能直接双击 HTML 用 `file://` 打开**。

Windows：双击 `start.bat`，会自动起服务器并打开页面。

其他系统：

```bash
python3 -m http.server 7331
# 然后访问 http://127.0.0.1:7331/autumn-voice/index.html
```

## 部署到 GitHub Pages

1. 把本目录推送到仓库（默认分支 `main`）
2. 仓库 Settings → Pages → Source 选 `Deploy from a branch` → 分支 `main` / 目录 `/ (root)`
3. 访问 `https://<用户名>.github.io/<仓库名>/` 即可

页面本身就是从 `index.html` 跳到 `autumn-voice/`，资源全部相对路径，无需改任何配置。

## 浏览器要求

- Chrome / Edge 最新版（需要 MediaPipe WASM 与 `getUserMedia`）
- 摄像头权限仅用于手部识别，视频流不落盘、不上传
- 首次访问浏览器会询问一次摄像头权限；本地用 `start.bat` 启动则会自动放行

## 已知限制

- 手部识别依赖光照，建议在明亮环境、距摄像头 40–70cm 使用
- 仅识别单手，且只取食指指尖作为「指向」点
