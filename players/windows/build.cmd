@echo off
rem Builds PocketForge's Windows player (players\windows) with Microsoft's own C++ compiler, on GitHub Actions
rem (.github/workflows/players.yml, its Windows machine, the compiler set up first). The WebView2 SDK comes from NuGet;
rem its loader is linked IN (WebView2LoaderStatic.lib), and so is the C++ runtime (/MT): the .exe needs nothing beside it.
rem Out: build\pf-player-windows.exe -- with no game in it (PocketForge adds one at export: src/export/exe.ts).
setlocal
cd /d "%~dp0"
if not exist build mkdir build
nuget install Microsoft.Web.WebView2 -OutputDirectory packages -ExcludeVersion -NonInteractive || exit /b 1
set WV=packages\Microsoft.Web.WebView2\build\native
rc /nologo /fo build\app.res app.rc || exit /b 1
cl /nologo /O1 /Os /MT /EHsc /utf-8 /std:c++17 /DUNICODE /D_UNICODE /DNDEBUG /I "%WV%\include" main.cpp build\app.res ^
  /Fo:build\ /Fe:build\pf-player-windows.exe ^
  /link /SUBSYSTEM:WINDOWS /OPT:REF /OPT:ICF "%WV%\x64\WebView2LoaderStatic.lib" ^
  user32.lib gdi32.lib ole32.lib shell32.lib advapi32.lib version.lib || exit /b 1
dir build\pf-player-windows.exe
