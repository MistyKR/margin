# MARGIN

**从一座罗盘进入你的故事。**

A local-first writing desk for drafts, story notes, and stray ideas.

MARGIN 是面向手机的私人写作空间。从首页罗盘进入功能，返回首页再切换：朱红一闪，墨迹展开。它不要求注册，也不把稿件发到服务器。

## 功能

- **作品库**：左右轮阅手稿，搜索、筛选、管理作品与回收站。
- **写作**：章节、自动保存、句级批注、专注模式、全文查找，以及世界、人物与大纲侧栏。
- **灵感频谱**：随手捕捉灵感，按类别筛选，并可将一条灵感追加到手稿。
- **版本与导出**：本地快照、版本对比、正文 TXT 导出，以及单作品 JSON 备份与恢复。

非写作页面适配手机单屏；写作页保留纵向滚动，作品库保留横向滑动。

## 本地运行

只需要 Python 3，不需要 npm 或 CDN。

```sh
python serve.py
```

打开 `http://127.0.0.1:8767/`。服务器只监听本机。Windows 也可以双击 `Open-MARGIN.cmd`。

## Android

Android 壳在 `android/`，使用同一套 HTML、CSS、JavaScript，不需要联网。构建需要 Windows、JDK 17、Android SDK Platform 35 与 Build Tools 35.0.0；先设置 `JAVA_HOME` 和 `ANDROID_HOME`，再运行：

```sh
python android/build.py
```

源码不包含发布签名。干净目录首次构建会生成自己的本地签名，不能用来覆盖另一签名的旧安装。不要卸载装有手稿的旧版来绕过签名提示。

## 数据与资源

稿件保存在当前浏览器地址或 Android 应用内，两边不会自动同步。清除数据、卸载或换设备前，请从作品库导出需要保留的作品。仓库不含真实手稿、备份、APK 或签名文件。只带运行所需的罗盘图；设计参考不批量附送。源码尚未指定开源许可证。
