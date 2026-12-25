// Stick guard: keeps the joystick binds in actionmaps.xml with the right device.
//
// Star Citizen numbers joysticks js1..js8 in the order Windows hands them over, and that order changes
// when devices change. The binds stay under the old numbers, so a stick suddenly drives nothing (or the
// wrong things). Loading a saved control profile in game can also wipe binds.
//
// This keeps a record of every joystick bind per device, by the device's name rather than its number
// (sticks\<channel>.json in the settings folder). From it, it:
//   * checks that Windows sees each stick,
//   * reads the order the game picked at launch from Game.log ("Connected joystickN: ...") and warns at once
//     when a stick's binds sit under another number,
//   * after the game exits (it saves actionmaps.xml then), moves the binds back to the right number,
//     puts back binds that were wiped, and re-adds the deck's own keys. The old file is backed up first.
//   * keeps every channel (LIVE, PTU, EPTU) in step: when the game reports an order at launch, the channels
//     that aren't running get it at once, and before launch it reads the order the game will pick from
//     DirectInput and fixes all channels whenever Windows renumbers the sticks.
// When nothing is wrong after a session, the record is refreshed, so rebinding in game is kept.

using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml;

namespace VerseDeckLink
{
    static class Sticks
    {
        // ------------------------------------------------------------ record
        public class Dev
        {
            public string Product = "";
            public int Instance;
            public List<string> Binds = new List<string>();                      // "map|action|suffix"
            public Dictionary<string, Dictionary<string, object>> Extra = new Dictionary<string, Dictionary<string, object>>();
            public List<string> Options = new List<string>();                    // per-device option lines (invert ...)

            public List<string> Real()
            {
                List<string> r = new List<string>();
                foreach (string b in Binds) if (Suffix(b).Trim().Length > 0) r.Add(b);
                return r;
            }
            public bool IsStick { get { return Real().Count >= 5; } }
            public string Name { get { return ShortName(Product); } }
        }

        public class Record
        {
            public string Taken = "";
            public List<Dev> Devices = new List<Dev>();
            public List<string> DeckKeys = new List<string>();
        }

        static string Suffix(string bind) { int i = bind.LastIndexOf('|'); return i < 0 ? "" : bind.Substring(i + 1); }

        public static string ShortName(string product)
        {
            string s = Regex.Replace(product ?? "", @"\s*\{[0-9A-Fa-f-]+\}\s*$", "").Trim();
            Match m = Regex.Match(s, @"^Joystick \((.*)\)$");
            return m.Success ? m.Groups[1].Value : s;
        }

        static string Channel(string folder) { return new DirectoryInfo(folder.TrimEnd('\\')).Name; }
        static string RecordPathFor(string folder) { return Path.Combine(App.DataDir, "sticks", Channel(folder) + ".json"); }
        public static string RecordPath { get { return RecordPathFor(App.Config.GameFolder); } }
        static string MapsFor(string folder) { return Path.Combine(folder, @"user\client\0\Profiles\default\actionmaps.xml"); }

        public static Record LoadRecord() { return LoadRecord(App.Config.GameFolder); }

        static Record LoadRecord(string folder)
        {
            string path = RecordPathFor(folder);
            try
            {
                if (!File.Exists(path)) return null;
                Dictionary<string, object> d = App.Json().Deserialize<Dictionary<string, object>>(File.ReadAllText(path));
                Record r = new Record();
                r.Taken = d.ContainsKey("taken") ? Convert.ToString(d["taken"]) : "";
                foreach (object o in (ArrayList)d["devices"])
                {
                    Dictionary<string, object> x = (Dictionary<string, object>)o;
                    Dev dev = new Dev();
                    dev.Product = Convert.ToString(x["product"]);
                    dev.Instance = Convert.ToInt32(x["instance"]);
                    foreach (object b in (ArrayList)x["binds"]) dev.Binds.Add(Convert.ToString(b));
                    if (x.ContainsKey("options")) foreach (object b in (ArrayList)x["options"]) dev.Options.Add(Convert.ToString(b));
                    if (x.ContainsKey("extra"))
                        foreach (KeyValuePair<string, object> kv in (Dictionary<string, object>)x["extra"])
                            dev.Extra[kv.Key] = (Dictionary<string, object>)kv.Value;
                    r.Devices.Add(dev);
                }
                if (d.ContainsKey("deckKeys")) foreach (object b in (ArrayList)d["deckKeys"]) r.DeckKeys.Add(Convert.ToString(b));
                return r;
            }
            catch (Exception e) { App.Log("sticks: record unreadable (" + e.Message + ")"); return null; }
        }

        static void SaveRecord(Record r) { SaveRecord(r, App.Config.GameFolder); }

        static void SaveRecord(Record r, string folder)
        {
            List<object> devs = new List<object>();
            foreach (Dev d in r.Devices)
            {
                Dictionary<string, object> x = new Dictionary<string, object>();
                x["product"] = d.Product;
                x["instance"] = d.Instance;
                x["binds"] = d.Binds;
                x["options"] = d.Options;
                Dictionary<string, object> extra = new Dictionary<string, object>();
                foreach (KeyValuePair<string, Dictionary<string, object>> kv in d.Extra) extra[kv.Key] = kv.Value;
                x["extra"] = extra;
                devs.Add(x);
            }
            Dictionary<string, object> root = new Dictionary<string, object>();
            root["taken"] = r.Taken;
            root["file"] = MapsFor(folder);
            root["devices"] = devs;
            root["deckKeys"] = r.DeckKeys;
            string path = RecordPathFor(folder);
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(path, App.Json().Serialize(root));
        }

        // ------------------------------------------------------------ actionmaps.xml
        class FileModel
        {
            public XmlDocument Doc;
            public XmlElement Profile;
            public Dictionary<int, XmlElement> Options = new Dictionary<int, XmlElement>();
            public Dictionary<int, string> Product = new Dictionary<int, string>();
            public Dictionary<int, HashSet<string>> At = new Dictionary<int, HashSet<string>>();
            public List<XmlElement> JsRebinds = new List<XmlElement>();
            public DateTime Written;

            public HashSet<string> BindsAt(int n)
            {
                HashSet<string> s;
                return At.TryGetValue(n, out s) ? s : new HashSet<string>();
            }
        }

        static readonly Regex JsInput = new Regex(@"^js(\d+)_(.*)$", RegexOptions.Singleline);

        static FileModel Read(string file)
        {
            FileModel m = new FileModel();
            m.Doc = new XmlDocument();
            using (FileStream fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) m.Doc.Load(fs);
            m.Written = File.GetLastWriteTimeUtc(file);
            m.Profile = (m.Doc.SelectSingleNode("/ActionMaps/ActionProfiles[@profileName='default']") ?? m.Doc.SelectSingleNode("/ActionMaps/ActionProfiles")) as XmlElement;
            if (m.Profile == null) throw new Exception("unexpected layout");
            foreach (XmlElement o in m.Profile.SelectNodes("options[@type='joystick']"))
            {
                int n;
                if (!int.TryParse(o.GetAttribute("instance"), out n)) continue;
                m.Options[n] = o;
                string p = o.GetAttribute("Product");
                if (p.Length > 0) m.Product[n] = p;
            }
            foreach (XmlElement am in m.Profile.SelectNodes("actionmap"))
                foreach (XmlElement a in am.SelectNodes("action"))
                    foreach (XmlElement rb in a.SelectNodes("rebind"))
                    {
                        Match x = JsInput.Match(rb.GetAttribute("input"));
                        if (!x.Success) continue;
                        int n = int.Parse(x.Groups[1].Value);
                        if (!m.At.ContainsKey(n)) m.At[n] = new HashSet<string>();
                        m.At[n].Add(am.GetAttribute("name") + "|" + a.GetAttribute("name") + "|" + x.Groups[2].Value);
                        m.JsRebinds.Add(rb);
                    }
            return m;
        }

        static Record Snapshot(FileModel m) { return Snapshot(m, null); }

        /// <summary>`deckKeys` null: take the deck's keys from the loaded deck (the current channel only).</summary>
        static Record Snapshot(FileModel m, List<string> deckKeys)
        {
            Record r = new Record();
            r.Taken = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
            foreach (KeyValuePair<int, string> kv in m.Product)
            {
                Dev d = new Dev();
                d.Product = kv.Value;
                d.Instance = kv.Key;
                d.Binds = new List<string>(m.BindsAt(kv.Key));
                d.Binds.Sort(StringComparer.Ordinal);
                foreach (XmlNode c in m.Options[kv.Key].ChildNodes) if (c is XmlElement) d.Options.Add(c.OuterXml);
                r.Devices.Add(d);
            }
            foreach (XmlElement rb in m.JsRebinds)
            {
                Match x = JsInput.Match(rb.GetAttribute("input"));
                int n = int.Parse(x.Groups[1].Value);
                Dev d = r.Devices.Find(delegate (Dev v) { return v.Instance == n; });
                if (d == null || rb.Attributes.Count < 2) continue;
                XmlElement a = (XmlElement)rb.ParentNode, am = (XmlElement)a.ParentNode;
                Dictionary<string, object> extra = new Dictionary<string, object>();
                foreach (XmlAttribute at in rb.Attributes) if (at.Name != "input") extra[at.Name] = at.Value;
                d.Extra[am.GetAttribute("name") + "|" + a.GetAttribute("name") + "|" + x.Groups[2].Value] = extra;
            }
            if (deckKeys != null) r.DeckKeys.AddRange(deckKeys);
            else if (App.Deck != null)
                foreach (DeckKey k in App.Deck.All())
                    if (k.Map.Length > 0 && !string.IsNullOrEmpty(k.Bind)) r.DeckKeys.Add(k.Id);
            r.DeckKeys.Sort(StringComparer.Ordinal);
            return r;
        }

        // ------------------------------------------------------------ the game's order, from Game.log
        static readonly Regex Connected = new Regex(@"Connected joystick(\d+):\s*(.+?)\s*$");

        /// <summary>Product -> js number, as the game listed them at its last launch. Empty when not found.</summary>
        static Dictionary<string, int> LogOrder(out DateTime written) { return LogOrder(App.Config.GameFolder, out written); }

        static Dictionary<string, int> LogOrder(string folder, out DateTime written)
        {
            Dictionary<string, int> order = new Dictionary<string, int>();
            written = DateTime.MinValue;
            string log = Path.Combine(folder, "Game.log");
            try
            {
                if (!File.Exists(log)) return order;
                written = File.GetLastWriteTimeUtc(log);
                using (FileStream fs = new FileStream(log, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (StreamReader r = new StreamReader(fs, Encoding.UTF8))
                {
                    string line;
                    int n = 0;
                    while ((line = r.ReadLine()) != null && n++ < 3000)
                    {
                        Match m = Connected.Match(line);
                        if (m.Success) order[m.Groups[2].Value] = int.Parse(m.Groups[1].Value) + 1;
                    }
                }
            }
            catch (Exception e) { App.Log("sticks: Game.log: " + e.Message); }
            return order;
        }

        // ------------------------------------------------------------ Windows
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

        /// <summary>"VID:PID" of every game controller Windows has connected right now.</summary>
        static HashSet<string> WindowsSees()
        {
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < 16; i++)
            {
                JOYINFOEX p = new JOYINFOEX();
                p.dwSize = (uint)Marshal.SizeOf(typeof(JOYINFOEX));
                p.dwFlags = 0xFF;
                if (joyGetPosEx(i, ref p) != 0) continue;
                JOYCAPS c = new JOYCAPS();
                if (joyGetDevCapsW((IntPtr)i, ref c, Marshal.SizeOf(typeof(JOYCAPS))) != 0) continue;
                seen.Add(c.wMid.ToString("X4") + ":" + c.wPid.ToString("X4"));
            }
            return seen;
        }

        /// <summary>The game's product GUID starts with PPPPVVVV (product id, vendor id).</summary>
        static string VidPid(string product)
        {
            Match m = Regex.Match(product ?? "", @"\{([0-9A-Fa-f]{4})([0-9A-Fa-f]{4})-");
            return m.Success ? m.Groups[2].Value.ToUpperInvariant() + ":" + m.Groups[1].Value.ToUpperInvariant() : null;
        }

        // ------------------------------------------------------------ the order the game will pick, from DirectInput
        // The game lists joysticks in DirectInput's order (its product strings are DirectInput's name plus
        // guidProduct). Gamepads are left out: the game reads those through XInput. Checked against Game.log on
        // 2026-12-18: same four devices, same order.
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct DIDEVICEINSTANCEW
        {
            public uint dwSize;
            public Guid guidInstance, guidProduct;
            public uint dwDevType;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string tszInstanceName;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string tszProductName;
            public Guid guidFFDriver;
            public ushort wUsagePage, wUsage;
        }
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DIEnumCallback(IntPtr instance, IntPtr context);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DIEnumDevices(IntPtr self, uint devType, DIEnumCallback cb, IntPtr context, uint flags);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate uint DIRelease(IntPtr self);
        [DllImport("dinput8.dll")] static extern int DirectInput8Create(IntPtr hinst, uint version, ref Guid iid, out IntPtr di, IntPtr outer);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);

        /// <summary>Product -> js number the game would give each joystick if it started now. Null on failure.</summary>
        static Dictionary<string, int> WindowsOrder()
        {
            Guid iid = new Guid("BF798031-483A-4DA2-AA99-5D64ED369700"); // IID_IDirectInput8W
            IntPtr di;
            if (DirectInput8Create(GetModuleHandle(null), 0x0800, ref iid, out di, IntPtr.Zero) != 0 || di == IntPtr.Zero) return null;
            Dictionary<string, int> order = new Dictionary<string, int>();
            try
            {
                IntPtr vt = Marshal.ReadIntPtr(di);
                DIEnumDevices enumDevices = Marshal.GetDelegateForFunctionPointer<DIEnumDevices>(Marshal.ReadIntPtr(vt, 4 * IntPtr.Size));
                DIEnumCallback cb = delegate (IntPtr p, IntPtr ctx)
                {
                    DIDEVICEINSTANCEW d = Marshal.PtrToStructure<DIDEVICEINSTANCEW>(p);
                    if ((d.dwDevType & 0xFF) == 0x15) return 1; // DI8DEVTYPE_GAMEPAD
                    order[d.tszProductName + "  {" + d.guidProduct.ToString().ToUpperInvariant() + "}"] = order.Count + 1;
                    return 1;
                };
                int hr = enumDevices(di, 4 /* DI8DEVCLASS_GAMECTRL */, cb, IntPtr.Zero, 1 /* DIEDFL_ATTACHEDONLY */);
                GC.KeepAlive(cb);
                return hr == 0 ? order : null;
            }
            finally { Marshal.GetDelegateForFunctionPointer<DIRelease>(Marshal.ReadIntPtr(Marshal.ReadIntPtr(di), 2 * IntPtr.Size))(di); }
        }

        /// <summary>The order keyed by the record's own product strings (matched on guidProduct when the names differ).</summary>
        static Dictionary<string, int> Rekey(Dictionary<string, int> order, Record rec)
        {
            Dictionary<string, int> o = new Dictionary<string, int>();
            foreach (KeyValuePair<string, int> kv in order)
            {
                string key = kv.Key, vp = VidPid(kv.Key);
                bool exact = rec.Devices.Exists(delegate (Dev d) { return d.Product == kv.Key; });
                if (!exact && vp != null)
                {
                    List<Dev> same = rec.Devices.FindAll(delegate (Dev d) { return VidPid(d.Product) == vp; });
                    int inOrder = 0;
                    foreach (string k in order.Keys) if (VidPid(k) == vp) inOrder++;
                    if (same.Count == 1 && inOrder == 1) key = same[0].Product;
                }
                o[key] = kv.Value;
            }
            return o;
        }

        public static string OrderText(Dictionary<string, int> order)
        {
            List<KeyValuePair<string, int>> l = new List<KeyValuePair<string, int>>(order);
            l.Sort(delegate (KeyValuePair<string, int> a, KeyValuePair<string, int> b) { return a.Value.CompareTo(b.Value); });
            List<string> parts = new List<string>();
            foreach (KeyValuePair<string, int> kv in l) parts.Add("js" + kv.Value + " " + ShortName(kv.Key));
            return string.Join(", ", parts.ToArray());
        }

        // ------------------------------------------------------------ check
        public class Report
        {
            public List<string> Problems = new List<string>();
            public List<string> Fixes = new List<string>();
            public List<string> Devices = new List<string>();
            public Dictionary<int, int> Moves = new Dictionary<int, int>();
            public List<KeyValuePair<Dev, int>> Restore = new List<KeyValuePair<Dev, int>>();
            public List<KeyValuePair<Dev, int>> OptionsFor = new List<KeyValuePair<Dev, int>>();
            public Dictionary<string, int> Order;
            public bool Blocked;
            public bool NeedsFix { get { return !Blocked && (Moves.Count > 0 || Restore.Count > 0); } }

            public string Text()
            {
                StringBuilder sb = new StringBuilder();
                if (Devices.Count > 0) sb.AppendLine(string.Join("\n", Devices.ToArray()));
                if (Problems.Count == 0) sb.AppendLine("No problems found.");
                else { sb.AppendLine(); foreach (string p in Problems) sb.AppendLine("- " + p); }
                return sb.ToString().TrimEnd();
            }
        }

        /// <summary>
        /// Compares actionmaps.xml with the record. `order` is the js number each device has now (the game's
        /// launch order while it runs, otherwise what the file says).
        /// </summary>
        static Report Analyze(FileModel m, Record rec, Dictionary<string, int> order, bool live)
        {
            Report rep = new Report();
            rep.Order = order;
            HashSet<string> windows = WindowsSees();
            Dictionary<int, Dev> claimed = new Dictionary<int, Dev>();
            foreach (Dev d in rec.Devices)
            {
                List<string> real = d.Real();
                bool isVJoy = d.Product.IndexOf("vJoy", StringComparison.OrdinalIgnoreCase) >= 0;
                if (real.Count == 0 && !isVJoy) continue;
                int cur;
                bool listed = order.TryGetValue(d.Product, out cur);
                string vp = VidPid(d.Product);
                bool inWindows = vp == null || windows.Contains(vp);
                if (!inWindows) rep.Problems.Add(d.Name + " is not connected to Windows. Check its USB cable or hub.");
                if (!listed)
                {
                    rep.Devices.Add(d.Name + ": not seen by the game");
                    if (inWindows && real.Count > 0) rep.Problems.Add(d.Name + " was not listed by the game" + (live ? " at launch." : "."));
                    continue;
                }
                rep.OptionsFor.Add(new KeyValuePair<Dev, int>(d, cur));
                if (real.Count == 0) { rep.Devices.Add(d.Name + ": js" + cur); continue; }

                // Where are this device's binds now? The js number holding most of them.
                int where = -1, best = 0;
                foreach (KeyValuePair<int, HashSet<string>> kv in m.At)
                {
                    int hit = 0;
                    foreach (string b in real) if (kv.Value.Contains(b)) hit++;
                    if (hit > best || (hit == best && kv.Key == cur)) { best = hit; where = kv.Key; }
                }
                if (best * 2 < real.Count) where = -1;
                int have = best;
                string status = d.Name + ": js" + cur + ", " + have + " of " + real.Count + " binds";
                if (where > 0 && where != cur)
                {
                    Dev other;
                    if (claimed.TryGetValue(where, out other)) { rep.Blocked = true; rep.Problems.Add(d.Name + " and " + other.Name + " both match the binds on js" + where + ". Left alone; fix by hand."); }
                    claimed[where] = d;
                    rep.Moves[where] = cur;
                    status = d.Name + ": js" + cur + ", but its binds are on js" + where;
                    rep.Problems.Add("The game moved " + d.Name + " to js" + cur + ". Its binds are still on js" + where + ", so it " + (live ? "won't work this session." : "won't work."));
                    rep.Fixes.Add("Move the js" + where + " binds to js" + cur + " (" + d.Name + ")");
                }
                else if (where > 0) claimed[where] = d;
                int missing = real.Count - have;
                if (missing >= 3 && have * 4 < real.Count * 3)
                {
                    rep.Restore.Add(new KeyValuePair<Dev, int>(d, cur));
                    rep.Problems.Add(d.Name + " has lost " + missing + " of its " + real.Count + " binds.");
                    rep.Fixes.Add("Put back " + missing + " " + d.Name + " binds from the record of " + rec.Taken);
                }
                rep.Devices.Add(status);
            }
            return rep;
        }

        // ------------------------------------------------------------ fix
        static List<string> Fix(FileModel m, Record rec, Report rep)
        {
            List<string> done = new List<string>();
            // 1. Renumber: every js binding and every per-device option line follows its device.
            if (rep.Moves.Count > 0)
            {
                int top = 8;
                foreach (int n in m.At.Keys) top = Math.Max(top, n);
                foreach (int n in m.Options.Keys) top = Math.Max(top, n);
                Dictionary<int, int> perm = new Dictionary<int, int>(rep.Moves);
                HashSet<int> taken = new HashSet<int>(perm.Values);
                for (int s = 1; s <= top; s++) if (!perm.ContainsKey(s) && !taken.Contains(s)) { perm[s] = s; taken.Add(s); }
                List<int> freeT = new List<int>();
                for (int t = 1; t <= top; t++) if (!taken.Contains(t)) freeT.Add(t);
                int fi = 0;
                for (int s = 1; s <= top; s++) if (!perm.ContainsKey(s)) perm[s] = freeT[fi++];

                foreach (XmlElement rb in m.JsRebinds)
                {
                    Match x = JsInput.Match(rb.GetAttribute("input"));
                    int n = int.Parse(x.Groups[1].Value), to;
                    if (perm.TryGetValue(n, out to) && to != n) rb.SetAttribute("input", "js" + to + "_" + x.Groups[2].Value);
                }
                Dictionary<int, List<XmlNode>> kids = new Dictionary<int, List<XmlNode>>();
                foreach (KeyValuePair<int, XmlElement> kv in m.Options)
                {
                    List<XmlNode> list = new List<XmlNode>();
                    foreach (XmlNode c in kv.Value.ChildNodes) list.Add(c);
                    foreach (XmlNode c in list) kv.Value.RemoveChild(c);
                    kids[kv.Key] = list;
                }
                foreach (KeyValuePair<int, List<XmlNode>> kv in kids)
                {
                    int to = perm.ContainsKey(kv.Key) ? perm[kv.Key] : kv.Key;
                    XmlElement target = OptionsAt(m, to);
                    foreach (XmlNode c in kv.Value) target.AppendChild(c);
                }
                foreach (KeyValuePair<int, int> mv in rep.Moves) done.Add("moved the js" + mv.Key + " binds to js" + mv.Value);
            }
            // The device names on the option lines follow the order the game used last.
            foreach (KeyValuePair<string, int> kv in rep.Order)
            {
                foreach (KeyValuePair<int, XmlElement> o in m.Options)
                    if (o.Key != kv.Value && o.Value.GetAttribute("Product") == kv.Key) o.Value.RemoveAttribute("Product");
                OptionsAt(m, kv.Value).SetAttribute("Product", kv.Key);
            }
            // 2. Put back wiped binds (only where the action has no bind on that device now).
            foreach (KeyValuePair<Dev, int> r in rep.Restore)
            {
                int added = 0;
                foreach (string b in r.Key.Binds)
                {
                    string[] p = b.Split(new char[] { '|' }, 3);
                    if (p.Length < 3) continue;
                    XmlElement action = ActionEl(m, p[0], p[1]);
                    bool has = false;
                    foreach (XmlElement rb in action.SelectNodes("rebind")) if (rb.GetAttribute("input").StartsWith("js" + r.Value + "_")) has = true;
                    if (has) continue;
                    XmlElement nrb = m.Doc.CreateElement("rebind");
                    nrb.SetAttribute("input", "js" + r.Value + "_" + p[2]);
                    Dictionary<string, object> extra;
                    if (r.Key.Extra.TryGetValue(b, out extra)) foreach (KeyValuePair<string, object> kv in extra) nrb.SetAttribute(kv.Key, Convert.ToString(kv.Value));
                    action.AppendChild(nrb);
                    added++;
                }
                done.Add("put back " + added + " " + r.Key.Name + " binds");
            }
            // 3. Per-device option lines (inverted axes) that went missing.
            foreach (KeyValuePair<Dev, int> r in rep.OptionsFor)
            {
                XmlElement o = OptionsAt(m, r.Value);
                foreach (string xml in r.Key.Options)
                {
                    XmlDocumentFragment frag = m.Doc.CreateDocumentFragment();
                    try { frag.InnerXml = xml; } catch { continue; }
                    XmlElement el = frag.FirstChild as XmlElement;
                    if (el == null || o.SelectSingleNode(el.Name) != null) continue;
                    o.AppendChild(el);
                    done.Add("put back " + r.Key.Name + " setting " + el.Name);
                }
            }
            return done;
        }

        static XmlElement OptionsAt(FileModel m, int n)
        {
            XmlElement o;
            if (m.Options.TryGetValue(n, out o)) return o;
            o = m.Doc.CreateElement("options");
            o.SetAttribute("type", "joystick");
            o.SetAttribute("instance", n.ToString());
            XmlNode after = null;
            foreach (KeyValuePair<int, XmlElement> kv in m.Options) if (kv.Key < n) after = kv.Value;
            if (after != null) m.Profile.InsertAfter(o, after); else m.Profile.PrependChild(o);
            m.Options[n] = o;
            return o;
        }

        static XmlElement ActionEl(FileModel m, string map, string action)
        {
            XmlElement am = null;
            foreach (XmlElement e in m.Profile.SelectNodes("actionmap")) if (e.GetAttribute("name") == map) { am = e; break; }
            if (am == null) { am = m.Doc.CreateElement("actionmap"); am.SetAttribute("name", map); m.Profile.AppendChild(am); }
            foreach (XmlElement e in am.SelectNodes("action")) if (e.GetAttribute("name") == action) return e;
            XmlElement a = m.Doc.CreateElement("action");
            a.SetAttribute("name", action);
            am.AppendChild(a);
            return a;
        }

        // ------------------------------------------------------------ entry points
        public static string Status = "Sticks: not checked yet";
        static readonly object gate = new object();

        /// <summary>The order to judge against: the game's last launch (Game.log) when that is newer than the file.</summary>
        static Dictionary<string, int> CurrentOrder(FileModel m, bool live)
        {
            DateTime logTime;
            Dictionary<string, int> fromLog = LogOrder(out logTime);
            if (fromLog.Count > 0 && (live || logTime >= m.Written.AddMinutes(-5))) return fromLog;
            Dictionary<string, int> fromFile = new Dictionary<string, int>();
            foreach (KeyValuePair<int, string> kv in m.Product) fromFile[kv.Value] = kv.Key;
            return fromFile;
        }

        /// <summary>Checks without changing anything. Null report when there is no keybind file.</summary>
        public static Report Check(bool live, out string error)
        {
            error = null;
            lock (gate)
            {
                string file = Binds.ActionMapsPath();
                if (!File.Exists(file)) { error = "Keybind file not found: " + file; return null; }
                FileModel m;
                try { m = Read(file); } catch (Exception e) { error = "Keybind file unreadable: " + e.Message; return null; }
                Record rec = LoadRecord();
                if (rec == null)
                {
                    rec = Snapshot(m);
                    SaveRecord(rec);
                    App.Log("sticks: no record yet, saved the current binds as the record (" + RecordPath + ")");
                }
                Report rep = Analyze(m, rec, CurrentOrder(m, live), live);
                SetStatus(rep);
                return rep;
            }
        }

        static void SetStatus(Report rep)
        {
            List<string> bits = new List<string>();
            foreach (string d in rep.Devices) { int i = d.IndexOf(':'); bits.Add(i > 0 ? d.Substring(0, i).Replace(" Flightstick", "") : d); }
            Status = rep.Problems.Count == 0 ? "Sticks: OK (" + string.Join(", ", bits.ToArray()) + ")"
                : "Sticks: " + rep.Problems.Count + " problem" + (rep.Problems.Count == 1 ? "" : "s") + " (Check sticks...)";
        }

        /// <summary>Fixes what Check found and refreshes the record. Game must be closed. Returns what was done.</summary>
        public static string Repair(out bool ok)
        {
            ok = false;
            lock (gate)
            {
                App.Game.Refresh();
                if (App.Game.Running) return "Star Citizen is running. Close it first: it saves its own copy of the keybinds when it exits.";
                string file = Binds.ActionMapsPath();
                if (!File.Exists(file)) return "Keybind file not found: " + file;
                FileModel m = Read(file);
                Record rec = LoadRecord() ?? Snapshot(m);
                Report rep = Analyze(m, rec, CurrentOrder(m, false), false);
                List<string> done = new List<string>();
                if (rep.Blocked) return rep.Text();
                if (rep.NeedsFix || rep.OptionsFor.Count > 0)
                {
                    done = Fix(m, rec, rep);
                    if (done.Count > 0)
                    {
                        string backup = ActionMapsFile.Save(m.Doc, file);
                        App.Log("sticks: fixed (" + string.Join("; ", done.ToArray()) + "), backup " + backup);
                        done.Add("backup of the old file: " + backup);
                    }
                }
                // The deck's own keys, when ones that used to be there are gone.
                App.Binds.Reload();
                App.Deck.Reload();
                List<DeckKey> lostDeck = new List<DeckKey>();
                foreach (string id in rec.DeckKeys) { DeckKey k = App.Deck.Find(id); if (k != null && string.IsNullOrEmpty(k.Bind)) lostDeck.Add(k); }
                if (lostDeck.Count > 0)
                {
                    string r = BindSetup.Apply();
                    App.Log("sticks: deck keys: " + r.Replace("\n", " | "));
                    if (BindSetup.LastOk) NoteReadded(lostDeck);
                    if (BindSetup.LastOk) done.Add("re-added the deck's keys");
                    App.Binds.Reload();
                    App.Deck.Reload();
                }
                // When everything is right now, the record takes in any rebinding done in game. Not while a
                // device is missing: its binds would drop out of the record.
                FileModel after = Read(file);
                Report check = Analyze(after, rec, CurrentOrder(after, false), false);
                SetStatus(check);
                if (check.Problems.Count == 0) SaveRecord(Snapshot(after));
                ok = true;
                if (done.Count == 0) return "Nothing needed fixing.\n\n" + check.Text();
                return "Fixed: " + string.Join("; ", done.ToArray()) + ".\n\n" + check.Text();
            }
        }

        /// <summary>
        /// Remembers which deck keys were put back. One that was put back before and is gone again is being dropped by
        /// the game (a patch moved or removed the action), which re-adding can't cure: say so instead of repeating it quietly.
        /// </summary>
        static void NoteReadded(List<DeckKey> lost)
        {
            try
            {
                string path = Path.Combine(App.DataDir, "sticks", Channel(App.Config.GameFolder) + ".readded.txt");
                HashSet<string> before = new HashSet<string>(File.Exists(path) ? File.ReadAllLines(path) : new string[0]);
                List<string> again = new List<string>();
                foreach (DeckKey k in lost) if (!before.Add(k.Map + "|" + k.Sc) && !again.Contains(k.Label)) again.Add(k.Label);
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                List<string> all = new List<string>(before);
                all.Sort(StringComparer.Ordinal);
                File.WriteAllLines(path, all.ToArray());
                if (again.Count > 0) Alert("The game dropped deck keys again", string.Join(", ", again.ToArray()) + ". They were put back, but a game patch may have moved them.");
            }
            catch (Exception e) { App.Log("sticks: re-added list: " + e.Message); }
        }

        /// <summary>Saves the current binds as the record (after deliberate big changes).</summary>
        public static string SaveCurrentAsGood()
        {
            lock (gate)
            {
                string file = Binds.ActionMapsPath();
                if (!File.Exists(file)) return "Keybind file not found: " + file;
                Record r = Snapshot(Read(file));
                SaveRecord(r);
                int n = 0;
                foreach (Dev d in r.Devices) n += d.Real().Count;
                return "Saved " + n + " joystick binds on " + r.Devices.Count + " devices as the record.";
            }
        }

        // ------------------------------------------------------------ every channel
        /// <summary>LIVE, PTU, EPTU, ... : the game folders next to the current one that have a keybind file.</summary>
        static List<string> Channels()
        {
            List<string> list = new List<string>();
            try
            {
                DirectoryInfo root = new DirectoryInfo(App.Config.GameFolder.TrimEnd('\\')).Parent;
                if (root == null || !root.Exists) return list;
                foreach (DirectoryInfo d in root.GetDirectories())
                    if (File.Exists(MapsFor(d.FullName))) list.Add(d.FullName);
            }
            catch (Exception e) { App.Log("sticks: channels: " + e.Message); }
            return list;
        }

        /// <summary>
        /// Moves the stick binds in every channel's keybind file (except `skip`, the one running) to the numbers in
        /// `order`, so the next channel launched has working sticks from the start. Only renumbers; wiped binds and
        /// the deck's keys are left to the after-exit repair of the channel that was played. Returns what changed.
        /// </summary>
        static List<string> SyncChannels(Dictionary<string, int> order, string from, string skip)
        {
            List<string> changed = new List<string>();
            if (order == null || order.Count == 0) return changed;
            lock (gate)
            {
                foreach (string folder in Channels())
                {
                    string ch = Channel(folder);
                    if (skip != null && string.Equals(folder.TrimEnd('\\'), skip.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) continue;
                    try
                    {
                        string file = MapsFor(folder);
                        FileModel m = Read(file);
                        Record rec = LoadRecord(folder);
                        if (rec == null)
                        {
                            rec = Snapshot(m, new List<string>());
                            SaveRecord(rec, folder);
                            App.Log("sticks: " + ch + ": no record yet, saved its current binds as the record");
                        }
                        Report rep = Analyze(m, rec, Rekey(order, rec), false);
                        if (rep.Blocked) { App.Log("sticks: " + ch + ": left alone (" + string.Join(" ", rep.Problems.ToArray()) + ")"); continue; }
                        if (rep.Moves.Count == 0) continue;
                        rep.Restore.Clear();
                        List<string> done = Fix(m, rec, rep);
                        string backup = ActionMapsFile.Save(m.Doc, file);
                        SaveRecord(Snapshot(Read(file), rec.DeckKeys), folder);
                        string what = ch + ": " + string.Join("; ", done.ToArray());
                        App.Log("sticks: " + what + " (order from " + from + "), backup " + backup);
                        changed.Add(what);
                    }
                    catch (Exception e) { App.Log("sticks: " + ch + ": " + e.Message); }
                }
            }
            return changed;
        }

        static string lastWindowsOrder, waitLogged;
        static int windowsSeen;
        static bool windowsActed, windowsUntrusted;
        static DateTime nextWindowsCheck;

        /// <summary>
        /// Before launch: when Windows' joystick order changes (a replug, a driver or vJoy change), fixes every
        /// channel at once. Waits until the order has held for two checks and every stick with binds is back,
        /// so unplugging and replugging a stick doesn't shuffle binds back and forth.
        /// </summary>
        static void PreLaunchCheck(bool now)
        {
            if (windowsUntrusted || (!now && DateTime.UtcNow < nextWindowsCheck)) return;
            lock (gate)
            {
            nextWindowsCheck = DateTime.UtcNow.AddSeconds(10);
            Dictionary<string, int> order = WindowsOrder();
            if (order == null) return;
            string text = OrderText(order);
            if (text != lastWindowsOrder) { lastWindowsOrder = text; windowsSeen = 1; windowsActed = false; }
            else windowsSeen++;
            if (windowsActed || (!now && windowsSeen < 2)) return; // once per new order, after it has held 10 s
            HashSet<string> missing = new HashSet<string>();
            foreach (string folder in Channels())
            {
                Record rec = LoadRecord(folder);
                if (rec == null) continue;
                Dictionary<string, int> o = Rekey(order, rec);
                foreach (Dev d in rec.Devices) if (d.IsStick && !o.ContainsKey(d.Product)) missing.Add(d.Name);
            }
            if (missing.Count > 0)
            {
                string wait = "sticks: Windows order " + text + "; waiting for " + string.Join(", ", new List<string>(missing).ToArray());
                if (wait != waitLogged) App.Log(wait);
                waitLogged = wait;
                return;
            }
            windowsActed = true;
            List<string> changed = SyncChannels(order, "Windows", null);
            if (changed.Count == 0) { App.Log("sticks: Windows order " + text + ", every channel already matches"); return; }
            Alert("Stick binds fixed before launch", "Windows renumbered the joysticks (" + text + "). Fixed " + string.Join("; ", changed.ToArray()) + ".");
            if (changed.Exists(delegate (string c) { return c.StartsWith(Channel(App.Config.GameFolder) + ":"); }))
            {
                string err;
                Check(false, out err); // refresh the menu status for the current channel
                App.Binds.Reload();
                App.Deck.Reload();
            }
            }
        }

        // ------------------------------------------------------------ while the tray runs
        static bool wasRunning, liveChecked, exitPending;
        static int lastCount = -1;
        static DateTime exitAt, lastAlert;
        static int alerts;
        static Report liveReport;

        /// <summary>Called every couple of seconds from Housekeeping.</summary>
        public static void Poll()
        {
            try
            {
                bool running = App.Game.Running;
                if (running && !wasRunning) { liveChecked = false; lastCount = -1; alerts = 0; liveReport = null; exitPending = false; }
                if (!running && wasRunning) { exitPending = true; exitAt = DateTime.UtcNow; }
                wasRunning = running;

                if (running)
                {
                    if (!liveChecked)
                    {
                        // Judge the channel that is running: the game folder setting follows it a few seconds late.
                        string folder = App.Game.RunningGameFolder();
                        if (folder != null && !string.Equals(folder.TrimEnd('\\'), App.Config.GameFolder.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) return;
                        DateTime t;
                        Dictionary<string, int> order = LogOrder(out t);
                        int count = order.Count;
                        if (count == 0 || count != lastCount) { lastCount = count; return; }  // wait until the list stops growing
                        liveChecked = true;
                        string err;
                        liveReport = Check(true, out err);
                        if (liveReport != null) App.Log("sticks: at launch: " + liveReport.Text().Replace("\n", " | "));
                        if (App.Config.AutoFixSticks)
                        {
                            // The other channels aren't running: give them this order now, so switching works first time.
                            List<string> changed = SyncChannels(order, Channel(App.Config.GameFolder) + " launch", App.Config.GameFolder);
                            if (changed.Count > 0) Tray.Notify("Stick binds fixed in the other channels: " + string.Join("; ", changed.ToArray()));
                        }
                        // Does Windows' list still predict the game's? If not, stop acting on it before launch.
                        string game = OrderText(order);
                        Dictionary<string, int> win = WindowsOrder();
                        if (win != null && OrderText(win) != game)
                        {
                            windowsUntrusted = true;
                            App.Log("sticks: Windows order (" + OrderText(win) + ") differs from the game's (" + game + "); the pre-launch fix is off until restart");
                        }
                        lastWindowsOrder = game; windowsActed = true;
                    }
                    if (liveReport != null && liveReport.Problems.Count > 0 && alerts < 4 && (DateTime.UtcNow - lastAlert).TotalSeconds > 90)
                    {
                        alerts++;
                        lastAlert = DateTime.UtcNow;
                        string fix = liveReport.NeedsFix
                            ? (App.Config.AutoFixSticks ? " Close the game and Verse Deck Link will fix the binds, then start it again."
                                : " Close the game, then use Check sticks in the tray menu.")
                            : "";
                        Alert("Stick problem", liveReport.Problems[0] + fix);
                    }
                    return;
                }

                if (exitPending && (DateTime.UtcNow - exitAt).TotalSeconds > 5)
                {
                    string file = Binds.ActionMapsPath();
                    if (File.Exists(file) && (DateTime.UtcNow - File.GetLastWriteTimeUtc(file)).TotalSeconds < 3) return; // still being written
                    exitPending = false;
                    AfterExit();
                }
                if (!exitPending && App.Config.AutoFixSticks) PreLaunchCheck(false);
            }
            catch (Exception e) { App.Log("sticks: " + e.Message); }
        }

        static void AfterExit()
        {
            string err;
            Report rep = Check(false, out err);
            if (rep == null) { App.Log("sticks: " + err); return; }
            if (!App.Config.AutoFixSticks)
            {
                if (rep.Problems.Count > 0) Alert("Stick problem", rep.Problems[0] + " Use Check sticks in the tray menu.");
                return;
            }
            bool ok;
            string result = Repair(out ok);
            App.Log("sticks: after exit: " + result.Replace("\n", " | "));
            if (result.StartsWith("Fixed")) Alert("Stick binds fixed", result.Split('\n')[0]);
            else if (rep.Problems.Count > 0) Alert("Stick problem", rep.Problems[0]);
        }

        public static void StartupCheck()
        {
            App.Game.Refresh();
            if (App.Game.Running) { wasRunning = true; return; }
            string err;
            Report rep = Check(false, out err);
            if (rep == null) { App.Log("sticks: " + err); return; }
            App.Log("sticks: " + rep.Text().Replace("\n", " | "));
            if (rep.NeedsFix && App.Config.AutoFixSticks) AfterExit();
            else if (rep.Problems.Count > 0) Alert("Stick problem", rep.Problems[0]);
            if (App.Config.AutoFixSticks) PreLaunchCheck(true);
        }

        /// <summary>--sync-sticks: what Windows' order is now, and every channel moved to it.</summary>
        public static string SyncNow()
        {
            Dictionary<string, int> order = WindowsOrder();
            if (order == null) return "DirectInput didn't answer.";
            List<string> changed = SyncChannels(order, "Windows", null);
            return "Windows order: " + OrderText(order) + "\n" + (changed.Count == 0 ? "Every channel already matches." : "Fixed " + string.Join("\n", changed.ToArray()));
        }

        static void Alert(string title, string text)
        {
            App.Log("sticks alert: " + title + ": " + text);
            Tray.Notify(title + ": " + text);
            if (App.Server == null) return;
            Dictionary<string, object> msg = new Dictionary<string, object>();
            msg["t"] = "alert";
            msg["title"] = title;
            msg["text"] = text;
            msg["tone"] = "warn";
            App.Server.Broadcast(msg);
        }
    }

    /// <summary>Writes actionmaps.xml the way the game does, after a timestamped backup.</summary>
    static class ActionMapsFile
    {
        public static string Save(XmlDocument doc, string file)
        {
            string backupDir = Path.Combine(App.DataDir, "backups");
            Directory.CreateDirectory(backupDir);
            string backup = Path.Combine(backupDir, "actionmaps." + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".xml");
            if (File.Exists(backup)) backup = backup.Replace(".xml", "-" + Guid.NewGuid().ToString("N").Substring(0, 4) + ".xml");
            File.Copy(file, backup, false);
            XmlWriterSettings ws = new XmlWriterSettings();
            ws.Indent = true; ws.IndentChars = " "; ws.OmitXmlDeclaration = true; ws.Encoding = new UTF8Encoding(false);
            string tmp = file + ".versedeck.tmp";
            using (XmlWriter w = XmlWriter.Create(tmp, ws)) doc.Save(w);
            File.Copy(tmp, file, true);
            File.Delete(tmp);
            return backup;
        }
    }
}
