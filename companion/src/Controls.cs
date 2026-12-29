// Controls: hotkeys, and helpers that act on what the sticks are doing.
//
// The backbone is a list of commands. A feature registers its commands (an id, a label, what to do), and
// the player gives each one a hotkey in the Controls window (tray menu). A hotkey is either
//   * a keyboard combo, caught before the game sees it (Ctrl/Alt/Shift do reach the game; F13 to F24 leave
//     no trace at all), or
//   * a stick button, read next to the game, so the game still gets the button as well.
// Hotkeys and feature settings live in controls.json in the settings folder.
//
// Chat commands: a hotkey types a command into game chat (Show location, for Verse Guide).
//
// First feature: auto afterburner. While the chosen stick axis is pushed past a set point it holds the
// game's afterburner key, and lets go once the stick comes back below a lower point.

using System;
using System.Collections.Generic;
using System.IO;
using System.Media;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using System.Xml;

namespace VerseDeckLink
{
    static class ControlHub
    {
        public class Command
        {
            public string Id, Label;
            public Action Run;
        }

        public static readonly List<Command> Commands = new List<Command>();
        static readonly Dictionary<string, string> binds = new Dictionary<string, string>(StringComparer.Ordinal);
        static readonly object gate = new object();
        static HotkeyWindow window;
        static readonly List<int> registered = new List<int>();

        /// <summary>While the Controls window waits for a stick button, presses go here instead of running commands.</summary>
        public static volatile Action<string> CaptureJoy;

        static string FilePath { get { return Path.Combine(App.DataDir, "controls.json"); } }

        public static void Register(string id, string label, Action run)
        {
            Command c = new Command(); c.Id = id; c.Label = label; c.Run = run;
            Commands.Add(c);
        }

        public static void Start()
        {
            AutoAfterburner.Init();
            ChatCommands.Init();
            Load();
            StickInput.Start();
        }

        // ------------------------------------------------------------ settings file
        static void Load()
        {
            try
            {
                if (!File.Exists(FilePath)) { Save(); return; }
                Dictionary<string, object> d = App.Json().Deserialize<Dictionary<string, object>>(File.ReadAllText(FilePath));
                Dictionary<string, object> hk = d.ContainsKey("hotkeys") ? d["hotkeys"] as Dictionary<string, object> : null;
                lock (gate)
                {
                    binds.Clear();
                    if (hk != null) foreach (KeyValuePair<string, object> kv in hk)
                        {
                            string spec = Convert.ToString(kv.Value);
                            if (Hotkey.Parse(spec) != null) binds[kv.Key] = spec;
                        }
                }
                if (d.ContainsKey("afterburner")) AutoAfterburner.Load(d["afterburner"] as Dictionary<string, object>);
            }
            catch (Exception e) { App.Log("controls: " + e.Message); }
        }

        public static void Save()
        {
            try
            {
                Dictionary<string, object> d = new Dictionary<string, object>();
                Dictionary<string, object> hk = new Dictionary<string, object>();
                lock (gate) foreach (KeyValuePair<string, string> kv in binds) hk[kv.Key] = kv.Value;
                d["hotkeys"] = hk;
                d["afterburner"] = AutoAfterburner.Settings();
                File.WriteAllText(FilePath, App.Json().Serialize(d));
            }
            catch (Exception e) { App.Log("controls save: " + e.Message); }
        }

        // ------------------------------------------------------------ hotkeys
        public static string BindOf(string id) { lock (gate) { string s; return binds.TryGetValue(id, out s) ? s : null; } }

        /// <summary>The command that already has this hotkey, other than `id`. Null when free.</summary>
        public static Command Holder(string spec, string id)
        {
            Hotkey want = Hotkey.Parse(spec);
            if (want == null) return null;
            lock (gate)
                foreach (KeyValuePair<string, string> kv in binds)
                    if (kv.Key != id && want.Same(Hotkey.Parse(kv.Value))) return Find(kv.Key);
            return null;
        }

        /// <summary>Sets (or with null clears) a command's hotkey and saves. Call on the UI thread.
        /// Returns an error when Windows refuses the keyboard combo (another program holds it).</summary>
        public static string SetBind(string id, string spec)
        {
            lock (gate)
            {
                if (spec == null) binds.Remove(id); else binds[id] = spec;
                if (spec != null) foreach (string other in new List<string>(binds.Keys))
                        if (other != id && Hotkey.Parse(spec).Same(Hotkey.Parse(binds[other]))) binds.Remove(other);
            }
            Save();
            App.Log("hotkey: " + id + " = " + (spec == null ? "none" : Hotkey.Parse(spec).Describe()));
            List<string> failed = ApplyKeyboard();
            return failed.Contains(id) ? "Windows would not take " + Hotkey.Parse(spec).Describe() + ": another program already uses it." : null;
        }

        public static Command Find(string id)
        {
            foreach (Command c in Commands) if (c.Id == id) return c;
            return null;
        }

        /// <summary>Gives the keyboard hotkeys a window to arrive at. Call once, on the UI thread.</summary>
        public static void AttachWindow()
        {
            if (window != null) return;
            window = new HotkeyWindow();
            List<string> failed = ApplyKeyboard();
            if (failed.Count > 0) Tray.Notify("Some hotkeys are taken by another program: " + string.Join(", ", failed.ToArray()) + ". Change them under Controls and hotkeys.");
        }

        /// <summary>(Re)registers every keyboard hotkey. Returns the ids Windows refused. UI thread only.</summary>
        public static List<string> ApplyKeyboard()
        {
            List<string> failed = new List<string>();
            if (window == null) return failed;
            foreach (int r in registered) HotkeyWindow.UnregisterHotKey(window.Handle, r);
            registered.Clear();
            List<HotkeyWindow.Entry> table = new List<HotkeyWindow.Entry>();
            lock (gate)
            {
                for (int i = 0; i < Commands.Count; i++)
                {
                    string spec;
                    if (!binds.TryGetValue(Commands[i].Id, out spec)) continue;
                    Hotkey h = Hotkey.Parse(spec);
                    if (h == null || h.Joy) continue;
                    int hid = i + 1;
                    if (HotkeyWindow.RegisterHotKey(window.Handle, hid, h.Mods | 0x4000, (uint)h.Key))
                    {
                        registered.Add(hid);
                        table.Add(new HotkeyWindow.Entry { Id = hid, Mods = h.Mods, Vk = (int)h.Key });
                    }
                    else { failed.Add(Commands[i].Id); App.Log("hotkey: Windows refused " + h.Describe() + " for " + Commands[i].Id); }
                }
            }
            HotkeyWindow.Table = table.ToArray();
            return failed;
        }

        /// <summary>Lets go of every keyboard hotkey while the Controls window listens for a new combo.</summary>
        public static void SuspendKeyboard()
        {
            if (window == null) return;
            HotkeyWindow.Table = new HotkeyWindow.Entry[0];
            foreach (int r in registered) HotkeyWindow.UnregisterHotKey(window.Handle, r);
            registered.Clear();
        }

        internal static void FireKeyboard(int hid, string from)
        {
            if (hid < 1 || hid > Commands.Count) return;
            Run(Commands[hid - 1], from + (App.Game != null && App.Game.IsFocusedNow() ? ", in game" : ""));
        }

        /// <summary>A stick button went down (called from the stick thread).</summary>
        internal static void JoyButton(string vidPid, int button)
        {
            Action<string> cap = CaptureJoy;
            string spec = Hotkey.JoySpec(vidPid, button);
            if (cap != null) { cap(spec); return; }
            Command hit = null;
            lock (gate)
                foreach (KeyValuePair<string, string> kv in binds)
                    if (kv.Value.Equals(spec, StringComparison.OrdinalIgnoreCase)) { hit = Find(kv.Key); break; }
            if (hit != null) Run(hit, "stick");
        }

        public static bool AnyJoyBinds()
        {
            lock (gate) foreach (string s in binds.Values) if (s.StartsWith("joy:", StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        static void Run(Command c, string from)
        {
            App.Log("hotkey (" + from + "): " + c.Id);
            try { c.Run(); } catch (Exception e) { App.Log("hotkey " + c.Id + ": " + e.Message); }
        }
    }

    /// <summary>One hotkey: "kb:ctrl+alt+F9" (Windows key names) or "joy:044F:042A:12" (stick VID:PID, button).</summary>
    class Hotkey
    {
        public bool Joy;
        public uint Mods;           // MOD_ALT 1, MOD_CONTROL 2, MOD_SHIFT 4, MOD_WIN 8
        public Keys Key;
        public string VidPid;
        public int Button;

        public static string JoySpec(string vidPid, int button) { return "joy:" + vidPid + ":" + button; }

        public static string KeySpec(Keys mods, Keys key)
        {
            StringBuilder sb = new StringBuilder("kb:");
            if ((mods & Keys.Control) != 0) sb.Append("ctrl+");
            if ((mods & Keys.Alt) != 0) sb.Append("alt+");
            if ((mods & Keys.Shift) != 0) sb.Append("shift+");
            sb.Append(key.ToString());
            return sb.ToString();
        }

        public static Hotkey Parse(string spec)
        {
            if (string.IsNullOrEmpty(spec)) return null;
            Hotkey h = new Hotkey();
            Match j = Regex.Match(spec, @"^joy:([0-9A-Fa-f]{4}:[0-9A-Fa-f]{4}):(\d{1,2})$");
            if (j.Success)
            {
                h.Joy = true; h.VidPid = j.Groups[1].Value.ToUpperInvariant(); h.Button = int.Parse(j.Groups[2].Value);
                return h.Button >= 1 && h.Button <= 32 ? h : null;
            }
            if (!spec.StartsWith("kb:")) return null;
            string[] parts = spec.Substring(3).Split('+');
            for (int i = 0; i < parts.Length - 1; i++)
            {
                switch (parts[i].ToLowerInvariant())
                {
                    case "alt": h.Mods |= 1; break;
                    case "ctrl": h.Mods |= 2; break;
                    case "shift": h.Mods |= 4; break;
                    case "win": h.Mods |= 8; break;
                    default: return null;
                }
            }
            Keys k;
            if (!Enum.TryParse(parts[parts.Length - 1], true, out k) || k == Keys.None) return null;
            h.Key = k;
            return h;
        }

        public bool Same(Hotkey o)
        {
            if (o == null || o.Joy != Joy) return false;
            return Joy ? o.VidPid == VidPid && o.Button == Button : o.Mods == Mods && o.Key == Key;
        }

        public string Describe()
        {
            if (Joy) return StickInput.NameOf(VidPid) + ", button " + Button;
            StringBuilder sb = new StringBuilder();
            if ((Mods & 2) != 0) sb.Append("Ctrl+");
            if ((Mods & 1) != 0) sb.Append("Alt+");
            if ((Mods & 4) != 0) sb.Append("Shift+");
            if ((Mods & 8) != 0) sb.Append("Win+");
            sb.Append(KeyName(Key));
            return sb.ToString();
        }

        static string KeyName(Keys k)
        {
            if (k >= Keys.D0 && k <= Keys.D9) return ((int)(k - Keys.D0)).ToString();
            if (k >= Keys.NumPad0 && k <= Keys.NumPad9) return "Num " + (int)(k - Keys.NumPad0);
            switch (k)
            {
                case Keys.Next: return "PgDn";
                case Keys.Prior: return "PgUp";
                case Keys.OemMinus: return "-";
                case Keys.Oemplus: return "=";
                case Keys.OemOpenBrackets: return "[";
                case Keys.OemCloseBrackets: return "]";
                case Keys.OemSemicolon: return ";";
                case Keys.OemQuotes: return "'";
                case Keys.Oemcomma: return ",";
                case Keys.OemPeriod: return ".";
                case Keys.OemQuestion: return "/";
                case Keys.OemPipe: return "\\";
                case Keys.Oemtilde: return "`";
                case Keys.Multiply: return "Num *";
                case Keys.Add: return "Num +";
                case Keys.Subtract: return "Num -";
                case Keys.Divide: return "Num /";
                case Keys.Decimal: return "Num .";
            }
            return k.ToString();
        }

        /// <summary>The key as Star Citizen names it ("f9", "np_1"), or null when there is no match.</summary>
        string ScKey()
        {
            Keys k = Key;
            if (k >= Keys.A && k <= Keys.Z) return k.ToString().ToLowerInvariant();
            if (k >= Keys.D0 && k <= Keys.D9) return ((int)(k - Keys.D0)).ToString();
            if (k >= Keys.F1 && k <= Keys.F12) return "f" + ((int)(k - Keys.F1) + 1);
            if (k >= Keys.NumPad0 && k <= Keys.NumPad9) return "np_" + (int)(k - Keys.NumPad0);
            switch (k)
            {
                case Keys.Insert: return "insert"; case Keys.Delete: return "delete"; case Keys.Home: return "home";
                case Keys.End: return "end"; case Keys.Prior: return "pgup"; case Keys.Next: return "pgdn";
                case Keys.Up: return "up"; case Keys.Down: return "down"; case Keys.Left: return "left"; case Keys.Right: return "right";
                case Keys.Space: return "space"; case Keys.Enter: return "enter"; case Keys.Tab: return "tab"; case Keys.Back: return "backspace";
                case Keys.OemMinus: return "minus"; case Keys.Oemplus: return "equals"; case Keys.OemOpenBrackets: return "lbracket";
                case Keys.OemCloseBrackets: return "rbracket"; case Keys.OemSemicolon: return "semicolon"; case Keys.OemQuotes: return "apostrophe";
                case Keys.Oemcomma: return "comma"; case Keys.OemPeriod: return "period"; case Keys.OemQuestion: return "slash";
                case Keys.OemPipe: return "backslash"; case Keys.Oemtilde: return "grave";
                case Keys.Multiply: return "np_multiply"; case Keys.Add: return "np_add"; case Keys.Subtract: return "np_subtract";
                case Keys.Divide: return "np_divide"; case Keys.Decimal: return "np_period";
            }
            return null;
        }

        /// <summary>True when Star Citizen (defaults or your rebinds) already uses this keyboard combo,
        /// with either the left or right Ctrl/Alt/Shift.</summary>
        public bool GameUses()
        {
            if (Joy || App.Binds == null) return false;
            string key = ScKey();
            if (key == null) return false;
            HashSet<string> used = App.Binds.UsedCombos();
            List<List<string>> sets = new List<List<string>> { new List<string> { key } };
            string[][] mods = { new[] { "lalt", "ralt" }, new[] { "lctrl", "rctrl" }, new[] { "lshift", "rshift" } };
            for (int m = 0; m < 3; m++)
            {
                if ((Mods & (1u << m)) == 0) continue;
                List<List<string>> next = new List<List<string>>();
                foreach (List<string> s in sets) foreach (string side in mods[m]) { List<string> n = new List<string>(s); n.Add(side); next.Add(n); }
                sets = next;
            }
            foreach (List<string> s in sets) if (used.Contains(Binds.Normalise(string.Join("+", s.ToArray())))) return true;
            return false;
        }
    }

    /// <summary>
    /// Receives the keyboard hotkeys. Message-only window on the UI thread, plus a low-level keyboard hook.
    /// WM_HOTKEY does not arrive while the game is in front, so the hook does the work: it sees keys before the
    /// game, spots a hotkey combo, keeps that key (down and up) from the game and fires the command. WM_HOTKEY stays as
    /// the fallback.
    ///   * The hook has its own thread: Windows silently drops a hook that answers too slowly, and the UI thread can
    ///     be busy. It is also set again every 20 s, in case it was dropped anyway.
    ///   * Keys sent by other software (Stream Deck, voice apps, macro pads) count like real keys. Only the keys this
    ///     app sends itself are skipped; they carry Native.OWN_TAG.
    ///   * Ctrl/Alt/Shift go down before the combo is known, so the game does see those. They are let go for the
    ///     game as soon as the combo matches. A hotkey without them (F13 to F24) shows the game nothing at all.
    /// </summary>
    class HotkeyWindow : NativeWindow
    {
        [DllImport("user32.dll", SetLastError = true)] public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mods, uint vk);
        [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr hWnd, int id);

        public struct Entry { public int Id; public uint Mods; public int Vk; }
        /// <summary>The combos to watch for; replaced whole (never edited) so the hook can read it without a lock.</summary>
        public static volatile Entry[] Table = new Entry[0];

        delegate IntPtr HookProc(int code, IntPtr wParam, IntPtr lParam);
        [StructLayout(LayoutKind.Sequential)] struct KBDLLHOOKSTRUCT { public uint vkCode, scanCode, flags, time; public IntPtr extra; }
        [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam, lParam; public uint time; public int x, y; }
        [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, HookProc proc, IntPtr mod, uint thread);
        [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
        [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool PostThreadMessage(uint thread, int msg, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr hWnd, uint min, uint max);
        [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr hWnd, IntPtr id, uint ms, IntPtr proc);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);

        const int WM_HOTKEY = 0x0312, WM_TIMER = 0x0113, WM_FIRE = 0x8000 + 41, WM_LETGO = 0x8000 + 42;
        static HookProc proc;          // kept alive: the hook calls it for as long as the app runs
        static IntPtr hook = IntPtr.Zero;
        static IntPtr target;
        static uint hookThread;

        // Only touched on the hook thread.
        static readonly bool[] eaten = new bool[256];     // keys whose down we kept from the game: keep their up too
        static readonly uint[] eatenAt = new uint[256];
        static readonly bool[] modDown = new bool[256];   // Ctrl/Alt/Shift/Win held by the player or other software (not by us)
        static readonly bool[] letGo = new bool[256];     // of those, the ones already let go for the game

        public HotkeyWindow()
        {
            CreateParams cp = new CreateParams();
            cp.Parent = new IntPtr(-3); // HWND_MESSAGE
            CreateHandle(cp);
            target = Handle;
            Thread t = new Thread(HookLoop) { IsBackground = true, Name = "hotkeys", Priority = ThreadPriority.Highest };
            t.Start();
        }

        static void HookLoop()
        {
            hookThread = GetCurrentThreadId();
            proc = OnKey;
            hook = SetWindowsHookEx(13 /* WH_KEYBOARD_LL */, proc, GetModuleHandle(null), 0);
            App.Log(hook == IntPtr.Zero ? "hotkey: keyboard hook failed (" + Marshal.GetLastWin32Error() + "), hotkeys only work outside the game"
                : "hotkey: keyboard hook on (hotkeys work in game)");
            SetTimer(IntPtr.Zero, IntPtr.Zero, 20000, IntPtr.Zero);
            MSG m;
            while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0)
            {
                if (m.message == WM_LETGO) LetGo();
                else if (m.message == WM_TIMER)
                {
                    IntPtr fresh = SetWindowsHookEx(13, proc, GetModuleHandle(null), 0);
                    if (fresh != IntPtr.Zero) { if (hook != IntPtr.Zero) UnhookWindowsHookEx(hook); hook = fresh; }
                }
            }
        }

        static bool Down(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }

        static uint ModOf(int vk)
        {
            switch (vk)
            {
                case 0x12: case 0xA4: case 0xA5: return 1;
                case 0x11: case 0xA2: case 0xA3: return 2;
                case 0x10: case 0xA0: case 0xA1: return 4;
                case 0x5B: case 0x5C: return 8;
            }
            return 0;
        }

        static readonly int[] modKeys = { 0x10, 0x11, 0x12, 0xA0, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5, 0x5B, 0x5C };

        static uint HeldMods()
        {
            uint mods = 0;
            foreach (int vk in modKeys)
            {
                if (!modDown[vk]) continue;
                if (!letGo[vk] && !Down(vk)) { modDown[vk] = false; continue; } // its release was missed (lock screen)
                mods |= ModOf(vk);
            }
            return mods;
        }

        /// <summary>Releases the combo's Ctrl/Alt/Shift for the game while the player still holds them. The real
        /// release later still goes through, so nothing can stay stuck.</summary>
        static void LetGo()
        {
            foreach (int vk in modKeys)
            {
                if (!modDown[vk] || letGo[vk] || ModOf(vk) == 8) continue; // a lone Win release would open the Start menu
                letGo[vk] = true;
                Native.KeyUp(vk);
            }
        }

        static IntPtr OnKey(int code, IntPtr wParam, IntPtr lParam)
        {
            if (code < 0) return CallNextHookEx(hook, code, wParam, lParam);
            KBDLLHOOKSTRUCT k = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
            if (k.extra == Native.OWN_TAG) return CallNextHookEx(hook, code, wParam, lParam);
            int msg = wParam.ToInt32(), vk = (int)(k.vkCode & 0xFF);
            bool down = msg == 0x0100 || msg == 0x0104;
            if (ModOf(vk) != 0) { modDown[vk] = down; letGo[vk] = false; }
            else if (!down)
            {
                if (eaten[vk]) { eaten[vk] = false; return new IntPtr(1); }
            }
            else
            {
                // Auto-repeat of a hotkey key: fire once, keep the rest from the game too. After a longer gap it is a
                // new press whose release was missed.
                if (eaten[vk] && k.time - eatenAt[vk] < 1500) { eatenAt[vk] = k.time; return new IntPtr(1); }
                eaten[vk] = false;
                Entry[] t = Table;
                for (int i = 0; i < t.Length; i++)
                {
                    if (t[i].Vk != vk || t[i].Mods != HeldMods()) continue;
                    eaten[vk] = true;
                    eatenAt[vk] = k.time;
                    // Run it off the hook: hooks must return fast.
                    PostMessage(target, WM_FIRE, new IntPtr(t[i].Id), new IntPtr((k.flags & 0x10) != 0 ? 1 : 0));
                    if (t[i].Mods != 0) PostThreadMessage(hookThread, WM_LETGO, IntPtr.Zero, IntPtr.Zero);
                    return new IntPtr(1);
                }
            }
            return CallNextHookEx(hook, code, wParam, lParam);
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == WM_FIRE) ControlHub.FireKeyboard(m.WParam.ToInt32(), m.LParam != IntPtr.Zero ? "key from software" : "key");
            else if (m.Msg == WM_HOTKEY) ControlHub.FireKeyboard(m.WParam.ToInt32(), "key via Windows");
            base.WndProc(ref m);
        }
    }
    // ------------------------------------------------------------------ sticks, read next to the game
    /// <summary>
    /// Reads every stick through winmm at 50 Hz while something needs it (auto afterburner, a stick hotkey,
    /// the Controls window). It only reads; the game keeps reading the sticks itself. Sticks are told apart
    /// by USB VID:PID; winmm sees the first 6 axes and 32 buttons of each.
    /// </summary>
    static class StickInput
    {
        public class Dev
        {
            public int Index;
            public string VidPid;
            public uint[] Pos = new uint[6], Min = new uint[6], Max = new uint[6];
            public int Axes;
            public uint Buttons;
        }

        public static readonly string[] AxisNames = { "X", "Y", "Z", "R", "U", "V" };

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct JOYCAPS
        {
            public ushort wMid, wPid;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szPname;
            public uint wXmin, wXmax, wYmin, wYmax, wZmin, wZmax, wNumButtons, wPeriodMin, wPeriodMax,
                wRmin, wRmax, wUmin, wUmax, wVmin, wVmax, wCaps, wMaxAxes, wNumAxes, wMaxButtons;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szRegKey;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szOEMVxD;
        }
        [StructLayout(LayoutKind.Sequential)]
        struct JOYINFOEX { public uint dwSize, dwFlags, dwXpos, dwYpos, dwZpos, dwRpos, dwUpos, dwVpos, dwButtons, dwButtonNumber, dwPOV, dwReserved1, dwReserved2; }
        [DllImport("winmm.dll", CharSet = CharSet.Unicode)] static extern int joyGetDevCapsW(IntPtr id, ref JOYCAPS caps, int size);
        [DllImport("winmm.dll")] static extern int joyGetPosEx(int id, ref JOYINFOEX info);

        static readonly object gate = new object();
        static List<Dev> devs = new List<Dev>();
        public static volatile bool WindowOpen;

        public static void Start()
        {
            Thread t = new Thread(Loop) { IsBackground = true, Name = "sticks-in", Priority = ThreadPriority.AboveNormal };
            t.Start();
        }

        /// <summary>In a ship with VTOL on a stick button: the deck's VTOL key follows that button.</summary>
        static bool VtolOnStick()
        {
            if (TelemetryLink.State != "live") return false;
            if ((DateTime.UtcNow - vtolChecked).TotalSeconds < 5) return vtolBound;
            vtolChecked = DateTime.UtcNow;
            vtolBound = false;
            foreach (KeyValuePair<string, List<string>> kv in Side().Uses)
                if (kv.Value.Contains(Vtol.Toggle) || kv.Value.Contains(Vtol.On) || kv.Value.Contains(Vtol.Off)) vtolBound = true;
            return vtolBound;
        }
        static bool vtolBound;
        static DateTime vtolChecked = DateTime.MinValue;

        static void VtolButton(string vidPid, int button)
        {
            List<string> uses = GameUses(vidPid, button);
            if (!App.Game.IsFocusedNow()) return;
            if (uses.Contains(Vtol.Toggle)) Vtol.Flipped("stick");
            else if (uses.Contains(Vtol.On)) Vtol.Sent(true);
            else if (uses.Contains(Vtol.Off)) Vtol.Sent(false);
        }

        static bool Needed() { return VtolOnStick() || AutoAfterburner.Enabled || WindowOpen || ControlHub.CaptureJoy != null || ControlHub.AnyJoyBinds(); }

        public static List<Dev> Snapshot() { lock (gate) return new List<Dev>(devs); }

        public static Dev Get(string vidPid)
        {
            lock (gate) foreach (Dev d in devs) if (d.VidPid == vidPid) return d;
            return null;
        }

        static void Loop()
        {
            Dictionary<string, uint> prevButtons = new Dictionary<string, uint>();
            DateTime lastScan = DateTime.MinValue;
            bool wasNeeded = false, lost = false;
            while (true)
            {
                try
                {
                    bool need = Needed();
                    if (!need)
                    {
                        if (wasNeeded) { AutoAfterburner.Tick(); prevButtons.Clear(); }
                        wasNeeded = false;
                        Thread.Sleep(250);
                        continue;
                    }
                    if (!wasNeeded || (DateTime.UtcNow - lastScan).TotalSeconds > 5) { Scan(lost); lastScan = DateTime.UtcNow; }
                    wasNeeded = true;
                    lost = false;
                    foreach (Dev d in Snapshot())
                    {
                        JOYINFOEX p = new JOYINFOEX();
                        p.dwSize = (uint)Marshal.SizeOf(typeof(JOYINFOEX));
                        p.dwFlags = 0xFF; // JOY_RETURNALL
                        if (joyGetPosEx(d.Index, ref p) != 0) { lost = true; continue; }
                        uint[] pos = { p.dwXpos, p.dwYpos, p.dwZpos, p.dwRpos, p.dwUpos, p.dwVpos };
                        lock (gate) { d.Pos = pos; d.Buttons = p.dwButtons; }
                        uint before;
                        bool known = prevButtons.TryGetValue(d.VidPid, out before);
                        prevButtons[d.VidPid] = p.dwButtons;
                        if (!known) continue; // first read: buttons already down are not presses
                        uint down = p.dwButtons & ~before;
                        for (int b = 0; b < 32 && down != 0; b++)
                            if ((down & (1u << b)) != 0) { down &= ~(1u << b); ControlHub.JoyButton(d.VidPid, b + 1); VtolButton(d.VidPid, b + 1); }
                    }
                    AutoAfterburner.Tick();
                }
                catch (Exception e) { App.Log("sticks-in: " + e.Message); Thread.Sleep(1000); }
                Thread.Sleep(20);
            }
        }

        // Asking winmm about the last ids (14 and 15 here) makes Windows look at every USB device again and leaves about
        // 40 registry keys open each time (seen on Windows 11 26300). So Link looks for sticks only when it may matter:
        // at the start, while the Controls window is open, and every 30 s while a stick is missing. Reading the sticks
        // already found costs nothing.
        static DateTime lastFull = DateTime.MinValue;
        static int mostSeen;

        static void Scan(bool lost)
        {
            int have = Snapshot().Count;
            double since = (DateTime.UtcNow - lastFull).TotalSeconds;
            if (lastFull != DateTime.MinValue && !(WindowOpen && since > 5) && !((lost || have < mostSeen) && since > 30)) return;
            lastFull = DateTime.UtcNow;
            List<Dev> found = new List<Dev>();
            HashSet<string> seen = new HashSet<string>();
            for (int i = 0; i < 16; i++)
            {
                JOYINFOEX p = new JOYINFOEX();
                p.dwSize = (uint)Marshal.SizeOf(typeof(JOYINFOEX));
                p.dwFlags = 0xFF;
                if (joyGetPosEx(i, ref p) != 0) continue;
                JOYCAPS c = new JOYCAPS();
                if (joyGetDevCapsW((IntPtr)i, ref c, Marshal.SizeOf(typeof(JOYCAPS))) != 0) continue;
                Dev d = new Dev();
                d.Index = i;
                d.VidPid = c.wMid.ToString("X4") + ":" + c.wPid.ToString("X4");
                if (!seen.Add(d.VidPid)) continue; // two identical sticks: only the first can be told apart
                d.Axes = (int)c.wNumAxes;
                d.Min = new uint[] { c.wXmin, c.wYmin, c.wZmin, c.wRmin, c.wUmin, c.wVmin };
                d.Max = new uint[] { c.wXmax, c.wYmax, c.wZmax, c.wRmax, c.wUmax, c.wVmax };
                d.Pos = new uint[] { p.dwXpos, p.dwYpos, p.dwZpos, p.dwRpos, p.dwUpos, p.dwVpos };
                d.Buttons = p.dwButtons;
                found.Add(d);
            }
            mostSeen = Math.Max(mostSeen, found.Count);
            lock (gate) devs = found;
        }

        /// <summary>Axis position from -1 (minimum) to +1 (maximum).</summary>
        public static double Axis(Dev d, int axis)
        {
            if (d == null || axis < 0 || axis > 5) return 0;
            uint min, max, pos;
            lock (gate) { min = d.Min[axis]; max = d.Max[axis]; pos = d.Pos[axis]; }
            if (max <= min) return 0;
            return Math.Max(-1, Math.Min(1, 2.0 * (pos - (double)min) / (max - min) - 1));
        }

        // ------------------------------------------------------------ names and game binds, from actionmaps.xml
        class GameSide
        {
            public Dictionary<string, string> Names = new Dictionary<string, string>();   // VID:PID -> short name
            public Dictionary<string, int> Instance = new Dictionary<string, int>();      // VID:PID -> js number
            public Dictionary<string, List<string>> Uses = new Dictionary<string, List<string>>(); // "js2_button12" -> actions
        }
        static GameSide side;
        static DateTime sideStamp;
        static string sidePath;

        static GameSide Side()
        {
            string p = Binds.ActionMapsPath();
            DateTime t = File.Exists(p) ? File.GetLastWriteTimeUtc(p) : DateTime.MinValue;
            lock (gate) if (side != null && t == sideStamp && p == sidePath) return side;
            GameSide g = new GameSide();
            try
            {
                if (File.Exists(p))
                {
                    XmlDocument doc = new XmlDocument();
                    using (FileStream fs = new FileStream(p, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) doc.Load(fs);
                    foreach (XmlElement o in doc.SelectNodes("//options[@type='joystick']"))
                    {
                        Match m = Regex.Match(o.GetAttribute("Product"), @"\{([0-9A-Fa-f]{4})([0-9A-Fa-f]{4})-");
                        int n;
                        if (!m.Success || !int.TryParse(o.GetAttribute("instance"), out n)) continue;
                        string vp = m.Groups[2].Value.ToUpperInvariant() + ":" + m.Groups[1].Value.ToUpperInvariant();
                        g.Names[vp] = Sticks.ShortName(o.GetAttribute("Product"));
                        g.Instance[vp] = n;
                    }
                    foreach (XmlElement a in doc.SelectNodes("//action"))
                        foreach (XmlElement rb in a.SelectNodes("rebind"))
                        {
                            string inp = rb.GetAttribute("input").Trim();
                            if (!inp.StartsWith("js")) continue;
                            List<string> l;
                            if (!g.Uses.TryGetValue(inp, out l)) g.Uses[inp] = l = new List<string>();
                            l.Add(a.GetAttribute("name"));
                        }
                }
            }
            catch (Exception e) { App.Log("sticks-in: actionmaps: " + e.Message); }
            lock (gate) { side = g; sideStamp = t; sidePath = p; }
            return g;
        }

        public static string NameOf(string vidPid)
        {
            string n;
            if (vidPid != null && Side().Names.TryGetValue(vidPid, out n) && n.Length > 0) return n;
            return "Stick " + vidPid;
        }

        /// <summary>The game actions bound to this stick button (as the game numbers the stick now).</summary>
        public static List<string> GameUses(string vidPid, int button)
        {
            GameSide g = Side();
            int n;
            List<string> l;
            if (g.Instance.TryGetValue(vidPid, out n) && g.Uses.TryGetValue("js" + n + "_button" + button, out l)) return l;
            return new List<string>();
        }

        /// <summary>The stick and axis bound to an axis action, e.g. v_strafe_longitudinal -> ("044F:042A", 1).</summary>
        public static bool AxisFor(string action, out string vidPid, out int axis)
        {
            vidPid = null; axis = -1;
            GameSide g = Side();
            foreach (KeyValuePair<string, List<string>> kv in g.Uses)
            {
                if (!kv.Value.Contains(action)) continue;
                Match m = Regex.Match(kv.Key, @"^js(\d+)_([xyz])$");
                if (!m.Success) continue;
                int n = int.Parse(m.Groups[1].Value);
                foreach (KeyValuePair<string, int> inst in g.Instance)
                    if (inst.Value == n) { vidPid = inst.Key; axis = "xyz".IndexOf(m.Groups[2].Value); return true; }
            }
            return false;
        }
    }

    // ------------------------------------------------------------------ chat commands
    static class ChatCommands
    {
        public static void Init()
        {
            ControlHub.Register("chat.showlocation", "Show location: post /showlocation in chat (Verse Guide)", () => Post("/showlocation"));
        }

        /// <summary>Types a command into game chat on the input thread (after any deck key in progress).</summary>
        public static void Post(string text)
        {
            App.Input.EnqueueWork("chat " + text, () => InputWorker.TypeInChat(text));
        }
    }

    // ------------------------------------------------------------------ auto afterburner
    static class AutoAfterburner
    {
        public static volatile bool Enabled;
        public static string Device = "";   // "" = the stick and axis bound to strafe forward/back
        public static int AxisNo = 1;       // used when Device is set: 0..5 = X Y Z R U V
        public static bool Reverse;         // forward is the axis maximum instead of its minimum
        public static int OnPct = 95, OffPct = 90, DelayMs = 150;

        /// <summary>For the Controls window: what it is doing and how far forward the stick is (0..100).</summary>
        public static volatile string Status = "off";
        public static double Forward;
        public static volatile bool Holding;

        static readonly object gate = new object();
        static List<KeyDef> pressed;
        static DateTime pastSince = DateTime.MinValue;
        static DateTime quietUntil = DateTime.MinValue;

        public static void Init()
        {
            ControlHub.Register("afterburner.toggle", "Auto afterburner: turn on or off", () => SetEnabled(!Enabled, true));
        }

        public static void Load(Dictionary<string, object> d)
        {
            if (d == null) return;
            try
            {
                if (d.ContainsKey("enabled")) Enabled = Convert.ToBoolean(d["enabled"]);
                if (d.ContainsKey("device")) Device = Convert.ToString(d["device"]) ?? "";
                if (d.ContainsKey("axis")) AxisNo = Math.Max(0, Math.Min(5, Convert.ToInt32(d["axis"])));
                if (d.ContainsKey("reverse")) Reverse = Convert.ToBoolean(d["reverse"]);
                if (d.ContainsKey("onPct")) OnPct = Math.Max(10, Math.Min(100, Convert.ToInt32(d["onPct"])));
                if (d.ContainsKey("offPct")) OffPct = Math.Max(5, Math.Min(OnPct, Convert.ToInt32(d["offPct"])));
                if (d.ContainsKey("delayMs")) DelayMs = Math.Max(0, Math.Min(2000, Convert.ToInt32(d["delayMs"])));
            }
            catch (Exception e) { App.Log("afterburner settings: " + e.Message); }
        }

        public static Dictionary<string, object> Settings()
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["enabled"] = Enabled; d["device"] = Device; d["axis"] = AxisNo; d["reverse"] = Reverse;
            d["onPct"] = OnPct; d["offPct"] = OffPct; d["delayMs"] = DelayMs;
            return d;
        }

        public static void SetEnabled(bool on, bool fromHotkey)
        {
            Enabled = on;
            if (!on) Release("turned off");
            ControlHub.Save();
            App.Log("auto afterburner " + (on ? "on" : "off"));
            if (fromHotkey) Tones.Play(on);
        }

        /// <summary>The stick and axis it watches now.</summary>
        public static bool Source(out string vidPid, out int axis)
        {
            if (!string.IsNullOrEmpty(Device)) { vidPid = Device; axis = AxisNo; return true; }
            if (StickInput.AxisFor("v_strafe_longitudinal", out vidPid, out axis)) return true;
            return false;
        }

        /// <summary>Called by the deck before it presses keys: lets go of the afterburner key so the deck's
        /// combo arrives without an extra Shift, and keeps it off for a moment.</summary>
        public static void Yield()
        {
            lock (gate)
            {
                quietUntil = DateTime.UtcNow.AddMilliseconds(400);
                if (pressed != null) Lift("deck key");
            }
        }

        /// <summary>Runs about 50 times a second on the stick thread.</summary>
        public static void Tick()
        {
            string vidPid; int axis;
            StickInput.Dev dev = null;
            double fwd = 0;
            string why = null;
            if (!Enabled) why = "off";
            else if (!Source(out vidPid, out axis)) why = "no stick: forward/back thrust is not on a stick axis; pick one";
            else if ((dev = StickInput.Get(vidPid)) == null) why = "stick not found (" + StickInput.NameOf(vidPid) + ")";
            else
            {
                double a = StickInput.Axis(dev, axis);
                fwd = Math.Max(0, Reverse ? a : -a) * 100;
                why = Blocker();
            }
            Forward = fwd;

            lock (gate)
            {
                bool holding = pressed != null;
                bool want;
                if (why != null) { want = false; pastSince = DateTime.MinValue; }
                else if (holding) want = fwd >= OffPct;
                else if (fwd >= OnPct)
                {
                    if (pastSince == DateTime.MinValue) pastSince = DateTime.UtcNow;
                    want = (DateTime.UtcNow - pastSince).TotalMilliseconds >= DelayMs;
                }
                else { want = false; pastSince = DateTime.MinValue; }

                if (want && !holding) Press(fwd);
                else if (!want && holding) Lift(why ?? "stick back " + Math.Round(fwd) + "%");
                Holding = pressed != null;
            }
            Status = why ?? (Holding ? "holding afterburner" : "ready");
        }

        /// <summary>Why it should not fire right now, or null.</summary>
        static string Blocker()
        {
            bool test = App.Config.TestMode; // test mode: any window, like deck keys
            if (!test && (App.Game == null || !App.Game.Running)) return "waiting: game not running";
            if (!test && !App.Game.IsFocusedNow()) return "waiting: game not in front";
            if (DateTime.UtcNow < quietUntil || App.Input.AnyHeld) return "paused: deck key";
            if (TelemetryLink.State == "live")
            {
                Dictionary<string, object> t = TelemetryLink.Current;
                Dictionary<string, object> me = t != null && t.ContainsKey("me") ? t["me"] as Dictionary<string, object> : null;
                Dictionary<string, object> ship = t != null && t.ContainsKey("ship") ? t["ship"] as Dictionary<string, object> : null;
                if (ship == null) return "waiting: not in a ship";
                if (me != null && me.ContainsKey("role") && Convert.ToString(me["role"]) != "pilot") return "waiting: not in the pilot seat";
                if (ship.ContainsKey("landed") && Convert.ToBoolean(ship["landed"])) return "waiting: landed";
                Dictionary<string, object> qt = ship.ContainsKey("qt") ? ship["qt"] as Dictionary<string, object> : null;
                string q = qt != null && qt.ContainsKey("state") ? Convert.ToString(qt["state"]) : "";
                if (q == "aligning" || q == "traveling") return "waiting: quantum travel";
            }
            return null;
        }

        static void Press(double fwd)
        {
            List<KeyDef> combo = Keys2.Combo(App.Binds.Resolve("v_afterburner", ""));
            if (combo == null) { Status = "afterburner has no key in the game"; return; }
            App.Log("auto afterburner: on at " + Math.Round(fwd) + "%");
            foreach (KeyDef k in combo) Keys2.Send(k, true);
            pressed = combo;
        }

        static void Lift(string why)
        {
            List<KeyDef> combo = pressed;
            pressed = null;
            Holding = false;
            if (combo == null) return;
            for (int i = combo.Count - 1; i >= 0; i--) Keys2.Send(combo[i], false);
            App.Log("auto afterburner: off (" + why + ")");
        }

        public static void Release(string why) { lock (gate) Lift(why); }
    }

    /// <summary>Two short notes for a toggle: rising for on, falling for off. Heard over a fullscreen game.</summary>
    static class Tones
    {
        static byte[] on, off;

        public static void Play(bool up)
        {
            try
            {
                if (on == null) { on = Wav(660, 990); off = Wav(990, 660); }
                SoundPlayer p = new SoundPlayer(new MemoryStream(up ? on : off));
                p.Play();
            }
            catch (Exception e) { App.Log("tone: " + e.Message); }
        }

        static byte[] Wav(double f1, double f2)
        {
            const int rate = 22050;
            int each = rate * 70 / 1000, gap = rate * 25 / 1000, n = each * 2 + gap;
            MemoryStream ms = new MemoryStream();
            BinaryWriter w = new BinaryWriter(ms);
            w.Write(Encoding.ASCII.GetBytes("RIFF")); w.Write(36 + n * 2); w.Write(Encoding.ASCII.GetBytes("WAVEfmt "));
            w.Write(16); w.Write((short)1); w.Write((short)1); w.Write(rate); w.Write(rate * 2); w.Write((short)2); w.Write((short)16);
            w.Write(Encoding.ASCII.GetBytes("data")); w.Write(n * 2);
            for (int i = 0; i < n; i++)
            {
                double s = 0;
                int j = i < each ? i : i - each - gap;
                if (i < each || i >= each + gap)
                {
                    double f = i < each ? f1 : f2;
                    double env = Math.Min(1, Math.Min(j, each - j) / (rate * 0.008));
                    s = Math.Sin(2 * Math.PI * f * j / rate) * env * 0.3;
                }
                w.Write((short)(s * short.MaxValue));
            }
            w.Flush();
            return ms.ToArray();
        }
    }
}
