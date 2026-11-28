@echo off
chcp 65001 >nul
rem 启动 Godot 4.7.2 .NET 版编辑器并打开 client/ 工程。
rem 引擎二进制位于 .tools\godot\（不入库）；缺失时按提示手动下载解压。

setlocal
set "GODOT=%~dp0.tools\godot\Godot_v4.7.2-stable_mono_win64\Godot_v4.7.2-stable_mono_win64.exe"

if not exist "%GODOT%" (
    echo [错误] 未找到 Godot 4.7.2 .NET 版：%GODOT%
    echo        请从 https://godotengine.org/download/ 下载 mono 版，解压到 .tools\godot\
    pause
    exit /b 1
)

start "" "%GODOT%" --path "%~dp0client" -e
