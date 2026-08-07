# Tauri 桌面应用包装

evolution-host 可以打成原生桌面应用（Windows / macOS / Linux），无需开浏览器。

## 前置

1. **Rust 工具链**：`curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`
2. **Tauri CLI**：`cargo install tauri-cli --version "^2.0"`
3. **平台依赖**：
   - **macOS**：`xcode-select --install`
   - **Ubuntu/Debian**：`sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file`
   - **Windows**：装 [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) + WebView2

## 开发模式（带热重载）

```bash
npm install                # 一次
npm run web:dev            # 启动后端 + Vite（端口 3939）
# 在另一终端：
cd src-tauri
cargo tauri dev            # 启动 Tauri WebView，连接 3939
```

## 打 release

```bash
# 先构建前端
npm run web:build
# 再打桌面 app
cd src-tauri
cargo tauri build
# 输出在 src-tauri/target/release/bundle/
#   macOS:   .app + .dmg
#   Windows: .exe + .msi
#   Linux:   .deb + .AppImage
```

## 数据存放

Tauri 把 `app_data_dir()` 暴露给后端（每个 OS 不同）。如果你想用 Tauri 标准位置而非项目目录，修改 `spawn_server` 让 `tsx src/server.ts` 启动时设置 `DATA_DIR=/path/to/app_data`。

## 当前限制

- `tauri.conf.json` 是骨架（图标用占位符路径；正式发布前需要替换）
- 没做自动更新 / 系统托盘 / 原生菜单
- 没做 Windows code signing / macOS notarization（首次发布前需要）

## 为什么不是 Electron

Tauri 打包后二进制 < 10 MB（Electron 经常 100 MB+），启动 < 1s，内存占用 < 100 MB（Electron 经常 300 MB+）。原生 WebView2/WKWebView 不打包浏览器内核。
