// Verse Deck Link - companion for the Verse Deck iCUE widget.
//
// What it does, and nothing more:
//   * listens on localhost for the widget (WebSocket),
//   * presses the keys the widget asks for, as ordinary keyboard/mouse input (or a vJoy button for the
//     few actions the game won't let you bind to a key),
//   * forwards the interesting lines of Star Citizen's Game.log to the widget,
//   * runs hotkeys and stick helpers such as auto afterburner (Controls.cs), reading the sticks next to the game.
// It never reads or writes game memory. The only game files it touches are Game.log and
// actionmaps.xml, which it reads. It writes actionmaps.xml in one case only: when you choose
// "Set up missing keys" it adds key binds for deck keys the game ships without one, and the stick guard
// (Sticks.cs) puts joystick binds back on the right device. Both save a backup first.
//
// Builds with the C# compiler that ships with Windows (.NET Framework 4.x), see build.ps1.

using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Net.WebSockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Xml;
using Microsoft.Win32;

[assembly: AssemblyTitle("Verse Deck Link")]
[assembly: AssemblyProduct("Verse Deck Link")]
[assembly: AssemblyVersion("2.2.0.0")]

namespace VerseDeckLink
{
    static class App
    {
        public const string Version = "2.11.0";
        public const string Name = "Verse Deck Link";
        public static string DataDir;
        public static bool DryRun;
        public static Config Config;
        public static Binds Binds;
        public static Deck Deck;
        public static LogTail Tail;
        public static Server Server;
        public static InputWorker Input;
        public static GameWatch Game;
        public static LayoutStore Layout = new LayoutStore();

        public static JavaScriptSerializer Json()
        {
            JavaScriptSerializer s = new JavaScriptSerializer();
            s.MaxJsonLength = int.MaxValue;
            return s;
        }

        public static string Resource(string name)
        {
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            {
                if (s == null) return null;
                using (StreamReader r = new StreamReader(s, Encoding.UTF8)) return r.ReadToEnd();
            }
        }

        static readonly object logLock = new object();
        public static void Log(string msg)
        {
            try
            {
                lock (logLock)
                {
                    string file = Path.Combine(DataDir, "link.log");
                    FileInfo fi = new FileInfo(file);
                    if (fi.Exists && fi.Length > 1024 * 1024) File.Delete(file);
                    File.AppendAllText(file, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " " + msg + Environment.NewLine);
                }
            }
            catch { }
        }

        [STAThread]
        static int Main(string[] args)
        {
            bool noTray = false;
            bool testMode = false;
            bool setupBinds = false;
            bool record = false;
            bool showControls = false;
            string sticks = null;
            string data = null;
            string tradeLog = null, tradeShip = null, tradeFrom = "", tradeTo = "", tradePick = "";
            long tradeUec = -1;
            bool tradeCheck = false;
            List<string> mineCheck = null;
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--no-tray") noTray = true;
                else if (args[i] == "--dry-run") DryRun = true;
                else if (args[i] == "--test-mode") testMode = true;
                else if (args[i] == "--setup-binds") setupBinds = true;
                else if (args[i] == "--record") record = true;
                else if (args[i] == "--show-controls") showControls = true;
                else if (args[i] == "--check-sticks") sticks = "check";
                else if (args[i] == "--fix-sticks") sticks = "fix";
                else if (args[i] == "--sync-sticks") sticks = "sync";
                else if (args[i] == "--data" && i + 1 < args.Length) data = args[++i];
                else if (args[i] == "--trade-check") { tradeCheck = true; if (i + 1 < args.Length && !args[i + 1].StartsWith("--")) tradeLog = args[++i]; }
                else if (args[i] == "--ship" && i + 1 < args.Length) tradeShip = args[++i];
                else if (args[i] == "--uec" && i + 1 < args.Length) long.TryParse(args[++i], out tradeUec);
                else if (args[i] == "--from" && i + 1 < args.Length) tradeFrom = args[++i];
                else if (args[i] == "--to" && i + 1 < args.Length) tradeTo = args[++i];
                else if (args[i] == "--pick-ship" && i + 1 < args.Length) tradePick = args[++i];
                else if (args[i] == "--mine-check") { mineCheck = new List<string>(); while (i + 1 < args.Length && !args[i + 1].StartsWith("--")) mineCheck.Add(args[++i]); }
            }
            DataDir = data ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "VerseDeckLink");
            Directory.CreateDirectory(DataDir);

            if (setupBinds)
            {
                // One-shot mode: add the suggested keys and exit. Works next to a running copy.
                Log("---- " + Name + " " + Version + " key setup");
                Config = Config.Load();
                Binds = new Binds();
                Deck = new Deck();
                Game = new GameWatch();
                Binds.Reload();
                Deck.Reload();
                string report = BindSetup.Apply();
                Log("key setup: " + report.Replace("\n", " | "));
                Console.WriteLine(report);
                return BindSetup.LastOk ? 0 : 3;
            }

            if (mineCheck != null)
            {
                // One-shot: run saved screenshots through the mining and refinery readers.
                Config = Config.Load();
                Mining.Debug = Array.IndexOf(args, "--rows") >= 0;
                Console.WriteLine(Mining.Check(mineCheck));
                return 0;
            }

            if (tradeCheck)
            {
                // One-shot: run a Game.log through the trade reader and print what the Trade block would show.
                Config = Config.Load();
                Console.WriteLine(Trade.Check(tradeLog, tradeShip, tradeUec, tradeFrom, tradeTo, tradePick));
                if (Array.IndexOf(args, "--cat") >= 0) Console.WriteLine(Json().Serialize(Trade.Catalog()));
                return 0;
            }

            if (sticks != null)
            {
                // One-shot: report on the stick binds (and fix them with --fix-sticks), then exit.
                Config = Config.Load();
                Binds = new Binds();
                Deck = new Deck();
                Game = new GameWatch();
                Binds.Reload();
                Deck.Reload();
                string outText;
                bool good = true;
                if (sticks == "fix") outText = Sticks.Repair(out good);
                else if (sticks == "sync") outText = Sticks.SyncNow();
                else
                {
                    string err;
                    Sticks.Report rep = Sticks.Check(false, out err);
                    outText = rep == null ? err : rep.Text() + (rep.Fixes.Count > 0 ? "\n\nThe fix would: " + string.Join("; ", rep.Fixes.ToArray()) : "");
                    good = rep != null && rep.Problems.Count == 0;
                }
                Log("sticks (" + sticks + "): " + outText.Replace("\n", " | "));
                Console.WriteLine(outText);
                return good ? 0 : 4;
            }

            bool first;
            // The name must be the same in every process. string.GetHashCode() is randomized per process on .NET Core, so
            // it never matched and a second copy could start; a hash of the data folder's bytes is stable.
            string dirKey;
            using (var sha = System.Security.Cryptography.SHA256.Create())
                dirKey = BitConverter.ToString(sha.ComputeHash(System.Text.Encoding.UTF8.GetBytes(DataDir.ToLowerInvariant()))).Replace("-", "").Substring(0, 16);
            Mutex mutex = new Mutex(true, "VerseDeckLink.Singleton." + dirKey, out first);
            if (!first)
            {
                if (!noTray) MessageBox.Show(Name + " is already running. Look for its icon in the system tray.", Name);
                return 1;
            }

            Log("---- " + Name + " " + Version + " starting" + (DryRun ? " (dry run)" : ""));
            Config = Config.Load();
            if (testMode) Config.TestMode = true;
            Binds = new Binds();
            Deck = new Deck();
            Game = new GameWatch();
            Input = new InputWorker();
            Tail = new LogTail();
            Server = new Server();

            Binds.Reload();
            Deck.Reload();
            Layout.Load();
            string error = Server.Start();
            if (error != null)
            {
                Log("server failed: " + error);
                if (!noTray) MessageBox.Show("Could not listen on port " + Config.Port + ".\n\n" + error, Name);
                return 2;
            }
            Input.Start();
            Housekeeping.Start();
            TelemetryLink.Start();
            Trade.Start();
            Mining.Start();
            ControlHub.Start();
            if (!noTray && !DryRun && data == null) ThreadPool.QueueUserWorkItem(_ => Install.Ensure()); // not for test runs
            ThreadPool.QueueUserWorkItem(_ => { try { Sticks.StartupCheck(); } catch (Exception e) { Log("sticks: " + e.Message); } });
            if (record) Recorder.Start();

            if (noTray)
            {
                Thread.Sleep(Timeout.Infinite);
            }
            else
            {
                Application.EnableVisualStyles();
                Tray tray = new Tray();
                if (showControls) ControlsForm.ShowOrFocus();
                Application.Run(tray);
            }
            Input.ReleaseAll();
            AutoAfterburner.Release("exit");
            VJoy.Release();
            Recorder.Stop();
            GC.KeepAlive(mutex);
            return 0;
        }
    }

    // ------------------------------------------------------------------ config
    class Config
    {
        public int Port = 47823;
        public string GameFolder = @"C:\Program Files\Roberts Space Industries\StarCitizen\LIVE";
        public bool RequireGameFocus = true;
        public bool RefocusGame = true;
        public bool TestMode = false;
        public int TapMs = 60;
        public bool AutoFixSticks = true;
        /// <summary>Star Citizen 5.0 telemetry passphrase; empty = read it from user.cfg or the game profile.</summary>
        public string TelemetryPassphrase = "";
        /// <summary>Press deck keys through the game's telemetry service when it takes the action (5.0).</summary>
        public bool GameActions = true;

        static string FilePath { get { return Path.Combine(App.DataDir, "config.json"); } }

        public static Config Load()
        {
            Config c = new Config();
            try
            {
                if (File.Exists(FilePath))
                {
                    Dictionary<string, object> d = App.Json().Deserialize<Dictionary<string, object>>(File.ReadAllText(FilePath));
                    if (d.ContainsKey("port")) c.Port = Convert.ToInt32(d["port"]);
                    if (d.ContainsKey("gameFolder")) c.GameFolder = Convert.ToString(d["gameFolder"]);
                    if (d.ContainsKey("requireGameFocus")) c.RequireGameFocus = Convert.ToBoolean(d["requireGameFocus"]);
                    if (d.ContainsKey("refocusGame")) c.RefocusGame = Convert.ToBoolean(d["refocusGame"]);
                    if (d.ContainsKey("tapMs")) c.TapMs = Math.Max(20, Math.Min(500, Convert.ToInt32(d["tapMs"])));
                    if (d.ContainsKey("autoFixSticks")) c.AutoFixSticks = Convert.ToBoolean(d["autoFixSticks"]);
                    if (d.ContainsKey("gameActions")) c.GameActions = Convert.ToBoolean(d["gameActions"]);
                    if (d.ContainsKey("telemetryPassphrase")) c.TelemetryPassphrase = Convert.ToString(d["telemetryPassphrase"]) ?? "";
                }
                else c.Save();
            }
            catch (Exception e) { App.Log("config: " + e.Message); }
            return c;
        }

        public void Save()
        {
            try
            {
                StringBuilder sb = new StringBuilder();
                sb.AppendLine("{");
                sb.AppendLine("  \"port\": " + Port + ",");
                sb.AppendLine("  \"gameFolder\": " + App.Json().Serialize(GameFolder) + ",");
                sb.AppendLine("  \"requireGameFocus\": " + (RequireGameFocus ? "true" : "false") + ",");
                sb.AppendLine("  \"refocusGame\": " + (RefocusGame ? "true" : "false") + ",");
                sb.AppendLine("  \"tapMs\": " + TapMs + ",");
                sb.AppendLine("  \"autoFixSticks\": " + (AutoFixSticks ? "true" : "false") + ",");
                sb.AppendLine("  \"gameActions\": " + (GameActions ? "true" : "false") + ",");
                sb.AppendLine("  \"telemetryPassphrase\": " + App.Json().Serialize(TelemetryPassphrase ?? ""));
                sb.AppendLine("}");
                File.WriteAllText(FilePath, sb.ToString());
            }
            catch (Exception e) { App.Log("config save: " + e.Message); }
        }
    }

    // ------------------------------------------------------------------ native input
    static class Native
    {
        [StructLayout(LayoutKind.Sequential)]
        public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)]
        public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Explicit)]
        public struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
        [StructLayout(LayoutKind.Sequential)]
        public struct INPUT { public uint type; public InputUnion U; }

        [DllImport("user32.dll", SetLastError = true)]
        public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);
        [DllImport("user32.dll")]
        public static extern bool IsIconic(IntPtr hWnd);
        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int cmd);
        [DllImport("kernel32.dll")]
        public static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
        [DllImport("kernel32.dll")]
        public static extern bool CloseHandle(IntPtr h);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder name, ref int size);

        /// <summary>Marks the keys this app sends, so its own keyboard hook can tell them from other software's.</summary>
        public static readonly IntPtr OWN_TAG = new IntPtr(0x56444C4B);

        [DllImport("user32.dll")]
        static extern uint MapVirtualKey(uint code, uint type);

        /// <summary>Releases one key by virtual key code.</summary>
        public static void KeyUp(int vk)
        {
            INPUT[] input = new INPUT[1];
            input[0].type = 1;
            input[0].U.ki.wVk = (ushort)vk;
            input[0].U.ki.wScan = (ushort)MapVirtualKey((uint)vk, 0);
            input[0].U.ki.dwFlags = KEYUP | (vk == 0xA3 || vk == 0xA5 ? EXTENDED : 0); // right Ctrl, right Alt
            input[0].U.ki.dwExtraInfo = OWN_TAG;
            SendInput(1, input, Marshal.SizeOf(typeof(INPUT)));
        }

        public const uint KEYUP = 0x0002, SCANCODE = 0x0008, EXTENDED = 0x0001;
        public const uint M_LEFTDOWN = 0x0002, M_LEFTUP = 0x0004, M_RIGHTDOWN = 0x0008, M_RIGHTUP = 0x0010,
            M_MIDDLEDOWN = 0x0020, M_MIDDLEUP = 0x0040, M_XDOWN = 0x0080, M_XUP = 0x0100, M_WHEEL = 0x0800;
    }

    /// <summary>One key or mouse button as Star Citizen names it ("ralt", "f5", "mouse1").</summary>
    class KeyDef
    {
        public string Name;
        public ushort Scan;
        public bool Extended;
        public int Mouse; // 0 = keyboard, 1..5 = buttons, 6 = wheel up, 7 = wheel down
        public int VJoy;  // vJoy button number ("vjoy:N"), 0 = not vJoy
        public bool Modifier;
    }

    static class Keys2
    {
        static readonly Dictionary<string, KeyDef> map = new Dictionary<string, KeyDef>(StringComparer.OrdinalIgnoreCase);

        static void K(string name, ushort scan, bool ext, bool mod)
        {
            KeyDef d = new KeyDef(); d.Name = name; d.Scan = scan; d.Extended = ext; d.Modifier = mod; map[name] = d;
        }
        static void M(string name, int button)
        {
            KeyDef d = new KeyDef(); d.Name = name; d.Mouse = button; map[name] = d;
        }

        static Keys2()
        {
            string row1 = "1234567890";
            for (int i = 0; i < row1.Length; i++) K(row1[i].ToString(), (ushort)(0x02 + i), false, false);
            string[] rows = { "qwertyuiop", "asdfghjkl", "zxcvbnm" };
            ushort[] start = { 0x10, 0x1E, 0x2C };
            for (int r = 0; r < rows.Length; r++)
                for (int i = 0; i < rows[r].Length; i++) K(rows[r][i].ToString(), (ushort)(start[r] + i), false, false);
            for (int f = 1; f <= 10; f++) K("f" + f, (ushort)(0x3A + f), false, false);
            K("f11", 0x57, false, false); K("f12", 0x58, false, false);
            K("escape", 0x01, false, false); K("esc", 0x01, false, false);
            K("minus", 0x0C, false, false); K("equals", 0x0D, false, false); K("backspace", 0x0E, false, false);
            K("tab", 0x0F, false, false); K("lbracket", 0x1A, false, false); K("rbracket", 0x1B, false, false);
            K("[", 0x1A, false, false); K("]", 0x1B, false, false);
            K("enter", 0x1C, false, false); K("return", 0x1C, false, false);
            K("semicolon", 0x27, false, false); K("apostrophe", 0x28, false, false); K("tilde", 0x29, false, false);
            K("grave", 0x29, false, false); K("backslash", 0x2B, false, false); K("comma", 0x33, false, false);
            K("period", 0x34, false, false); K("slash", 0x35, false, false); K("space", 0x39, false, false);
            K("capslock", 0x3A, false, false);
            K("lctrl", 0x1D, false, true); K("rctrl", 0x1D, true, true);
            K("lshift", 0x2A, false, true); K("rshift", 0x36, false, true);
            K("lalt", 0x38, false, true); K("ralt", 0x38, true, true);
            K("up", 0x48, true, false); K("down", 0x50, true, false); K("left", 0x4B, true, false); K("right", 0x4D, true, false);
            K("insert", 0x52, true, false); K("delete", 0x53, true, false); K("home", 0x47, true, false); K("end", 0x4F, true, false);
            K("pgup", 0x49, true, false); K("pgdn", 0x51, true, false); K("pgdown", 0x51, true, false);
            ushort[] np = { 0x52, 0x4F, 0x50, 0x51, 0x4B, 0x4C, 0x4D, 0x47, 0x48, 0x49 };
            for (int i = 0; i < 10; i++) K("np_" + i, np[i], false, false);
            K("np_add", 0x4E, false, false); K("np_subtract", 0x4A, false, false); K("np_multiply", 0x37, false, false);
            K("np_divide", 0x35, true, false); K("np_period", 0x53, false, false); K("np_enter", 0x1C, true, false);
            M("mouse1", 1); M("mouse2", 2); M("mouse3", 3); M("mouse4", 4); M("mouse5", 5);
            M("mwheel_up", 6); M("mwheel_down", 7);
        }

        public static KeyDef Find(string name)
        {
            KeyDef d;
            Match vj = Regex.Match(name.Trim(), @"^vjoy:(\d{1,3})$", RegexOptions.IgnoreCase);
            if (vj.Success)
            {
                int b = int.Parse(vj.Groups[1].Value);
                if (b < 1 || b > 128) return null;
                d = new KeyDef(); d.Name = "vjoy:" + b; d.VJoy = b;
                return d;
            }
            return map.TryGetValue(name.Trim(), out d) ? d : null;
        }

        /// <summary>"ralt+r" -> ordered key list, modifiers first. Null when any token is unknown.</summary>
        public static List<KeyDef> Combo(string combo)
        {
            if (string.IsNullOrWhiteSpace(combo)) return null;
            List<KeyDef> mods = new List<KeyDef>();
            List<KeyDef> rest = new List<KeyDef>();
            foreach (string part in combo.Split('+'))
            {
                string token = part.Trim();
                if (token.Length == 0) continue;
                KeyDef d = Find(token);
                if (d == null) return null;
                if (d.Modifier) mods.Add(d); else rest.Add(d);
            }
            mods.AddRange(rest);
            return mods.Count == 0 ? null : mods;
        }

        public static void Send(KeyDef k, bool down)
        {
            if (k.VJoy > 0) { VJoy.Set(k.VJoy, down); return; }
            if (k.Mouse >= 6 && !down) return; // wheel has no release
            App.Log((App.DryRun ? "[dry] " : "") + (down ? "down " : "up   ") + k.Name);
            if (App.DryRun) return;
            Native.INPUT[] input = new Native.INPUT[1];
            if (k.Mouse > 0)
            {
                input[0].type = 0;
                uint flags; uint data = 0;
                switch (k.Mouse)
                {
                    case 1: flags = down ? Native.M_LEFTDOWN : Native.M_LEFTUP; break;
                    case 2: flags = down ? Native.M_RIGHTDOWN : Native.M_RIGHTUP; break;
                    case 3: flags = down ? Native.M_MIDDLEDOWN : Native.M_MIDDLEUP; break;
                    case 4: flags = down ? Native.M_XDOWN : Native.M_XUP; data = 1; break;
                    case 5: flags = down ? Native.M_XDOWN : Native.M_XUP; data = 2; break;
                    case 6: flags = Native.M_WHEEL; data = 120; break;
                    default: flags = Native.M_WHEEL; data = unchecked((uint)-120); break;
                }
                input[0].U.mi.dwFlags = flags;
                input[0].U.mi.mouseData = data;
            }
            else
            {
                input[0].type = 1;
                input[0].U.ki.wScan = k.Scan;
                input[0].U.ki.dwExtraInfo = Native.OWN_TAG;
                input[0].U.ki.dwFlags = Native.SCANCODE | (k.Extended ? Native.EXTENDED : 0) | (down ? 0 : Native.KEYUP);
            }
            Native.SendInput(1, input, Marshal.SizeOf(typeof(Native.INPUT)));
        }
    }

    // ------------------------------------------------------------------ keybinds
    class Binds
    {
        Dictionary<string, string> defaults = new Dictionary<string, string>();
        Dictionary<string, string> overrides = new Dictionary<string, string>();
        DateTime stamp = DateTime.MinValue;
        string loadedFrom = "";
        public int OverrideCount { get { return overrides.Count; } }
        /// <summary>The js number the game gave the vJoy device (0 = not in the file), and its buttons already bound.</summary>
        public int VJoyInstance;
        public HashSet<int> VJoyUsed = new HashSet<int>();

        public Binds()
        {
            try
            {
                Dictionary<string, object> d = App.Json().Deserialize<Dictionary<string, object>>(App.Resource("sc-defaults.json"));
                foreach (KeyValuePair<string, object> kv in d) defaults[kv.Key] = Convert.ToString(kv.Value);
            }
            catch (Exception e) { App.Log("defaults: " + e.Message); }
        }

        public static string ActionMapsPath()
        {
            return Path.Combine(App.Config.GameFolder, @"user\client\0\Profiles\default\actionmaps.xml");
        }

        // 5.0 moved every "all doors" action from spaceship_general and vehicle_general to seat_general. The game
        // ignores binds left in the old maps and drops them the next time it saves the file.
        const string DoorMap = "seat_general";
        static readonly Regex DoorAction = new Regex("^v_(toggle|open|close|lock|unlock)_all_door", RegexOptions.Compiled);

        /// <summary>True for a door action in an action map the game no longer reads it from.</summary>
        static bool IsDead(XmlNode action)
        {
            XmlElement a = action as XmlElement, map = action.ParentNode as XmlElement;
            return a != null && map != null && map.GetAttribute("name") != DoorMap && DoorAction.IsMatch(a.GetAttribute("name"));
        }

        /// <summary>Takes the dead door entries out, and an action map that is empty without them.</summary>
        public static int RemoveDead(XmlDocument doc)
        {
            List<XmlNode> dead = new List<XmlNode>();
            foreach (XmlNode a in doc.SelectNodes("//actionmap/action")) if (IsDead(a)) dead.Add(a);
            foreach (XmlNode a in dead)
            {
                XmlNode map = a.ParentNode;
                map.RemoveChild(a);
                if (map.SelectSingleNode("action") == null && map.ParentNode != null) map.ParentNode.RemoveChild(map);
            }
            return dead.Count;
        }

        /// <summary>True when the player's rebind file changed since the last load.</summary>
        public bool Changed()
        {
            string p = ActionMapsPath();
            DateTime t = File.Exists(p) ? File.GetLastWriteTimeUtc(p) : DateTime.MinValue;
            return t != stamp || p != loadedFrom;
        }

        public void Reload()
        {
            Dictionary<string, string> found = new Dictionary<string, string>();
            int vjoy = 0;
            HashSet<int> vjoyUsed = new HashSet<int>();
            string p = ActionMapsPath();
            loadedFrom = p;
            stamp = File.Exists(p) ? File.GetLastWriteTimeUtc(p) : DateTime.MinValue;
            try
            {
                if (File.Exists(p))
                {
                    XmlDocument doc = new XmlDocument();
                    using (FileStream fs = new FileStream(p, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) doc.Load(fs);
                    foreach (XmlElement o in doc.SelectNodes("//options[@type='joystick']"))
                        if (o.GetAttribute("Product").IndexOf("vJoy", StringComparison.OrdinalIgnoreCase) >= 0) int.TryParse(o.GetAttribute("instance"), out vjoy);
                    foreach (XmlNode action in doc.SelectNodes("//action"))
                    {
                        XmlAttribute nameAttr = action.Attributes["name"];
                        if (nameAttr == null) continue;
                        if (IsDead(action)) continue;
                        string best = null, vbest = null;
                        foreach (XmlNode rb in action.SelectNodes("rebind"))
                        {
                            XmlAttribute inp = rb.Attributes["input"];
                            if (inp == null) continue;
                            string v = inp.Value;
                            if (vjoy > 0)
                            {
                                Match vm = Regex.Match(v, "^js" + vjoy + @"_button(\d+)$");
                                if (vm.Success) { int b = int.Parse(vm.Groups[1].Value); vjoyUsed.Add(b); if (vbest == null) vbest = "vjoy:" + b; continue; }
                            }
                            Match m = Regex.Match(v, @"^(kb|mo)\d+_(.*)$");
                            if (!m.Success) continue;
                            string keys = m.Groups[2].Value.Trim();
                            if (m.Groups[1].Value == "kb") { best = keys; break; }
                            if (best == null) best = keys;
                        }
                        // a vJoy button stands in when there is no keyboard bind (Repair All can't have one)
                        if (vbest != null && string.IsNullOrEmpty(best)) best = vbest;
                        if (best != null) found[nameAttr.Value] = best; // empty string means the player unbound it
                    }
                }
            }
            catch (Exception e) { App.Log("actionmaps: " + e.Message); }
            overrides = found;
            VJoyInstance = vjoy;
            VJoyUsed = vjoyUsed;
            App.Log("keybinds: " + defaults.Count + " defaults, " + overrides.Count + " rebinds from " + p + (vjoy > 0 ? ", vJoy is js" + vjoy + " (" + vjoyUsed.Count + " buttons bound)" : ""));
        }

        /// <summary>Effective key combo for a deck key. Empty string when the player unbound the action.</summary>
        static string Norm(string combo)
        {
            List<string> parts = new List<string>();
            foreach (string p in (combo ?? "").ToLowerInvariant().Split('+')) { string t = p.Trim(); if (t.Length > 0) parts.Add(t); }
            parts.Sort(StringComparer.Ordinal);
            return string.Join("+", parts.ToArray());
        }

        /// <summary>Every key combo in use: the game defaults plus the player's own rebinds.</summary>
        public HashSet<string> UsedCombos()
        {
            HashSet<string> used = new HashSet<string>();
            foreach (KeyValuePair<string, string> kv in defaults) if (!overrides.ContainsKey(kv.Key)) used.Add(Norm(kv.Value));
            foreach (KeyValuePair<string, string> kv in overrides) if (kv.Value.Length > 0 && !kv.Value.StartsWith("vjoy:")) used.Add(Norm(kv.Value));
            used.Remove("");
            return used;
        }

        public static string Normalise(string combo) { return Norm(combo); }

        public string Resolve(string scAction, string deckKeys)
        {
            string v;
            if (!string.IsNullOrEmpty(scAction) && overrides.TryGetValue(scAction, out v)) return v;
            if (!string.IsNullOrEmpty(deckKeys)) return deckKeys;
            if (!string.IsNullOrEmpty(scAction) && defaults.TryGetValue(scAction, out v)) return v;
            return "";
        }
    }

    // ------------------------------------------------------------------ deck
    class DeckKey
    {
        public string Label = "", Map = "", Suggest = "";
        public string Id, Sc, Keys, Mode, Bind;
        public int HoldMs;
        public bool NoKb;   // the game refuses keyboard binds for this action: key setup gives it a vJoy button
        public ArrayList Seq;
    }

    class Deck
    {
        Dictionary<string, DeckKey> keys = new Dictionary<string, DeckKey>();
        Dictionary<string, object> raw;
        DateTime stamp = DateTime.MinValue;
        public string LastError = "";

        public static string FilePath { get { return Path.Combine(App.DataDir, "deck.json"); } }

        public bool Changed()
        {
            return File.Exists(FilePath) && File.GetLastWriteTimeUtc(FilePath) != stamp;
        }

        public void Reload()
        {
            string text = null;
            try
            {
                if (!File.Exists(FilePath)) File.WriteAllText(FilePath, App.Resource("deck.default.json"));
                text = File.ReadAllText(FilePath);
                text = Migrate(text);
                stamp = File.GetLastWriteTimeUtc(FilePath);
                Parse(text);
                LastError = "";
            }
            catch (Exception e)
            {
                LastError = e.Message;
                App.Log("deck.json is not valid (" + e.Message + "), using the built-in deck");
                try { Parse(App.Resource("deck.default.json")); } catch (Exception e2) { App.Log("built-in deck: " + e2.Message); }
            }
        }

        static int VersionOf(string text)
        {
            try
            {
                Dictionary<string, object> d = App.Json().Deserialize<Dictionary<string, object>>(text);
                return d != null && d.ContainsKey("version") ? Convert.ToInt32(d["version"]) : 1;
            }
            catch { return -1; }
        }

        /// <summary>A deck.json written by an older release is kept as a backup and replaced by the new layout.</summary>
        string Migrate(string text)
        {
            string builtIn = App.Resource("deck.default.json");
            int have = VersionOf(text), want = VersionOf(builtIn);
            if (have < 0 || have >= want) return text;
            string backup = Path.Combine(App.DataDir, "deck.v" + have + ".backup.json");
            if (!File.Exists(backup)) File.Copy(FilePath, backup);
            File.WriteAllText(FilePath, builtIn);
            App.Log("deck.json was version " + have + ". Saved it as " + backup + " and installed the version " + want + " layout");
            return builtIn;
        }

        void Parse(string text)
        {
            Dictionary<string, object> d = App.Json().Deserialize<Dictionary<string, object>>(text);
            Dictionary<string, DeckKey> found = new Dictionary<string, DeckKey>();
            ArrayList pages = (d.ContainsKey("groups") ? d["groups"] : d.ContainsKey("pages") ? d["pages"] : null) as ArrayList;
            if (pages == null) throw new Exception("\"groups\" is missing");
            foreach (object po in pages)
            {
                Dictionary<string, object> page = (Dictionary<string, object>)po;
                foreach (object ko in (ArrayList)page["keys"])
                {
                    Dictionary<string, object> k = (Dictionary<string, object>)ko;
                    DeckKey key = new DeckKey();
                    key.Id = Convert.ToString(k["id"]);
                    key.Sc = k.ContainsKey("sc") ? Convert.ToString(k["sc"]) : "";
                    key.Keys = k.ContainsKey("keys") ? Convert.ToString(k["keys"]) : "";
                    key.Mode = k.ContainsKey("mode") ? Convert.ToString(k["mode"]) : "tap";
                    key.HoldMs = k.ContainsKey("holdMs") ? Convert.ToInt32(k["holdMs"]) : 0;
                    key.Seq = k.ContainsKey("seq") ? k["seq"] as ArrayList : null;
                    key.Label = k.ContainsKey("label") ? Convert.ToString(k["label"]) : key.Id;
                    key.Map = k.ContainsKey("map") ? Convert.ToString(k["map"]) : "";
                    key.Suggest = k.ContainsKey("suggest") ? Convert.ToString(k["suggest"]) : "";
                    key.NoKb = k.ContainsKey("nokb") && Convert.ToBoolean(k["nokb"]);
                    key.Bind = key.Seq != null ? "" : App.Binds.Resolve(key.Sc, key.Keys);
                    k["bind"] = key.Bind;
                    found[key.Id] = key;
                }
            }
            keys = found;
            raw = d;
            App.Log("deck: " + pages.Count + " groups, " + keys.Count + " keys");
        }

        public DeckKey Find(string id)
        {
            DeckKey k;
            return id != null && keys.TryGetValue(id, out k) ? k : null;
        }

        public object ForWidget() { return raw; }

        public List<DeckKey> All() { return new List<DeckKey>(keys.Values); }
    }

    // ------------------------------------------------------------------ slot layout
    /// <summary>
    /// Which block the user put in each slot of each view. The widget owns the meaning; this only
    /// keeps it in layout.json so it survives restarts and is the same on every widget instance.
    /// </summary>
    class LayoutStore
    {
        readonly object gate = new object();
        Dictionary<string, object> current = new Dictionary<string, object>();

        public static string FilePath { get { return Path.Combine(App.DataDir, "layout.json"); } }

        public object ForWidget() { lock (gate) return current; }

        public void Load()
        {
            try
            {
                if (!File.Exists(FilePath)) return;
                Dictionary<string, object> clean = Clean(App.Json().Deserialize<Dictionary<string, object>>(File.ReadAllText(FilePath)));
                if (clean != null) lock (gate) current = clean;
            }
            catch (Exception e) { App.Log("layout.json: " + e.Message); }
        }

        /// <summary>Takes a layout from a widget. False when it is not a layout.</summary>
        public bool Set(object value)
        {
            Dictionary<string, object> clean = Clean(value as Dictionary<string, object>);
            if (clean == null) return false;
            lock (gate)
            {
                current = clean;
                try { File.WriteAllText(FilePath, App.Json().Serialize(clean)); }
                catch (Exception e) { App.Log("layout.json: " + e.Message); }
            }
            return true;
        }

        static bool Name(string v, int max)
        {
            return v != null && v.Length > 0 && v.Length <= max && Regex.IsMatch(v, "^[A-Za-z0-9_., -]+$");
        }

        /// <summary>Keeps only { view: { base: "a,b", groups: ["a","b"] } } with short, plain names.</summary>
        static Dictionary<string, object> Clean(Dictionary<string, object> raw)
        {
            if (raw == null) return null;
            Dictionary<string, object> clean = new Dictionary<string, object>();
            foreach (KeyValuePair<string, object> kv in raw)
            {
                if (clean.Count >= 24 || !Name(kv.Key, 40)) continue;
                Dictionary<string, object> v = kv.Value as Dictionary<string, object>;
                if (v == null || !v.ContainsKey("base") || !v.ContainsKey("groups")) continue;
                string b = Convert.ToString(v["base"]);
                ArrayList groups = v["groups"] as ArrayList;
                if (!Name(b, 400) || groups == null || groups.Count == 0 || groups.Count > 12) continue;
                List<string> ids = new List<string>();
                foreach (object g in groups) { string id = Convert.ToString(g); if (Name(id, 40)) ids.Add(id); }
                if (ids.Count != groups.Count) continue;
                Dictionary<string, object> entry = new Dictionary<string, object>();
                entry["base"] = b;
                entry["groups"] = ids;
                clean[kv.Key] = entry;
            }
            return clean;
        }
    }

    // ------------------------------------------------------------------ key setup
    /// <summary>
    /// Some actions (emotes, MFD views, shield faces...) have no key in the game's defaults, so the deck cannot press them.
    /// For every deck key that names an action map and a suggested combo, this adds
    /// &lt;rebind input="kb1_..."/&gt; to actionmaps.xml, exactly as the in-game keybinding screen would.
    /// It only adds: an action that already has a keyboard bind is left alone, and a combo that is
    /// already used by anything else is skipped. The file is backed up first.
    /// </summary>
    static class BindSetup
    {
        public static bool LastOk;

        public class Item { public DeckKey Key; public string Combo; }

        /// <summary>Deck keys that still need a key, with the combo each would get.</summary>
        public static List<Item> Plan(out List<string> skipped)
        {
            skipped = new List<string>();
            List<Item> plan = new List<Item>();
            HashSet<string> used = App.Binds.UsedCombos();
            List<DeckKey> wanting = new List<DeckKey>();
            List<DeckKey> joy = new List<DeckKey>();
            foreach (DeckKey k in App.Deck.All())
            {
                if (k.Seq != null || k.Sc.Length == 0 || k.Map.Length == 0) continue;
                if (!string.IsNullOrEmpty(k.Bind)) continue;
                if (k.NoKb) { joy.Add(k); continue; }
                if (k.Suggest.Length == 0) continue;
                wanting.Add(k);
            }
            // Actions the game won't bind to a key get the next free vJoy button.
            joy.Sort(delegate (DeckKey a, DeckKey b) { return string.CompareOrdinal(a.Id, b.Id); });
            HashSet<string> joyActions = new HashSet<string>();
            HashSet<int> joyUsed = new HashSet<int>(App.Binds.VJoyUsed);
            foreach (DeckKey k in joy)
            {
                if (!joyActions.Add(k.Map + "|" + k.Sc)) continue;
                if (App.Binds.VJoyInstance <= 0 || !VJoy.Installed()) { skipped.Add(k.Label + " (needs vJoy, which the game doesn't list)"); continue; }
                int btn = 0;
                for (int b = 1; b <= VJoy.Buttons; b++) if (!joyUsed.Contains(b)) { btn = b; break; }
                if (btn == 0) { skipped.Add(k.Label + " (no free vJoy button)"); continue; }
                joyUsed.Add(btn);
                Item ji = new Item(); ji.Key = k; ji.Combo = "vjoy:" + btn;
                plan.Add(ji);
            }
            wanting.Sort(delegate (DeckKey a, DeckKey b) { return string.CompareOrdinal(a.Id, b.Id); });
            // Two deck keys for the same action share one bind.
            HashSet<string> actions = new HashSet<string>();
            List<DeckKey> unique = new List<DeckKey>();
            foreach (DeckKey k in wanting) if (actions.Add(k.Map + "|" + k.Sc)) unique.Add(k);
            wanting = unique;
            // Keys whose suggested combo is taken get the first free one from this pool instead.
            // Numpad digits and the navigation keys only: their plain binds are harmless in a cockpit.
            HashSet<string> wanted = new HashSet<string>();
            foreach (DeckKey k in wanting) wanted.Add(Binds.Normalise(k.Suggest));
            List<string> pool = new List<string>();
            foreach (string mod in new string[] { "rctrl", "ralt", "lalt" })
                foreach (string num in new string[] { "1", "2", "3", "4", "5", "6", "7", "8", "9", "0" })
                    pool.Add(mod + "+np_" + num);
            foreach (string mod in new string[] { "rctrl", "ralt", "lalt" })
                foreach (string nav in new string[] { "insert", "home", "pgup", "end", "pgdn" })
                    pool.Add(mod + "+" + nav);
            pool.Add("rctrl+delete"); pool.Add("ralt+delete");
            // More room once those run out: the numpad's / * - . keys, then right shift with the navigation keys.
            foreach (string mod in new string[] { "rctrl", "ralt", "lalt" })
                foreach (string np in new string[] { "np_divide", "np_multiply", "np_subtract", "np_period" })
                    pool.Add(mod + "+" + np);
            foreach (string nav in new string[] { "insert", "home", "pgup", "end", "pgdn", "delete" })
                pool.Add("rshift+" + nav);
            foreach (DeckKey k in wanting)
            {
                if (Keys2.Combo(k.Suggest) != null && used.Contains(Binds.Normalise(k.Suggest)))
                {
                    foreach (string spare in pool)
                    {
                        string n = Binds.Normalise(spare);
                        if (used.Contains(n) || wanted.Contains(n)) continue;
                        k.Suggest = spare; wanted.Add(n);
                        break;
                    }
                }
                string norm = Binds.Normalise(k.Suggest);
                if (Keys2.Combo(k.Suggest) == null) { skipped.Add(k.Label + " (" + k.Suggest + " is not a key name)"); continue; }
                if (used.Contains(norm)) { skipped.Add(k.Label + " (" + k.Suggest + " is already used)"); continue; }
                used.Add(norm);
                Item it = new Item(); it.Key = k; it.Combo = k.Suggest.Trim().ToLowerInvariant();
                plan.Add(it);
            }
            plan.Sort(delegate (Item a, Item b) { return string.CompareOrdinal(a.Key.Id, b.Key.Id); });
            return plan;
        }

        /// <summary>How a planned bind reads to a person.</summary>
        public static string Display(string combo)
        {
            return combo.StartsWith("vjoy:") ? "vJoy button " + combo.Substring(5) : combo.ToUpperInvariant();
        }

        public static string Apply()
        {
            LastOk = false;
            List<string> skipped;
            List<Item> plan = Plan(out skipped);
            if (plan.Count == 0)
            {
                LastOk = true;
                return skipped.Count == 0 ? "Nothing to do. Every deck key already has a key."
                    : "No keys were added.\nSkipped: " + string.Join(", ", skipped.ToArray());
            }
            App.Game.Refresh();
            if (App.Game.Running) return "Star Citizen is running. Close the game first: it only reads keybinds at startup and saves its own copy when it exits.";
            string file = Binds.ActionMapsPath();
            if (!File.Exists(file)) return "Keybind file not found:\n" + file + "\nStart Star Citizen once, change any keybind, exit, then try again.";
            try
            {
                XmlDocument doc = new XmlDocument();
                doc.Load(file);
                XmlNode profile = doc.SelectSingleNode("/ActionMaps/ActionProfiles[@profileName='default']") ?? doc.SelectSingleNode("/ActionMaps/ActionProfiles");
                if (profile == null) return "The keybind file has an unexpected layout, so it was left alone:\n" + file;

                List<string> added = new List<string>();
                foreach (Item it in plan)
                {
                    XmlElement map = null;
                    foreach (XmlNode n in profile.SelectNodes("actionmap"))
                        if (n.Attributes["name"] != null && n.Attributes["name"].Value == it.Key.Map) { map = (XmlElement)n; break; }
                    if (map == null)
                    {
                        map = doc.CreateElement("actionmap");
                        map.SetAttribute("name", it.Key.Map);
                        profile.AppendChild(map);
                    }
                    XmlElement action = null;
                    foreach (XmlNode n in map.SelectNodes("action"))
                        if (n.Attributes["name"] != null && n.Attributes["name"].Value == it.Key.Sc) { action = (XmlElement)n; break; }
                    if (action == null)
                    {
                        action = doc.CreateElement("action");
                        action.SetAttribute("name", it.Key.Sc);
                        map.AppendChild(action);
                    }
                    bool joy = it.Combo.StartsWith("vjoy:");
                    string prefix = joy ? "js" + App.Binds.VJoyInstance + "_" : "kb\\d+_";
                    bool hasBind = false;
                    foreach (XmlNode n in action.SelectNodes("rebind"))
                    {
                        XmlAttribute input = n.Attributes["input"];
                        if (input != null && Regex.IsMatch(input.Value, "^" + prefix + "\\s*\\S")) hasBind = true;
                    }
                    if (hasBind) continue;
                    // an emptied slot ("kb1_ ", "js1_ ") is replaced instead of duplicated
                    List<XmlNode> empty = new List<XmlNode>();
                    foreach (XmlNode n in action.SelectNodes("rebind"))
                    {
                        XmlAttribute input = n.Attributes["input"];
                        if (input != null && Regex.IsMatch(input.Value, "^" + prefix + "\\s*$")) empty.Add(n);
                    }
                    foreach (XmlNode n in empty) action.RemoveChild(n);
                    XmlElement rebind = doc.CreateElement("rebind");
                    rebind.SetAttribute("input", joy ? "js" + App.Binds.VJoyInstance + "_button" + it.Combo.Substring(5) : "kb1_" + it.Combo);
                    action.AppendChild(rebind);
                    added.Add(it.Key.Label + " = " + Display(it.Combo));
                }
                if (added.Count == 0) { LastOk = true; return "Nothing to do. Every deck key already has a key."; }

                int dead = Binds.RemoveDead(doc);
                if (dead > 0) App.Log("keybinds: took out " + dead + " door entries the game no longer reads (it moved them to seat_general)");
                string backup = ActionMapsFile.Save(doc, file);

                LastOk = true;
                string report = "Added " + added.Count + " key" + (added.Count == 1 ? "" : "s") + " to your Star Citizen keybinds:\n" + string.Join("\n", added.ToArray());
                if (skipped.Count > 0) report += "\nSkipped: " + string.Join(", ", skipped.ToArray());
                report += "\nBackup of the old file: " + backup;
                return report;
            }
            catch (Exception e)
            {
                return "The keybind file could not be updated (" + e.Message + "). Nothing was changed.";
            }
        }
    }

    // ------------------------------------------------------------------ game process
    class GameWatch
    {
        public bool Running, Focused;
        List<int> pids = new List<int>();
        IntPtr window = IntPtr.Zero;

        public bool Refresh()
        {
            bool wasRunning = Running, wasFocused = Focused;
            List<int> list = new List<int>();
            IntPtr hwnd = IntPtr.Zero;
            foreach (Process p in Process.GetProcessesByName("StarCitizen"))
            {
                try { list.Add(p.Id); if (p.MainWindowHandle != IntPtr.Zero) hwnd = p.MainWindowHandle; } catch { }
                p.Dispose();
            }
            pids = list;
            window = hwnd;
            Running = list.Count > 0;
            Focused = Running && list.Contains(ForegroundPid());
            return wasRunning != Running || wasFocused != Focused;
        }

        static int ForegroundPid()
        {
            uint pid;
            Native.GetWindowThreadProcessId(Native.GetForegroundWindow(), out pid);
            return (int)pid;
        }

        public bool IsFocusedNow() { return pids.Contains(ForegroundPid()); }

        public IntPtr Window { get { return window; } }

        public void TryFocus()
        {
            if (window == IntPtr.Zero) return;
            if (Native.IsIconic(window)) Native.ShowWindow(window, 9);
            if (Native.SetForegroundWindow(window) || App.DryRun) return;
            // Windows refuses focus changes from background apps. A tap of ALT counts as user
            // input for this process, after which the request is accepted.
            KeyDef alt = Keys2.Find("lalt");
            Keys2.Send(alt, true);
            Keys2.Send(alt, false);
            Native.SetForegroundWindow(window);
        }

        /// <summary>Folder that holds Game.log for the running game (parent of Bin64), or null.</summary>
        public string RunningGameFolder()
        {
            foreach (int pid in pids)
            {
                IntPtr h = Native.OpenProcess(0x1000, false, pid);
                if (h == IntPtr.Zero) continue;
                try
                {
                    StringBuilder sb = new StringBuilder(1024);
                    int size = sb.Capacity;
                    if (Native.QueryFullProcessImageName(h, 0, sb, ref size))
                    {
                        DirectoryInfo bin = Directory.GetParent(sb.ToString());
                        if (bin != null && bin.Parent != null) return bin.Parent.FullName;
                    }
                }
                finally { Native.CloseHandle(h); }
            }
            return null;
        }
    }

    // ------------------------------------------------------------------ input worker
    class InputWorker
    {
        class Job { public string Type, Button; public Action<bool, string> Reply; public Action Work; }

        BlockingCollection<Job> queue = new BlockingCollection<Job>();
        Dictionary<string, List<KeyDef>> held = new Dictionary<string, List<KeyDef>>();
        Dictionary<string, DateTime> heldSince = new Dictionary<string, DateTime>();
        readonly object heldLock = new object();

        public void Start()
        {
            Thread t = new Thread(Run);
            t.IsBackground = true;
            t.Name = "input";
            t.Start();
        }

        public void Enqueue(string type, string button, Action<bool, string> reply)
        {
            if (queue.Count > 12) { reply(false, "busy"); return; }
            Job j = new Job(); j.Type = type; j.Button = button; j.Reply = reply;
            queue.Add(j);
        }

        /// <summary>Queues key work from elsewhere (a hotkey), so it never overlaps a deck key. Needs the game in front.</summary>
        public void EnqueueWork(string name, Action work)
        {
            if (queue.Count > 12) { App.Log(name + ": busy"); return; }
            Job j = new Job(); j.Type = "work"; j.Button = name; j.Work = work;
            j.Reply = delegate (bool ok, string err) { if (!ok) App.Log(name + ": " + err); };
            queue.Add(j);
        }

        void Run()
        {
            foreach (Job job in queue.GetConsumingEnumerable())
            {
                try { Handle(job); }
                catch (Exception e) { App.Log("input: " + e); try { job.Reply(false, "error"); } catch { } }
            }
        }

        string CheckTarget()
        {
            if (App.Config.TestMode || !App.Config.RequireGameFocus) return null;
            App.Game.Refresh();
            if (!App.Game.Running) return "game_not_running";
            if (App.Game.IsFocusedNow()) return null;
            if (App.Config.RefocusGame)
            {
                App.Game.TryFocus();
                for (int i = 0; i < 6; i++) { Thread.Sleep(50); if (App.Game.IsFocusedNow()) return null; }
            }
            return "not_focused";
        }

        void Handle(Job job)
        {
            if (job.Work != null)
            {
                string why = CheckTarget();
                if (why != null) { job.Reply(false, why); return; }
                job.Work();
                return;
            }
            DeckKey key = App.Deck.Find(job.Button);
            if (job.Type == "up") { Release(job.Button); return; }
            if (key == null) { job.Reply(false, "unknown_button"); return; }

            if (key.Seq != null)
            {
                string why = CheckTarget();
                if (why != null) { job.Reply(false, why); return; }
                job.Reply(true, null);
                RunSequence(key.Seq);
                return;
            }

            // 5.0: a tap or long press of an action the game takes goes through the game itself: no focus, no keybind.
            // A long press becomes a tap (the game does the action at once, as CIG's StarDeck sends it) unless
            // the game lists the action as holdable. Hold and latch keys stay on the keyboard.
            if (job.Type == "press" && key.Sc == Vtol.Toggle && GameActions.Takes(Vtol.On) && GameActions.Takes(Vtol.Off))
            {
                string why;
                bool on = Vtol.WantOn();
                GameActions.Outcome o = GameActions.Press(on ? Vtol.On : Vtol.Off, 0, out why);
                if (o == GameActions.Outcome.Done) { Vtol.Sent(on); job.Reply(true, null); return; }
                if (o == GameActions.Outcome.Refused) { job.Reply(false, why); return; }
            }
            if (job.Type == "press" && key.Mode != "hold" && key.Mode != "latch" && GameActions.Takes(key.Sc))
            {
                string why;
                GameActions.Outcome o = GameActions.Press(key.Sc, key.Mode == "long" ? key.HoldMs : 0, out why);
                if (o == GameActions.Outcome.Done) { if (key.Sc == Vtol.Toggle) Vtol.Flipped("deck"); job.Reply(true, null); return; }
                if (o == GameActions.Outcome.Refused) { job.Reply(false, why); return; }
            }

            List<KeyDef> combo = Keys2.Combo(key.Bind);
            if (combo == null) { job.Reply(false, "unbound"); return; }
            string err = CheckTarget();
            if (err != null) { job.Reply(false, err); return; }
            job.Reply(true, null);

            if (job.Type == "down")
            {
                Release(job.Button);
                lock (heldLock) { held[job.Button] = combo; heldSince[job.Button] = DateTime.UtcNow; }
                Press(combo);
                return;
            }
            int ms = key.Mode == "long" && key.HoldMs > 0 ? Math.Min(key.HoldMs, 5000) : App.Config.TapMs;
            Press(combo);
            Thread.Sleep(ms);
            Lift(combo);
            Thread.Sleep(25);
        }

        public bool AnyHeld { get { lock (heldLock) return held.Count > 0; } }

        static void Press(List<KeyDef> combo)
        {
            AutoAfterburner.Yield(); // no stray Shift from auto afterburner inside a deck combo
            foreach (KeyDef k in combo) { Keys2.Send(k, true); Thread.Sleep(k.Modifier ? 18 : 6); }
        }

        static void Lift(List<KeyDef> combo)
        {
            for (int i = combo.Count - 1; i >= 0; i--) { Keys2.Send(combo[i], false); Thread.Sleep(6); }
        }

        void Release(string button)
        {
            List<KeyDef> combo = null;
            lock (heldLock)
            {
                if (held.TryGetValue(button, out combo)) { held.Remove(button); heldSince.Remove(button); }
            }
            if (combo != null) Lift(combo);
        }

        public void ReleaseAll()
        {
            List<string> ids;
            lock (heldLock) ids = new List<string>(held.Keys);
            foreach (string id in ids) Release(id);
        }

        /// <summary>Safety net: nothing stays held for more than 15 seconds, or 15 minutes for a latch key
        /// (Look Behind, Freelook: held down until the next tap on the deck).</summary>
        public void ReleaseStale()
        {
            List<string> ids = new List<string>();
            lock (heldLock)
            {
                foreach (KeyValuePair<string, DateTime> kv in heldSince)
                {
                    DeckKey k = App.Deck.Find(kv.Key);
                    double limit = k != null && k.Mode == "latch" ? 900 : 15;
                    if ((DateTime.UtcNow - kv.Value).TotalSeconds > limit) ids.Add(kv.Key);
                }
            }
            foreach (string id in ids) { App.Log("auto release " + id); Release(id); }
        }

        void RunSequence(ArrayList seq)
        {
            foreach (object so in seq)
            {
                Dictionary<string, object> step = so as Dictionary<string, object>;
                if (step == null) continue;
                if (step.ContainsKey("wait")) Thread.Sleep(Math.Max(0, Math.Min(3000, Convert.ToInt32(step["wait"]))));
                if (step.ContainsKey("keys"))
                {
                    List<KeyDef> combo = Keys2.Combo(Convert.ToString(step["keys"]));
                    if (combo != null) { Press(combo); Thread.Sleep(App.Config.TapMs); Lift(combo); Thread.Sleep(30); }
                }
                if (step.ContainsKey("text")) TypeText(Convert.ToString(step["text"]));
            }
        }

        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);

        /// <summary>
        /// Opens chat with the game's chat key (Enter unless rebound), types `text` and sends it with Enter.
        /// Waits first until the hotkey's Ctrl/Alt/Shift/Win are let go, so they don't mix into the typing.
        /// </summary>
        public static void TypeInChat(string text)
        {
            int[] mods = { 0x10, 0x11, 0x12, 0x5B, 0x5C }; // shift, ctrl, alt, left/right win
            for (int i = 0; i < 75; i++)
            {
                bool any = false;
                foreach (int vk in mods) if ((GetAsyncKeyState(vk) & 0x8000) != 0) any = true;
                if (!any) break;
                Thread.Sleep(20);
            }
            List<KeyDef> open = Keys2.Combo(App.Binds.Resolve("focus_on_chat_textinput", "")) ?? Keys2.Combo("enter");
            List<KeyDef> send = Keys2.Combo("enter");
            Press(open); Thread.Sleep(App.Config.TapMs); Lift(open);
            Thread.Sleep(250); // the chat box takes a moment to take typing
            TypeText(text);
            Thread.Sleep(60);
            Press(send); Thread.Sleep(App.Config.TapMs); Lift(send);
            App.Log("chat: sent " + text);
        }

        static void TypeText(string text)
        {
            KeyDef shift = Keys2.Find("lshift");
            AutoAfterburner.Yield();
            foreach (char raw in text)
            {
                char c = raw;
                bool up = false;
                string token = null;
                if (c >= 'A' && c <= 'Z') { up = true; c = char.ToLowerInvariant(c); }
                if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) token = c.ToString();
                else if (c == ' ') token = "space";
                else if (c == '/') token = "slash";
                else if (c == '-') token = "minus";
                else if (c == '_') { token = "minus"; up = true; }
                else if (c == '.') token = "period";
                else if (c == ',') token = "comma";
                else if (c == '\'') token = "apostrophe";
                else if (c == '!') { token = "1"; up = true; }
                else if (c == '?') { token = "slash"; up = true; }
                if (token == null) continue;
                KeyDef k = Keys2.Find(token);
                if (up) { Keys2.Send(shift, true); Thread.Sleep(12); }
                Keys2.Send(k, true); Thread.Sleep(22); Keys2.Send(k, false);
                if (up) { Thread.Sleep(8); Keys2.Send(shift, false); }
                Thread.Sleep(18);
            }
        }
    }

    // ------------------------------------------------------------------ Game.log tail
    internal class LogTail
    {
        private static readonly Regex NoticeDone = new Regex("\" \\[\\d+\\] to queue", RegexOptions.Compiled);

        private string[] markers = new string[0];

        private List<string> kept = new List<string>();

        private readonly object keptLock = new object();

        private string path = "";

        private long pos;

        private DateTime created = DateTime.MinValue;

        private byte[] carry = new byte[0];

        private int continuation;

        public bool Found;

        public string CurrentPath
        {
            get
            {
                return path;
            }
        }

        public LogTail()
        {
            try
            {
                ArrayList arrayList = App.Json().Deserialize<ArrayList>(App.Resource("markers.json"));
                markers = (string[])arrayList.ToArray(typeof(string));
            }
            catch (Exception ex)
            {
                App.Log("markers: " + ex.Message);
            }
        }

        private bool Wanted(string line)
        {
            if (continuation > 0)
            {
                continuation--;
                if (line.IndexOf("to queue. New queue size", StringComparison.Ordinal) >= 0)
                {
                    continuation = 0;
                }
                return true;
            }
            for (int i = 0; i < markers.Length; i++)
            {
                if (line.IndexOf(markers[i], StringComparison.Ordinal) >= 0)
                {
                    if (line.IndexOf("Added notification \"", StringComparison.Ordinal) >= 0 && !NoticeDone.IsMatch(line))
                    {
                        continuation = 8;
                    }
                    return true;
                }
            }
            return false;
        }

        public List<string> Snapshot()
        {
            lock (keptLock)
            {
                return new List<string>(kept);
            }
        }

        public bool Poll()
        {
            string text = Path.Combine(App.Config.GameFolder, "Game.log");
            bool found = Found;
            if (!File.Exists(text))
            {
                Found = false;
                if (path != text)
                {
                    path = text;
                    Reset();
                }
                return found != Found;
            }
            DateTime creationTimeUtc = File.GetCreationTimeUtc(text);
            long length = new FileInfo(text).Length;
            bool flag = text != path || length < pos || (created != DateTime.MinValue && creationTimeUtc != created);
            if (flag)
            {
                path = text;
                Reset();
                created = creationTimeUtc;
                App.Log("log: reading " + text);
            }
            Found = true;
            List<string> list = new List<string>();
            try
            {
                using (FileStream fileStream = new FileStream(text, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                {
                    if (fileStream.Length > pos)
                    {
                        fileStream.Seek(pos, SeekOrigin.Begin);
                        byte[] array = new byte[(int)Math.Min(fileStream.Length - pos, 67108864L)];
                        int i;
                        int num;
                        for (i = 0; i < array.Length; i += num)
                        {
                            num = fileStream.Read(array, i, array.Length - i);
                            if (num <= 0)
                            {
                                break;
                            }
                        }
                        pos += i;
                        byte[] array2 = new byte[carry.Length + i];
                        Buffer.BlockCopy(carry, 0, array2, 0, carry.Length);
                        Buffer.BlockCopy(array, 0, array2, carry.Length, i);
                        int num2 = Array.LastIndexOf(array2, (byte)10);
                        if (num2 < 0)
                        {
                            carry = array2;
                        }
                        else
                        {
                            string text2 = Encoding.UTF8.GetString(array2, 0, num2);
                            carry = new byte[array2.Length - num2 - 1];
                            Buffer.BlockCopy(array2, num2 + 1, carry, 0, carry.Length);
                            string[] array3 = text2.Split('\n');
                            foreach (string text3 in array3)
                            {
                                string text4 = text3.TrimEnd('\r');
                                if (text4.Length > 0 && Wanted(text4))
                                {
                                    list.Add(text4);
                                }
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                App.Log("log read: " + ex.Message);
            }
            if (list.Count > 0)
            {
                try { Trade.OnLines(list); } catch (Exception ex) { App.Log("trade: " + ex.Message); }
                lock (keptLock)
                {
                    kept.AddRange(list);
                    if (kept.Count > 60000)
                    {
                        kept.RemoveRange(0, kept.Count - 50000);
                    }
                }
            }
            if (flag)
            {
                App.Server.SendReplayToAll();
            }
            else if (list.Count > 0)
            {
                App.Server.SendLines(list);
            }
            if (found == Found)
            {
                return flag;
            }
            return true;
        }

        private void Reset()
        {
            pos = 0L;
            carry = new byte[0];
            continuation = 0;
            created = DateTime.MinValue;
            lock (keptLock)
            {
                kept.Clear();
            }
        }
    }

    // ------------------------------------------------------------------ widget connection
    internal class Client
    {
        public WebSocket Socket;

        public bool WantsLog;

        public string Origin;

        // Messages go out one at a time and in the order they were queued. The widget relies on
        // that order (replay chunks, then replayEnd).
        private readonly Queue<ArraySegment<byte>> outbox = new Queue<ArraySegment<byte>>();

        private bool pumping;

        public void Enqueue(ArraySegment<byte> data)
        {
            lock (outbox)
            {
                outbox.Enqueue(data);
                if (pumping) return;
                pumping = true;
            }
            Task.Run((Func<Task>)Pump);
        }

        private async Task Pump()
        {
            for (;;)
            {
                ArraySegment<byte> data;
                lock (outbox)
                {
                    if (outbox.Count == 0) { pumping = false; return; }
                    data = outbox.Dequeue();
                }
                try
                {
                    if (Socket.State == WebSocketState.Open) await Socket.SendAsync(data, WebSocketMessageType.Text, true, CancellationToken.None);
                }
                catch { }
            }
        }
    }

    // ------------------------------------------------------------------ WebSocket server
    internal class Server
    {
        private HttpListener listener;

        private List<Client> clients = new List<Client>();

        private readonly object clientLock = new object();

        public int ClientCount
        {
            get
            {
                lock (clientLock)
                {
                    return clients.Count;
                }
            }
        }

        public string Start()
        {
            try
            {
                listener = new HttpListener();
                listener.Prefixes.Add("http://localhost:" + App.Config.Port + "/");
                listener.Prefixes.Add("http://127.0.0.1:" + App.Config.Port + "/");
                listener.Start();
            }
            catch (Exception ex)
            {
                try
                {
                    listener = new HttpListener();
                    listener.Prefixes.Add("http://localhost:" + App.Config.Port + "/");
                    listener.Start();
                }
                catch (Exception ex2)
                {
                    return ex2.Message + " (" + ex.Message + ")";
                }
            }
            App.Log("listening on localhost:" + App.Config.Port);
            Task.Run((Func<Task>)AcceptLoop);
            return null;
        }

        private static bool OriginAllowed(string origin)
        {
            if (string.IsNullOrEmpty(origin))
            {
                return true;
            }
            Uri result;
            if (!Uri.TryCreate(origin, UriKind.Absolute, out result))
            {
                return true;
            }
            if (result.Scheme != "http" && result.Scheme != "https")
            {
                return true;
            }
            return result.IsLoopback;
        }

        private async Task AcceptLoop()
        {
            while (listener.IsListening)
            {
                HttpListenerContext ctx;
                try
                {
                    ctx = await listener.GetContextAsync();
                }
                catch
                {
                    break;
                }
                try
                {
                    string origin = ctx.Request.Headers["Origin"];
                    if (!ctx.Request.IsWebSocketRequest)
                    {
                        byte[] bytes = Encoding.UTF8.GetBytes(App.Name + " " + App.Version + " is running.");
                        ctx.Response.ContentType = "text/plain";
                        ctx.Response.OutputStream.Write(bytes, 0, bytes.Length);
                        ctx.Response.Close();
                        continue;
                    }
                    if (!OriginAllowed(origin))
                    {
                        App.Log("refused connection from origin " + origin);
                        ctx.Response.StatusCode = 403;
                        ctx.Response.Close();
                        continue;
                    }
                    HttpListenerWebSocketContext wsc = await ctx.AcceptWebSocketAsync(null);
                    Client c = new Client();
                    c.Socket = wsc.WebSocket;
                    c.Origin = origin ?? "(none)";
                    lock (clientLock)
                    {
                        clients.Add(c);
                    }
                    App.Log("widget connected, origin " + c.Origin);
                    Task.Run(() => Receive(c));
                }
                catch (Exception ex)
                {
                    App.Log("accept: " + ex.Message);
                }
            }
        }

        private async Task Receive(Client c)
        {
            byte[] buf = new byte[16384];
            try
            {
                while (c.Socket.State == WebSocketState.Open)
                {
                    MemoryStream ms = new MemoryStream();
                    WebSocketReceiveResult r;
                    do
                    {
                        r = await c.Socket.ReceiveAsync(new ArraySegment<byte>(buf), CancellationToken.None);
                        if (r.MessageType == WebSocketMessageType.Close)
                        {
                            break;
                        }
                        ms.Write(buf, 0, r.Count);
                        if (ms.Length > 262144)
                        {
                            throw new Exception("message too large");
                        }
                    }
                    while (!r.EndOfMessage);
                    if (r.MessageType != WebSocketMessageType.Close)
                    {
                        if (r.MessageType == WebSocketMessageType.Text)
                        {
                            OnMessage(c, Encoding.UTF8.GetString(ms.ToArray()));
                        }
                        continue;
                    }
                    break;
                }
            }
            catch (Exception ex)
            {
                App.Log("client: " + ex.Message);
            }
            lock (clientLock)
            {
                clients.Remove(c);
            }
            App.Input.ReleaseAll();
            try
            {
                c.Socket.Abort();
                c.Socket.Dispose();
            }
            catch
            {
            }
            App.Log("widget disconnected");
        }

        private void OnMessage(Client c, string text)
        {
            Dictionary<string, object> dictionary;
            try
            {
                dictionary = App.Json().Deserialize<Dictionary<string, object>>(text);
            }
            catch
            {
                return;
            }
            if (dictionary == null || !dictionary.ContainsKey("t"))
            {
                return;
            }
            string text2 = Convert.ToString(dictionary["t"]);
            switch (text2)
            {
            case "hello":
                Send(c, Hello());
                break;
            case "ping":
                Send(c, Obj("t", "pong"));
                break;
            case "perf":
                App.Log("widget " + Convert.ToString(dictionary.ContainsKey("text") ? dictionary["text"] : ""));
                break;
            case "boot":
                // How long the widget took to hear from iCUE and to reach this app, in ms from page start.
                App.Log("widget start: iCUE ready " + Convert.ToString(dictionary.ContainsKey("icue") ? dictionary["icue"] : "?") +
                    " ms, link " + Convert.ToString(dictionary.ContainsKey("link") ? dictionary["link"] : "?") + " ms");
                break;
            case "sub":
                c.WantsLog = dictionary.ContainsKey("log") && Convert.ToBoolean(dictionary["log"]);
                if (c.WantsLog)
                {
                    SendReplay(c);
                }
                break;
            case "press":
            case "down":
            {
                object id = (dictionary.ContainsKey("id") ? dictionary["id"] : ((object)0));
                string button = (dictionary.ContainsKey("btn") ? Convert.ToString(dictionary["btn"]) : null);
                App.Input.Enqueue(text2, button, (bool ok, string err) =>
                {
                    Dictionary<string, object> dictionary2 = Obj("t", "ack", "id", id, "ok", ok);
                    if (err != null)
                    {
                        dictionary2["err"] = err;
                    }
                    Send(c, dictionary2);
                });
                break;
            }
            case "mining":
                Mining.Command(dictionary);
                break;
            case "trade":
                Trade.Command(dictionary);
                break;
            case "layout":
                // A widget changed what its slots show: keep it and tell every widget.
                if (dictionary.ContainsKey("layout") && App.Layout.Set(dictionary["layout"]))
                {
                    Broadcast(Obj("t", "layout", "layout", App.Layout.ForWidget()));
                }
                break;
            case "up":
                App.Input.Enqueue("up", dictionary.ContainsKey("btn") ? Convert.ToString(dictionary["btn"]) : null, (bool param0, string param1) =>
                {
                });
                break;
            }
        }

        private static Dictionary<string, object> Obj(params object[] kv)
        {
            Dictionary<string, object> dictionary = new Dictionary<string, object>();
            for (int i = 0; i + 1 < kv.Length; i += 2)
            {
                dictionary[(string)kv[i]] = kv[i + 1];
            }
            return dictionary;
        }

        private Dictionary<string, object> Hello()
        {
            return Obj("t", "hello", "v", 1, "app", App.Name, "ver", App.Version, "deck", App.Deck.ForWidget(), "layout", App.Layout.ForWidget(), "game", Obj("running", App.Game.Running, "focused", App.Game.Focused), "log", Obj("found", App.Tail.Found, "path", App.Tail.CurrentPath), "rebinds", App.Binds.OverrideCount, "testMode", App.Config.TestMode, "tel", TelemetryLink.Message(), "trade", Trade.Message(), "tradecat", Trade.Catalog(), "mining", Mining.Message(), "acts", GameActions.Message());
        }

        private void Send(Client c, object message)
        {
            string s = App.Json().Serialize(message);
            c.Enqueue(new ArraySegment<byte>(Encoding.UTF8.GetBytes(s)));
        }

        private List<Client> Snapshot()
        {
            lock (clientLock)
            {
                return new List<Client>(clients);
            }
        }

        public void Broadcast(object message)
        {
            foreach (Client item in Snapshot())
            {
                Send(item, message);
            }
        }

        public void BroadcastHello()
        {
            Broadcast(Hello());
        }

        public void BroadcastGame()
        {
            Broadcast(Obj("t", "game", "running", App.Game.Running, "focused", App.Game.Focused));
        }

        public void BroadcastDeck()
        {
            Broadcast(Obj("t", "deck", "deck", App.Deck.ForWidget()));
        }

        public void BroadcastLog()
        {
            Broadcast(Obj("t", "log", "found", App.Tail.Found, "path", App.Tail.CurrentPath));
        }

        private void SendReplay(Client c)
        {
            List<string> list = App.Tail.Snapshot();
            if (list.Count == 0)
            {
                Send(c, Obj("t", "replay", "reset", true, "lines", new string[0]));
            }
            for (int i = 0; i < list.Count; i += 400)
            {
                Send(c, Obj("t", "replay", "reset", i == 0, "lines", list.GetRange(i, Math.Min(400, list.Count - i))));
            }
            Send(c, Obj("t", "replayEnd"));
        }

        public void SendReplayToAll()
        {
            foreach (Client item in Snapshot())
            {
                if (item.WantsLog)
                {
                    SendReplay(item);
                }
            }
        }

        public void SendLines(List<string> lines)
        {
            object message = Obj("t", "lines", "lines", lines);
            foreach (Client item in Snapshot())
            {
                if (item.WantsLog)
                {
                    Send(item, message);
                }
            }
        }
    }

    // ------------------------------------------------------------------ session recorder
    // Records a play session so the HUD reader can be designed from real frames:
    //   * a JPEG of the game's monitor every 2 seconds while the game is in front,
    //   * extra frames when Game.log reports something (seat, quantum, shop, terminal, ...),
    //   * a fast burst (4 a second for 8 seconds) whenever Scroll Lock is pressed,
    //   * the whole Game.log, copied as it grows, plus events.txt tying log lines to frames.
    // Screen reading only, like any screen recorder. Nothing is sent anywhere.
    internal static class Recorder
    {
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr mon, ref MONITORINFO info);
        [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr ctx);
        [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
        [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cbSize; public RECT rcMonitor, rcWork; public uint dwFlags; }

        const int VK_SCROLL = 0x91;
        const int EveryMs = 2000, BurstEveryMs = 250, BurstMs = 8000, EventGapMs = 1000;
        const long MinFreeBytes = 5L * 1024 * 1024 * 1024;

        // Log lines worth a frame, and the tag that goes in the frame's file name.
        static readonly string[][] Events = {
            new[] { "CommodityUIProvider", "terminal" }, new[] { "CommodityBuy", "trade" }, new[] { "CommoditySell", "trade" },
            new[] { "CommodityTransaction", "trade" }, new[] { "ShopBuyRequest", "shop" }, new[] { "ShopSellRequest", "shop" },
            new[] { "RmShopFlowResponse", "shop" }, new[] { "Quantum", "qt" }, new[] { "Projected Start Location", "qt" },
            new[] { "control token for '", "seat" }, new[] { "<RequestLocationInventory>", "location" },
            new[] { "Mining", "mining" }, new[] { "Mineable", "mining" }, new[] { "SHUDEvent_OnNotification", "note" },
            new[] { "ActorState] Dead", "death" }, new[] { "Fatal Collision", "death" }, new[] { "<Join PU>", "join" },
        };

        static Thread thread, writer;
        static volatile bool running;
        static BlockingCollection<KeyValuePair<Bitmap, string>> queue;
        public static string Folder;
        static int frames, dropped;
        static StreamWriter events;
        static StreamWriter tel;
        static string telLast = "";
        static DateTime telWritten = DateTime.MinValue;
        static readonly object telGate = new object();
        static string logPath;
        static long logPos;
        static DateTime logCreated;
        static FileStream logCopy;
        static bool backlogDone;

        public static bool Running { get { return running; } }
        public static int Frames { get { return frames; } }
        public static string SessionsDir { get { return Path.Combine(App.DataDir, "sessions"); } }

        public static string Start()
        {
            if (running) return null;
            try
            {
                Folder = Path.Combine(SessionsDir, DateTime.Now.ToString("yyyy-MM-dd_HHmmss"));
                Directory.CreateDirectory(Path.Combine(Folder, "frames"));
                frames = 0; dropped = 0;
                events = new StreamWriter(Path.Combine(Folder, "events.txt"), true, new UTF8Encoding(false));
                events.AutoFlush = true;
                tel = new StreamWriter(Path.Combine(Folder, "telemetry.jsonl"), true, new UTF8Encoding(false));
                tel.AutoFlush = true;
                telLast = ""; telWritten = DateTime.MinValue;
                logCopy = new FileStream(Path.Combine(Folder, "game.log"), FileMode.Append, FileAccess.Write, FileShare.Read);
                logPath = null; logPos = 0; backlogDone = !File.Exists(Path.Combine(App.Config.GameFolder, "Game.log"));
                File.WriteAllText(Path.Combine(Folder, "session.txt"),
                    "Verse Deck Link " + App.Version + " session recording\r\n" +
                    "Started: " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " (this PC's local time)\r\n" +
                    "Game folder: " + App.Config.GameFolder + "\r\n" +
                    "Frames: frames\\HHmmss_fff_<tag>.jpg  (auto = every 2 s, mark = Scroll Lock burst, others = log event)\r\n" +
                    "Game state: telemetry.jsonl, one line per change (at most 2 a second, and every 10 s): {\"time\":\"HH:mm:ss.fff\",\"data\":{me, ship, weapons}}\r\n");
                queue = new BlockingCollection<KeyValuePair<Bitmap, string>>(6);
                running = true;
                writer = new Thread(WriteLoop) { IsBackground = true, Name = "recorder-writer" };
                writer.Start();
                thread = new Thread(Loop) { IsBackground = true, Name = "recorder" };
                thread.Start();
                App.Log("recorder: started " + Folder);
                return null;
            }
            catch (Exception e)
            {
                App.Log("recorder start: " + e.Message);
                running = false;
                return e.Message;
            }
        }

        public static void Stop()
        {
            if (!running) return;
            running = false;
            if (thread != null) thread.Join(3000);
            if (queue != null) queue.CompleteAdding();
            if (writer != null) writer.Join(10000);
            try { PollLog(); } catch { }
            try { if (events != null) events.Dispose(); } catch { }
            lock (telGate) { try { if (tel != null) tel.Dispose(); } catch { } tel = null; }
            try { if (logCopy != null) logCopy.Dispose(); } catch { }
            try
            {
                File.AppendAllText(Path.Combine(Folder, "session.txt"),
                    "Stopped: " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "\r\nFrames saved: " + frames +
                    (dropped > 0 ? "\r\nFrames dropped (disk too slow): " + dropped : "") + "\r\n");
            }
            catch { }
            App.Log("recorder: stopped, " + frames + " frames, " + dropped + " dropped");
        }

        static void Loop()
        {
            // Real pixels on a scaled 4K screen, whatever the rest of the app does.
            try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
            DateTime nextAuto = DateTime.MinValue, burstUntil = DateTime.MinValue, nextBurst = DateTime.MinValue;
            DateTime nextLog = DateTime.MinValue, nextDisk = DateTime.MinValue, lastEvent = DateTime.MinValue;
            List<KeyValuePair<DateTime, string>> pending = new List<KeyValuePair<DateTime, string>>();
            bool scrollWasDown = (GetAsyncKeyState(VK_SCROLL) & 0x8000) != 0;
            while (running)
            {
                try
                {
                    DateTime now = DateTime.Now;
                    bool down = (GetAsyncKeyState(VK_SCROLL) & 0x8000) != 0;
                    if (down && !scrollWasDown)
                    {
                        burstUntil = now.AddMilliseconds(BurstMs);
                        nextBurst = now;
                        Note("mark", "Scroll Lock pressed");
                    }
                    scrollWasDown = down;

                    if (now >= nextLog)
                    {
                        nextLog = now.AddMilliseconds(400);
                        foreach (KeyValuePair<string, string> hit in PollLog())
                        {
                            Note(hit.Key, hit.Value);
                            if ((now - lastEvent).TotalMilliseconds >= EventGapMs)
                            {
                                lastEvent = now;
                                pending.Add(new KeyValuePair<DateTime, string>(now, hit.Key));
                                pending.Add(new KeyValuePair<DateTime, string>(now.AddMilliseconds(1500), hit.Key));
                            }
                        }
                    }

                    if (now >= nextDisk)
                    {
                        nextDisk = now.AddSeconds(30);
                        if (new DriveInfo(Path.GetPathRoot(Folder)).AvailableFreeSpace < MinFreeBytes)
                        {
                            App.Log("recorder: less than 5 GB free, stopping");
                            Note("stop", "less than 5 GB of disk left, recording stopped");
                            ThreadPool.QueueUserWorkItem(_ => Stop());
                            return;
                        }
                    }

                    string tag = null;
                    if (now < burstUntil && now >= nextBurst) { tag = "mark"; nextBurst = now.AddMilliseconds(BurstEveryMs); }
                    else if (pending.Count > 0 && pending[0].Key <= now) { tag = pending[0].Value; pending.RemoveAt(0); }
                    else if (now >= nextAuto) { tag = "auto"; }
                    if (tag != null)
                    {
                        nextAuto = now.AddMilliseconds(EveryMs);
                        Capture(tag);
                    }
                }
                catch (Exception e) { App.Log("recorder: " + e.Message); Thread.Sleep(1000); }
                Thread.Sleep(30);
            }
        }

        /// <summary>The deck's telemetry summary, saved next to the frames so each frame can be matched to the game state.</summary>
        public static void Telemetry(string json)
        {
            if (!running) return;
            DateTime now = DateTime.Now;
            lock (telGate)
            {
                if (tel == null) return;
                double since = (now - telWritten).TotalMilliseconds;
                if (json == telLast && since < 10000) return;
                if (since < 500) return;
                telLast = json;
                telWritten = now;
                try { tel.WriteLine("{\"time\":\"" + now.ToString("HH:mm:ss.fff") + "\",\"data\":" + json + "}"); } catch { }
            }
        }

        public static void Event(string tag, string text) { if (running) Note(tag, text); }

        static void Note(string tag, string text)
        {
            try { events.WriteLine(DateTime.Now.ToString("HH:mm:ss.fff") + "  " + tag.PadRight(8) + " " + text); } catch { }
        }

        static void Capture(string tag)
        {
            IntPtr win = App.Game.Window;
            bool focused = App.Game.IsFocusedNow();
            if (!focused && !App.Config.TestMode) return; // only the game, never the desktop
            IntPtr mon = MonitorFromWindow(win, 1 /* nearest, or primary without a window */);
            MONITORINFO mi = new MONITORINFO();
            mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
            if (!GetMonitorInfo(mon, ref mi)) return;
            int w = mi.rcMonitor.R - mi.rcMonitor.L, h = mi.rcMonitor.B - mi.rcMonitor.T;
            Bitmap bmp = new Bitmap(w, h, System.Drawing.Imaging.PixelFormat.Format24bppRgb);
            using (Graphics g = Graphics.FromImage(bmp)) g.CopyFromScreen(mi.rcMonitor.L, mi.rcMonitor.T, 0, 0, new Size(w, h));
            string name = DateTime.Now.ToString("HHmmss_fff") + "_" + tag + ".jpg";
            if (!queue.TryAdd(new KeyValuePair<Bitmap, string>(bmp, name))) { bmp.Dispose(); dropped++; }
            else if (tag != "auto") Note(tag, "frame " + name);
        }

        static void WriteLoop()
        {
            System.Drawing.Imaging.ImageCodecInfo jpeg = null;
            foreach (System.Drawing.Imaging.ImageCodecInfo c in System.Drawing.Imaging.ImageCodecInfo.GetImageEncoders())
                if (c.MimeType == "image/jpeg") jpeg = c;
            System.Drawing.Imaging.EncoderParameters ep = new System.Drawing.Imaging.EncoderParameters(1);
            ep.Param[0] = new System.Drawing.Imaging.EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 88L);
            string dir = Path.Combine(Folder, "frames");
            foreach (KeyValuePair<Bitmap, string> f in queue.GetConsumingEnumerable())
            {
                try { f.Key.Save(Path.Combine(dir, f.Value), jpeg, ep); Interlocked.Increment(ref frames); }
                catch (Exception e) { App.Log("recorder save: " + e.Message); }
                finally { f.Key.Dispose(); }
            }
        }

        // Copies new Game.log bytes into the session and returns (tag, line) for lines that matter.
        static List<KeyValuePair<string, string>> PollLog()
        {
            List<KeyValuePair<string, string>> hits = new List<KeyValuePair<string, string>>();
            string path = Path.Combine(App.Config.GameFolder, "Game.log");
            if (!File.Exists(path)) return hits;
            DateTime created = File.GetCreationTimeUtc(path);
            long len = new FileInfo(path).Length;
            if (path != logPath || created != logCreated || len < logPos)
            {
                if (logPath != null) WriteCopy(Encoding.UTF8.GetBytes("\r\n==== Game.log restarted ====\r\n"));
                logPath = path; logCreated = created; logPos = 0;
            }
            if (len <= logPos) return hits;
            byte[] buf;
            using (FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            {
                fs.Seek(logPos, SeekOrigin.Begin);
                buf = new byte[(int)Math.Min(fs.Length - logPos, 64L * 1024 * 1024)];
                int got = 0, n;
                while (got < buf.Length && (n = fs.Read(buf, got, buf.Length - got)) > 0) got += n;
                // keep a cut line for next time
                if (got == 0) return hits;
                int end = Array.LastIndexOf(buf, (byte)10, got - 1);
                if (end < 0) return hits;
                if (end + 1 < buf.Length) Array.Resize(ref buf, end + 1);
            }
            logPos += buf.Length;
            WriteCopy(buf);
            if (!backlogDone) { backlogDone = true; return hits; } // the backlog from before recording started is copied, not turned into frames
            foreach (string raw in Encoding.UTF8.GetString(buf).Split('\n'))
            {
                string line = raw.TrimEnd('\r');
                foreach (string[] ev in Events)
                    if (line.IndexOf(ev[0], StringComparison.Ordinal) >= 0) { hits.Add(new KeyValuePair<string, string>(ev[1], line)); break; }
            }
            return hits;
        }

        static void WriteCopy(byte[] b) { try { logCopy.Write(b, 0, b.Length); logCopy.Flush(); } catch { } }
    }

    // ------------------------------------------------------------------ Start menu and autostart
    /// <summary>
    /// Keeps a "Verse Deck Link" Start menu entry pointing at the copy that is running, and, when autostart is on,
    /// makes Windows start this copy too, so an older copy somewhere else is not the one that starts.
    /// </summary>
    internal static class Install
    {
        public static string ShortcutPath { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Verse Deck Link.lnk"); } }

        public static void Ensure()
        {
            try
            {
                string exe = Application.ExecutablePath;
                if (exe.IndexOf(@"\bin\", StringComparison.OrdinalIgnoreCase) >= 0) return; // a development build
                dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
                bool need = true;
                if (File.Exists(ShortcutPath))
                {
                    dynamic cur = shell.CreateShortcut(ShortcutPath);
                    need = !string.Equals((string)cur.TargetPath, exe, StringComparison.OrdinalIgnoreCase);
                }
                if (need)
                {
                    dynamic lnk = shell.CreateShortcut(ShortcutPath);
                    lnk.TargetPath = exe;
                    lnk.WorkingDirectory = Path.GetDirectoryName(exe);
                    lnk.IconLocation = exe + ",0";
                    lnk.Description = "Connects the Verse Deck widget to Star Citizen";
                    lnk.Save();
                    App.Log("start menu: Verse Deck Link -> " + exe);
                }
                using (RegistryKey run = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
                {
                    object v = run != null ? run.GetValue("VerseDeckLink") : null;
                    string want = "\"" + exe + "\"";
                    if (v != null && !string.Equals(Convert.ToString(v), want, StringComparison.OrdinalIgnoreCase))
                    {
                        run.SetValue("VerseDeckLink", want);
                        App.Log("autostart: now starts " + exe + " (was " + v + ")");
                    }
                }
            }
            catch (Exception e) { App.Log("start menu: " + e.Message); }
        }
    }

    // ------------------------------------------------------------------ tray icon
    internal class Tray : ApplicationContext
    {
        private const string RunKey = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";

        private NotifyIcon icon;

        private ToolStripMenuItem status1;

        private ToolStripMenuItem status2;

        private ToolStripMenuItem status3;

        private ToolStripMenuItem status4;

        private ToolStripMenuItem status5;

        private ToolStripMenuItem autoFix;

        private static Tray current;

        /// <summary>A balloon from anywhere (the stick guard). Safe before the tray exists.</summary>
        public static void Notify(string text)
        {
            Tray t = current;
            if (t != null) t.Balloon(text);
        }

        private ToolStripMenuItem autostart;

        private ToolStripMenuItem testMode;
        private ToolStripMenuItem gameActs;

        private ToolStripMenuItem recordItem;

        private ToolStripMenuItem afterburnerItem;

        private static ToolStripMenuItem Item(string text, EventHandler click)
        {
            return new ToolStripMenuItem(text, null, click);
        }

        public Tray()
        {
            ContextMenuStrip contextMenu = new ContextMenuStrip();
            ToolStripMenuItem item = new ToolStripMenuItem(App.Name + " " + App.Version)
            {
                Enabled = false
            };
            status1 = new ToolStripMenuItem("Widget: waiting");
            status1.Enabled = false;
            status2 = new ToolStripMenuItem("Game: not running");
            status2.Enabled = false;
            status3 = new ToolStripMenuItem("Log: not found");
            status3.Enabled = false;
            status4 = new ToolStripMenuItem("Telemetry: off");
            status4.Enabled = false;
            status5 = new ToolStripMenuItem(Sticks.Status);
            status5.Enabled = false;
            contextMenu.Items.Add(item);
            contextMenu.Items.Add(status1);
            contextMenu.Items.Add(status2);
            contextMenu.Items.Add(status3);
            contextMenu.Items.Add(status4);
            contextMenu.Items.Add(status5);
            contextMenu.Items.Add(new ToolStripSeparator());
            contextMenu.Items.Add(Item("Edit control deck (deck.json)", (object param0, EventArgs param1) =>
            {
                Open("notepad.exe", "\"" + Deck.FilePath + "\"");
            }));
            contextMenu.Items.Add(Item("Reload deck and keybinds", (object param0, EventArgs param1) =>
            {
                App.Binds.Reload();
                App.Deck.Reload();
                App.Server.BroadcastDeck();
                Balloon((App.Deck.LastError == "") ? "Deck reloaded." : ("deck.json has an error: " + App.Deck.LastError));
            }));
            contextMenu.Items.Add(Item("Set up missing keys in Star Citizen...", (object param0, EventArgs param1) =>
            {
                SetupBinds();
            }));
            contextMenu.Items.Add(Item("Check sticks...", (object param0, EventArgs param1) =>
            {
                CheckSticks();
            }));
            contextMenu.Items.Add(Item("Save current stick binds as the good set", (object param0, EventArgs param1) =>
            {
                MessageBox.Show(Sticks.SaveCurrentAsGood(), App.Name);
            }));
            autoFix = Item("Fix stick binds automatically", (object param0, EventArgs param1) =>
            {
                App.Config.AutoFixSticks = !App.Config.AutoFixSticks;
                App.Config.Save();
            });
            contextMenu.Items.Add(autoFix);
            contextMenu.Items.Add(Item("Set Star Citizen folder...", (object param0, EventArgs param1) =>
            {
                PickFolder();
            }));
            contextMenu.Items.Add(Item("Open settings folder", (object param0, EventArgs param1) =>
            {
                Open("explorer.exe", "\"" + App.DataDir + "\"");
            }));
            contextMenu.Items.Add(new ToolStripSeparator());
            afterburnerItem = Item("Auto afterburner", (object param0, EventArgs param1) =>
            {
                AutoAfterburner.SetEnabled(!AutoAfterburner.Enabled, false);
            });
            contextMenu.Items.Add(afterburnerItem);
            contextMenu.Items.Add(Item("Controls and hotkeys...", (object param0, EventArgs param1) =>
            {
                ControlsForm.ShowOrFocus();
            }));
            contextMenu.Items.Add(new ToolStripSeparator());
            recordItem = Item("Record session (Scroll Lock = capture burst)", (object param0, EventArgs param1) =>
            {
                ToggleRecording();
            });
            contextMenu.Items.Add(recordItem);
            contextMenu.Items.Add(Item("Open recorded sessions", (object param0, EventArgs param1) =>
            {
                Directory.CreateDirectory(Recorder.SessionsDir);
                Open("explorer.exe", "\"" + Recorder.SessionsDir + "\"");
            }));
            contextMenu.Items.Add(new ToolStripSeparator());
            autostart = Item("Start with Windows", (object param0, EventArgs param1) =>
            {
                ToggleAutostart();
            });
            testMode = Item("Test mode: send keys to any window", (object param0, EventArgs param1) =>
            {
                App.Config.TestMode = !App.Config.TestMode;
            });
            gameActs = Item("Press keys through the game when it allows (5.0)", (object param0, EventArgs param1) =>
            {
                App.Config.GameActions = !App.Config.GameActions;
                App.Config.Save();
                App.Log("game actions " + (App.Config.GameActions ? "on" : "off") + " (tray menu)");
            });
            contextMenu.Items.Add(autostart);
            contextMenu.Items.Add(gameActs);
            contextMenu.Items.Add(testMode);
            contextMenu.Items.Add(new ToolStripSeparator());
            contextMenu.Items.Add(Item("Exit", (object param0, EventArgs param1) =>
            {
                icon.Visible = false;
                App.Input.ReleaseAll();
                AutoAfterburner.Release("exit");
                Recorder.Stop();
                ExitThread();
            }));
            contextMenu.Opening += (object param0, System.ComponentModel.CancelEventArgs param1) =>
            {
                RefreshMenu();
            };
            icon = new NotifyIcon();
            icon.Icon = MakeIcon();
            icon.Text = "Verse Deck Link";
            icon.ContextMenuStrip = contextMenu;
            icon.Visible = true;
            current = this;
            ControlHub.AttachWindow();
            if (!File.Exists(Path.Combine(App.Config.GameFolder, "Game.log")))
            {
                Balloon("Running. Game.log was not found yet. If Star Citizen is installed somewhere else, right-click this icon and set the folder.");
            }
            else
            {
                Balloon("Running. Waiting for the Verse Deck widget.");
            }
        }

        private void ToggleRecording()
        {
            if (Recorder.Running)
            {
                ThreadPool.QueueUserWorkItem(_ =>
                {
                    Recorder.Stop();
                    Balloon("Recording stopped, " + Recorder.Frames + " frames saved.");
                });
                return;
            }
            string err = Recorder.Start();
            Balloon(err == null ? "Recording. Frames are taken only while Star Citizen is in front. Press Scroll Lock to capture a fast burst." : ("Could not start recording: " + err));
        }

        private void SetupBinds()
        {
            App.Binds.Reload();
            App.Deck.Reload();
            List<string> skipped;
            List<BindSetup.Item> plan = BindSetup.Plan(out skipped);
            if (plan.Count == 0)
            {
                MessageBox.Show(skipped.Count == 0 ? "Every deck key already has a key. Nothing to set up."
                    : "No free key was found for: " + string.Join(", ", skipped.ToArray()) + "\n\nEdit \"suggest\" for those keys in deck.json.", App.Name);
                return;
            }
            StringBuilder sb = new StringBuilder();
            sb.AppendLine("Star Citizen has these actions but gives them no keys, so the deck cannot press them yet.");
            sb.AppendLine("This adds the keys below to your keybinds (actionmaps.xml). Nothing else is changed and the old file is backed up first. The game must be closed.");
            sb.AppendLine();
            foreach (BindSetup.Item it in plan) sb.AppendLine("    " + it.Key.Label + "  =  " + BindSetup.Display(it.Combo));
            sb.AppendLine();
            sb.Append("Add these keys now?");
            if (MessageBox.Show(sb.ToString(), App.Name, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
            string report = BindSetup.Apply();
            App.Log("key setup: " + report.Replace("\n", " | "));
            App.Binds.Reload();
            App.Deck.Reload();
            App.Server.BroadcastDeck();
            MessageBox.Show(report, App.Name, MessageBoxButtons.OK, BindSetup.LastOk ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
        }

        private void CheckSticks()
        {
            App.Game.Refresh();
            string err;
            Sticks.Report rep = Sticks.Check(App.Game.Running, out err);
            if (rep == null) { MessageBox.Show(err, App.Name); return; }
            string text = rep.Text();
            if (!rep.NeedsFix)
            {
                MessageBox.Show(text, App.Name, MessageBoxButtons.OK, rep.Problems.Count == 0 ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
                return;
            }
            if (App.Game.Running)
            {
                MessageBox.Show(text + "\n\nClose Star Citizen to fix this" + (App.Config.AutoFixSticks ? " (it will be fixed automatically when the game exits)." : ", then use Check sticks again."), App.Name, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            if (MessageBox.Show(text + "\n\nFix it now?\n" + string.Join("\n", rep.Fixes.ToArray()) + "\n\nThe old keybind file is backed up first.", App.Name, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
            bool ok;
            string result = Sticks.Repair(out ok);
            App.Binds.Reload();
            App.Deck.Reload();
            App.Server.BroadcastDeck();
            MessageBox.Show(result, App.Name, MessageBoxButtons.OK, ok ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
        }

        private void RefreshMenu()
        {
            int clientCount = App.Server.ClientCount;
            status1.Text = ((clientCount > 0) ? "Widget: connected" : "Widget: waiting for connection");
            ToolStripMenuItem menuItem = status2;
            string text;
            if (App.Game.Running)
            {
                text = (App.Game.Focused ? "Game: running, focused" : "Game: running in background");
            }
            else
            {
                text = "Game: not running";
            }
            menuItem.Text = text;
            status3.Text = (App.Tail.Found ? ("Log: " + App.Tail.CurrentPath) : "Log: Game.log not found");
            string ts = TelemetryLink.State;
            string acts = !App.Config.GameActions ? "" : GameActions.State == "on" ? ", presses " + GameActions.Count + " actions" : GameActions.State == "disabled" ? ", actions off in game" : "";
            status4.Text = ts == "live" ? "Telemetry: live from the game" + acts
                : ts == "passphrase" ? (TelemetryLink.PassSource == "none" ? "Telemetry: no passphrase found (Options > Comms > Game Telemetry)" : "Telemetry: the game refused the passphrase (" + TelemetryLink.PassSource + ")")
                : ts == "unavailable" ? (TelemetryLink.PassSource == "none" ? "Telemetry: not on (set Game Telemetry to Yes in Options > Comms)" : "Telemetry: the game is not serving it")
                : ts == "connecting" ? "Telemetry: connecting" : "Telemetry: off (game not running)";
            status5.Text = Sticks.Status;
            autoFix.Checked = App.Config.AutoFixSticks;
            testMode.Checked = App.Config.TestMode;
            gameActs.Checked = App.Config.GameActions;
            afterburnerItem.Checked = AutoAfterburner.Enabled;
            recordItem.Checked = Recorder.Running;
            recordItem.Text = Recorder.Running ? ("Recording session: " + Recorder.Frames + " frames (click to stop)") : "Record session (Scroll Lock = capture burst)";
            using (RegistryKey registryKey = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Run"))
            {
                autostart.Checked = registryKey != null && registryKey.GetValue("VerseDeckLink") != null;
            }
        }

        private void ToggleAutostart()
        {
            using (RegistryKey registryKey = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Run", true))
            {
                if (registryKey != null)
                {
                    if (registryKey.GetValue("VerseDeckLink") != null)
                    {
                        registryKey.DeleteValue("VerseDeckLink", false);
                    }
                    else
                    {
                        registryKey.SetValue("VerseDeckLink", "\"" + Application.ExecutablePath + "\"");
                    }
                }
            }
        }

        private void PickFolder()
        {
            using (FolderBrowserDialog folderBrowserDialog = new FolderBrowserDialog())
            {
                folderBrowserDialog.Description = "Choose the Star Citizen folder that contains Game.log (for example ...\\StarCitizen\\LIVE).";
                folderBrowserDialog.SelectedPath = (Directory.Exists(App.Config.GameFolder) ? App.Config.GameFolder : "");
                if (folderBrowserDialog.ShowDialog() == DialogResult.OK)
                {
                    App.Config.GameFolder = folderBrowserDialog.SelectedPath;
                    App.Config.Save();
                    Balloon(File.Exists(Path.Combine(folderBrowserDialog.SelectedPath, "Game.log")) ? "Game.log found." : "There is no Game.log in that folder yet. It appears after the game has run once.");
                }
            }
        }

        private void Balloon(string text)
        {
            try
            {
                icon.ShowBalloonTip(4000, "Verse Deck Link", text, ToolTipIcon.None);
            }
            catch
            {
            }
        }

        private static void Open(string exe, string args)
        {
            try
            {
                Process.Start(exe, args);
            }
            catch (Exception ex)
            {
                App.Log("open: " + ex.Message);
            }
        }

        private static Icon MakeIcon()
        {
            using (Bitmap bitmap = new Bitmap(32, 32))
            {
                using (Graphics graphics = Graphics.FromImage(bitmap))
                {
                    graphics.SmoothingMode = SmoothingMode.AntiAlias;
                    graphics.Clear(Color.Transparent);
                    using (Pen pen = new Pen(Color.FromArgb(53, 214, 255), 3f))
                    {
                        graphics.DrawArc(pen, 3, 3, 26, 26, 270, 90);
                        graphics.DrawArc(pen, 3, 3, 26, 26, 90, 90);
                    }
                    using (Brush brush = new SolidBrush(Color.White))
                    {
                        graphics.FillPolygon(brush, new PointF[4]
                        {
                            new PointF(16f, 8f),
                            new PointF(22f, 23f),
                            new PointF(16f, 19.5f),
                            new PointF(10f, 23f)
                        });
                    }
                }
                return Icon.FromHandle(bitmap.GetHicon());
            }
        }
    }

    // ------------------------------------------------------------------ housekeeping
    internal static class Housekeeping
    {
        private static System.Threading.Timer timer;

        private static int busy;

        private static int ticks;

        public static void Start()
        {
            timer = new System.Threading.Timer(Tick, null, 200, 400);
        }

        private static void Tick(object state)
        {
            if (Interlocked.Exchange(ref busy, 1) == 1)
            {
                return;
            }
            try
            {
                ticks++;
                if (ticks % 2 == 0 && App.Game.Refresh())
                {
                    App.Server.BroadcastGame();
                }
                if (ticks % 12 == 0 && App.Game.Running)
                {
                    string text = App.Game.RunningGameFolder();
                    if (text != null && !string.Equals(text.TrimEnd('\\'), App.Config.GameFolder.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase) && File.Exists(Path.Combine(text, "Game.log")))
                    {
                        App.Log("game folder detected: " + text);
                        App.Config.GameFolder = text;
                        App.Config.Save();
                    }
                }
                if (App.Tail.Poll())
                {
                    App.Server.BroadcastLog();
                }
                if (ticks % 5 == 0)
                {
                    bool flag = App.Binds.Changed();
                    if (flag)
                    {
                        App.Binds.Reload();
                    }
                    if (flag || App.Deck.Changed())
                    {
                        App.Deck.Reload();
                        App.Server.BroadcastDeck();
                    }
                    App.Input.ReleaseStale();
                    Sticks.Poll();
                }
            }
            catch (Exception ex)
            {
                App.Log("tick: " + ex.Message);
            }
            finally
            {
                Interlocked.Exchange(ref busy, 0);
            }
        }
    }
}
