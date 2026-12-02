// PocketForge's Windows player (players/windows): a window with Windows' own browser engine (WebView2, part of
// Windows 11 and on almost every Windows 10) playing the game FUSED onto the end of this .exe -- as LÖVE does with
// love.exe + game.love. PocketForge's 🎮 Export game › Windows (src/export/exe.ts) takes this program as it's built
// here, sets its icon and name, and adds the game to its end:
//
//   [this program] [about: "key=value" lines, UTF-8] [the game: one HTML file, UTF-8] [u64 about's length]
//   [u64 the game's length] ["PFGAME01"]
//
// On start it reads that back, puts the game in its own folder (%LOCALAPPDATA%\PocketForge Games\<id>\game), and
// shows it from a made-up https address (https://game.pocketforge.example/), so the game's saves (localStorage) are
// kept from one run to the next and belong to that game alone.
//
// Keys: F11 or Alt+Enter, full screen. `--selftest`: reads the game, puts it in its folder, writes what it found to
// %TEMP%\pf-player-selftest.txt and quits (how GitHub checks a build: it can't look at a window).
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <wrl.h>
#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include <map>
#include "WebView2.h"

using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;

namespace {

const char MAGIC[8] = {'P', 'F', 'G', 'A', 'M', 'E', '0', '1'};
const wchar_t HOST[] = L"game.pocketforge.example";

HWND g_wnd = nullptr;
ComPtr<ICoreWebView2Controller> g_controller;
ComPtr<ICoreWebView2> g_web;
bool g_full = false;
WINDOWPLACEMENT g_place = {sizeof(WINDOWPLACEMENT)};

/** What the export put after the program: its "about" lines, and the game. */
struct Game {
  std::map<std::string, std::string> about;
  std::string html;
  std::string get(const char* k, const char* def = "") const {
    auto it = about.find(k);
    return it == about.end() ? def : it->second;
  }
};

std::wstring widen(const std::string& s) {
  if (s.empty()) return L"";
  int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0);
  std::wstring w(n, L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), &w[0], n);
  return w;
}

std::wstring exePath() {
  std::wstring p(32768, L'\0');
  DWORD n = GetModuleFileNameW(nullptr, &p[0], (DWORD)p.size());
  p.resize(n);
  return p;
}

bool readAt(HANDLE f, unsigned long long at, void* into, DWORD n) {
  LARGE_INTEGER pos;
  pos.QuadPart = (LONGLONG)at;
  if (!SetFilePointerEx(f, pos, nullptr, FILE_BEGIN)) return false;
  DWORD got = 0;
  return ReadFile(f, into, n, &got, nullptr) && got == n;
}

/** The game fused on this .exe's end (false: none -- the player as it's built, with no game in it). */
bool readGame(Game& g) {
  HANDLE f = CreateFileW(exePath().c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, 0, nullptr);
  if (f == INVALID_HANDLE_VALUE) return false;
  bool ok = false;
  LARGE_INTEGER size;
  unsigned char tail[24];
  if (GetFileSizeEx(f, &size) && size.QuadPart > 24 && readAt(f, size.QuadPart - 24, tail, 24) && memcmp(tail + 16, MAGIC, 8) == 0) {
    unsigned long long aboutLen = 0, htmlLen = 0;
    memcpy(&aboutLen, tail, 8);
    memcpy(&htmlLen, tail + 8, 8);
    unsigned long long total = (unsigned long long)size.QuadPart;
    if (aboutLen < (1u << 20) && htmlLen < (1ull << 31) && aboutLen + htmlLen + 24 <= total) {
      unsigned long long start = total - 24 - htmlLen - aboutLen;
      std::string about((size_t)aboutLen, '\0');
      g.html.assign((size_t)htmlLen, '\0');
      if (readAt(f, start, &about[0], (DWORD)aboutLen) && readAt(f, start + aboutLen, &g.html[0], (DWORD)htmlLen)) {
        // "key=value" a line
        size_t i = 0;
        while (i < about.size()) {
          size_t e = about.find('\n', i);
          if (e == std::string::npos) e = about.size();
          std::string line = about.substr(i, e - i);
          size_t eq = line.find('=');
          if (eq != std::string::npos) g.about[line.substr(0, eq)] = line.substr(eq + 1);
          i = e + 1;
        }
        ok = true;
      }
    }
  }
  CloseHandle(f);
  return ok;
}

/** (an id safe as a folder's name) */
std::wstring safeId(const std::string& id) {
  std::wstring w;
  for (char c : id) w += (isalnum((unsigned char)c) || c == '-' || c == '_' || c == '.') ? (wchar_t)c : L'_';
  if (w.empty()) w = L"game";
  return w;
}

/** %LOCALAPPDATA%\PocketForge Games\<id> (made if it isn't there). */
std::wstring gameHome(const std::wstring& id) {
  PWSTR base = nullptr;
  std::wstring dir;
  if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &base))) dir = base;
  CoTaskMemFree(base);
  if (dir.empty()) dir = L".";
  dir += L"\\PocketForge Games";
  CreateDirectoryW(dir.c_str(), nullptr);
  dir += L"\\" + id;
  CreateDirectoryW(dir.c_str(), nullptr);
  return dir;
}

bool writeFile(const std::wstring& path, const std::string& bytes) {
  HANDLE f = CreateFileW(path.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
  if (f == INVALID_HANDLE_VALUE) return false;
  DWORD put = 0;
  bool ok = WriteFile(f, bytes.data(), (DWORD)bytes.size(), &put, nullptr) && put == bytes.size();
  CloseHandle(f);
  return ok;
}

void fitWebView() {
  if (!g_controller) return;
  RECT r;
  GetClientRect(g_wnd, &r);
  g_controller->put_Bounds(r);
}

/** F11 / Alt+Enter: the whole screen, no frame -- and back. */
void toggleFull() {
  DWORD style = GetWindowLongW(g_wnd, GWL_STYLE);
  if (!g_full) {
    MONITORINFO mi = {sizeof(mi)};
    if (GetWindowPlacement(g_wnd, &g_place) && GetMonitorInfoW(MonitorFromWindow(g_wnd, MONITOR_DEFAULTTOPRIMARY), &mi)) {
      SetWindowLongW(g_wnd, GWL_STYLE, style & ~WS_OVERLAPPEDWINDOW);
      SetWindowPos(g_wnd, HWND_TOP, mi.rcMonitor.left, mi.rcMonitor.top, mi.rcMonitor.right - mi.rcMonitor.left,
                   mi.rcMonitor.bottom - mi.rcMonitor.top, SWP_NOOWNERZORDER | SWP_FRAMECHANGED);
      g_full = true;
    }
  } else {
    SetWindowLongW(g_wnd, GWL_STYLE, style | WS_OVERLAPPEDWINDOW);
    SetWindowPlacement(g_wnd, &g_place);
    SetWindowPos(g_wnd, nullptr, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_FRAMECHANGED);
    g_full = false;
  }
}

LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
  switch (msg) {
    case WM_SIZE: fitWebView(); return 0;
    case WM_DPICHANGED: {
      RECT* r = (RECT*)lp;
      SetWindowPos(hwnd, nullptr, r->left, r->top, r->right - r->left, r->bottom - r->top, SWP_NOZORDER | SWP_NOACTIVATE);
      return 0;
    }
    case WM_DESTROY: PostQuitMessage(0); return 0;
  }
  return DefWindowProcW(hwnd, msg, wp, lp);
}

/** (Windows 10 1703 and later: sharp on high-DPI screens; asked for by name so older ones still start) */
void beDpiAware() {
  typedef BOOL(WINAPI * SetCtx)(HANDLE);
  HMODULE u = GetModuleHandleW(L"user32.dll");
  SetCtx set = u ? (SetCtx)GetProcAddress(u, "SetProcessDpiAwarenessContext") : nullptr;
  if (set) set((HANDLE)-4 /* DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 */);
}

int fail(const wchar_t* text) {
  MessageBoxW(nullptr, text, L"PocketForge game", MB_OK | MB_ICONERROR);
  return 1;
}

}  // namespace

int WINAPI wWinMain(HINSTANCE inst, HINSTANCE, PWSTR cmd, int show) {
  const bool selftest = cmd && wcsstr(cmd, L"--selftest") != nullptr;
  CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

  Game game;
  if (!readGame(game)) {
    if (selftest) {
      wchar_t tmp[MAX_PATH];
      GetTempPathW(MAX_PATH, tmp);
      writeFile(std::wstring(tmp) + L"pf-player-selftest.txt", "no game\n");
      return 2;
    }
    return fail(L"There's no game inside this player.\n\nMake one in PocketForge: 🎮 Export game › Windows.");
  }

  const std::wstring id = safeId(game.get("id", "game"));
  const std::wstring home = gameHome(id);
  const std::wstring folder = home + L"\\game";
  CreateDirectoryW(folder.c_str(), nullptr);
  // (put there afresh each run: a newer export of the same game replaces it; its saves are the browser's, kept)
  if (!writeFile(folder + L"\\index.html", game.html)) return fail(L"Couldn't put the game in its folder.");

  if (selftest) {
    wchar_t tmp[MAX_PATH];
    GetTempPathW(MAX_PATH, tmp);
    std::string out = "ok\nid=" + game.get("id") + "\ntitle=" + game.get("title") + "\nbytes=" + std::to_string(game.html.size()) + "\n";
    writeFile(std::wstring(tmp) + L"pf-player-selftest.txt", out);
    return 0;
  }

  beDpiAware();
  const std::wstring title = widen(game.get("title", "PocketForge game"));
  int w = atoi(game.get("width", "960").c_str()), h = atoi(game.get("height", "540").c_str());
  if (w < 200 || h < 150) { w = 960; h = 540; }

  // the window: the game's shape, made to fit the screen (most of its work area), centred
  WNDCLASSEXW wc = {sizeof(wc)};
  wc.lpfnWndProc = WndProc;
  wc.hInstance = inst;
  wc.hIcon = LoadIconW(inst, MAKEINTRESOURCEW(1));
  wc.hIconSm = wc.hIcon;
  wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  wc.hbrBackground = (HBRUSH)GetStockObject(BLACK_BRUSH);
  wc.lpszClassName = L"PocketForgeGame";
  RegisterClassExW(&wc);

  RECT work;
  SystemParametersInfoW(SPI_GETWORKAREA, 0, &work, 0);
  const int ww = work.right - work.left, wh = work.bottom - work.top;
  const UINT dpi = GetDpiForSystem();
  double sw = w * dpi / 96.0, sh = h * dpi / 96.0;
  const double fit = (sw > ww * 0.9 || sh > wh * 0.9) ? (std::min)(ww * 0.9 / sw, wh * 0.9 / sh) : 1.0;
  RECT r = {0, 0, (LONG)(sw * fit), (LONG)(sh * fit)};
  AdjustWindowRect(&r, WS_OVERLAPPEDWINDOW, FALSE);
  const int cw = r.right - r.left, ch = r.bottom - r.top;
  g_wnd = CreateWindowExW(0, wc.lpszClassName, title.c_str(), WS_OVERLAPPEDWINDOW, work.left + (ww - cw) / 2,
                          work.top + (wh - ch) / 2, cw, ch, nullptr, nullptr, inst, nullptr);
  if (!g_wnd) return fail(L"Couldn't make the game's window.");
  ShowWindow(g_wnd, show);
  UpdateWindow(g_wnd);
  if (game.get("fullscreen") == "1") toggleFull();

  // the browser engine: its own data (the game's saves) in the game's folder
  const std::wstring data = home + L"\\WebView2";
  HRESULT hr = CreateCoreWebView2EnvironmentWithOptions(nullptr, data.c_str(), nullptr,
    Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
      [folder](HRESULT res, ICoreWebView2Environment* env) -> HRESULT {
        if (FAILED(res) || !env) {
          if (MessageBoxW(g_wnd, L"This game needs Microsoft Edge WebView2, which comes with Windows 11 and most of Windows 10.\n\nOpen Microsoft's page to get it?",
                          L"PocketForge game", MB_YESNO | MB_ICONINFORMATION) == IDYES)
            ShellExecuteW(nullptr, L"open", L"https://go.microsoft.com/fwlink/p/?LinkId=2124703", nullptr, nullptr, SW_SHOWNORMAL);
          PostQuitMessage(1);
          return S_OK;
        }
        env->CreateCoreWebView2Controller(g_wnd, Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
          [folder](HRESULT res2, ICoreWebView2Controller* controller) -> HRESULT {
            if (FAILED(res2) || !controller) { PostQuitMessage(1); return S_OK; }
            g_controller = controller;
            g_controller->get_CoreWebView2(&g_web);
            ComPtr<ICoreWebView2Settings> s;
            if (SUCCEEDED(g_web->get_Settings(&s))) {
              s->put_AreDefaultContextMenusEnabled(FALSE);
              s->put_IsStatusBarEnabled(FALSE);
              s->put_IsZoomControlEnabled(FALSE);
              s->put_AreDevToolsEnabled(FALSE);
            }
            // F11 / Alt+Enter: full screen (asked of the window, the game never sees them)
            EventRegistrationToken tok;
            g_controller->add_AcceleratorKeyPressed(Callback<ICoreWebView2AcceleratorKeyPressedEventHandler>(
              [](ICoreWebView2Controller*, ICoreWebView2AcceleratorKeyPressedEventArgs* a) -> HRESULT {
                COREWEBVIEW2_KEY_EVENT_KIND kind;
                UINT key = 0;
                a->get_KeyEventKind(&kind);
                a->get_VirtualKey(&key);
                const bool down = kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN || kind == COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN;
                const bool alt = (GetKeyState(VK_MENU) & 0x8000) != 0;
                if (down && (key == VK_F11 || (key == VK_RETURN && alt))) { a->put_Handled(TRUE); toggleFull(); }
                return S_OK;
              }).Get(), &tok);
            // a link out of the game: the PC's own browser
            g_web->add_NewWindowRequested(Callback<ICoreWebView2NewWindowRequestedEventHandler>(
              [](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* a) -> HRESULT {
                LPWSTR uri = nullptr;
                if (SUCCEEDED(a->get_Uri(&uri)) && uri) { ShellExecuteW(nullptr, L"open", uri, nullptr, nullptr, SW_SHOWNORMAL); CoTaskMemFree(uri); }
                a->put_Handled(TRUE);
                return S_OK;
              }).Get(), &tok);
            ComPtr<ICoreWebView2_3> web3;
            if (SUCCEEDED(g_web.As(&web3))) {
              web3->SetVirtualHostNameToFolderMapping(HOST, folder.c_str(), COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY_CORS);
              g_web->Navigate((std::wstring(L"https://") + HOST + L"/index.html").c_str());
            } else {
              // (a WebView2 too old for folder addresses: the file itself)
              g_web->Navigate((L"file:///" + folder + L"\\index.html").c_str());
            }
            fitWebView();
            g_controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
            return S_OK;
          }).Get());
        return S_OK;
      }).Get());
  if (FAILED(hr)) {
    if (MessageBoxW(g_wnd, L"This game needs Microsoft Edge WebView2, which comes with Windows 11 and most of Windows 10.\n\nOpen Microsoft's page to get it?",
                    L"PocketForge game", MB_YESNO | MB_ICONINFORMATION) == IDYES)
      ShellExecuteW(nullptr, L"open", L"https://go.microsoft.com/fwlink/p/?LinkId=2124703", nullptr, nullptr, SW_SHOWNORMAL);
    return 1;
  }

  MSG m;
  while (GetMessageW(&m, nullptr, 0, 0) > 0) {
    TranslateMessage(&m);
    DispatchMessageW(&m);
  }
  g_web.Reset();
  g_controller.Reset();
  CoUninitialize();
  return (int)m.wParam;
}
