// Trade v1: the best cargo runs from where you are, and the best place to sell what you carry.
//
// Inputs:
//   * UEX community data (api.uexcorp.space, public, no account): commodity prices every 30 minutes,
//     terminals and vehicles every 12 hours, routes from the current terminals on demand. Cached on disk
//     in %APPDATA%\VerseDeckLink\uex so the deck works offline with the last copy.
//   * Game.log: where you are (RequestLocationInventory and Calculate Route lines), what you bought
//     (SendCommodityBuyRequest) and sold (SendCommoditySellRequest).
//   * Game telemetry: wallet and ship.
// Output: a {t:'trade'} message for the widget's Trade block, sent whenever it changes.
// The hold is kept in trade.json so it survives restarts; the deck can clear it (cargo lost, sold elsewhere).

using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;

namespace VerseDeckLink
{
    static class Trade
    {
        const string Api = "https://api.uexcorp.space/2.0/";
        static readonly TimeSpan PricesEvery = TimeSpan.FromMinutes(30), StaticEvery = TimeSpan.FromHours(12), RoutesEvery = TimeSpan.FromMinutes(30);

        class Term { public int Id; public string Name, Nick, Station, City, Outpost, Display, Code, Planet, Moon, System, Orbit, Type; public bool Live; public int Box; }
        /// <summary>A place you can trade at: one or more commodity terminals under one station, city or outpost name.</summary>
        class Place { public string Key, Name, Sys, Body, Sub, Kind; public int Box; public List<int> Terms = new List<int>(); }
        class Price { public int C, T; public string CName; public double Buy, Sell, ScuBuy; public long Modified; }
        class Veh { public string Name, Full, Company; public int Scu; public bool Ground; }
        class RouteRow { public int C, From, To; public string CName; public double PFrom, PTo; public double Gm; }
        public class Lot { public int C; public string Name; public string Guid; public double Scu; public double Paid; public string From; public string At; }

        static readonly object gate = new object();
        static Dictionary<int, Term> terms = new Dictionary<int, Term>();
        static List<Price> prices = new List<Price>();
        static List<Veh> vehicles = new List<Veh>();
        static DateTime pricesAt = DateTime.MinValue, staticAt = DateTime.MinValue;
        static readonly Dictionary<int, KeyValuePair<DateTime, List<RouteRow>>> routes = new Dictionary<int, KeyValuePair<DateTime, List<RouteRow>>>();
        static readonly Dictionary<string, double> distances = new Dictionary<string, double>();

        // Persisted state
        static string locKey = "", locName = "", locAt = "";
        static string lastTs = "";
        static string ship = "";
        static List<Lot> hold = new List<Lot>();
        static Dictionary<string, int> guids = new Dictionary<string, int>();
        // Choices made on the deck's Trade screen: a ship ('' = the one you fly), where from ('' = here, '*' = anywhere)
        // and where to ('' = anywhere). Places are Place.Key values.
        static string pickShip = "", pickFrom = "", pickTo = "", pickReach = "";   // reach: '' = same system, 'all' = across systems

        static Dictionary<string, Place> places = new Dictionary<string, Place>();
        static Dictionary<int, Place> placeOf = new Dictionary<int, Place>();
        static Dictionary<string, object> catalog;
        static long catalogVer, catalogSent = -1;
        static readonly AutoResetEvent wake = new AutoResetEvent(false);

        static string lastSent = "";
        static string lastInputs = "";
        static volatile bool dirty = true;
        static Dictionary<string, object> current;
        public static bool Persist = true;
        static HttpClient http;

        static string Dir { get { return Path.Combine(App.DataDir, "uex"); } }
        static string StateFile { get { return Path.Combine(App.DataDir, "trade.json"); } }

        // ------------------------------------------------------------------ start / loop

        public static void Start()
        {
            LoadState();
            LoadCache();
            Thread t = new Thread(Loop) { IsBackground = true, Name = "trade" };
            t.Start();
        }

        static void Loop()
        {
            while (true)
            {
                try { Tick(true); } catch (Exception e) { App.Log("trade: " + e.Message); }
                wake.WaitOne(2000);
            }
        }

        /// <summary>Refresh data when due, recompute when anything changed, and broadcast a changed result.</summary>
        public static void Tick(bool broadcast)
        {
            bool want = App.Game == null || App.Game.Running || prices.Count == 0;
            if (want) Refresh();
            ReadTelemetry();
            if (broadcast && App.Server != null)
            {
                Dictionary<string, object> cat = null;
                lock (gate) if (catalogSent != catalogVer) { catalogSent = catalogVer; cat = Catalog(); }
                if (cat != null) App.Server.Broadcast(cat);
            }
            string inputs;
            lock (gate) inputs = locKey + "|" + ship + "|" + HoldKey() + "|" + Wallet() / 10000 + "|" + pricesAt.Ticks + "|" + staticAt.Ticks;
            if (!dirty && inputs == lastInputs) return;
            dirty = false;
            lastInputs = inputs;
            Dictionary<string, object> msg = Compute();
            string s = App.Json().Serialize(msg);
            lock (gate) current = msg;
            if (s == lastSent) return;
            lastSent = s;
            if (broadcast && App.Server != null) App.Server.Broadcast(msg);
        }

        public static Dictionary<string, object> Message()
        {
            lock (gate) return current ?? new Dictionary<string, object> { { "t", "trade" }, { "state", "loading" } };
        }

        /// <summary>The ships with a cargo hold and the places with a commodity terminal, for the Trade screen's pickers.</summary>
        public static Dictionary<string, object> Catalog()
        {
            lock (gate)
            {
                if (catalog != null) return catalog;
                List<object> sl = new List<object>();
                List<Veh> vs = new List<Veh>(vehicles);
                vs.Sort((a, b) => string.Compare(a.Full, b.Full, StringComparison.OrdinalIgnoreCase));
                foreach (Veh v in vs) if (v.Scu > 0) sl.Add(new Dictionary<string, object> { { "n", v.Full }, { "s", v.Scu }, { "co", ShortCompany(v.Company) } });
                List<Place> ps = new List<Place>(places.Values);
                ps.Sort((a, b) => string.Compare(a.Sys + "|" + a.Body + "|" + a.Name, b.Sys + "|" + b.Body + "|" + b.Name, StringComparison.OrdinalIgnoreCase));
                List<object> pl = new List<object>();
                foreach (Place p in ps)
                    pl.Add(new Dictionary<string, object> { { "k", p.Key }, { "n", p.Name }, { "sys", p.Sys }, { "body", p.Body }, { "sub", p.Sub }, { "kind", p.Kind }, { "box", p.Box } });
                catalog = new Dictionary<string, object> { { "t", "tradecat" }, { "ships", sl }, { "places", pl }, { "ground", GroundWords(vehicles) } };
                return catalog;
            }
        }

        /// <summary>
        /// The words that mark a ground vehicle in the game's class and seat names (csv, cyclone, roc), from UEX's own label,
        /// so a new vehicle works without a widget update. A word a ship's name also uses is left out, and so is the ATLS,
        /// a suit you wear rather than drive.
        /// </summary>
        static List<string> GroundWords(List<Veh> all)
        {
            HashSet<string> ships = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "atls" };
            foreach (Veh v in all) if (!v.Ground) foreach (string w in Regex.Split(v.Full + " " + v.Name, "[^A-Za-z0-9]+")) ships.Add(w);
            SortedSet<string> words = new SortedSet<string>(StringComparer.Ordinal);
            foreach (Veh v in all)
            {
                if (!v.Ground) continue;
                string w = Regex.Match(v.Name ?? "", "^[A-Za-z0-9]+").Value.ToLowerInvariant();
                if (w.Length >= 3 && !ships.Contains(w)) words.Add(w);
            }
            return new List<string>(words);
        }

        static string ShortCompany(string c)
        {
            if (string.IsNullOrEmpty(c)) return "Other";
            Dictionary<string, string> known = new Dictionary<string, string> {
                { "Musashi Industrial and Starflight Concern", "MISC" }, { "Roberts Space", "RSI" }, { "Roberts Space Industries", "RSI" },
                { "Esperia Incorporation", "Esperia" }, { "Gatac Manufacture", "Gatac" }, { "Tumbril Land Systems", "Tumbril" },
                { "Argo Astronautics", "Argo" }, { "Aegis Dynamics", "Aegis" }, { "Origin Jumpworks", "Origin" }, { "Consolidated Outland", "C.O." } };
            string k;
            if (known.TryGetValue(c, out k)) return k;
            string[] cut = { " Interplanetary", " Spacecraft", " Space Engineering", " Aerospace", " Space Systems", " Corporation", " Group", " Industries", " Industrial", " Inc." };
            foreach (string x in cut) if (c.EndsWith(x, StringComparison.Ordinal) && c.Length > x.Length + 2) return c.Substring(0, c.Length - x.Length);
            return c;
        }

        /// <summary>From the widget: {op:'clear'} empties the hold; {op:'set', ship, from, to} changes the Trade screen's choices
        /// (only the keys sent); {op:'swap'} swaps from and to.</summary>
        public static void Command(Dictionary<string, object> m)
        {
            string op = m.ContainsKey("op") ? Convert.ToString(m["op"]) : "";
            if (op == "clear")
            {
                lock (gate) hold.Clear();
                App.Log("trade: hold cleared from the deck");
            }
            else if (op == "set")
            {
                lock (gate)
                {
                    if (m.ContainsKey("ship")) pickShip = Convert.ToString(m["ship"]) ?? "";
                    if (m.ContainsKey("from")) pickFrom = Convert.ToString(m["from"]) ?? "";
                    if (m.ContainsKey("to")) pickTo = Convert.ToString(m["to"]) ?? "";
                    if (m.ContainsKey("reach")) pickReach = Convert.ToString(m["reach"]) == "all" ? "all" : "";
                    if (pickTo == "*") pickTo = "";
                }
            }
            else if (op == "swap")
            {
                lock (gate)
                {
                    string from = pickFrom;
                    if (from == "") { Place h = HerePlace(); from = h != null ? h.Key : ""; }
                    pickFrom = pickTo == "" ? "*" : pickTo;
                    pickTo = from == "*" ? "" : from;
                }
            }
            else return;
            SaveState();
            dirty = true;
            wake.Set();
        }

        // ------------------------------------------------------------------ Game.log

        static readonly Regex TsRx = new Regex(@"^<(\d{4}-\d\d-\d\dT[\d:.]+Z)>");
        static readonly Regex LocRx = new Regex(@"<RequestLocationInventory> Player\[[^\]]*\] requested inventory for Location\[([^\]]+)\]");
        static readonly Regex RouteRx = new Regex(@"Projected Start Location is (.+?) for route to destination");
        static readonly Regex BuyRx = new Regex(@"SendCommodityBuyRequest>.*?shopName\[([^\]]*)\].*?shopPricePerCentiSCU\[([\d.]+)\] resourceGUID\[([^\]]+)\].*?quantity\[([\d.]+) cSCU\]");
        static readonly Regex SellRx = new Regex(@"SendCommoditySellRequest>.*?amount\[([\d.]+)\] resourceGUID\[([^\]]+)\].*?quantity\[([\d.]+)\]");

        /// <summary>Every Game.log line the tray reads, in order (the replay at start as well as new lines).</summary>
        public static void OnLines(List<string> lines)
        {
            bool changed = false;
            foreach (string line in lines)
            {
                if (line.IndexOf("RequestLocationInventory", StringComparison.Ordinal) < 0 && line.IndexOf("Projected Start Location", StringComparison.Ordinal) < 0 &&
                    line.IndexOf("SendCommodity", StringComparison.Ordinal) < 0) continue;
                Match tm = TsRx.Match(line);
                string ts = tm.Success ? tm.Groups[1].Value : "";
                lock (gate)
                {
                    Match m = LocRx.Match(line);
                    if (!m.Success) m = RouteRx.Match(line);
                    if (m.Success)
                    {
                        if (string.CompareOrdinal(ts, locAt) >= 0) { SetLocation(m.Groups[1].Value.Trim(), ts); changed = true; }
                        continue;
                    }
                    // Buys and sells change the hold once: skip lines already counted before a restart.
                    if (ts.Length == 0 || string.CompareOrdinal(ts, lastTs) <= 0) continue;
                    m = BuyRx.Match(line);
                    if (m.Success)
                    {
                        lastTs = ts;
                        double unit = D(m.Groups[2].Value) * 100, scu = D(m.Groups[4].Value) / 100;
                        AddBuy(m.Groups[3].Value, unit, scu, ts);
                        changed = true;
                        continue;
                    }
                    m = SellRx.Match(line);
                    if (m.Success)
                    {
                        lastTs = ts;
                        RemoveSell(m.Groups[2].Value, D(m.Groups[3].Value), D(m.Groups[1].Value));
                        changed = true;
                    }
                }
            }
            if (changed) { SaveState(); dirty = true; }
        }

        static void SetLocation(string key, string ts)
        {
            locKey = key;
            locAt = ts;
            List<Term> here = TermsAt(key);
            locName = here.Count > 0 ? PlaceName(here[0]) : Pretty(key);
        }

        static void AddBuy(string guid, double unit, double scu, string ts)
        {
            int c;
            string name;
            if (!guids.TryGetValue(guid, out c)) c = GuessCommodity(unit);
            name = c > 0 ? CommodityName(c) : "Unknown cargo";
            if (c > 0) guids[guid] = c;
            Lot lot = null;
            foreach (Lot l in hold) if (l.Guid == guid) { lot = l; break; }
            if (lot == null) { lot = new Lot { C = c, Name = name, Guid = guid, From = locName, At = ts }; hold.Add(lot); }
            double total = lot.Scu * lot.Paid + scu * unit;
            lot.Scu += scu;
            lot.Paid = lot.Scu > 0 ? total / lot.Scu : unit;
            App.Log("trade: bought " + scu.ToString("0.##", CultureInfo.InvariantCulture) + " SCU " + name + " at " + Math.Round(unit) + "/SCU" + (locName.Length > 0 ? " at " + locName : ""));
        }

        static void RemoveSell(string guid, double scu, double amount)
        {
            Lot lot = null;
            foreach (Lot l in hold) if (l.Guid == guid) { lot = l; break; }
            string name = lot != null ? lot.Name : guids.ContainsKey(guid) ? CommodityName(guids[guid]) : "cargo";
            App.Log("trade: sold " + scu + " SCU " + name + " for " + Math.Round(amount) + (lot != null && lot.Paid > 0 ? " (profit " + Math.Round(amount - scu * lot.Paid) + ")" : ""));
            if (lot == null) return;
            lot.Scu -= scu;
            if (lot.Scu <= 0.005) hold.Remove(lot);
        }

        /// <summary>The commodity sold here at this price (the buy line has no name). Falls back to anywhere at that exact price.</summary>
        static int GuessCommodity(double unit)
        {
            List<Term> here = TermsAt(locKey);
            HashSet<int> ids = new HashSet<int>();
            foreach (Term t in here) ids.Add(t.Id);
            int best = 0; double bestErr = double.MaxValue;
            foreach (Price p in prices)
            {
                if (p.Buy <= 0) continue;
                double err = Math.Abs(p.Buy - unit) / unit;
                if (ids.Count > 0 && !ids.Contains(p.T)) continue;
                if (ids.Count == 0 && err > 0.002) continue;
                if (err < bestErr) { bestErr = err; best = p.C; }
            }
            return bestErr <= (ids.Count > 0 ? 0.08 : 0.002) ? best : 0;
        }

        // ------------------------------------------------------------------ telemetry

        static long walletCache = -1;
        static void ReadTelemetry()
        {
            Dictionary<string, object> d = TelemetryLink.Current;
            if (d == null) return;
            Dictionary<string, object> me = d.ContainsKey("me") ? d["me"] as Dictionary<string, object> : null;
            Dictionary<string, object> sh = d.ContainsKey("ship") ? d["ship"] as Dictionary<string, object> : null;
            if (me != null && me.ContainsKey("uec")) { try { walletCache = Convert.ToInt64(me["uec"], CultureInfo.InvariantCulture); } catch { } }
            if (sh != null && sh.ContainsKey("cls"))
            {
                string cls = Convert.ToString(sh["cls"]);
                lock (gate)
                {
                    Veh v = Vehicle(cls);
                    // Remember the last ship that carries cargo: you trade on foot at the terminal.
                    if (v != null && v.Scu > 0 && cls != ship) { ship = cls; SaveState(); }
                }
            }
        }
        static long Wallet() { return walletCache; }

        // ------------------------------------------------------------------ compute

        static Dictionary<string, object> Compute()
        {
            Dictionary<string, object> o = new Dictionary<string, object>();
            o["t"] = "trade";
            Place here, from, to; Veh auto, v; List<Lot> lots; List<Term> hereTerms; string pShip, pFrom, pTo; bool wide;
            lock (gate)
            {
                o["pick"] = new Dictionary<string, object> { { "ship", pickShip }, { "from", pickFrom }, { "to", pickTo }, { "reach", pickReach } };
                if (prices.Count == 0 || terms.Count == 0) { o["state"] = "nodata"; o["note"] = "Waiting for UEX prices"; return o; }
                pShip = pickShip; pFrom = pickFrom; pTo = pickTo; wide = pickReach == "all";
                hereTerms = TermsAt(locKey);
                here = HerePlace();
                auto = Vehicle(ship);
                v = pShip.Length > 0 ? VehicleFull(pShip) : null;
                if (v == null) v = auto;
                from = pFrom == "" ? here : pFrom == "*" ? null : Find(pFrom);
                to = pTo == "" ? null : Find(pTo);
                lots = new List<Lot>(hold);
                o["loc"] = here != null ? here.Name : locName;
                o["locAt"] = locAt;
                o["pricesAge"] = (int)(DateTime.UtcNow - pricesAt).TotalMinutes;
            }
            long wallet = Wallet();
            if (wallet >= 0) o["uec"] = wallet;
            if (v != null) { o["ship"] = v.Full; o["scu"] = v.Scu; }
            o["shipAuto"] = v == null || v == auto && (pShip.Length == 0 || VehicleFull(pShip) == null);
            if (auto != null) o["detected"] = auto.Full;
            if (here != null) o["here"] = PlaceInfo(here);
            if (from != null) o["from"] = PlaceInfo(from);
            if (to != null) o["to"] = PlaceInfo(to);

            double used = 0;
            foreach (Lot l in lots) used += l.Scu;
            if (lots.Count > 0)
            {
                List<object> hl = new List<object>();
                foreach (Lot l in lots) hl.Add(SellOptions(l, hereTerms));
                o["hold"] = hl;
                o["used"] = Math.Round(used, 2);
            }

            // Markets: what the chosen places buy and sell, each priced against the other end (or anywhere).
            if (from != null) o["mFrom"] = Market(from, to, wide);
            if (to != null) o["mTo"] = Market(to, from, wide);

            bool noFrom = pFrom == "" && here == null;
            if (v != null && !noFrom)
            {
                List<Dictionary<string, object>> runs = Runs(from, to, v.Scu, wallet, wide);
                List<object> rl = new List<object>(runs);
                o["runs"] = rl;
                // The deck's small Trade block: one line per commodity, best three.
                List<object> top = new List<object>();
                HashSet<string> seen = new HashSet<string>();
                foreach (Dictionary<string, object> d in runs) { if (!seen.Add((string)d["c"])) continue; top.Add(d); if (top.Count == 3) break; }
                o["routes"] = top;
            }

            if (lots.Count > 0) o["state"] = "sell";
            else if (noFrom) { o["state"] = "noloc"; o["note"] = locKey.Length > 0 ? "No trade terminal known at " + locName : "Location unknown: open the station inventory, plot a route, or pick a start"; }
            else if (v == null) { o["state"] = "noship"; o["note"] = "Pick your ship, or sit in it once so the deck knows its hold"; }
            else o["state"] = "buy";
            return o;
        }

        static Dictionary<string, object> PlaceInfo(Place p)
        {
            return new Dictionary<string, object> { { "k", p.Key }, { "n", p.Name }, { "sub", p.Sub }, { "body", p.Body }, { "sys", p.Sys }, { "box", p.Box } };
        }

        static Place Find(string key) { Place p; return places.TryGetValue(key, out p) ? p : null; }

        /// <summary>The place you are at, from the last location in Game.log. Call under the gate.</summary>
        static Place HerePlace()
        {
            foreach (Term t in TermsAt(locKey)) { Place p; if (placeOf.TryGetValue(t.Id, out p)) return p; }
            return null;
        }

        /// <summary>For tools that only read prices (the mining reader's --mine-check).</summary>
        public static void LoadForTools() { LoadCache(); }

        /// <summary>
        /// The best price a commodity sells for, by name (case ignored), preferring the system you are in.
        /// 0 when UEX has no sell price for it. `where` is the place name.
        /// </summary>
        public static double BestSell(string commodity, out string where)
        {
            where = "";
            if (string.IsNullOrEmpty(commodity)) return 0;
            lock (gate)
            {
                Place here = HerePlace();
                string sys = here != null ? here.Sys : "Stanton";
                double best = 0, bestAny = 0; string whereAny = "";
                foreach (Price p in prices)
                {
                    if (p.Sell <= 0 || !string.Equals(p.CName, commodity, StringComparison.OrdinalIgnoreCase)) continue;
                    Place pl; placeOf.TryGetValue(p.T, out pl);
                    Term t; terms.TryGetValue(p.T, out t);
                    string name = pl != null ? pl.Name : t != null ? t.Display : "";
                    if (p.Sell > bestAny) { bestAny = p.Sell; whereAny = name; }
                    if ((pl != null ? pl.Sys : t != null ? t.System : "") == sys && p.Sell > best) { best = p.Sell; where = name; }
                }
                if (best <= 0) { where = whereAny; return bestAny; }
                return best;
            }
        }

        static Veh VehicleFull(string full)
        {
            if (string.IsNullOrEmpty(full)) return null;
            List<Veh> vs; lock (gate) vs = vehicles;
            foreach (Veh v in vs) if (v.Full == full) return v;
            return null;
        }

        static double Hours(long modified) { return modified > 0 ? (DateTimeOffset.UtcNow.ToUnixTimeSeconds() - modified) / 3600.0 : -1; }

        /// <summary>The best cargo runs: buy at a terminal in `from` (null = anywhere), sell at one in `to` (null = anywhere).
        /// Worked out from UEX prices; a full hold, capped by the stock UEX last saw and by the wallet. Best per commodity
        /// and pair of places, at most two per commodity, twelve in all.</summary>
        static List<Dictionary<string, object>> Runs(Place from, Place to, int hold, long wallet, bool wide)
        {
            List<Price> ps; Dictionary<int, Term> ts; Dictionary<int, Place> po;
            lock (gate) { ps = prices; ts = terms; po = placeOf; }
            Dictionary<int, List<Price>> buys = new Dictionary<int, List<Price>>(), sells = new Dictionary<int, List<Price>>();
            foreach (Price p in ps)
            {
                Place pl;
                if (!po.TryGetValue(p.T, out pl)) continue;
                if (p.Buy > 0 && (from == null || pl == from)) { List<Price> l; if (!buys.TryGetValue(p.C, out l)) buys[p.C] = l = new List<Price>(); l.Add(p); }
                if (p.Sell > 0 && (to == null || pl == to)) { List<Price> l; if (!sells.TryGetValue(p.C, out l)) sells[p.C] = l = new List<Price>(); l.Add(p); }
            }
            Dictionary<string, KeyValuePair<double, Price[]>> best = new Dictionary<string, KeyValuePair<double, Price[]>>();
            Dictionary<string, double> scus = new Dictionary<string, double>();
            foreach (KeyValuePair<int, List<Price>> kv in buys)
            {
                List<Price> sl;
                if (!sells.TryGetValue(kv.Key, out sl)) continue;
                foreach (Price b in kv.Value)
                {
                    double scu = hold;
                    if (b.ScuBuy > 0) scu = Math.Min(scu, b.ScuBuy);
                    if (wallet > 0) scu = Math.Min(scu, Math.Floor(wallet / b.Buy));
                    scu = Math.Floor(scu);
                    if (scu < 1) continue;
                    Place bp = po[b.T];
                    foreach (Price s in sl)
                    {
                        if (s.Sell <= b.Buy) continue;
                        Place sp = po[s.T];
                        if (sp == bp) continue;
                        // Unless asked for every system, stay in one (the picked end's, or the same at both ends).
                        if (!wide && (from == null || to == null) && sp.Sys != bp.Sys) continue;
                        double profit = scu * (s.Sell - b.Buy);
                        string k = b.C + ">" + bp.Key + ">" + sp.Key;
                        KeyValuePair<double, Price[]> cur;
                        if (best.TryGetValue(k, out cur) && cur.Key >= profit) continue;
                        best[k] = new KeyValuePair<double, Price[]>(profit, new[] { b, s });
                        scus[k] = scu;
                    }
                }
            }
            List<KeyValuePair<string, KeyValuePair<double, Price[]>>> all = new List<KeyValuePair<string, KeyValuePair<double, Price[]>>>(best);
            all.Sort((a, b) => b.Value.Key.CompareTo(a.Value.Key));
            List<Dictionary<string, object>> outl = new List<Dictionary<string, object>>();
            Dictionary<int, int> perC = new Dictionary<int, int>();
            foreach (KeyValuePair<string, KeyValuePair<double, Price[]>> e in all)
            {
                Price b = e.Value.Value[0], s = e.Value.Value[1];
                int n; perC.TryGetValue(b.C, out n);
                if (n >= 2) continue;
                perC[b.C] = n + 1;
                Place bp = po[b.T], sp = po[s.T];
                double scu = scus[e.Key];
                Dictionary<string, object> d = new Dictionary<string, object>();
                d["c"] = b.CName;
                d["from"] = bp.Name; d["fromSub"] = bp.Sub + (bp.Sys != sp.Sys ? ", " + bp.Sys : "");
                d["to"] = sp.Name; d["toSub"] = sp.Sub + (bp.Sys != sp.Sys ? ", " + sp.Sys : "");
                d["fk"] = bp.Key; d["tk"] = sp.Key;
                d["buy"] = Math.Round(b.Buy); d["sell"] = Math.Round(s.Sell);
                d["scu"] = scu; d["cost"] = Math.Round(scu * b.Buy); d["profit"] = Math.Round(e.Value.Key);
                d["margin"] = Math.Round(s.Sell - b.Buy);
                if (b.ScuBuy > 0) d["stock"] = Math.Round(b.ScuBuy);
                d["box"] = Math.Min(bp.Box > 0 ? bp.Box : 99, sp.Box > 0 ? sp.Box : 99);
                double age = Math.Max(Hours(b.Modified), Hours(s.Modified));
                if (age >= 0) d["age"] = (int)age;
                if (bp.Sys != sp.Sys) d["jump"] = true;
                double gm = Distance(b.T, s.T);
                if (gm >= 0) d["gm"] = Math.Round(gm);
                outl.Add(d);
                if (outl.Count == 12) break;
            }
            // Equal profits (the same price at two places): the nearer one first.
            Comparison<Dictionary<string, object>> cmp = (x, y) =>
            {
                int c = Convert.ToDouble(y["profit"]).CompareTo(Convert.ToDouble(x["profit"]));
                if (c != 0) return c;
                double gx = x.ContainsKey("gm") ? Convert.ToDouble(x["gm"]) : 1e9, gy = y.ContainsKey("gm") ? Convert.ToDouble(y["gm"]) : 1e9;
                return gx.CompareTo(gy);
            };
            for (int i = 1; i < outl.Count; i++)
                for (int j = i; j > 0 && cmp(outl[j - 1], outl[j]) > 0; j--) { Dictionary<string, object> t = outl[j]; outl[j] = outl[j - 1]; outl[j - 1] = t; }
            return outl;
        }

        /// <summary>What a place buys and sells. Each commodity it sells is priced against the best place to sell it
        /// (in `other` when one is picked); each it buys against the cheapest place to get it.</summary>
        static Dictionary<string, object> Market(Place at, Place other, bool wide)
        {
            List<Price> ps; Dictionary<int, Place> po;
            lock (gate) { ps = prices; po = placeOf; }
            Dictionary<int, Price> buyHere = new Dictionary<int, Price>(), sellHere = new Dictionary<int, Price>();
            Dictionary<int, Price> bestSell = new Dictionary<int, Price>(), bestBuy = new Dictionary<int, Price>();
            foreach (Price p in ps)
            {
                Place pl;
                if (!po.TryGetValue(p.T, out pl)) continue;
                Price cur;
                if (pl == at)
                {
                    if (p.Buy > 0 && (!buyHere.TryGetValue(p.C, out cur) || p.Buy < cur.Buy)) buyHere[p.C] = p;
                    if (p.Sell > 0 && (!sellHere.TryGetValue(p.C, out cur) || p.Sell > cur.Sell)) sellHere[p.C] = p;
                    continue;
                }
                if (other != null && pl != other) continue;
                if (other == null && !wide && pl.Sys != at.Sys) continue;
                if (p.Sell > 0 && (!bestSell.TryGetValue(p.C, out cur) || p.Sell > cur.Sell)) bestSell[p.C] = p;
                if (p.Buy > 0 && (!bestBuy.TryGetValue(p.C, out cur) || p.Buy < cur.Buy)) bestBuy[p.C] = p;
            }
            List<Dictionary<string, object>> buy = new List<Dictionary<string, object>>(), sell = new List<Dictionary<string, object>>();
            foreach (Price p in buyHere.Values)
            {
                Dictionary<string, object> d = new Dictionary<string, object> { { "c", p.CName }, { "price", Math.Round(p.Buy) } };
                if (p.ScuBuy > 0) d["stock"] = Math.Round(p.ScuBuy);
                double age = Hours(p.Modified); if (age >= 0) d["age"] = (int)age;
                Price s;
                if (bestSell.TryGetValue(p.C, out s)) { d["best"] = po[s.T].Name; d["bk"] = po[s.T].Key; d["bp"] = Math.Round(s.Sell); d["margin"] = Math.Round(s.Sell - p.Buy); }
                buy.Add(d);
            }
            foreach (Price p in sellHere.Values)
            {
                Dictionary<string, object> d = new Dictionary<string, object> { { "c", p.CName }, { "price", Math.Round(p.Sell) } };
                double age = Hours(p.Modified); if (age >= 0) d["age"] = (int)age;
                Price b;
                if (bestBuy.TryGetValue(p.C, out b)) { d["best"] = po[b.T].Name; d["bk"] = po[b.T].Key; d["bp"] = Math.Round(b.Buy); d["margin"] = Math.Round(p.Sell - b.Buy); }
                sell.Add(d);
            }
            Comparison<Dictionary<string, object>> byMargin = (a, b) =>
            {
                double ma = a.ContainsKey("margin") ? Convert.ToDouble(a["margin"]) : -1e12, mb = b.ContainsKey("margin") ? Convert.ToDouble(b["margin"]) : -1e12;
                int c = mb.CompareTo(ma);
                return c != 0 ? c : Convert.ToDouble(b["price"]).CompareTo(Convert.ToDouble(a["price"]));
            };
            buy.Sort(byMargin); sell.Sort(byMargin);
            if (buy.Count > 24) buy.RemoveRange(24, buy.Count - 24);
            if (sell.Count > 24) sell.RemoveRange(24, sell.Count - 24);
            return new Dictionary<string, object> { { "k", at.Key }, { "n", at.Name }, { "buy", new List<object>(buy) }, { "sell", new List<object>(sell) } };
        }

        static Dictionary<string, object> SellOptions(Lot l, List<Term> here)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["c"] = l.Name; d["scu"] = Math.Round(l.Scu, 2); d["paid"] = Math.Round(l.Paid); d["from"] = l.From ?? "";
            List<Price> best = new List<Price>();
            lock (gate)
            {
                foreach (Price p in prices)
                {
                    Term t;
                    if (p.C != l.C || p.Sell <= 0 || !terms.TryGetValue(p.T, out t) || !t.Live) continue;
                    best.Add(p);
                }
            }
            best.Sort((a, b) => b.Sell.CompareTo(a.Sell));
            // The best-paying places (one per place, up to 8), then nearest first among equal prices.
            List<Dictionary<string, object>> cand = new List<Dictionary<string, object>>();
            HashSet<string> places = new HashSet<string>();
            int origin = here.Count > 0 ? here[0].Id : 0;
            foreach (Price p in best)
            {
                Term t;
                lock (gate) t = terms[p.T];
                if (!places.Add(PlaceName(t))) continue;
                Dictionary<string, object> o = new Dictionary<string, object>();
                o["to"] = PlaceName(t);
                o["toSub"] = Where(t);
                o["price"] = Math.Round(p.Sell);
                o["profit"] = Math.Round(l.Scu * (p.Sell - l.Paid));
                double gm = origin > 0 ? Distance(origin, t.Id) : -1;
                if (gm >= 0) o["gm"] = Math.Round(gm);
                if (p.Modified > 0) o["age"] = (int)(DateTimeOffset.UtcNow.ToUnixTimeSeconds() - p.Modified) / 3600;
                cand.Add(o);
                if (cand.Count == 8) break;
            }
            cand.Sort((a, b) =>
            {
                int c = Convert.ToDouble(b["price"]).CompareTo(Convert.ToDouble(a["price"]));
                if (c != 0) return c;
                double ga = a.ContainsKey("gm") ? Convert.ToDouble(a["gm"]) : 1e9, gb = b.ContainsKey("gm") ? Convert.ToDouble(b["gm"]) : 1e9;
                return ga.CompareTo(gb);
            });
            List<object> opts = new List<object>();
            for (int i = 0; i < cand.Count && i < 3; i++) opts.Add(cand[i]);
            d["best"] = opts;
            return d;
        }

        // ------------------------------------------------------------------ names and matching

        static string Norm(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            StringBuilder b = new StringBuilder();
            foreach (char ch in s.ToLowerInvariant()) if (char.IsLetterOrDigit(ch)) b.Append(ch);
            return b.ToString();
        }

        /// <summary>Log location codes to a plain key: RR_MIC_L1 -> micl1, Stanton4_NewBabbage -> newbabbage.</summary>
        static string LocKey(string code)
        {
            string s = code;
            if (s.StartsWith("RR_", StringComparison.Ordinal)) s = s.Substring(3);
            s = Regex.Replace(s, @"^[A-Za-z]+\d+[a-z]?_", "");
            return Norm(s);
        }

        static string Pretty(string code)
        {
            string s = code;
            if (s.StartsWith("RR_", StringComparison.Ordinal)) s = s.Substring(3).Replace('_', '-');
            s = Regex.Replace(s, @"^[A-Za-z]+\d+[a-z]?_", "");
            s = Regex.Replace(s, "([a-z])([A-Z])", "$1 $2").Replace('_', ' ');
            return s;
        }

        /// <summary>The commodity terminals at a location named in the log.</summary>
        static List<Term> TermsAt(string code)
        {
            List<Term> list = new List<Term>();
            if (string.IsNullOrEmpty(code)) return list;
            string k = LocKey(code);
            if (k.Length < 3) return list;
            foreach (Term t in terms.Values)
            {
                if (t.Type != "commodity" && t.Type != "commodity_raw") continue;
                string[] f = { Norm(t.Nick), Norm(t.Code), Norm(t.Station), Norm(t.City), Norm(t.Outpost), Norm(t.Display) };
                bool hit = false;
                foreach (string x in f) if (x.Length > 0 && (x == k || (k.Length >= 4 && x.StartsWith(k, StringComparison.Ordinal)))) { hit = true; break; }
                if (hit) list.Add(t);
            }
            return list;
        }

        static string PlaceName(Term t)
        {
            if (!string.IsNullOrEmpty(t.Station)) return t.Station;
            if (!string.IsNullOrEmpty(t.City)) return t.City;
            if (!string.IsNullOrEmpty(t.Outpost)) return t.Outpost;
            return !string.IsNullOrEmpty(t.Display) ? t.Display : t.Name;
        }

        static string Where(Term t)
        {
            List<string> p = new List<string>();
            if (!string.IsNullOrEmpty(t.Moon)) p.Add(t.Moon);
            else if (!string.IsNullOrEmpty(t.Planet)) p.Add(t.Planet);
            if (!string.IsNullOrEmpty(t.System)) p.Add(t.System);
            return string.Join(" / ", p.ToArray());
        }

        static string CommodityName(int c)
        {
            foreach (Price p in prices) if (p.C == c) return p.CName;
            return "Commodity " + c;
        }

        static Price PriceAt(int c, int t)
        {
            lock (gate) foreach (Price p in prices) if (p.C == c && p.T == t) return p;
            return null;
        }

        /// <summary>Telemetry class (ARGO_RAFT, AEGS_Sabre_Comet) to the UEX vehicle.</summary>
        static Veh Vehicle(string cls)
        {
            if (string.IsNullOrEmpty(cls)) return null;
            string full = Norm(cls);
            int us = cls.IndexOf('_');
            string tail = us > 0 ? Norm(cls.Substring(us + 1)) : full;
            Veh hit = null;
            foreach (Veh v in vehicles) if (Norm(v.Name) == tail || Norm(v.Full) == full) { hit = v; break; }
            return hit;
        }

        static string HoldKey()
        {
            StringBuilder b = new StringBuilder();
            foreach (Lot l in hold) b.Append(l.Guid).Append(':').Append(l.Scu.ToString(CultureInfo.InvariantCulture)).Append(';');
            return b.ToString();
        }

        static double D(string s) { double v; double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out v); return v; }

        // ------------------------------------------------------------------ UEX data

        static HttpClient Http()
        {
            if (http == null)
            {
                http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
                http.DefaultRequestHeaders.UserAgent.ParseAdd("VerseDeckLink/" + App.Version);
            }
            return http;
        }

        static string Get(string path)
        {
            using (HttpResponseMessage r = Http().GetAsync(Api + path).GetAwaiter().GetResult())
            {
                r.EnsureSuccessStatusCode();
                return r.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            }
        }

        static DateTime nextTry = DateTime.MinValue;
        static void Refresh()
        {
            if (DateTime.UtcNow < nextTry) return;
            try
            {
                if (DateTime.UtcNow - staticAt > StaticEvery)
                {
                    string t = Get("terminals"), v = Get("vehicles");
                    Save("terminals.json", t); Save("vehicles.json", v);
                    lock (gate) { ParseTerms(t); ParseVehicles(v); staticAt = DateTime.UtcNow; }
                    App.Log("trade: UEX terminals and vehicles updated (" + terms.Count + " terminals, " + vehicles.Count + " vehicles)");
                }
                if (DateTime.UtcNow - pricesAt > PricesEvery)
                {
                    string p = Get("commodities_prices_all");
                    Save("prices.json", p);
                    lock (gate) { ParsePrices(p); pricesAt = DateTime.UtcNow; routes.Clear(); }
                    App.Log("trade: UEX prices updated (" + prices.Count + " rows)");
                }
            }
            catch (Exception e)
            {
                App.Log("trade: UEX update failed: " + e.Message);
                nextTry = DateTime.UtcNow.AddMinutes(5);
            }
        }

        static List<RouteRow> RoutesFrom(int terminal)
        {
            lock (gate)
            {
                KeyValuePair<DateTime, List<RouteRow>> c;
                if (routes.TryGetValue(terminal, out c) && DateTime.UtcNow - c.Key < RoutesEvery) return c.Value;
            }
            List<RouteRow> list = new List<RouteRow>();
            try
            {
                string json = Get("commodities_routes?id_terminal_origin=" + terminal);
                using (JsonDocument doc = JsonDocument.Parse(json))
                {
                    foreach (JsonElement e in Data(doc))
                    {
                        list.Add(new RouteRow
                        {
                            C = I(e, "id_commodity"), From = I(e, "id_terminal_origin"), To = I(e, "id_terminal_destination"),
                            CName = S(e, "commodity_name"), PFrom = N(e, "price_origin"), PTo = N(e, "price_destination"), Gm = N(e, "distance")
                        });
                    }
                }
                foreach (RouteRow r in list) lock (gate) distances[r.From + ">" + r.To] = r.Gm;
            }
            catch (Exception e) { App.Log("trade: routes from terminal " + terminal + " failed: " + e.Message); }
            lock (gate) routes[terminal] = new KeyValuePair<DateTime, List<RouteRow>>(DateTime.UtcNow, list);
            return list;
        }

        /// <summary>Distance in Gm between two terminals (UEX terminals_distances), cached; -1 when unknown.</summary>
        static double Distance(int a, int b)
        {
            string k = a + ">" + b;
            lock (gate) { double d; if (distances.TryGetValue(k, out d)) return d; }
            double gm = -1;
            try
            {
                using (JsonDocument doc = JsonDocument.Parse(Get("terminals_distances?id_terminal_origin=" + a + "&id_terminal_destination=" + b)))
                {
                    JsonElement data;
                    if (doc.RootElement.TryGetProperty("data", out data) && data.ValueKind == JsonValueKind.Object) gm = N(data, "distance");
                }
            }
            catch { }
            lock (gate) distances[k] = gm;
            return gm;
        }

        static void Save(string name, string json)
        {
            try { Directory.CreateDirectory(Dir); File.WriteAllText(Path.Combine(Dir, name), json, new UTF8Encoding(false)); } catch { }
        }

        static void LoadCache()
        {
            try
            {
                string t = Path.Combine(Dir, "terminals.json"), v = Path.Combine(Dir, "vehicles.json"), p = Path.Combine(Dir, "prices.json");
                lock (gate)
                {
                    if (File.Exists(t) && File.Exists(v)) { ParseTerms(File.ReadAllText(t)); ParseVehicles(File.ReadAllText(v)); staticAt = File.GetLastWriteTimeUtc(t); }
                    if (File.Exists(p)) { ParsePrices(File.ReadAllText(p)); pricesAt = File.GetLastWriteTimeUtc(p); }
                    if (locKey.Length > 0) { List<Term> here = TermsAt(locKey); if (here.Count > 0) locName = PlaceName(here[0]); }
                }
            }
            catch (Exception e) { App.Log("trade: cache unreadable: " + e.Message); }
        }

        static IEnumerable<JsonElement> Data(JsonDocument doc)
        {
            JsonElement data;
            if (doc.RootElement.TryGetProperty("data", out data) && data.ValueKind == JsonValueKind.Array) return data.EnumerateArray();
            return new JsonElement[0];
        }

        static void ParseTerms(string json)
        {
            Dictionary<int, Term> d = new Dictionary<int, Term>();
            using (JsonDocument doc = JsonDocument.Parse(json))
                foreach (JsonElement e in Data(doc))
                {
                    Term t = new Term
                    {
                        Id = I(e, "id"), Name = S(e, "name"), Nick = S(e, "nickname"), Station = S(e, "space_station_name"), City = S(e, "city_name"),
                        Outpost = S(e, "outpost_name"), Display = S(e, "displayname"), Code = S(e, "code"), Planet = S(e, "planet_name"), Moon = S(e, "moon_name"),
                        System = S(e, "star_system_name"), Orbit = S(e, "orbit_name"), Type = S(e, "type"), Live = I(e, "is_available_live") == 1,
                        Box = I(e, "max_container_size")
                    };
                    d[t.Id] = t;
                }
            terms = d;
            BuildPlaces();
        }

        static readonly Regex LagRx = new Regex(@"Lagrange Point (\d)");

        /// <summary>Groups the live commodity terminals into places (station, city, outpost). Call under the gate.</summary>
        static void BuildPlaces()
        {
            Dictionary<string, Place> ps = new Dictionary<string, Place>();
            Dictionary<int, Place> po = new Dictionary<int, Place>();
            foreach (Term t in terms.Values)
            {
                if (!t.Live || (t.Type != "commodity" && t.Type != "commodity_raw")) continue;
                string name = PlaceName(t);
                string key = Norm(name);
                if (key.Length == 0) continue;
                Place p;
                if (!ps.TryGetValue(key, out p))
                {
                    bool isGate = name.IndexOf("Gateway", StringComparison.Ordinal) >= 0;
                    string body = !string.IsNullOrEmpty(t.Planet) ? t.Planet : isGate ? "Gateways" : "Deep space";
                    string sub;
                    Match lm = LagRx.Match(t.Orbit ?? "");
                    if (!string.IsNullOrEmpty(t.Moon)) sub = t.Moon + ", " + t.Planet;
                    else if (lm.Success) sub = (lm.Index > 0 ? t.Orbit.Substring(0, lm.Index).Trim() + " " : "") + "L" + lm.Groups[1].Value;
                    else if (isGate) sub = "Jump gateway";
                    else if (!string.IsNullOrEmpty(t.Station) && !string.IsNullOrEmpty(t.Planet)) sub = t.Planet + " orbit";
                    else if (!string.IsNullOrEmpty(t.Planet)) sub = t.Planet;
                    else sub = !string.IsNullOrEmpty(t.Orbit) ? t.Orbit : t.System ?? "";
                    string kind = !string.IsNullOrEmpty(t.Station) ? "station" : !string.IsNullOrEmpty(t.City) ? "city" : "outpost";
                    p = new Place { Key = key, Name = name, Sys = t.System ?? "", Body = body, Sub = sub, Kind = kind };
                    ps[key] = p;
                }
                p.Terms.Add(t.Id);
                if (t.Box > p.Box) p.Box = t.Box;
                po[t.Id] = p;
            }
            places = ps;
            placeOf = po;
            catalog = null;
            catalogVer++;
        }

        static void ParseVehicles(string json)
        {
            List<Veh> l = new List<Veh>();
            using (JsonDocument doc = JsonDocument.Parse(json))
                foreach (JsonElement e in Data(doc)) l.Add(new Veh { Name = S(e, "name"), Full = S(e, "name_full"), Company = S(e, "company_name"), Scu = (int)N(e, "scu"), Ground = N(e, "is_ground_vehicle") == 1 });
            vehicles = l;
            catalog = null;
            catalogVer++;
        }

        static void ParsePrices(string json)
        {
            List<Price> l = new List<Price>();
            using (JsonDocument doc = JsonDocument.Parse(json))
                foreach (JsonElement e in Data(doc))
                    l.Add(new Price
                    {
                        C = I(e, "id_commodity"), T = I(e, "id_terminal"), CName = S(e, "commodity_name"), Buy = N(e, "price_buy"), Sell = N(e, "price_sell"),
                        ScuBuy = N(e, "scu_buy"), Modified = (long)N(e, "date_modified")
                    });
            prices = l;
        }

        static string S(JsonElement e, string k)
        {
            JsonElement v;
            string s = e.TryGetProperty(k, out v) && v.ValueKind == JsonValueKind.String ? v.GetString() : "";
            return s.IndexOf('&') >= 0 ? System.Net.WebUtility.HtmlDecode(s) : s;   // UEX escapes some names (Grey&apos;s Market)
        }
        static double N(JsonElement e, string k)
        {
            JsonElement v;
            if (!e.TryGetProperty(k, out v)) return 0;
            if (v.ValueKind == JsonValueKind.Number) return v.GetDouble();
            if (v.ValueKind == JsonValueKind.String) return D(v.GetString());
            return 0;
        }
        static int I(JsonElement e, string k) { return (int)N(e, k); }

        // ------------------------------------------------------------------ state file

        static void LoadState()
        {
            try
            {
                if (!File.Exists(StateFile)) return;
                Dictionary<string, object> d = App.Json().Deserialize<Dictionary<string, object>>(File.ReadAllText(StateFile));
                lock (gate)
                {
                    locKey = Str(d, "loc"); locAt = Str(d, "locAt"); lastTs = Str(d, "lastTs"); ship = Str(d, "ship");
                    pickShip = Str(d, "pickShip"); pickFrom = Str(d, "pickFrom"); pickTo = Str(d, "pickTo"); pickReach = Str(d, "pickReach");
                    locName = Pretty(locKey);
                    hold.Clear();
                    if (d.ContainsKey("hold") && d["hold"] is System.Collections.ArrayList)
                        foreach (object o in (System.Collections.ArrayList)d["hold"])
                        {
                            Dictionary<string, object> x = o as Dictionary<string, object>;
                            if (x == null) continue;
                            hold.Add(new Lot { C = (int)Num(x, "c"), Name = Str(x, "name"), Guid = Str(x, "guid"), Scu = Num(x, "scu"), Paid = Num(x, "paid"), From = Str(x, "from"), At = Str(x, "at") });
                        }
                    guids.Clear();
                    if (d.ContainsKey("guids") && d["guids"] is Dictionary<string, object>)
                        foreach (KeyValuePair<string, object> kv in (Dictionary<string, object>)d["guids"]) guids[kv.Key] = Convert.ToInt32(kv.Value, CultureInfo.InvariantCulture);
                }
            }
            catch (Exception e) { App.Log("trade: state unreadable: " + e.Message); }
        }

        static void SaveState()
        {
            if (!Persist) return;
            try
            {
                Dictionary<string, object> d = new Dictionary<string, object>();
                lock (gate)
                {
                    d["loc"] = locKey; d["locAt"] = locAt; d["lastTs"] = lastTs; d["ship"] = ship;
                    d["pickShip"] = pickShip; d["pickFrom"] = pickFrom; d["pickTo"] = pickTo; d["pickReach"] = pickReach;
                    List<object> h = new List<object>();
                    foreach (Lot l in hold)
                        h.Add(new Dictionary<string, object> { { "c", l.C }, { "name", l.Name }, { "guid", l.Guid }, { "scu", l.Scu }, { "paid", l.Paid }, { "from", l.From ?? "" }, { "at", l.At ?? "" } });
                    d["hold"] = h;
                    Dictionary<string, object> g = new Dictionary<string, object>();
                    foreach (KeyValuePair<string, int> kv in guids) g[kv.Key] = kv.Value;
                    d["guids"] = g;
                }
                File.WriteAllText(StateFile, App.Json().Serialize(d), new UTF8Encoding(false));
            }
            catch (Exception e) { App.Log("trade: could not save state: " + e.Message); }
        }

        static string Str(Dictionary<string, object> d, string k) { return d.ContainsKey(k) && d[k] != null ? Convert.ToString(d[k], CultureInfo.InvariantCulture) : ""; }
        static double Num(Dictionary<string, object> d, string k) { try { return d.ContainsKey(k) ? Convert.ToDouble(d[k], CultureInfo.InvariantCulture) : 0; } catch { return 0; } }

        // ------------------------------------------------------------------ one-shot check

        /// <summary>--trade-check [Game.log]: feed a log through, print the hold and the deck message. Writes nothing.</summary>
        public static string Check(string log, string shipCls, long wallet, string from, string to, string pick)
        {
            Persist = false;
            LoadCache();
            Refresh();
            lock (gate) { hold.Clear(); lastTs = ""; locKey = ""; locAt = ""; ship = shipCls ?? ""; pickShip = ""; pickFrom = ""; pickTo = ""; }
            walletCache = wallet;
            if (!string.IsNullOrEmpty(log))
            {
                List<string> lines = new List<string>();
                using (FileStream fs = new FileStream(log, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (StreamReader r = new StreamReader(fs)) { string l; while ((l = r.ReadLine()) != null) lines.Add(l); }
                OnLines(lines);
            }
            lock (gate) { pickFrom = from ?? ""; pickTo = to ?? ""; pickShip = pick ?? ""; }
            Dictionary<string, object> m = Compute();
            return App.Json().Serialize(m);
        }
    }
}
