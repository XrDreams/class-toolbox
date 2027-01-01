using System;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

namespace ClassToolbox
{
    public sealed class RectConfig
    {
        public int X { get; set; }
        public int Y { get; set; }
        public int Width { get; set; }
        public int Height { get; set; }
        public bool Valid { get; set; }
    }

    public sealed class HostConfig
    {
        public string Mode { get; set; }
        public bool TopMost { get; set; }
        public bool? BarTopMost { get; set; }
        public bool Locked { get; set; }
        public RectConfig Dashboard { get; set; }
        public RectConfig Widget { get; set; }
        public RectConfig Bar { get; set; }

        public HostConfig()
        {
            Mode = "dashboard";
            BarTopMost = true;
            Dashboard = new RectConfig();
            Widget = new RectConfig();
            Bar = new RectConfig();
        }

        public static HostConfig Load(string path)
        {
            try
            {
                if (File.Exists(path))
                {
                    JavaScriptSerializer serializer = new JavaScriptSerializer();
                    HostConfig config = serializer.Deserialize<HostConfig>(File.ReadAllText(path, Encoding.UTF8));
                    if (config != null)
                    {
                        if (config.Mode != "widget" && config.Mode != "dashboard" && config.Mode != "bar") config.Mode = "dashboard";
                        if (config.Dashboard == null) config.Dashboard = new RectConfig();
                        if (config.Widget == null) config.Widget = new RectConfig();
                        if (config.Bar == null) config.Bar = new RectConfig();
                        return config;
                    }
                }
            }
            catch
            {
                // 损坏的窗口配置回退到默认值，不影响应用启动。
            }
            return new HostConfig();
        }

        public void Save(string path)
        {
            string directory = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
            string temp = path + ".tmp";
            JavaScriptSerializer serializer = new JavaScriptSerializer();
            File.WriteAllText(temp, serializer.Serialize(this), new UTF8Encoding(false));
            if (File.Exists(path))
            {
                File.Copy(temp, path, true);
                File.Delete(temp);
            }
            else
            {
                File.Move(temp, path);
            }
        }
    }
}
