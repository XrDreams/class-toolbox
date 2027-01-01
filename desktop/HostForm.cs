using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

namespace ClassToolbox
{
    internal sealed class MainForm : Form
    {
        private readonly RuntimeStore _runtime;
        private readonly EventWaitHandle _activation;
        private readonly string[] _args;
        private readonly JavaScriptSerializer _serializer;
        private HostConfig _config;
        private Icon _appIcon;

        private WebView2 _webView;
        private CoreWebView2 _core;
        private CoreWebView2Environment _environment;
        private NotifyIcon _trayIcon;
        private ContextMenuStrip _trayMenu;
        private ToolStripMenuItem _trayShow;
        private ToolStripMenuItem _trayDashboard;
        private ToolStripMenuItem _trayWidget;
        private ToolStripMenuItem _trayBar;
        private ToolStripMenuItem _trayTopMost;
        private ToolStripMenuItem _trayLocked;
        private ToolStripMenuItem _trayAutoStart;
        private ToolStripMenuItem _trayExit;
        private System.Windows.Forms.Timer _alarmTimer;

        private string _mode;
        private bool _topMost;
        private bool _barTopMost;
        private bool _locked;
        private bool _webReady;
        private bool _webInitStarted;
        private bool _trayHintShown;
        private bool _fallbackStarted;
        private volatile bool _exiting;
        private long _timerEndsAtMs;
        private string _timerLabel;
        private Thread _activationThread;

        private const string VersionString = "1.2.0";
        private const string RunRegistryKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunValueName = "ClassToolbox";
        private const string VirtualHost = "classtoolbox.local";

        public MainForm(RuntimeStore runtime, EventWaitHandle activation, string[] args)
        {
            _runtime = runtime;
            _activation = activation;
            _args = args ?? new string[0];
            _serializer = new JavaScriptSerializer();
            _timerLabel = "课堂计时";
            _config = HostConfig.Load(_runtime.ConfigPath);
            _mode = _config.Mode == "widget" ? "widget" : (_config.Mode == "bar" ? "bar" : "dashboard");
            _topMost = _config.TopMost;
            _barTopMost = _config.BarTopMost != false;
            _locked = _config.Locked;
            _appIcon = LoadApplicationIcon();

            SuspendLayout();
            AutoScaleMode = AutoScaleMode.None;
            Text = "班级工具箱";
            Icon = _appIcon;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.FromArgb(16, 25, 28);
            ShowInTaskbar = true;
            ShowIcon = true;
            KeyPreview = true;
            DoubleBuffered = true;
            MinimizeBox = true;
            MaximizeBox = false;

            _webView = new WebView2();
            _webView.Dock = DockStyle.Fill;
            _webView.DefaultBackgroundColor = Color.FromArgb(16, 25, 28);
            _webView.TabIndex = 0;
            Controls.Add(_webView);

            _alarmTimer = new System.Windows.Forms.Timer();
            _alarmTimer.Interval = 200;
            _alarmTimer.Tick += OnAlarmTimerTick;

            SetupTray();
            ApplyInitialBounds();
            ResumeLayout(true);
            TopMost = EffectiveTopMost;
        }

        private bool EffectiveTopMost
        {
            get { return _mode == "bar" ? _barTopMost : _topMost; }
        }

        private static Icon LoadApplicationIcon()
        {
            try
            {
                using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("ClassToolbox.Resources.app.ico"))
                {
                    if (stream != null) return new Icon(stream);
                }
            }
            catch
            {
                // 回退到系统默认图标。
            }
            return (Icon)SystemIcons.Application.Clone();
        }

        // ======================================================================
        // 窗口尺寸与位置
        // ======================================================================

        private static Size MinimumForMode(string mode)
        {
            if (mode == "bar") return new Size(820, 88);
            return mode == "widget" ? new Size(340, 560) : new Size(940, 620);
        }

        private static Rectangle DefaultDashboardRect(Rectangle workArea)
        {
            int width = Math.Min(1280, Math.Max(820, workArea.Width - 48));
            int height = Math.Min(820, Math.Max(600, workArea.Height - 40));
            width = Math.Min(width, workArea.Width);
            height = Math.Min(height, workArea.Height);
            return new Rectangle(workArea.Left + (workArea.Width - width) / 2, workArea.Top + (workArea.Height - height) / 2, width, height);
        }

        private static Rectangle DefaultWidgetRect(Rectangle workArea)
        {
            int width = Math.Min(382, workArea.Width);
            int height = Math.Min(664, Math.Max(300, workArea.Height - 36));
            height = Math.Min(height, workArea.Height);
            int x = workArea.Right - width - Math.Min(28, Math.Max(8, (workArea.Width - width) / 2));
            int y = workArea.Top + Math.Min(36, Math.Max(0, workArea.Height - height - 12));
            return new Rectangle(x, y, width, height);
        }

        private static Rectangle DefaultBarRect(Rectangle workArea)
        {
            int width = Math.Min(1180, Math.Max(820, workArea.Width - 260));
            int height = 100;
            width = Math.Min(width, workArea.Width);
            height = Math.Min(height, workArea.Height);
            int x = workArea.Left + (workArea.Width - width) / 2;
            int y = workArea.Top + Math.Min(10, Math.Max(0, workArea.Height - height));
            return new Rectangle(x, y, width, height);
        }

        private static Rectangle DefaultRectForMode(string mode, Rectangle workArea)
        {
            if (mode == "widget") return DefaultWidgetRect(workArea);
            if (mode == "bar") return DefaultBarRect(workArea);
            return DefaultDashboardRect(workArea);
        }

        private static Rectangle ClampToWorkArea(Rectangle rect, Size minimum)
        {
            Screen screen = Screen.FromRectangle(rect);
            if (rect.Width <= 0 || rect.Height <= 0 || !screen.WorkingArea.IntersectsWith(rect))
            {
                screen = Screen.PrimaryScreen;
            }
            Rectangle area = screen.WorkingArea;
            int width = Math.Min(Math.Max(rect.Width <= 0 ? minimum.Width : rect.Width, minimum.Width), area.Width);
            int height = Math.Min(Math.Max(rect.Height <= 0 ? minimum.Height : rect.Height, minimum.Height), area.Height);
            int x = Math.Min(Math.Max(rect.X, area.Left), area.Right - width);
            int y = Math.Min(Math.Max(rect.Y, area.Top), area.Bottom - height);
            return new Rectangle(x, y, width, height);
        }

        private void ApplyInitialBounds()
        {
            RectConfig saved = RectConfigForMode(_mode);
            Rectangle target;
            if (saved != null && saved.Valid && saved.Width > 100 && saved.Height > 100)
            {
                target = new Rectangle(saved.X, saved.Y, saved.Width, saved.Height);
            }
            else
            {
                Rectangle primary = Screen.PrimaryScreen.WorkingArea;
                target = DefaultRectForMode(_mode, primary);
            }

            Size minimum = MinimumForMode(_mode);
            Rectangle targetArea = Screen.FromRectangle(target).WorkingArea;
            MinimumSize = new Size(Math.Min(minimum.Width, targetArea.Width), Math.Min(minimum.Height, targetArea.Height));
            Bounds = ClampToWorkArea(target, MinimumSize);
        }

        private RectConfig RectConfigForMode(string mode)
        {
            if (mode == "widget") return _config.Widget;
            if (mode == "bar") return _config.Bar;
            return _config.Dashboard;
        }

        private void SaveCurrentBounds()
        {
            if (WindowState != FormWindowState.Normal || Width <= 0 || Height <= 0) return;
            RectConfig rect = RectConfigForMode(_mode);
            rect.X = Left;
            rect.Y = Top;
            rect.Width = Width;
            rect.Height = Height;
            rect.Valid = true;
        }

        private void SaveConfig()
        {
            try
            {
                _config.Mode = _mode;
                _config.TopMost = _topMost;
                _config.BarTopMost = _barTopMost;
                _config.Locked = _locked;
                _config.Save(_runtime.ConfigPath);
            }
            catch
            {
                // 配置写入失败不影响当前会话。
            }
        }

        private void SwitchMode(string mode, bool showAfter)
        {
            if (mode != "widget" && mode != "bar") mode = "dashboard";
            if (mode == _mode)
            {
                if (showAfter) ShowFromTray();
                SendHostState();
                return;
            }

            SaveCurrentBounds();
            _mode = mode;
            _config.Mode = mode;
            TopMost = EffectiveTopMost;
            if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal;

            Rectangle currentArea = Screen.FromRectangle(Bounds).WorkingArea;
            RectConfig saved = RectConfigForMode(mode);
            Rectangle target;
            if (saved != null && saved.Valid && saved.Width > 100 && saved.Height > 100)
            {
                target = new Rectangle(saved.X, saved.Y, saved.Width, saved.Height);
            }
            else
            {
                target = DefaultRectForMode(mode, currentArea);
            }

            Size minimum = MinimumForMode(mode);
            Rectangle targetArea = Screen.FromRectangle(target).WorkingArea;
            MinimumSize = new Size(Math.Min(minimum.Width, targetArea.Width), Math.Min(minimum.Height, targetArea.Height));
            Bounds = ClampToWorkArea(target, MinimumSize);
            SaveCurrentBounds();
            SaveConfig();
            UpdateTrayMenu();
            if (showAfter) ShowFromTray();
            SendHostState();
        }

        private void BeginNativeDrag()
        {
            if (_locked) return;
            NativeMethods.ReleaseCapture();
            NativeMethods.SendMessage(Handle, NativeMethods.WM_NCLBUTTONDOWN, new IntPtr(NativeMethods.HTCAPTION), IntPtr.Zero);
            SaveCurrentBounds();
            SaveConfig();
        }

        private void BeginNativeResize()
        {
            if (_locked) return;
            NativeMethods.ReleaseCapture();
            NativeMethods.SendMessage(Handle, NativeMethods.WM_NCLBUTTONDOWN, new IntPtr(NativeMethods.HTBOTTOMRIGHT), IntPtr.Zero);
            SaveCurrentBounds();
            SaveConfig();
        }

        // ======================================================================
        // 托盘与窗口行为
        // ======================================================================

        private void SetupTray()
        {
            _trayMenu = new ContextMenuStrip();
            _trayShow = new ToolStripMenuItem("显示班级工具箱");
            _trayShow.Font = new Font(_trayShow.Font, FontStyle.Bold);
            _trayShow.Click += delegate { ShowFromTray(); };
            _trayDashboard = new ToolStripMenuItem("完整看板");
            _trayDashboard.Click += delegate { SwitchMode("dashboard", true); };
            _trayWidget = new ToolStripMenuItem("桌面挂件");
            _trayWidget.Click += delegate { SwitchMode("widget", true); };
            _trayBar = new ToolStripMenuItem("顶部课表");
            _trayBar.Click += delegate { SwitchMode("bar", true); };
            _trayTopMost = new ToolStripMenuItem("窗口置顶");
            _trayTopMost.Click += delegate { SetTopMost(!EffectiveTopMost); };
            _trayLocked = new ToolStripMenuItem("锁定位置与大小");
            _trayLocked.Click += delegate { SetLocked(!_locked); };
            _trayAutoStart = new ToolStripMenuItem("开机自动启动");
            _trayAutoStart.Click += delegate { SetAutoStart(!IsAutoStartEnabled()); };
            _trayExit = new ToolStripMenuItem("退出班级工具箱");
            _trayExit.Click += delegate { ExitApplication(); };

            _trayMenu.Items.Add(_trayShow);
            _trayMenu.Items.Add(new ToolStripSeparator());
            _trayMenu.Items.Add(_trayDashboard);
            _trayMenu.Items.Add(_trayWidget);
            _trayMenu.Items.Add(_trayBar);
            _trayMenu.Items.Add(new ToolStripSeparator());
            _trayMenu.Items.Add(_trayTopMost);
            _trayMenu.Items.Add(_trayLocked);
            _trayMenu.Items.Add(new ToolStripSeparator());
            _trayMenu.Items.Add(_trayAutoStart);
            _trayMenu.Items.Add(new ToolStripSeparator());
            _trayMenu.Items.Add(_trayExit);
            _trayMenu.Opening += delegate { UpdateTrayMenu(); };

            _trayIcon = new NotifyIcon();
            _trayIcon.Icon = _appIcon;
            _trayIcon.Text = "班级工具箱";
            _trayIcon.ContextMenuStrip = _trayMenu;
            _trayIcon.Visible = true;
            _trayIcon.DoubleClick += delegate { ShowFromTray(); };
            UpdateTrayMenu();
        }

        private void UpdateTrayMenu()
        {
            if (_trayMenu == null) return;
            _trayDashboard.Checked = _mode == "dashboard";
            _trayWidget.Checked = _mode == "widget";
            _trayBar.Checked = _mode == "bar";
            _trayTopMost.Checked = EffectiveTopMost;
            _trayLocked.Checked = _locked;
            _trayAutoStart.Checked = IsAutoStartEnabled();
        }

        private void ShowFromTray()
        {
            if (_exiting || IsDisposed) return;
            if (InvokeRequired)
            {
                try { BeginInvoke(new Action(ShowFromTray)); } catch { }
                return;
            }
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            ShowInTaskbar = true;
            if (!Visible) Show();
            TopMost = EffectiveTopMost;
            NativeMethods.ShowWindow(Handle, NativeMethods.SW_RESTORE);
            Activate();
            NativeMethods.SetForegroundWindow(Handle);
            BringToFront();
            SendHostState();
        }

        private void HideToTray()
        {
            SaveCurrentBounds();
            SaveConfig();
            Hide();
            ShowInTaskbar = false;
            if (!_trayHintShown && _trayIcon != null)
            {
                _trayHintShown = true;
                try
                {
                    _trayIcon.ShowBalloonTip(2800, "班级工具箱仍在运行", "双击托盘图标可以重新打开；课堂计时会继续。", ToolTipIcon.Info);
                }
                catch
                {
                    // 系统通知被关闭时忽略。
                }
            }
        }

        private void SetTopMost(bool value)
        {
            if (_mode == "bar") _barTopMost = value;
            else _topMost = value;
            TopMost = value;
            SaveConfig();
            UpdateTrayMenu();
            SendHostState();
        }

        private void SetLocked(bool value)
        {
            _locked = value;
            SaveConfig();
            UpdateTrayMenu();
            SendHostState();
        }

        private bool IsAutoStartEnabled()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunRegistryKey, false))
                {
                    if (key == null) return false;
                    object value = key.GetValue(RunValueName);
                    return value != null && !string.IsNullOrEmpty(Convert.ToString(value));
                }
            }
            catch
            {
                return false;
            }
        }

        private bool SetAutoStart(bool enabled)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunRegistryKey, true))
                {
                    if (key == null)
                    {
                        SendToast("无法打开开机启动项，设置没有保存。", "error");
                        return false;
                    }
                    if (enabled)
                    {
                        key.SetValue(RunValueName, "\"" + Application.ExecutablePath + "\"", RegistryValueKind.String);
                    }
                    else
                    {
                        key.DeleteValue(RunValueName, false);
                    }
                }
                UpdateTrayMenu();
                SendHostState();
                return true;
            }
            catch (Exception error)
            {
                LogError("SetAutoStart", error);
                SendToast("设置开机自启动失败：" + error.Message, "error");
                SendHostState();
                return false;
            }
        }

        private void ShowTrayBalloon(string title, string message, ToolTipIcon icon)
        {
            try
            {
                if (_trayIcon != null) _trayIcon.ShowBalloonTip(4200, title, message, icon);
            }
            catch
            {
                // 系统通知被关闭时忽略。
            }
        }

        // ======================================================================
        // 课堂计时（宿主侧兜底，保证隐藏到托盘后仍会到点提醒）
        // ======================================================================

        private void SetHostTimer(long endsAtMs)
        {
            if (endsAtMs <= 0)
            {
                ClearHostTimer();
                return;
            }
            _timerEndsAtMs = endsAtMs;
            _alarmTimer.Start();
        }

        private void ClearHostTimer()
        {
            _timerEndsAtMs = 0;
            if (_alarmTimer != null) _alarmTimer.Stop();
        }

        private void OnAlarmTimerTick(object sender, EventArgs e)
        {
            if (_timerEndsAtMs <= 0)
            {
                _alarmTimer.Stop();
                return;
            }
            if (DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() < _timerEndsAtMs) return;

            _timerEndsAtMs = 0;
            _alarmTimer.Stop();
            string message = _timerLabel + "已结束，休息一下吧。";
            ShowTrayBalloon("课堂计时结束", message, ToolTipIcon.Info);
            try { System.Media.SystemSounds.Exclamation.Play(); } catch { }
            LogMessage("HostTimer", "Timer ended; tray notification and sound dispatched.");
        }

        // ======================================================================
        // WebView2
        // ======================================================================

        protected override void OnLoad(EventArgs e)
        {
            base.OnLoad(e);
            TopMost = EffectiveTopMost;
            SaveCurrentBounds();
            SaveConfig();
            StartActivationListener();
        }

        protected override async void OnShown(EventArgs e)
        {
            base.OnShown(e);
            if (_webInitStarted) return;
            _webInitStarted = true;
            await InitializeWebViewAsync();
        }

        private async System.Threading.Tasks.Task InitializeWebViewAsync()
        {
            try
            {
                string arguments = "--disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --autoplay-policy=no-user-gesture-required";
                CoreWebView2EnvironmentOptions options = new CoreWebView2EnvironmentOptions(arguments);
                _environment = await CoreWebView2Environment.CreateAsync(null, _runtime.UserDataDir, options);
                await _webView.EnsureCoreWebView2Async(_environment);
                if (_exiting) return;
                _core = _webView.CoreWebView2;
                ConfigureWebView();
                _webView.Source = new Uri("https://" + VirtualHost + "/index.html");
            }
            catch (Exception error)
            {
                if (_exiting) return;
                LogError("InitializeWebView", error);
                HandleWebViewFailure(error);
            }
        }

        private void ConfigureWebView()
        {
            CoreWebView2Settings settings = _core.Settings;
            settings.AreDefaultContextMenusEnabled = false;
            settings.AreDevToolsEnabled = false;
            settings.IsStatusBarEnabled = false;
            settings.IsZoomControlEnabled = false;
            settings.IsBuiltInErrorPageEnabled = false;
            settings.IsWebMessageEnabled = true;

            _core.SetVirtualHostNameToFolderMapping(VirtualHost, _runtime.WebDir, CoreWebView2HostResourceAccessKind.Allow);
            _core.WebMessageReceived += OnWebMessageReceived;
            _core.PermissionRequested += OnPermissionRequested;
            _core.NewWindowRequested += OnNewWindowRequested;
            _core.NavigationStarting += delegate { _webReady = false; };
            _core.NavigationCompleted += OnNavigationCompleted;
        }

        private void OnNavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            if (!e.IsSuccess && !_exiting)
            {
                LogMessage("NavigationCompleted", "WebView2 navigation failed: " + e.WebErrorStatus);
                HandleWebViewFailure(new InvalidOperationException("页面加载失败：" + e.WebErrorStatus));
            }
        }

        private void OnNewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
        }

        private void OnPermissionRequested(object sender, CoreWebView2PermissionRequestedEventArgs e)
        {
            if (e.PermissionKind == CoreWebView2PermissionKind.Geolocation)
            {
                e.State = CoreWebView2PermissionState.Allow;
                e.Handled = true;
            }
        }

        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            string json;
            try
            {
                json = e.WebMessageAsJson;
            }
            catch
            {
                return;
            }
            if (InvokeRequired)
            {
                try { BeginInvoke(new Action(delegate { ProcessWebMessage(json); })); } catch { }
                return;
            }
            ProcessWebMessage(json);
        }

        private void ProcessWebMessage(string json)
        {
            Dictionary<string, object> message;
            try
            {
                message = _serializer.Deserialize<Dictionary<string, object>>(json);
            }
            catch (Exception error)
            {
                LogError("ProcessWebMessage:parse", error);
                return;
            }
            if (message == null) return;
            string type = GetString(message, "type");
            if (type == "ready")
            {
                _webReady = true;
                SendHostState();
            }
            else if (type == "setMode") SwitchMode(GetString(message, "mode"), false);
            else if (type == "setTopMost") SetTopMost(GetBool(message, "value"));
            else if (type == "setLocked") SetLocked(GetBool(message, "value"));
            else if (type == "setAutoStart") SetAutoStart(GetBool(message, "value"));
            else if (type == "hideToTray") HideToTray();
            else if (type == "beginDrag") BeginNativeDrag();
            else if (type == "beginResize") BeginNativeResize();
            else if (type == "timerSync") SetHostTimer(GetLong(message, "endsAt"));
            else if (type == "timerClear") ClearHostTimer();
            else if (type == "exportData") ExportData(GetString(message, "json"), GetString(message, "suggestedName"));
            else if (type == "quit") ExitApplication();
        }

        private static string GetString(Dictionary<string, object> message, string key)
        {
            object value;
            if (message.TryGetValue(key, out value) && value != null) return Convert.ToString(value);
            return string.Empty;
        }

        private static bool GetBool(Dictionary<string, object> message, string key)
        {
            object value;
            if (!message.TryGetValue(key, out value) || value == null) return false;
            try { return Convert.ToBoolean(value); } catch { return false; }
        }

        private static long GetLong(Dictionary<string, object> message, string key)
        {
            object value;
            if (!message.TryGetValue(key, out value) || value == null) return 0;
            try { return Convert.ToInt64(value); } catch { return 0; }
        }

        private void SendHostState()
        {
            if (_core == null || !_webReady) return;
            Dictionary<string, object> message = new Dictionary<string, object>();
            message["type"] = "hostState";
            message["mode"] = _mode;
            message["topmost"] = EffectiveTopMost;
            message["locked"] = _locked;
            message["autoStart"] = IsAutoStartEnabled();
            message["version"] = VersionString;
            PostMessage(message);
        }

        private void SendToast(string message, string tone)
        {
            if (_core == null || !_webReady) return;
            Dictionary<string, object> payload = new Dictionary<string, object>();
            payload["type"] = "toast";
            payload["message"] = message ?? string.Empty;
            payload["tone"] = tone ?? "info";
            PostMessage(payload);
        }

        private void PostMessage(Dictionary<string, object> message)
        {
            if (_core == null) return;
            try
            {
                _core.PostWebMessageAsJson(_serializer.Serialize(message));
            }
            catch
            {
                // 页面关闭或导航中时忽略。
            }
        }

        private void ExportData(string json, string suggestedName)
        {
            if (string.IsNullOrEmpty(json))
            {
                SendToast("没有可导出的内容。", "error");
                return;
            }
            string suggested = string.IsNullOrEmpty(suggestedName) ? "班级工具箱-备份.json" : Path.GetFileName(suggestedName);
            using (SaveFileDialog dialog = new SaveFileDialog())
            {
                dialog.Title = "导出班级工具箱配置";
                dialog.Filter = "JSON 文件 (*.json)|*.json|所有文件 (*.*)|*.*";
                dialog.FileName = suggested;
                dialog.DefaultExt = "json";
                dialog.AddExtension = true;
                dialog.OverwritePrompt = true;
                try { dialog.InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory); } catch { }
                if (dialog.ShowDialog(this) == DialogResult.OK)
                {
                    try
                    {
                        File.WriteAllText(dialog.FileName, json, new UTF8Encoding(false));
                        Dictionary<string, object> result = new Dictionary<string, object>();
                        result["type"] = "exported";
                        result["path"] = dialog.FileName;
                        PostMessage(result);
                    }
                    catch (Exception error)
                    {
                        LogError("ExportData", error);
                        SendToast("保存备份失败：" + error.Message, "error");
                    }
                }
                else
                {
                    Dictionary<string, object> cancelled = new Dictionary<string, object>();
                    cancelled["type"] = "exportCancelled";
                    PostMessage(cancelled);
                }
            }
        }

        private void HandleWebViewFailure(Exception error)
        {
            if (_fallbackStarted || _exiting) return;
            _fallbackStarted = true;
            string detail = error == null ? "未知错误" : error.Message;
            try
            {
                MessageBox.Show(
                    this,
                    "没有成功启动桌面看板。\n\n" + detail + "\n\n请确认已安装 Microsoft Edge WebView2 Runtime（Windows 10/11 通常自带）。\n\n点击“确定”后将尝试用 Microsoft Edge 打开网页版，网页版仅提供完整看板。",
                    "班级工具箱",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
            }
            catch
            {
                // 忽略消息框异常。
            }

            try
            {
                string webIndex = Path.Combine(_runtime.WebDir, "index.html");
                string edge = FindEdgeExecutable();
                string uri = new Uri(webIndex).AbsoluteUri;
                if (!string.IsNullOrEmpty(edge) && File.Exists(webIndex))
                {
                    ProcessStartInfo info = new ProcessStartInfo();
                    info.FileName = edge;
                    info.Arguments = "--app=\"" + uri + "\" --window-size=1280,820";
                    info.UseShellExecute = false;
                    Process.Start(info);
                }
                else if (File.Exists(webIndex))
                {
                    Process.Start(new ProcessStartInfo { FileName = webIndex, UseShellExecute = true });
                }
            }
            catch (Exception launchError)
            {
                LogError("FallbackLaunch", launchError);
                try
                {
                    MessageBox.Show(this, "网页版也未能自动打开。\n\n请手动打开：\n" + Path.Combine(_runtime.WebDir, "index.html"), "班级工具箱", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                catch { }
            }
            _exiting = true;
            try { if (_trayIcon != null) _trayIcon.Visible = false; } catch { }
            Close();
        }

        private static string FindEdgeExecutable()
        {
            List<string> candidates = new List<string>();
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (!string.IsNullOrEmpty(pf86)) candidates.Add(Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"));
            if (!string.IsNullOrEmpty(pf)) candidates.Add(Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe"));
            if (!string.IsNullOrEmpty(local)) candidates.Add(Path.Combine(local, @"Microsoft\Edge\Application\msedge.exe"));
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe", false))
                {
                    if (key != null)
                    {
                        string path = Convert.ToString(key.GetValue(string.Empty));
                        if (!string.IsNullOrEmpty(path)) candidates.Add(path.Trim('"'));
                    }
                }
            }
            catch { }
            foreach (string candidate in candidates)
            {
                if (!string.IsNullOrEmpty(candidate) && File.Exists(candidate)) return candidate;
            }
            return null;
        }

        private void StartActivationListener()
        {
            if (_activationThread != null) return;
            _activationThread = new Thread(delegate()
            {
                while (!_exiting)
                {
                    try
                    {
                        if (!_activation.WaitOne(350)) continue;
                        if (_exiting || IsDisposed) return;
                        try { BeginInvoke(new Action(ShowFromTray)); }
                        catch (ObjectDisposedException) { return; }
                        catch (InvalidOperationException) { return; }
                    }
                    catch (ObjectDisposedException) { return; }
                    catch (AbandonedMutexException) { }
                    catch (ThreadAbortException) { return; }
                }
            });
            _activationThread.IsBackground = true;
            _activationThread.Name = "ClassToolbox.Activation";
            _activationThread.Start();
        }

        private void ExitApplication()
        {
            _exiting = true;
            ClearHostTimer();
            SaveCurrentBounds();
            SaveConfig();
            try { if (_trayIcon != null) _trayIcon.Visible = false; } catch { }
            Close();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!_exiting && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                HideToTray();
                return;
            }
            ClearHostTimer();
            SaveCurrentBounds();
            SaveConfig();
            base.OnFormClosing(e);
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            _exiting = true;
            ClearHostTimer();
            try { if (_trayIcon != null) { _trayIcon.Visible = false; _trayIcon.Dispose(); } } catch { }
            try { if (_trayMenu != null) _trayMenu.Dispose(); } catch { }
            try { if (_webView != null) _webView.Dispose(); } catch { }
            try { if (_appIcon != null) _appIcon.Dispose(); } catch { }
            base.OnFormClosed(e);
        }

        private static void LogError(string context, Exception error)
        {
            LogMessage(context, error == null ? "unknown error" : error.ToString());
        }

        private static void LogMessage(string context, string message)
        {
            try
            {
                string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ClassToolbox");
                Directory.CreateDirectory(root);
                File.AppendAllText(Path.Combine(root, "host-errors.log"), DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " [" + context + "] " + message + Environment.NewLine, new UTF8Encoding(false));
            }
            catch
            {
                // 日志失败不影响功能。
            }
        }
    }
}
