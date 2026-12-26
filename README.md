# BASS LAB · 贝斯练琴助手

标准四弦贝斯（E-A-D-G）节拍器、背指板随机训练器、定音参考与「贝斯小绿鸟」每日连胜打卡工具。纯前端静态实现，无需后端，支持离线运行与 Android APK 打包。

## 主要功能

- **精准 Web Audio 节拍器**：支持 30–240 BPM、TAP 测速、2/4・3/4・4/4・6/8 拍号、5 种音色、首拍重音。
- **背指板核心训练**：支持默认 0–12 品 / 全品位 / 12 品到最高品（20/21/22/24 品）、手动点击出音或跟随节拍器自动换音、可交互四弦 SVG 指板对照与贝斯合成参考音试听。
- **精准练习计时器**：节拍器开启自动计时、停止自动暂停，手动练习支持 60 秒无操作自动暂停，也可随时手动开始 / 暂停 / 重置。
- **打卡日志与连胜（多邻国小绿鸟风格）**：按本地日期记录练习时长、题数与笔记，自动计算当前连胜 / 最长连胜 / 累计天数，提供月历热力图、补卡、笔记编辑与 JSON 备份导出/恢复。

---

## 一、如何挂到 GitHub Pages（手机电脑都能直接开，支持离线 PWA）

1. 登录 [GitHub](https://github.com/)，点击右上角 **+** → **New repository**，新建一个仓库（例如 `bass-lab`，建议选 **Public**）。
2. 将 `bass-practice-app` 文件夹里的**全部文件**上传到仓库根目录（可用网页 **Upload files**，或用 GitHub Desktop / `git push`）。
3. 进入仓库的 **Settings → Pages**：
   - 在 **Build and deployment → Source** 选择 **GitHub Actions**。
4. 稍等约 1 分钟，等 **Actions** 里 `Deploy BASS LAB to GitHub Pages` 变绿后，即可通过以下网址直接访问：
   `https://<你的GitHub用户名>.github.io/<仓库名>/`
5. **手机体验升级**：用手机浏览器（Android Chrome / Edge，或 iPhone Safari）打开该网址，选择 **「添加到主屏幕」**，即可获得独立桌面图标、无地址栏全屏体验，且断网也能用。

---

## 二、如何获取 Android 安装包（.apk）

仓库已内置 **GitHub Actions 云端打包脚本**（`.github/workflows/build-apk.yml`），无需在自己电脑安装 Android Studio！

1. 把代码上传到 GitHub 后，打开仓库顶部的 **Actions** 标签页。
2. 点击左侧 **Build Android APK**（每次推送都会自动构建，也可点右上角 **Run workflow** 手动触发）。
3. 等待约 3–5 分钟构建完成后，点进最新的绿色构建记录，在底部 **Artifacts** 中下载 **`BASS-LAB-Android-APK`**。
4. 解压得到 `BASS-LAB.apk`，发到安卓手机直接安装即可（完全离线运行，不依赖网络）。

---

## 三、本地开发与单文件构建

```bash
# 运行语法检查、单元测试并重新生成单文件 bass-lab-standalone.html
node build-standalone.js
```
