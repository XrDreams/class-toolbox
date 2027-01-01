using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace ClassToolbox
{
    internal sealed class RuntimeStore
    {
        public string RootDir { get; private set; }
        public string RuntimeDir { get; private set; }
        public string WebDir { get; private set; }
        public string UserDataDir { get; private set; }
        public string LoaderPath { get; private set; }
        public string ConfigPath { get; private set; }

        private RuntimeStore(string rootDir, string runtimeDir, string webDir, string userDataDir, string loaderPath, string configPath)
        {
            RootDir = rootDir;
            RuntimeDir = runtimeDir;
            WebDir = webDir;
            UserDataDir = userDataDir;
            LoaderPath = loaderPath;
            ConfigPath = configPath;
        }

        public static RuntimeStore Prepare()
        {
            string localRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ClassToolbox");
            string runtimeDir = Path.Combine(localRoot, "runtime", "1.2.0");
            string webDir = Path.Combine(runtimeDir, "web");
            string userDataDir = Path.Combine(localRoot, "WebView2");
            string loaderPath = Path.Combine(runtimeDir, "WebView2Loader.dll");
            string corePath = Path.Combine(runtimeDir, "Microsoft.Web.WebView2.Core.dll");
            string winFormsPath = Path.Combine(runtimeDir, "Microsoft.Web.WebView2.WinForms.dll");
            string markerPath = Path.Combine(runtimeDir, "runtime.version");
            string configPath = Path.Combine(localRoot, "host.json");

            string[] resources = new string[]
            {
                "ClassToolbox.Resources.WebView2.Core.dll",
                "ClassToolbox.Resources.WebView2.WinForms.dll",
                "ClassToolbox.Resources.WebView2Loader.dll",
                "ClassToolbox.Resources.Web.zip"
            };

            Assembly assembly = Assembly.GetExecutingAssembly();
            string exePath = assembly.Location;
            FileInfo exeInfo = new FileInfo(exePath);
            StringBuilder marker = new StringBuilder();
            marker.Append("1.2.0|").Append(exeInfo.Length).Append('|');
            try
            {
                marker.Append(exeInfo.LastWriteTimeUtc.Ticks);
            }
            catch
            {
                marker.Append("0");
            }
            foreach (string resource in resources)
            {
                using (Stream stream = assembly.GetManifestResourceStream(resource))
                {
                    if (stream == null) throw new InvalidOperationException("缺少内嵌资源：" + resource);
                    marker.Append('|').Append(resource).Append(':').Append(stream.Length);
                }
            }
            string expectedMarker = marker.ToString();

            bool ready = File.Exists(markerPath) && File.Exists(loaderPath) && File.Exists(corePath) && File.Exists(winFormsPath) && Directory.Exists(webDir) && File.Exists(Path.Combine(webDir, "index.html"));
            if (ready)
            {
                try
                {
                    ready = string.Equals(File.ReadAllText(markerPath, Encoding.UTF8), expectedMarker, StringComparison.Ordinal);
                }
                catch
                {
                    ready = false;
                }
            }

            if (!ready)
            {
                Directory.CreateDirectory(runtimeDir);
                CopyResource(assembly, "ClassToolbox.Resources.WebView2.Core.dll", corePath);
                CopyResource(assembly, "ClassToolbox.Resources.WebView2.WinForms.dll", winFormsPath);
                CopyResource(assembly, "ClassToolbox.Resources.WebView2Loader.dll", loaderPath);
                ExtractWeb(assembly, "ClassToolbox.Resources.Web.zip", webDir);
                File.WriteAllText(markerPath, expectedMarker, new UTF8Encoding(false));
            }

            Directory.CreateDirectory(localRoot);
            return new RuntimeStore(localRoot, runtimeDir, webDir, userDataDir, loaderPath, configPath);
        }

        private static void CopyResource(Assembly assembly, string resource, string destination)
        {
            using (Stream input = assembly.GetManifestResourceStream(resource))
            {
                if (input == null) throw new InvalidOperationException("缺少内嵌资源：" + resource);
                using (FileStream output = new FileStream(destination, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    input.CopyTo(output);
                }
            }
        }

        private static void ExtractWeb(Assembly assembly, string resource, string webDir)
        {
            if (Directory.Exists(webDir)) Directory.Delete(webDir, true);
            Directory.CreateDirectory(webDir);
            string fullRoot = Path.GetFullPath(webDir) + Path.DirectorySeparatorChar;

            using (Stream stream = assembly.GetManifestResourceStream(resource))
            {
                if (stream == null) throw new InvalidOperationException("缺少内嵌资源：" + resource);
                using (ZipArchive archive = new ZipArchive(stream, ZipArchiveMode.Read))
                {
                    foreach (ZipArchiveEntry entry in archive.Entries)
                    {
                        string relative = entry.FullName.Replace('\\', '/').Replace('/', Path.DirectorySeparatorChar);
                        string destination = Path.GetFullPath(Path.Combine(webDir, relative));
                        if (!destination.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase) && !string.Equals(destination, Path.GetFullPath(webDir), StringComparison.OrdinalIgnoreCase))
                        {
                            throw new InvalidDataException("网页资源压缩包包含非法路径：" + entry.FullName);
                        }
                        if (entry.FullName.EndsWith("/", StringComparison.Ordinal) || entry.FullName.EndsWith("\\", StringComparison.Ordinal))
                        {
                            Directory.CreateDirectory(destination);
                            continue;
                        }
                        string parent = Path.GetDirectoryName(destination);
                        if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);
                        using (Stream entryStream = entry.Open())
                        using (FileStream output = new FileStream(destination, FileMode.Create, FileAccess.Write, FileShare.None))
                        {
                            entryStream.CopyTo(output);
                        }
                    }
                }
            }
        }
    }

    internal static class Program
    {
        private static Mutex _instanceMutex;
        private static EventWaitHandle _activationEvent;
        private const string InstanceMutexName = @"Local\ClassToolbox.SingleInstance.v1";
        private const string ActivationEventName = @"Local\ClassToolbox.Activate.v1";

        [STAThread]
        private static void Main(string[] args)
        {
            bool createdNew;
            _instanceMutex = new Mutex(true, InstanceMutexName, out createdNew);
            if (!createdNew)
            {
                SignalExistingInstance();
                return;
            }

            try
            {
                _activationEvent = new EventWaitHandle(false, EventResetMode.AutoReset, ActivationEventName);
                RuntimeStore runtime = RuntimeStore.Prepare();
                AppDomain.CurrentDomain.AssemblyResolve += delegate(object sender, ResolveEventArgs eventArgs)
                {
                    return ResolveManagedAssembly(eventArgs, runtime.RuntimeDir);
                };
                NativeMethods.SetDllDirectory(runtime.RuntimeDir);
                IntPtr loader = NativeMethods.LoadLibrary(runtime.LoaderPath);
                if (loader == IntPtr.Zero)
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "无法加载 WebView2Loader.dll");
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                RunApplication(runtime, args);
            }
            catch (Exception error)
            {
                try
                {
                    MessageBox.Show(
                        "班级工具箱启动失败。\n\n" + error.Message + "\n\n可以尝试重新复制 exe 后再打开，或使用压缩包里的网页版。",
                        "班级工具箱",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                }
                catch
                {
                    // 启动阶段的最后保护。
                }
            }
            finally
            {
                if (_activationEvent != null)
                {
                    try { _activationEvent.Dispose(); } catch { }
                }
                if (_instanceMutex != null)
                {
                    try { _instanceMutex.ReleaseMutex(); } catch { }
                    try { _instanceMutex.Dispose(); } catch { }
                }
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static void RunApplication(RuntimeStore runtime, string[] args)
        {
            Application.Run(new MainForm(runtime, _activationEvent, args));
        }

        private static Assembly ResolveManagedAssembly(ResolveEventArgs eventArgs, string runtimeDir)
        {
            try
            {
                AssemblyName name = new AssemblyName(eventArgs.Name);
                string path = Path.Combine(runtimeDir, name.Name + ".dll");
                if (File.Exists(path)) return Assembly.LoadFrom(path);
            }
            catch
            {
                // 无法解析时返回 null，让运行时继续走默认查找。
            }
            return null;
        }

        private static void SignalExistingInstance()
        {
            for (int attempt = 0; attempt < 30; attempt++)
            {
                try
                {
                    using (EventWaitHandle handle = EventWaitHandle.OpenExisting(ActivationEventName))
                    {
                        handle.Set();
                        return;
                    }
                }
                catch (WaitHandleCannotBeOpenedException)
                {
                    Thread.Sleep(100);
                }
                catch (UnauthorizedAccessException)
                {
                    Thread.Sleep(100);
                }
            }
        }
    }
}
