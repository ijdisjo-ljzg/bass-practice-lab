<div align="center">
  <img src="icon.svg" width="88" height="88" alt="BASS LAB Icon">
  <h1>BASS LAB · 贝斯练琴助手</h1>
  <p><strong>专为标准四弦电贝斯（E1 · A1 · D2 · G2）打造的轻量、零依赖、全离线练琴工具</strong></p>
  <p>
    <a href="https://ijdisjo-ljzg.github.io/bass-practice-lab/"><strong>🌐 在线立即使用</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/ijdisjo-ljzg/bass-practice-lab/actions/workflows/build-apk.yml"><strong>📱 下载 Android APK</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/ijdisjo-ljzg/bass-practice-lab/actions/workflows/deploy-pages.yml"><img src="https://github.com/ijdisjo-ljzg/bass-practice-lab/actions/workflows/deploy-pages.yml/badge.svg" alt="Deploy Pages" valign="middle"></a>
    <a href="https://github.com/ijdisjo-ljzg/bass-practice-lab/actions/workflows/build-apk.yml"><img src="https://github.com/ijdisjo-ljzg/bass-practice-lab/actions/workflows/build-apk.yml/badge.svg" alt="Build Android APK" valign="middle"></a>
  </p>
</div>

---

## ✨ 功能特性

### 1. 🥁 高穿透精准节拍器
- **Web Audio Lookahead 硬件级时钟调度**：长时间运行零漂移，支持 **30–240 BPM** 滑块调节、`±1 / ±5` 微调与 **TAP 测速**。
- **高穿透合成音色 + 防削波软限幅响度增强**：针对电贝斯低频容易掩盖节拍器的问题，专门调校了 **3 款高频高穿透音色**（默认启用 `清脆响棒 ★`），共内置 **8 种音色**自由切换：
  - `清脆响棒 ★` · `明亮牛铃 ★` · `高穿透铃音 ★`（推荐练琴外放使用）
  - `木鱼` · `电子滴答` · `军鼓边击` · `踩镲` · `低音闷拍`
- **多拍号与重音控制**：支持 `2/4`、`3/4`、`4/4`、`6/8` 拍号（含复拍子次强拍）与首拍重音开关。

### 2. 🎸 双向背指板核心训练（含 `E1 / E2 / E3` 科学八度）
- **双题型一键切换**：
  - **给音名 → 找指板位置**：随机给出目标音（如 `E2`、`F#1`），在贝斯指板上弹出对应品位，可展开 SVG 指板核对全部同音位置。
  - **给弦与品数 → 答音名**：随机给出把位（如 `3弦 7品`），支持左手持琴、右手单拇指闪卡自测（点第 1 下卡片揭晓答案如 `答案：E2` 并展开指板，点第 2 下直接切下一题）。
- **两阶段节奏训练**：
  - **初期（手动点击）**：想好一个点一下，相邻两题自动防重复；
  - **中期（跟随节拍器）**：按设定的 `每 1 拍 / 2 拍 / 1 小节 / 2 小节 / 4 小节` 自动换题，带实时倒计拍进度条，支持开启 **「末拍自动亮答案」** 解放双手。
- **品位区间与进阶筛选**：
  - 默认聚焦黄金把位 **`0–12 品`**，可独立开启 **`全品位模式`** 或专攻高把位 **`12 品到最高品`**（支持 `20 / 21 / 22 / 24 品` 琴颈）；
  - 支持 **全 12 半音 / 仅自然音**、`# / ♭` 升降号偏好、**指定单弦专项**（E / A / D / G 弦或随机指定弦）以及 **精确八度开关**。
- **交互式 SVG 指板 & 长延音贝斯参考音**：
  - 指板左侧直接标注 `G2 / D2 / A1 / E1` 空弦音高，高亮圆点内直接显示 `E1`、`E2`、`E3`、`C#2` 等精确音名；
  - 点击「听参考音」或指板上的任意圆点，可试听 **2.8–3.0 秒饱满长延音合成电贝斯音色**（叠加泛音包络，手机扬声器也能清晰听辨低音 `E1 = 41.2Hz`）。

### 3. 🦉「贝斯小绿鸟」打卡日志 & 连胜系统
- **多邻国风连胜激励**：原创抱着四弦贝斯的 **小绿鸟 SVG 吉祥物**，根据当日练琴状态切换神态与台词（未打卡提醒、昨日已打今日待续的「断档盯梢警告 👀」、打卡庆祝和弦音效、连胜满 7 天解锁 **皇冠形态 👑**）。
- **按本地日期精准记录**：自动记录每日练习时长、完成题数、练习把位与自定义练琴笔记；同一天多次打卡自动**增量累加**，绝不重复记账。
- **月历热力图 & 数据备份**：按练习时长深浅着色，点击任意日期可查看当日明细、编辑笔记、**历史补卡 / 追加时长**，并支持 **JSON 一键导出备份与导入恢复**。

### 4. ⏱️ 智能练习计时 & 四弦定音参考
- **防偷跑真实时间戳计时器**：节拍器开启自动计时、停止自动暂停；手动背指板超过 60 秒无操作自动暂停，也可随时手动「开始 / 暂停 / 重置」。
- **四弦空弦标准音定音面板**：内置 `4弦 E1 (41.2Hz)`、`3弦 A1 (55.0Hz)`、`2弦 D2 (73.4Hz)`、`1弦 G2 (98.0Hz)` 持续发声模式，边听边拧弦钮；支持移动端 **屏幕常亮（Wake Lock）**。

---

## 🚀 使用与安装方式

### 方式一：在线网页 & 手机 PWA 离线 App（最省心，iOS / Android 通用）
1. 直接访问：**https://ijdisjo-ljzg.github.io/bass-practice-lab/**
2. **安装到手机桌面**：
   - **Android（Chrome / Edge）**：点击右上角菜单 → **「添加到主屏幕」/「安装应用」**；
   - **iPhone / iPad（Safari）**：点击底部分享按钮 → **「添加到主屏幕」**。
3. 添加后拥有独立图标与全屏无地址栏界面，Service Worker 缓存后**断网也能正常练琴**。

### 方式二：安装 Android 原生 `.apk`（纯离线独立安装包）
本仓库已配置 GitHub Actions + Capacitor 云端自动构建安卓安装包：
1. 打开本仓库的 [**Actions → Build Android APK**](https://github.com/ijdisjo-ljzg/bass-practice-lab/actions/workflows/build-apk.yml)。
2. 点进最上方最新的绿色 ✅ 构建记录。
3. 滑到页面最底部 **Artifacts** 区域，点击下载 **`BASS-LAB-Android-APK`**，解压出 `BASS-LAB.apk` 发送到安卓手机安装即可。

### 方式三：电脑本地直接打开（零依赖）
- 直接用任意现代浏览器双击打开仓库中的单文件独立版 **`bass-lab-standalone.html`** 即可完整运行（所有样式与脚本均已内联）。
- 电脑端快捷键：
  - `Space`（空格键）：启动 / 停止节拍器
  - `→`（右方向键）：翻看答案 / 切换下一题

---

## 🗂️ 项目结构与本地开发

```text
bass-practice-app/
├── index.html                 # 主页面结构
├── styles.css                 # 暗色录音室主题与响应式移动端样式
├── js/
│   ├── audio.js               # Web Audio 节拍器调度、8 种音色合成、长延音贝斯与定音器
│   ├── fretboard.js           # 四弦指板音高计算、双题型出题引擎与交互式 SVG 渲染
│   ├── checkin.js             # 贝斯小绿鸟吉祥物、本地日期连胜计算与月历日志存储
│   └── app.js                 # 状态持久化、智能计时器与全局交互控制
├── manifest.json              # PWA 安装清单
├── sw.js                      # Service Worker 离线缓存策略
├── icon.svg / icon-*.png      # 应用矢量与高清位图图标
├── build-standalone.js        # 语法校验、自动化单元测试与单文件 HTML 打包脚本
├── bass-lab-standalone.html   # 构建生成的零依赖单文件离线版
├── capacitor.config.json      # Capacitor Android 原生封装配置
├── scripts/prepare-www.js     # 静态部署与 APK 打包资源归集脚本
└── .github/workflows/
    ├── deploy-pages.yml       # 自动部署至 GitHub Pages
    └── build-apk.yml          # 云端自动构建 Android APK
```

本地修改代码后，运行以下命令即可执行语法检查、核心算法单元测试并重新生成单文件版 HTML（仅需 Node.js，无需安装第三方包）：

```bash
node build-standalone.js
```
