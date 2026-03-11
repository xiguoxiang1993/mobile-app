# Dub Capability Probe

一个基于 `React + Vite + Capacitor` 的跨端壳应用工程，用于验证以下能力：

- 浏览器按钮通过自定义 Scheme 唤起 App，并传入 URL
- App 内嵌打开/关闭目标链接
- 录音权限与音频设备读取
- 下载弹窗、下载数量限制、查看/分享下载结果
- 笔迹绘制、手势事件
- 工具 API 支持度、字体检测
- 元素截图、屏幕截取能力探测
- 剪切板读写

## 安装

```bash
pnpm install
```

## 本地 Web 调试

```bash
pnpm dev
```

## 生成 Android / iOS 工程

```bash
pnpm build:mobile
pnpm cap:android
pnpm cap:ios
```

说明：

- `android/` 工程可在 Windows 上继续打包 `apk`
- `ios/` 工程会生成出来，但最终构建 `ipa` 仍需要在 macOS + Xcode 环境执行

## 浏览器唤起方式

可直接打开 `public/launch-demo.html` 作为测试页，也可以在任意网页中放置如下按钮：

```html
<button onclick="location.href='dubprobe://open?url=' + encodeURIComponent('https://example.com')">
  打开 Dub Capability Probe
</button>
```
