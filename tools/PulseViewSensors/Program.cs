using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Microsoft.Win32;
using LibreHardwareMonitor.Hardware;

namespace PulseViewSensors
{
    internal sealed class UpdateVisitor : IVisitor
    {
        public void VisitComputer(IComputer computer) => computer.Traverse(this);

        public void VisitHardware(IHardware hardware)
        {
            hardware.Update();
            foreach (var sub in hardware.SubHardware)
            {
                sub.Accept(this);
            }
        }

        public void VisitSensor(ISensor sensor) { }
        public void VisitParameter(IParameter parameter) { }
    }

    internal static class FpsMonitor
    {
        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

        private static readonly object LockObj = new object();
        private static Process _pmProc;
        private static bool _started;
        private static DateTime _lastNeededUtc = DateTime.MinValue;
        private static readonly Dictionary<int, Queue<long>> FrameTimestampsByPid = new Dictionary<int, Queue<long>>();
        private static int _lastActivePid;
        private static double _lastFps;

        public static void Touch()
        {
            lock (LockObj)
            {
                _lastNeededUtc = DateTime.UtcNow;
                if (!_started)
                {
                    StartInternal();
                }
            }
        }

        public static void StopIfIdle()
        {
            lock (LockObj)
            {
                if (_started && (DateTime.UtcNow - _lastNeededUtc).TotalSeconds > 12)
                {
                    StopInternal();
                }
            }
        }

        public static void Stop()
        {
            lock (LockObj)
            {
                StopInternal();
            }
        }

        public static double GetCurrentFps()
        {
            lock (LockObj)
            {
                if (!_started) return 0;

                int fgPid = 0;
                try
                {
                    IntPtr hwnd = GetForegroundWindow();
                    if (hwnd != IntPtr.Zero)
                    {
                        GetWindowThreadProcessId(hwnd, out uint pid);
                        fgPid = (int)pid;
                    }
                }
                catch { }

                long nowTicks = Stopwatch.GetTimestamp();
                long windowTicks = Stopwatch.Frequency; // 1 секунда

                int targetPid = fgPid;
                if (targetPid == 0 || !FrameTimestampsByPid.ContainsKey(targetPid))
                {
                    targetPid = _lastActivePid;
                }

                if (targetPid != 0 && FrameTimestampsByPid.TryGetValue(targetPid, out var q))
                {
                    while (q.Count > 0 && nowTicks - q.Peek() > windowTicks)
                    {
                        q.Dequeue();
                    }
                    if (q.Count > 0)
                    {
                        _lastFps = q.Count;
                        return _lastFps;
                    }
                }

                // Выбираем любой активный процесс с наибольшим числом кадров за последнюю секунду
                int bestPid = 0;
                int bestCount = 0;
                foreach (var kv in FrameTimestampsByPid)
                {
                    while (kv.Value.Count > 0 && nowTicks - kv.Value.Peek() > windowTicks)
                    {
                        kv.Value.Dequeue();
                    }
                    if (kv.Value.Count > bestCount)
                    {
                        bestCount = kv.Value.Count;
                        bestPid = kv.Key;
                    }
                }

                if (bestPid != 0 && bestCount > 1)
                {
                    _lastActivePid = bestPid;
                    _lastFps = bestCount;
                    return _lastFps;
                }

                return 0;
            }
        }

        private static void StartInternal()
        {
            try
            {
                string baseDir = AppDomain.CurrentDomain.BaseDirectory;
                string pmExe = Path.Combine(baseDir, "PresentMon.exe");
                if (!File.Exists(pmExe)) return;

                var psi = new ProcessStartInfo
                {
                    FileName = pmExe,
                    Arguments = "--stop_existing_session --no_console_stats --output_stdout --v2_metrics --exclude dwm.exe --exclude PulseView.exe --exclude explorer.exe",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };

                _pmProc = Process.Start(psi);
                if (_pmProc == null) return;
                _started = true;

                var readerThread = new Thread(() =>
                {
                    int pidCol = -1;
                    try
                    {
                        while (_started && _pmProc != null && !_pmProc.HasExited)
                        {
                            string line = _pmProc.StandardOutput.ReadLine();
                            if (line == null) break;
                            if (string.IsNullOrWhiteSpace(line)) continue;

                            string[] cols = line.Split(',');
                            if (pidCol == -1)
                            {
                                for (int i = 0; i < cols.Length; i++)
                                {
                                    if (cols[i].Trim().Equals("ProcessID", StringComparison.OrdinalIgnoreCase))
                                    {
                                        pidCol = i;
                                        break;
                                    }
                                }
                                continue;
                            }

                            if (pidCol >= 0 && cols.Length > pidCol && int.TryParse(cols[pidCol].Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out int pid))
                            {
                                long ts = Stopwatch.GetTimestamp();
                                lock (LockObj)
                                {
                                    if (!FrameTimestampsByPid.TryGetValue(pid, out var q))
                                    {
                                        q = new Queue<long>(256);
                                        FrameTimestampsByPid[pid] = q;
                                    }
                                    q.Enqueue(ts);
                                    if (q.Count > 1000) q.Dequeue();
                                    _lastActivePid = pid;
                                }
                            }
                        }
                    }
                    catch { }
                })
                { IsBackground = true };
                readerThread.Start();
            }
            catch
            {
                _started = false;
            }
        }

        private static void StopInternal()
        {
            _started = false;
            try
            {
                if (_pmProc != null && !_pmProc.HasExited)
                {
                    _pmProc.Kill();
                }
            }
            catch { }
            _pmProc = null;
            FrameTimestampsByPid.Clear();
        }
    }

    internal static class Program
    {
        private static readonly object Sync = new object();
        private static string _cachedJson = "{}";
        private static DateTime _lastSampleUtc = DateTime.MinValue;

        [STAThread]
        private static void Main(string[] args)
        {
            int port = 47891;
            int parentPid = 0;
            bool serviceMode = false;

            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--port" && i + 1 < args.Length && int.TryParse(args[i + 1], out int p))
                    port = p;
                else if (args[i] == "--parent-pid" && i + 1 < args.Length && int.TryParse(args[i + 1], out int pid))
                    parentPid = pid;
                else if (args[i] == "--service")
                    serviceMode = true;
            }

            bool createdNew;
            using (var mutex = new Mutex(true, @"Global\PulseViewSensorsBridgeMutex", out createdNew))
            {
                if (!createdNew)
                    return;

                var computer = new Computer
                {
                    IsCpuEnabled = true,
                    IsGpuEnabled = true,
                    IsMotherboardEnabled = true,
                    IsControllerEnabled = true,
                    IsStorageEnabled = true,
                    IsMemoryEnabled = false,
                    IsNetworkEnabled = false
                };

                try
                {
                    computer.Open();
                }
                catch
                {
                    return;
                }

                var visitor = new UpdateVisitor();
                var serializer = new JavaScriptSerializer();
                var stopEvent = new ManualResetEventSlim(false);

                var watchdogThread = new Thread(() =>
                {
                    while (!stopEvent.IsSet)
                    {
                        FpsMonitor.StopIfIdle();
                        if (parentPid > 0 && !serviceMode)
                        {
                            try
                            {
                                var proc = Process.GetProcessById(parentPid);
                                if (proc.HasExited) break;
                            }
                            catch
                            {
                                break;
                            }
                        }
                        Thread.Sleep(2000);
                    }
                    stopEvent.Set();
                })
                { IsBackground = true };
                watchdogThread.Start();

                var listener = new HttpListener();
                listener.Prefixes.Add($"http://127.0.0.1:{port}/");

                try
                {
                    listener.Start();
                }
                catch
                {
                    computer.Close();
                    return;
                }

                var httpThread = new Thread(() =>
                {
                    while (!stopEvent.IsSet && listener.IsListening)
                    {
                        try
                        {
                            var ctx = listener.GetContext();
                            string path = ctx.Request.Url?.AbsolutePath?.ToLowerInvariant() ?? "/";
                            string query = ctx.Request.Url?.Query?.ToLowerInvariant() ?? "";
                            string body;

                            if (path == "/health")
                            {
                                body = serializer.Serialize(new Dictionary<string, object>
                                {
                                    ["ok"] = true,
                                    ["pawnIoInstalled"] = IsPawnIoInstalled()
                                });
                            }
                            else if (path == "/shutdown")
                            {
                                body = "{\"ok\":true}";
                                WriteResponse(ctx.Response, body);
                                stopEvent.Set();
                                break;
                            }
                            else
                            {
                                bool wantFps = query.Contains("fps=1");
                                if (wantFps) FpsMonitor.Touch();
                                body = ReadSensorsJson(computer, visitor, serializer, wantFps);
                            }

                            WriteResponse(ctx.Response, body);
                        }
                        catch
                        {
                            if (stopEvent.IsSet) break;
                        }
                    }
                })
                { IsBackground = true };
                httpThread.Start();

                ReadSensorsJson(computer, visitor, serializer, false);

                stopEvent.Wait();
                FpsMonitor.Stop();
                try { listener.Stop(); } catch { }
                try { computer.Close(); } catch { }
            }
        }

        private static bool IsPawnIoInstalled()
        {
            try
            {
                using (var key = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\PawnIO"))
                {
                    if (key != null) return true;
                }
                string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
                return File.Exists(Path.Combine(pf, "PawnIO", "PawnIO.sys"));
            }
            catch
            {
                return false;
            }
        }

        private static void WriteResponse(HttpListenerResponse response, string json)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(json);
            response.ContentType = "application/json; charset=utf-8";
            response.ContentLength64 = bytes.Length;
            response.OutputStream.Write(bytes, 0, bytes.Length);
            response.OutputStream.Close();
        }

        private static string ReadSensorsJson(Computer computer, UpdateVisitor visitor, JavaScriptSerializer serializer, bool includeFps)
        {
            lock (Sync)
            {
                if ((DateTime.UtcNow - _lastSampleUtc).TotalMilliseconds < 600 && _cachedJson.Length > 2 && !includeFps)
                {
                    return _cachedJson;
                }

                computer.Accept(visitor);

                double cpuTemp = 0;
                double cpuPower = 0;
                double cpuVoltage = 0;
                var cpuCores = new List<double>();
                var cpuCoreClocks = new List<double>();
                var throttling = new HashSet<string>();

                double gpuTemp = 0;
                double gpuLoad = 0;
                double gpuMemUsed = 0;
                double gpuMemTotal = 0;
                double gpuCoreClock = 0;
                double gpuMemClock = 0;
                double gpuPower = 0;
                double gpuFanPercent = 0;

                double chipsetTemp = 0;
                var disks = new List<Dictionary<string, object>>();
                var fans = new List<Dictionary<string, object>>();
                var voltages = new List<Dictionary<string, object>>();

                foreach (var hw in computer.Hardware)
                {
                    CollectHardware(
                        hw,
                        ref cpuTemp,
                        ref cpuPower,
                        ref cpuVoltage,
                        cpuCores,
                        cpuCoreClocks,
                        throttling,
                        ref gpuTemp,
                        ref gpuLoad,
                        ref gpuMemUsed,
                        ref gpuMemTotal,
                        ref gpuCoreClock,
                        ref gpuMemClock,
                        ref gpuPower,
                        ref gpuFanPercent,
                        ref chipsetTemp,
                        disks,
                        fans,
                        voltages
                    );
                }

                double fps = includeFps ? Math.Round(FpsMonitor.GetCurrentFps(), 0) : 0;

                var payload = new Dictionary<string, object>
                {
                    ["pawnIoInstalled"] = IsPawnIoInstalled(),
                    ["fps"] = fps,
                    ["cpu"] = new Dictionary<string, object>
                    {
                        ["current"] = Math.Round(cpuTemp, 1),
                        ["cores"] = cpuCores,
                        ["coreClocks"] = cpuCoreClocks,
                        ["powerWatts"] = Math.Round(cpuPower, 1),
                        ["voltage"] = Math.Round(cpuVoltage, 3)
                    },
                    ["gpu"] = new Dictionary<string, object>
                    {
                        ["current"] = Math.Round(gpuTemp, 1),
                        ["load"] = Math.Round(gpuLoad, 1),
                        ["memoryUsed"] = Math.Round(gpuMemUsed, 0),
                        ["memoryTotal"] = Math.Round(gpuMemTotal, 0),
                        ["coreClock"] = Math.Round(gpuCoreClock, 0),
                        ["memoryClock"] = Math.Round(gpuMemClock, 0),
                        ["powerWatts"] = Math.Round(gpuPower, 1),
                        ["fanPercent"] = Math.Round(gpuFanPercent, 0)
                    },
                    ["chipset"] = new Dictionary<string, object>
                    {
                        ["current"] = Math.Round(chipsetTemp, 1)
                    },
                    ["disks"] = disks,
                    ["fans"] = fans,
                    ["voltages"] = voltages,
                    ["throttling"] = throttling.ToArray()
                };

                _cachedJson = serializer.Serialize(payload);
                _lastSampleUtc = DateTime.UtcNow;
                return _cachedJson;
            }
        }

        private static void CollectHardware(
            IHardware hw,
            ref double cpuTemp,
            ref double cpuPower,
            ref double cpuVoltage,
            List<double> cpuCores,
            List<double> cpuCoreClocks,
            HashSet<string> throttling,
            ref double gpuTemp,
            ref double gpuLoad,
            ref double gpuMemUsed,
            ref double gpuMemTotal,
            ref double gpuCoreClock,
            ref double gpuMemClock,
            ref double gpuPower,
            ref double gpuFanPercent,
            ref double chipsetTemp,
            List<Dictionary<string, object>> disks,
            List<Dictionary<string, object>> fans,
            List<Dictionary<string, object>> voltages)
        {
            if (hw.HardwareType == HardwareType.Storage)
            {
                double dTemp = 0;
                double dLife = -1;
                double dWrittenGb = -1;

                foreach (var s in hw.Sensors)
                {
                    if (!s.Value.HasValue) continue;
                    double val = s.Value.Value;
                    string lower = (s.Name ?? "").ToLowerInvariant();
                    if (s.SensorType == SensorType.Temperature && val > 0 && val < 120 && dTemp == 0)
                        dTemp = Math.Round(val, 1);
                    else if (s.SensorType == SensorType.Level && (lower.Contains("life") || lower.Contains("wear") || lower.Contains("health")))
                        dLife = Math.Round(val, 0);
                    else if (s.SensorType == SensorType.Data && lower.Contains("written"))
                        dWrittenGb = Math.Round(val, 1);
                }

                if (dTemp > 0 || dLife >= 0 || dWrittenGb >= 0)
                {
                    var diskEntry = new Dictionary<string, object>
                    {
                        ["name"] = hw.Name,
                        ["temp"] = dTemp
                    };
                    if (dLife >= 0) diskEntry["remainingLife"] = dLife;
                    if (dWrittenGb >= 0) diskEntry["totalWrittenGb"] = dWrittenGb;
                    disks.Add(diskEntry);
                }
            }

            foreach (var s in hw.Sensors)
            {
                if (!s.Value.HasValue) continue;
                double val = s.Value.Value;
                string name = s.Name ?? "";
                string lower = name.ToLowerInvariant();

                if (hw.HardwareType == HardwareType.Cpu)
                {
                    if (s.SensorType == SensorType.Temperature && val > 0 && val < 140)
                    {
                        if (lower.Contains("pch") || lower.Contains("chipset"))
                            chipsetTemp = val;
                        else if (lower.Contains("package") || lower.Contains("tctl") || lower.Contains("tdie"))
                            cpuTemp = val;
                        else if (lower.Contains("core") && !lower.Contains("distance") && !lower.Contains("max") && !lower.Contains("average"))
                            cpuCores.Add(Math.Round(val, 1));
                        else if (cpuTemp == 0)
                            cpuTemp = val;
                    }
                    else if (s.SensorType == SensorType.Clock && lower.Contains("core"))
                    {
                        cpuCoreClocks.Add(Math.Round(val, 0));
                    }
                    else if (s.SensorType == SensorType.Power && lower.Contains("package"))
                    {
                        cpuPower = val;
                    }
                    else if (s.SensorType == SensorType.Voltage && (lower.Contains("core") || cpuVoltage == 0))
                    {
                        cpuVoltage = val;
                        voltages.Add(new Dictionary<string, object> { ["name"] = $"CPU · {name}", ["value"] = Math.Round(val, 3) });
                    }
                    else if (s.SensorType == SensorType.Factor && val > 0.5 && (lower.Contains("throttl") || lower.Contains("limit")))
                    {
                        throttling.Add(name);
                    }
                }
                else if (hw.HardwareType == HardwareType.GpuNvidia ||
                         hw.HardwareType == HardwareType.GpuAmd ||
                         hw.HardwareType == HardwareType.GpuIntel)
                {
                    if (s.SensorType == SensorType.Temperature && val > 0 && val < 140)
                    {
                        if (lower.Contains("core") || gpuTemp == 0) gpuTemp = val;
                    }
                    else if (s.SensorType == SensorType.Load && lower.Contains("core"))
                    {
                        gpuLoad = Math.Max(gpuLoad, val);
                    }
                    else if (s.SensorType == SensorType.SmallData && !lower.Contains("shared") && !lower.Contains("d3d"))
                    {
                        if (lower.Contains("memory used")) gpuMemUsed = Math.Max(gpuMemUsed, val);
                        else if (lower.Contains("memory total")) gpuMemTotal = Math.Max(gpuMemTotal, val);
                    }
                    else if (s.SensorType == SensorType.Clock)
                    {
                        if (lower.Contains("core")) gpuCoreClock = Math.Max(gpuCoreClock, val);
                        else if (lower.Contains("memory")) gpuMemClock = Math.Max(gpuMemClock, val);
                    }
                    else if (s.SensorType == SensorType.Power && lower.Contains("package"))
                    {
                        gpuPower = Math.Max(gpuPower, val);
                    }
                    else if (s.SensorType == SensorType.Control && lower.Contains("fan"))
                    {
                        gpuFanPercent = Math.Max(gpuFanPercent, val);
                    }
                }
                else if (hw.HardwareType == HardwareType.Motherboard ||
                         hw.HardwareType == HardwareType.SuperIO ||
                         hw.HardwareType == HardwareType.EmbeddedController)
                {
                    if (s.SensorType == SensorType.Temperature && val > 0 && val < 130)
                    {
                        if (lower.Contains("chipset") || lower.Contains("pch") || lower.Contains("system") || lower.Contains("tz") || chipsetTemp == 0)
                            chipsetTemp = val;
                    }
                    else if (s.SensorType == SensorType.Voltage && val > 0 && voltages.Count < 12)
                    {
                        voltages.Add(new Dictionary<string, object> { ["name"] = name, ["value"] = Math.Round(val, 3) });
                    }
                }

                if (s.SensorType == SensorType.Fan && val >= 0)
                {
                    fans.Add(new Dictionary<string, object>
                    {
                        ["name"] = string.IsNullOrWhiteSpace(hw.Name) ? name : $"{hw.Name} · {name}",
                        ["rpm"] = (int)Math.Round(val)
                    });
                }
            }

            if (cpuTemp == 0 && cpuCores.Count > 0)
            {
                cpuTemp = cpuCores.Average();
            }

            foreach (var sub in hw.SubHardware)
            {
                CollectHardware(
                    sub,
                    ref cpuTemp,
                    ref cpuPower,
                    ref cpuVoltage,
                    cpuCores,
                    cpuCoreClocks,
                    throttling,
                    ref gpuTemp,
                    ref gpuLoad,
                    ref gpuMemUsed,
                    ref gpuMemTotal,
                    ref gpuCoreClock,
                    ref gpuMemClock,
                    ref gpuPower,
                    ref gpuFanPercent,
                    ref chipsetTemp,
                    disks,
                    fans,
                    voltages
                );
            }
        }
    }
}
