// Mining reader: reads the game's own mining and refinery screens with Windows' text recognition (Windows.Media.Ocr).
//
// The game reports no mining data, so this reads what it draws:
//   * SCAN RESULTS (mining HUD): ore, mass, resistance, instability, difficulty, rock SCU and its make-up,
//   * CARGO (mining HUD): hold use and what is in it,
//   * the refinery terminal: station, method, cost, processing time and the materials on the order.
// A refinery job counts as started when the wallet (telemetry) drops by the quoted cost; it is kept in
// mining.json with its ready time.
//
// It only looks while the game window is in front: the HUD panels while sitting in a mining ship, the
// refinery terminal while on foot. Overlays drawn over the game (SC Companion and the like) are ignored
// because only the game's own panels are parsed, found by their titles.

using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;

namespace VerseDeckLink
{
    static class Mining
    {
        // ------------------------------------------------------------ text from the screen
        public class Word { public string T; public double X, Y, W, H; }
        public class Seg
        {
            public string Text = "";
            public double X, Y, R, B;
            public List<Word> Words = new List<Word>();
            public double H { get { return B - Y; } }
            public double Yc { get { return (Y + B) / 2; } }
            public string Up { get { return Text.ToUpperInvariant(); } }
        }

        static OcrEngine engine;
        static OcrEngine Engine()
        {
            if (engine == null)
            {
                engine = OcrEngine.TryCreateFromLanguage(new Windows.Globalization.Language("en-US")) ?? OcrEngine.TryCreateFromUserProfileLanguages();
                if (engine == null) throw new Exception("Windows text recognition is not available (add English in Settings > Time & language)");
            }
            return engine;
        }

        // One buffer per thread, kept between reads. A new one each time (many MB, every few seconds) made .NET hold
        // on to hundreds of MB between collections.
        [ThreadStatic] static byte[] pixels;

        /// <summary>The words in one part of a picture, in the picture's own pixels. `scale` enlarges small text first.</summary>
        public static List<Word> Ocr(Bitmap src, Rectangle r, double scale)
        {
            List<Word> words = new List<Word>();
            r.Intersect(new Rectangle(0, 0, src.Width, src.Height));
            if (r.Width < 16 || r.Height < 16) return words;
            double lim = OcrEngine.MaxImageDimension;
            if (r.Width * scale > lim || r.Height * scale > lim) scale = Math.Min(lim / r.Width, lim / r.Height);
            int w = Math.Max(16, (int)(r.Width * scale)), h = Math.Max(16, (int)(r.Height * scale));
            int size = w * h * 4;
            if (pixels == null || pixels.Length < size) pixels = new byte[size];
            byte[] px = pixels;
            using (Bitmap bmp = new Bitmap(w, h, PixelFormat.Format32bppPArgb))
            {
                using (Graphics g = Graphics.FromImage(bmp))
                {
                    g.InterpolationMode = scale > 1 ? InterpolationMode.HighQualityBicubic : InterpolationMode.HighQualityBilinear;
                    g.DrawImage(src, new Rectangle(0, 0, w, h), r, GraphicsUnit.Pixel);
                }
                BitmapData d = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb);
                for (int y = 0; y < h; y++) Marshal.Copy(d.Scan0 + y * d.Stride, px, y * w * 4, w * 4);
                bmp.UnlockBits(d);
            }
            using (SoftwareBitmap sb = SoftwareBitmap.CreateCopyFromBuffer(px.AsBuffer(0, size), BitmapPixelFormat.Bgra8, w, h, BitmapAlphaMode.Premultiplied))
            {
                OcrResult res = Engine().RecognizeAsync(sb).AsTask().GetAwaiter().GetResult();
                foreach (OcrLine line in res.Lines)
                    foreach (OcrWord ow in line.Words)
                    {
                        Windows.Foundation.Rect b = ow.BoundingRect;
                        words.Add(new Word { T = ow.Text, X = r.X + b.X / scale, Y = r.Y + b.Y / scale, W = b.Width / scale, H = b.Height / scale });
                    }
            }
            return words;
        }

        /// <summary>
        /// Words on one line joined into pieces of text. `gap` (in text heights) splits a line where words are far
        /// apart, so side-by-side columns stay apart; 0 keeps whole lines together.
        /// </summary>
        public static List<Seg> Group(List<Word> words, double gap)
        {
            List<Word> ws = new List<Word>(words);
            ws.Sort((a, b) => a.X.CompareTo(b.X));
            List<Seg> segs = new List<Seg>();
            foreach (Word w in ws)
            {
                double yc = w.Y + w.H / 2;
                Seg hit = null;
                foreach (Seg s in segs)
                {
                    double hh = Math.Max(s.H, w.H);
                    if (Math.Abs(s.Yc - yc) > 0.5 * hh) continue;
                    if (gap > 0 && w.X - s.R > gap * hh) continue;
                    hit = s;
                    break;
                }
                if (hit == null) { hit = new Seg { X = w.X, Y = w.Y, R = w.X + w.W, B = w.Y + w.H }; segs.Add(hit); }
                hit.Words.Add(w);
                hit.X = Math.Min(hit.X, w.X); hit.R = Math.Max(hit.R, w.X + w.W);
                hit.Y = Math.Min(hit.Y, w.Y); hit.B = Math.Max(hit.B, w.Y + w.H);
            }
            foreach (Seg s in segs)
            {
                StringBuilder sb = new StringBuilder();
                foreach (Word w in s.Words) { if (sb.Length > 0) sb.Append(' '); sb.Append(w.T); }
                s.Text = Nums(sb.ToString());
            }
            segs.Sort((a, b) => Math.Abs(a.Yc - b.Yc) < 0.5 * Math.Max(a.H, b.H) ? a.X.CompareTo(b.X) : a.Yc.CompareTo(b.Yc));
            return segs;
        }

        /// <summary>Fixes the usual misreads inside numbers: o for 0, l for 1, "1 .5" for "1.5", "10/0" for "1%".</summary>
        public static string Nums(string s)
        {
            // The game's font draws zeros with a slash; the reader returns them as one of these.
            s = Regex.Replace(s, "[\u00D8\u00F8\u0398\u03B8\u2205\u2300\u041E\u043E]", "0");
            for (int k = 0; k < 4; k++)
            {
                string t = Regex.Replace(s, @"(?<=[\d.])[oO]|[oO](?=[\d.])", "0");
                t = Regex.Replace(t, @"(?<=[\d.])[lI|]|[lI|](?=[\d.])", "1");
                if (t == s) break;
                s = t;
            }
            s = Regex.Replace(s, @"(\d)\s+\.(\d)", "$1.$2");
            s = Regex.Replace(s, @"(\d)\s*[0o]/[0o]", "$1%");
            return s;
        }

        static double Num(string s)
        {
            if (s == null) return -1;
            Match m = Regex.Match(s.Replace(",", ""), @"\d+(\.\d+)?");
            return m.Success ? double.Parse(m.Value, CultureInfo.InvariantCulture) : -1;
        }

        static Seg Find(List<Seg> segs, string text)
        {
            foreach (Seg s in segs) if (s.Up.Contains(text)) return s;
            return null;
        }

        /// <summary>The nearest piece of text to the right of `s` on the same line.</summary>
        static Seg RightOf(List<Seg> segs, Seg s)
        {
            Seg best = null;
            foreach (Seg o in segs)
            {
                if (o == s || o.X < s.R - 2) continue;
                if (Math.Abs(o.Yc - s.Yc) > 0.6 * Math.Max(o.H, s.H)) continue;
                if (best == null || o.X < best.X) best = o;
            }
            return best;
        }

        static string Title(string s)
        {
            s = Regex.Replace(s.Trim(), @"\s+", " ");
            return CultureInfo.InvariantCulture.TextInfo.ToTitleCase(s.ToLowerInvariant());
        }

        // Every mineable material, for snapping misread names ("Orijndijm" -> "Corundum").
        static readonly string[] Minerals = { "Agricium", "Aluminum", "Aphorite", "Aslarite", "Beryl", "Bexalite", "Borase", "Carinite", "Copper",
            "Corundum", "Diamond", "Dolivine", "Feynmaline", "Glacosite", "Gold", "Hadanite", "Hephaestanite", "Ice", "Iron", "Jaclium", "Janalite",
            "Laranite", "Lindinium", "Ouratite", "Quantainium", "Quartz", "Riccite", "Sadaryx", "Savrilium", "Silicon", "Stileron", "Taranite",
            "Tin", "Titanium", "Torite", "Tungsten" };

        /// <summary>A material name with its mineral snapped to the closest real one, keeping "(Ore)", "(Raw)" or "Raw ".</summary>
        public static string Snap(string name)
        {
            Match m = Regex.Match(name ?? "", @"^(Raw\s+)?(.*?)\s*(\((?:Ore|Raw)\))?$", RegexOptions.IgnoreCase);
            if (!m.Success) return name;
            string core = m.Groups[2].Value;
            if (core.IndexOf("Inert", StringComparison.OrdinalIgnoreCase) >= 0) return "Inert Materials";
            string best = null; int bd = int.MaxValue;
            foreach (string x in Minerals)
            {
                // The game font's U often comes back as "IJ".
                string cu = core.ToUpperInvariant();
                int d = Math.Min(Distance(cu, x.ToUpperInvariant()), Distance(cu.Replace("IJ", "U"), x.ToUpperInvariant()));
                if (d < bd) { bd = d; best = x; }
            }
            if (best == null || bd > Math.Max(1, (int)(best.Length * 0.6))) return name;
            return (m.Groups[1].Success ? "Raw " : "") + best + (m.Groups[3].Success ? " " + Title(m.Groups[3].Value) : "");
        }

        static int Distance(string a, string b)
        {
            int[] prev = new int[b.Length + 1], cur = new int[b.Length + 1];
            for (int j = 0; j <= b.Length; j++) prev[j] = j;
            for (int i = 1; i <= a.Length; i++)
            {
                cur[0] = i;
                for (int j = 1; j <= b.Length; j++) cur[j] = Math.Min(Math.Min(cur[j - 1] + 1, prev[j] + 1), prev[j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1));
                int[] t = prev; prev = cur; cur = t;
            }
            return prev[b.Length];
        }

        /// <summary>The refined commodity an ore turns into ("Aluminum (Ore)" -> "Aluminum"), null for inert material.</summary>
        public static string Refined(string ore)
        {
            string s = (ore ?? "").ToUpperInvariant();
            if (s.Length == 0 || s.Contains("INERT")) return null;
            s = s.Replace("(ORE)", "").Replace("(RAW)", "").Trim();
            if (s.StartsWith("RAW ")) s = s.Substring(4);
            return Title(s);
        }

        // ------------------------------------------------------------ the mining HUD
        static readonly string[] Difficulty = { "VERY EASY", "EASY", "MEDIUM", "HARD", "VERY HARD", "EXTREME", "IMPOSSIBLE" };
        static readonly Regex PartRx = new Regex(@"^(\d+(?:\.\d+)?)\s*%\s*(.*?[A-Z)])\s*(\d{1,4})?$");
        static readonly Regex NoPctRx = new Regex(@"^()([A-Z][A-Z ()'\-]*[A-Z)])\s*(\d{1,4})?$");
        static readonly Regex CargoRx = new Regex(@"CARGO\s*(\d+(?:\.\d+)?)\s*/\s*(\d+(?:\.\d+)?)");
        static readonly Regex HoldRx = new Regex(@"^(.*?[A-Z)])\s+(?:(\d{1,4})\s+)?(\d+(?:\.\d+)?)\s*SCU$");

        /// <summary>Reads SCAN RESULTS and CARGO from a cockpit or turret picture. Either may come back null.</summary>
        public static void ReadHud(Bitmap b, out Dictionary<string, object> scanOut, out Dictionary<string, object> cargoOut)
        {
            scanOut = null; cargoOut = null;
            // The panels are on the right half. Find their titles first, then read each panel enlarged.
            List<Seg> segs = Group(Ocr(b, new Rectangle(b.Width / 2, 0, b.Width - b.Width / 2, b.Height), 1.0), 2.5);
            Dump("hud", segs);
            Seg a = Find(segs, "SCAN RESULTS");
            if (a != null)
            {
                double h = a.H;
                List<Seg> rows = Group(Ocr(b, Rect(a.X - 4 * h, a.Y - 0.5 * h, 25 * h, 32 * h), 2.0), 0);
                Dump("scan", rows);
                scanOut = ParseScan(rows);
            }
            Seg c = null;
            foreach (Seg s in segs) if (s.Up.StartsWith("CARGO") && (s.Up.Contains("SCU") || RightOf(segs, s) != null)) { c = s; break; }
            if (c != null)
            {
                double h = c.H;
                List<Seg> rows = Group(Ocr(b, Rect(c.X - 4 * h, c.Y - 0.5 * h, 24 * h, 16 * h), 2.0), 0);
                Dump("cargo", rows);
                cargoOut = ParseCargo(rows);
            }
        }

        public static bool Debug;
        static void Dump(string what, List<Seg> segs)
        {
            if (!Debug) return;
            foreach (Seg s in segs) Console.WriteLine("  [" + what + "] " + (int)s.X + "," + (int)s.Y + " h" + (int)s.H + ": " + s.Text);
        }

        static Rectangle Rect(double x, double y, double w, double h) { return new Rectangle((int)x, (int)y, (int)w, (int)h); }

        public static Dictionary<string, object> ParseScan(List<Seg> rows)
        {
            int i = rows.FindIndex(s => s.Up.Contains("SCAN RESULTS"));
            if (i < 0) return null;
            string ore = null, diff = null;
            double mass = -1, res = -1, inst = -1, scu = -1;
            List<object> parts = new List<object>();
            bool comp = false;
            for (int k = i + 1; k < rows.Count; k++)
            {
                string u = rows[k].Up.Trim();
                if (u.StartsWith("CARGO") || u.StartsWith("LOCK")) break;
                Match pm = PartRx.Match(u), nm = comp ? NoPctRx.Match(u) : Match.Empty;
                if (u.StartsWith("MASS")) mass = Num(After(u).Replace(" ", ""));
                else if (u.StartsWith("RESISTANCE")) res = Num(After(u));
                else if (u.StartsWith("INSTABILITY")) inst = Num(After(u));
                else if (u.StartsWith("COMPOSITION")) { scu = Num(u.Substring(11)); comp = true; }
                else if (pm.Success || nm.Success)
                {
                    Match x = pm.Success ? pm : nm;
                    Dictionary<string, object> p = new Dictionary<string, object>();
                    p["n"] = Snap(Title(x.Groups[2].Value));
                    p["pct"] = pm.Success ? Num(pm.Groups[1].Value) : -1.0;
                    p["q"] = x.Groups[3].Success ? (int)Num(x.Groups[3].Value) : 0;
                    parts.Add(p);
                }
                else if (ore == null && mass < 0 && Regex.IsMatch(u, @"^[A-Z][A-Z ()'\-]+$")) ore = Title(u);
                else
                {
                    string d = u.Trim('(', ')', '[', ']', ' ');
                    foreach (string x in Difficulty) if (d == x) diff = x;
                }
            }
            if (ore == null || mass <= 0 || parts.Count == 0) return null;
            // A share the reader lost is what the others leave of 100%.
            double known = 0; int lost = 0;
            foreach (Dictionary<string, object> p in parts) { double v = (double)p["pct"]; if (v < 0) lost++; else known += v; }
            if (lost == 1) foreach (Dictionary<string, object> p in parts) if ((double)p["pct"] < 0) p["pct"] = Math.Round(Math.Max(0, 100 - known), 2);
            parts.RemoveAll(o => (double)((Dictionary<string, object>)o)["pct"] < 0);
            ore = Snap(ore);
            double sum = 0;
            foreach (Dictionary<string, object> p in parts) sum += (double)p["pct"];
            // A rock holds roughly 200 to 650 mass per SCU; outside 100 to 1000 the SCU was misread.
            if (scu > 0 && (mass / scu < 100 || mass / scu > 1000)) scu = -1;
            Dictionary<string, object> r = new Dictionary<string, object>();
            r["ore"] = ore;
            r["mass"] = mass;
            if (res >= 0) r["res"] = res;
            if (inst >= 0) r["inst"] = inst;
            if (diff != null) r["diff"] = diff;
            if (scu >= 0) r["scu"] = scu;
            r["parts"] = parts;
            r["ok"] = Math.Abs(sum - 100) <= 1.5 && scu > 0;
            if ((bool)r["ok"]) Price(r);
            return r;
        }

        static string After(string u) { int c = u.IndexOf(':'); return c >= 0 ? u.Substring(c + 1) : Regex.Replace(u, @"^[A-Z ]+", ""); }

        /// <summary>Adds what each part sells for once refined, and what the rock is worth (before refining losses).</summary>
        static void Price(Dictionary<string, object> scan)
        {
            double scu = scan.ContainsKey("scu") ? (double)scan["scu"] : 0, total = 0;
            foreach (Dictionary<string, object> p in (List<object>)scan["parts"])
            {
                string refined = Refined((string)p["n"]);
                if (refined == null) continue;
                string where;
                double price = Trade.BestSell(refined, out where);
                if (price <= 0) continue;
                p["price"] = Math.Round(price);
                p["at"] = where;
                total += scu * (double)p["pct"] / 100.0 * price;
            }
            if (total > 0) scan["value"] = Math.Round(total);
        }

        public static Dictionary<string, object> ParseCargo(List<Seg> rows)
        {
            int i = -1;
            double used = -1, cap = -1;
            for (int k = 0; k < rows.Count; k++)
            {
                Match m = CargoRx.Match(rows[k].Up);
                if (m.Success) { i = k; used = Num(m.Groups[1].Value); cap = Num(m.Groups[2].Value); break; }
            }
            if (i < 0 || cap <= 0) return null;
            List<object> items = new List<object>();
            for (int k = i + 1; k < rows.Count; k++)
            {
                Match m = HoldRx.Match(rows[k].Up.Trim());
                if (!m.Success) continue;
                Dictionary<string, object> it = new Dictionary<string, object>();
                it["n"] = Snap(Title(m.Groups[1].Value));
                it["q"] = m.Groups[2].Success ? (int)Num(m.Groups[2].Value) : 0;
                it["scu"] = Num(m.Groups[3].Value);
                items.Add(it);
            }
            Dictionary<string, object> r = new Dictionary<string, object>();
            r["used"] = used;
            r["cap"] = cap;
            r["items"] = items;
            return r;
        }

        // ------------------------------------------------------------ the refinery terminal
        static readonly string[] Methods = { "Cormack Method", "Dinyx Solventation", "Electrostarolysis", "Ferron Exchange", "Gaskin Process",
            "Kazen Winnowing", "Pyrometric Chromalysis", "Thermonatic Deposition", "XCR Reaction" };
        static readonly Regex MatRx = new Regex(@"([A-Z][A-Z ()'\-]*[A-Z)])\s+(\d{1,4})\s+(\d{1,6})\s+(\d{1,6})\b");

        /// <summary>Reads a refinery work order quote. Null unless the terminal shows a cost and a processing time.</summary>
        public static Dictionary<string, object> ReadRefinery(Bitmap b)
        {
            // Find the terminal by its header at half size (cheap), then read the whole screen at full size.
            List<Seg> small = Group(Ocr(b, new Rectangle(0, 0, b.Width, b.Height), 0.5), 2.5);
            Seg a = Find(small, "REFINEMENT") ?? Find(small, "REFINERY SYSTEM");
            if (a == null) return null;
            double h = Math.Max(a.H, 8);
            List<Seg> segs = Group(Ocr(b, Rect(a.X - 50 * h, a.Y - 6 * h, 100 * h, 70 * h), 1.0), 2.2);
            return ParseRefinery(segs);
        }

        public static Dictionary<string, object> ParseRefinery(List<Seg> segs)
        {
            Seg cost = Find(segs, "TOTAL COST"), time = Find(segs, "PROCESSING TIME"), head = Find(segs, "REFINEMENT");
            if (cost == null || time == null) return null;
            Seg cv = RightOf(segs, cost), tv = RightOf(segs, time);
            double c = cv != null ? Num(cv.Text) : -1;
            int mins = cv != null && tv != null ? Minutes(tv.Text) : -1;
            if (c <= 0 || mins <= 0) return null;
            Dictionary<string, object> r = new Dictionary<string, object>();
            r["cost"] = c;
            r["mins"] = mins;
            // The station's name is the big title on the header's line.
            if (head != null)
            {
                Seg best = null;
                foreach (Seg s in segs)
                    if (s != head && Math.Abs(s.Yc - head.Yc) < 2 * head.H && s.X < head.X && Regex.IsMatch(s.Up, "[A-Z]{3}") && (best == null || s.H > best.H)) best = s;
                if (best != null) r["station"] = Regex.Replace(Title(best.Text), @"\b[A-Za-z]{2,4}-L\d\b", x => x.Value.ToUpperInvariant());
            }
            foreach (Seg s in segs)
                foreach (string m in Methods)
                    if (s.Text.IndexOf(m, StringComparison.OrdinalIgnoreCase) >= 0) r["method"] = m;
            // The order's materials: name, quality, amount (cSCU) and yield, between the table head and the cost.
            Seg top = Find(segs, "MATERIALS SELECTED");
            List<Seg> lines = new List<Seg>();
            foreach (Seg s in segs) if ((top == null || s.Y > top.B) && s.B < cost.Y && s.X >= cost.X - 3 * cost.H && s.X < cv.R) lines.Add(s);
            List<object> items = new List<object>();
            foreach (Seg row in Group(WordsOf(lines), 0))
            {
                Match m = MatRx.Match(row.Up);
                if (!m.Success) continue;
                Dictionary<string, object> it = new Dictionary<string, object>();
                it["n"] = Snap(Title(m.Groups[1].Value));
                it["q"] = (int)Num(m.Groups[2].Value);
                it["qty"] = (int)Num(m.Groups[3].Value);
                it["y"] = (int)Num(m.Groups[4].Value);
                items.Add(it);
            }
            r["items"] = items;
            return r;
        }

        static List<Word> WordsOf(List<Seg> segs) { List<Word> w = new List<Word>(); foreach (Seg s in segs) w.AddRange(s.Words); return w; }

        static int Minutes(string s)
        {
            string u = s.ToLowerInvariant().Replace(" ", "");
            Match d = Regex.Match(u, @"(\d+)d"), hh = Regex.Match(u, @"(\d+)h"), mm = Regex.Match(u, @"(\d+)m"), ss = Regex.Match(u, @"(\d+)s");
            if (!d.Success && !hh.Success && !mm.Success) return ss.Success ? 1 : -1;
            int t = 0;
            if (d.Success) t += int.Parse(d.Groups[1].Value) * 1440;
            if (hh.Success) t += int.Parse(hh.Groups[1].Value) * 60;
            if (mm.Success) t += int.Parse(mm.Groups[1].Value);
            return t;
        }

        // ------------------------------------------------------------ state, jobs and the widget
        static readonly object gate = new object();
        static Dictionary<string, object> scan, cargo, quote;
        static long quoteWallet = -1;
        static List<Dictionary<string, object>> jobs = new List<Dictionary<string, object>>();
        static bool active;
        static string status = "idle", lastSent = "";
        static readonly Regex MiningShip = new Regex(@"MOLE|Prospector|Golem|ROC|Arrastra|Orion", RegexOptions.IgnoreCase);
        static string JobsPath { get { return Path.Combine(App.DataDir, "mining.json"); } }

        [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr ctx);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr mon, ref MONITORINFO info);
        [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
        [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cbSize; public RECT rcMonitor, rcWork; public uint dwFlags; }

        public static void Start()
        {
            LoadJobs();
            Thread t = new Thread(Loop) { IsBackground = true, Name = "mining", Priority = ThreadPriority.BelowNormal };
            t.Start();
        }

        static void Loop()
        {
            try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
            DateTime nextRefinery = DateTime.MinValue;
            int fails = 0;
            while (true)
            {
                try { Step(ref nextRefinery); fails = 0; }
                catch (Exception e)
                {
                    if (fails++ < 3) App.Log("mining: " + e.Message);
                    status = "error";
                    Thread.Sleep(Math.Min(60000, 3000 * fails));
                }
                Thread.Sleep(1200);
            }
        }

        static void Step(ref DateTime nextRefinery)
        {
            string seat = "", cls = "";
            long uec = -1;
            Dictionary<string, object> tel = TelemetryLink.Current;
            if (tel != null)
            {
                object o;
                Dictionary<string, object> me = tel.TryGetValue("me", out o) ? o as Dictionary<string, object> : null;
                Dictionary<string, object> sh = tel.TryGetValue("ship", out o) ? o as Dictionary<string, object> : null;
                if (me != null && me.TryGetValue("seat", out o) && o != null) seat = Convert.ToString(o);
                if (me != null && me.TryGetValue("uec", out o) && o != null) uec = Convert.ToInt64(o);
                if (sh != null && sh.TryGetValue("cls", out o) && o != null) cls = Convert.ToString(o);
            }
            CheckWallet(uec);
            bool running = App.Game.Running;
            bool inMiner = running && seat.Length > 0 && MiningShip.IsMatch(cls);
            bool onFoot = running && tel != null && seat.Length == 0;
            bool known = tel != null;
            lock (gate) active = inMiner;
            if (running && App.Game.IsFocusedNow())
            {
                if (inMiner || !known)
                {
                    using (Bitmap b = Grab())
                        if (b != null)
                        {
                            Dictionary<string, object> s, c;
                            ReadHud(b, out s, out c);
                            DateTime now = DateTime.UtcNow;
                            lock (gate)
                            {
                                if (s != null) scan = Better(scan, s, Ms(now));
                                if (c != null) { c["at"] = Ms(now); cargo = c; }
                            }
                            status = "reading";
                        }
                }
                if ((onFoot || !known) && DateTime.UtcNow >= nextRefinery)
                {
                    nextRefinery = DateTime.UtcNow.AddSeconds(2.5);
                    using (Bitmap b = Grab())
                        if (b != null)
                        {
                            Dictionary<string, object> q = ReadRefinery(b);
                            if (q != null)
                            {
                                q["at"] = Ms(DateTime.UtcNow);
                                lock (gate) { quote = q; if (uec >= 0) quoteWallet = uec; }
                            }
                        }
                }
            }
            else status = running ? "waiting" : "off";
            Send(false);
        }

        /// <summary>
        /// The reading to keep: a new rock (other mass) always wins; for the same rock a complete reading (shares add up
        /// to 100%) is kept over a partial one, so one bad read does not undo a good one.
        /// </summary>
        static Dictionary<string, object> Better(Dictionary<string, object> old, Dictionary<string, object> nu, long at)
        {
            nu["at"] = at;
            if (old == null || (double)old["mass"] != (double)nu["mass"] || (bool)nu["ok"] || !(bool)old["ok"]) return nu;
            old["at"] = at;
            return old;
        }

        /// <summary>The quote becomes a job when the wallet drops by its cost within 15 minutes.</summary>
        static void CheckWallet(long uec)
        {
            if (uec < 0) return;
            lock (gate)
            {
                if (quote == null || quoteWallet < 0) return;
                double cost = (double)quote["cost"];
                long age = Ms(DateTime.UtcNow) - (long)quote["at"];
                if (age > 15 * 60000) { quote = null; quoteWallet = -1; return; }
                double spent = quoteWallet - uec;
                if (Math.Abs(spent - cost) <= 2)
                {
                    long start = Ms(DateTime.UtcNow);
                    Dictionary<string, object> j = new Dictionary<string, object>(quote);
                    j.Remove("at");
                    j["id"] = start.ToString(CultureInfo.InvariantCulture);
                    j["start"] = start;
                    j["ready"] = start + (long)((int)quote["mins"]) * 60000;
                    jobs.Add(j);
                    quote = null; quoteWallet = -1;
                    App.Log("mining: refinery job started at " + (j.ContainsKey("station") ? j["station"] : "?") + ", " + cost + " aUEC, " + j["mins"] + " min");
                    SaveJobs();
                }
                else if (uec > quoteWallet) quoteWallet = uec;
            }
        }

        static long Ms(DateTime utc) { return (long)(utc - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds; }

        static Bitmap Grab()
        {
            IntPtr mon = MonitorFromWindow(App.Game.Window, 1);
            MONITORINFO mi = new MONITORINFO();
            mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
            if (!GetMonitorInfo(mon, ref mi)) return null;
            int w = mi.rcMonitor.R - mi.rcMonitor.L, h = mi.rcMonitor.B - mi.rcMonitor.T;
            Bitmap bmp = new Bitmap(w, h, PixelFormat.Format24bppRgb);
            using (Graphics g = Graphics.FromImage(bmp)) g.CopyFromScreen(mi.rcMonitor.L, mi.rcMonitor.T, 0, 0, new Size(w, h));
            return bmp;
        }

        public static void Command(Dictionary<string, object> m)
        {
            object op;
            if (!m.TryGetValue("op", out op)) return;
            lock (gate)
            {
                if ((string)op == "clear")
                {
                    object id;
                    if (m.TryGetValue("id", out id)) jobs.RemoveAll(j => (string)j["id"] == Convert.ToString(id));
                    else jobs.RemoveAll(j => (long)j["ready"] <= Ms(DateTime.UtcNow));
                    SaveJobs();
                }
                else if ((string)op == "forget") { scan = null; cargo = null; quote = null; }
            }
            Send(true);
        }

        public static Dictionary<string, object> Message()
        {
            Dictionary<string, object> m = new Dictionary<string, object>();
            m["t"] = "mining";
            lock (gate)
            {
                m["active"] = active;
                m["status"] = status;
                m["scan"] = scan;
                m["cargo"] = cargo;
                m["quote"] = quote;
                m["jobs"] = new List<Dictionary<string, object>>(jobs);
            }
            return m;
        }

        static void Send(bool force)
        {
            Dictionary<string, object> m = Message();
            string json = App.Json().Serialize(m);
            if (!force && json == lastSent) return;
            lastSent = json;
            if (App.Server != null) App.Server.Broadcast(m);
        }

        static void LoadJobs()
        {
            try
            {
                if (!File.Exists(JobsPath)) return;
                Dictionary<string, object> d = App.Json().Deserialize<Dictionary<string, object>>(File.ReadAllText(JobsPath));
                List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
                long old = Ms(DateTime.UtcNow) - 3L * 24 * 3600 * 1000;
                foreach (object o in (System.Collections.ArrayList)d["jobs"])
                {
                    Dictionary<string, object> j = (Dictionary<string, object>)o;
                    j["start"] = Convert.ToInt64(j["start"]);
                    j["ready"] = Convert.ToInt64(j["ready"]);
                    j["cost"] = Convert.ToDouble(j["cost"]);
                    j["mins"] = Convert.ToInt32(j["mins"]);
                    if ((long)j["ready"] > old) list.Add(j);
                }
                lock (gate) jobs = list;
            }
            catch (Exception e) { App.Log("mining: mining.json unreadable (" + e.Message + ")"); }
        }

        static void SaveJobs()
        {
            try
            {
                Dictionary<string, object> d = new Dictionary<string, object>();
                d["jobs"] = jobs;
                File.WriteAllText(JobsPath, App.Json().Serialize(d));
            }
            catch (Exception e) { App.Log("mining: save: " + e.Message); }
        }

        // ------------------------------------------------------------ --mine-check
        /// <summary>Runs the readers over saved screenshots and returns what they found, one JSON line per picture.</summary>
        public static string Check(IEnumerable<string> files)
        {
            Trade.LoadForTools();
            StringBuilder sb = new StringBuilder();
            foreach (string f in files)
            {
                if (!File.Exists(f)) { sb.AppendLine("{\"file\":\"" + Path.GetFileName(f) + "\",\"error\":\"not found\"}"); continue; }
                using (Bitmap b = new Bitmap(f))
                {
                    System.Diagnostics.Stopwatch sw = System.Diagnostics.Stopwatch.StartNew();
                    Dictionary<string, object> s, c;
                    ReadHud(b, out s, out c);
                    long hud = sw.ElapsedMilliseconds;
                    Dictionary<string, object> q = ReadRefinery(b);
                    Dictionary<string, object> r = new Dictionary<string, object>();
                    r["file"] = Path.GetFileName(f);
                    r["ms"] = new Dictionary<string, object> { { "hud", hud }, { "refinery", sw.ElapsedMilliseconds - hud } };
                    r["scan"] = s; r["cargo"] = c; r["quote"] = q;
                    sb.AppendLine(App.Json().Serialize(r));
                }
            }
            return sb.ToString().TrimEnd();
        }
    }
}
