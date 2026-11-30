@echo off
chcp 65001 >nul
cd /d "%~dp0"

set "GODOT=.tools\godot\Godot_v4.7.2-stable_mono_win64\Godot_v4.7.2-stable_mono_win64.exe"
if not exist "%GODOT%" (
    echo [错误] 未找到 Godot 引擎：%GODOT%
    pause
    exit /b 1
)

start "" "%GODOT%" --path client --position 160,90 res://scenes/drama/drama_stage.tscn
