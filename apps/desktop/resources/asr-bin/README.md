# 本地离线中文语音模型与独立子进程目录（asr-bin）

本目录通过 `electron-builder.yml` 的 `extraResources` 映射到安装目录的 `resources/asr-bin/`（**不打入 ASAR**），用于彻底解耦 Electron ABI 升级风险：

1. 将官方预编译 Windows x64 独立二进制 `sherpa-onnx-offline-websocket-server.exe`（或 `sherpa-onnx-offline.exe`）及中文量化权重（`SenseVoice-Small` / `Paraformer` INT8 `.onnx` 与 `tokens.txt`）放入本目录即可自动启用 100% 本机离线语音辅助转写。
2. 未放置离线模型包时，客户端启动零报错，自动保持鼠标与 USB 数字小键盘流畅录入，绝不阻塞门诊施测。
