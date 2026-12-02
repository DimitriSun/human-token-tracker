# Human Token Tracker

把碳基生物当成一台大模型来计费的 Windows 桌面玩具。

开机以后屏幕滚过多少字、敲了多少键盘、反复刷了多少遍同一个页面（算你 **KV Cache Hit**）、发了多久呆（算你 **Thinking**），全给你折算成 API 账单和 `5h / Week` 额度。纯图一乐，顺便看看自己每天脑子到底烧了多少钱。

![Human Token Tracker Console](docs/preview.png)

## 有啥功能

- **阅读与缓存命中**：滚过屏幕的文字计入 `Input`，回滚或重看相同内容计入 `Cached Input`，菜单栏和工具栏自动忽略。
- **输出与摸鱼附属指标**：键盘只计数不记录具体按键；顺带统计复制粘贴切屏（`Tool Calls`）、看图区域（`Vision`）和停顿发呆（`Thinking`）。
- **5h Limit / Week Limit / Context**：默认 5 小时 `150k`、周限额 `1.2M`、上下文 `128k`（均可自定义，支持手动重置额度）。超限只会友好弹出一个 `429` 提示，不会真把你电脑锁了。
- **多种外观与悬浮窗**：内置默认、Codex、Claude、Antigravity 四套外观，支持深浅色切换、桌面角落 Mini HUD 浮窗、日/周/月汇总热力图，以及导出账单 PNG。

## 实现方式

为了保证极低占用（后台约 `28 MB` 内存）且不触碰隐私，本项目没有使用 OCR，也没有读取任何明文内容：

1. **Zero-OCR 笔画密度估算（`src-tauri/src/ink_engine.rs`）**
   - 仅在窗口切换、标题变化或鼠标滚轮停顿后防抖触发（最短冷却 `1200ms`，全屏游戏及黑名单进程自动跳过）。
   - 内存内 `BitBlt` 抓取活动窗口客户区后立即做缩略图帧差门控，未变化直接跳过；随后计算横向像素亮度梯度与垂直行投影，结合 DPI 字高区间、主导背景色纯度与笔画密度筛选文字行，再按几何宽高与笔画密度近似折算中英文 Token。
   - 对每条文字行的 64 区间横向边缘能量分布生成 64-bit 1D 差分哈希（dHash），仅在内存中与当日指纹比对以区分新输入与缓存命中，不识别字符、不落盘截图。

2. **全局只计数钩子（`src-tauri/src/win_hooks.rs`）**
   - 通过 `WH_KEYBOARD_LL` 仅累加有效按键次数与拼音连续敲击选词节奏，不记录键值、不拦截输入；空闲 `15–75s` 计入思考状态，`120s` 后休眠。

3. **本地账本与界面（Tauri v2 + Rust + React）**
   - 统计结果按分钟桶写入 `%LOCALAPPDATA%\HumanTokenTracker\ledger_buckets.jsonl`，支持快速查询 5 小时滚动窗口、周限额及 365 天热力图；主窗口关闭隐藏到托盘后停止前端高频推送。

## 下载运行

前往 [Releases](https://github.com/DimitriSun/human-token-tracker/releases) 下载 `human-token-tracker.exe`，**无需安装 Node.js、Rust 或其他运行库**，Windows 10/11 双击即可运行。

## 从源码构建

仅在自行修改源码或重新打包时需要以下开发环境：Windows 10/11、Node.js + pnpm、Rust（推荐 `x86_64-pc-windows-msvc` 编出单文件 exe）。

```powershell
pnpm install
powershell -ExecutionPolicy Bypass -File .\scripts\run-dev.ps1
# 构建 release
powershell -ExecutionPolicy Bypass -File .\scripts\build-release.ps1
```

## 友情链接

- [LINUX DO](https://linux.do)
