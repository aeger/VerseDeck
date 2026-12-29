// Reads Star Citizen's own telemetry stream (gRPC on 127.0.0.1:2942, sc.game.telemetry.v1) while the game runs,
// boils each frame down to what the deck shows, and sends it to the widgets as { t: "tel", ... } when it changes.
// The game only serves it when the user environment variable GRPC_CLIENT_SERVER_ENABLED=true is set
// (and, from 5.0, the telemetry lines in user.cfg). Without it the deck works as before, from Game.log.
// From 5.0 every call must carry "authorization: Bearer <passphrase>" (Star Citizen SDK sc-5.0.x). The passphrase
// comes from config.json (telemetryPassphrase), else user.cfg (server.game.telemetry.passphrase), else the
// GameTelemetryPassphrase row the game saves in its profile when Game Telemetry is turned on in Options > Comms.
// The passphrase is never logged.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Xml;
using System.Threading;
using System.Threading.Tasks;
using Grpc.Core;
using Grpc.Net.Client;
using VerseDeckLink.Telemetry;

namespace VerseDeckLink
{
    static class TelemetryLink
    {
        public static string Address
        {
            get
            {
                // Tests (dry run) use their own port, so a running game never takes part in them.
                string test = App.DryRun ? Environment.GetEnvironmentVariable("VERSEDECK_TEST_TELEMETRY") : null;
                return string.IsNullOrEmpty(test) ? "http://127.0.0.1:2942" : test;
            }
        }
        /// <summary>off (game not running), connecting, live, unavailable (the game is not serving it),
        /// passphrase (the game refused the passphrase, or none was sent).</summary>
        public static volatile string State = "off";
        public static int Frames;
        static Dictionary<string, object> last;
        static string lastJson = "";
        static DateTime lastSent = DateTime.MinValue;
        static readonly object gate = new object();
        // Bool fields the game leaves out on some builds (false and "not sent" look the same):
        // they count as known only once the game has reported them true this session.
        static bool seenLights, seenLightAmp;
        static string lastWhy = "";
        /// <summary>Where the last passphrase came from: config, user.cfg, profile, or none. Never the passphrase.</summary>
        public static volatile string PassSource = "none";
        /// <summary>The passphrase in use, for GameActions. Never log it.</summary>
        internal static volatile string Pass;

        public static Dictionary<string, object> Current { get { lock (gate) return last; } }

        public static void Start()
        {
            Thread t = new Thread(() => Loop().GetAwaiter().GetResult()) { IsBackground = true, Name = "telemetry" };
            t.Start();
        }

        static void SetState(string s)
        {
            if (State == s) return;
            State = s;
            App.Log("telemetry: " + s);
            Recorder.Event("tel", "telemetry " + s);
            if (s != "live") { lock (gate) { last = null; lastJson = ""; } }
            GameActions.TelemetryChanged(s == "live");
            if (App.Server != null) App.Server.Broadcast(Message());
        }

        public static Dictionary<string, object> Message()
        {
            Dictionary<string, object> m = new Dictionary<string, object>();
            m["t"] = "tel";
            m["state"] = State;
            lock (gate) m["data"] = last;
            return m;
        }

        static async Task Loop()
        {
            while (true)
            {
                if (!App.Game.Running) { SetState("off"); seenLights = seenLightAmp = false; await Task.Delay(2000); continue; }
                SetState("connecting");
                string source;
                string pass = Passphrase.Find(out source);
                PassSource = source;
                Pass = pass;
                try
                {
                    using (GrpcChannel channel = GrpcChannel.ForAddress(Address, new GrpcChannelOptions { HttpHandler = new SocketsHttpHandler { ConnectTimeout = TimeSpan.FromSeconds(3) } }))
                    {
                        GameTelemetryService.GameTelemetryServiceClient client = new GameTelemetryService.GameTelemetryServiceClient(channel);
                        Metadata headers = new Metadata();
                        if (pass != null) headers.Add("authorization", "Bearer " + pass);
                        using (AsyncServerStreamingCall<TelemetryStreamResponse> call = client.TelemetryStream(new TelemetryStreamRequest(), headers))
                        {
                            while (await call.ResponseStream.MoveNext(CancellationToken.None))
                            {
                                Frames++;
                                if (State != "live") SetState("live");
                                Publish(Summarise(call.ResponseStream.Current));
                                if (!App.Game.Running) break;
                            }
                        }
                    }
                }
                catch (RpcException e)
                {
                    // 5.0: Unauthenticated = missing or wrong passphrase; Unavailable = the game has no passphrase yet
                    // (or the service is off); ResourceExhausted = throttled after wrong passphrases, for up to 1 s.
                    SetState(e.StatusCode == StatusCode.Unauthenticated ? "passphrase" : e.StatusCode == StatusCode.Unavailable ? "unavailable" : "connecting");
                    string why = e.StatusCode + " " + e.Status.Detail + " (passphrase: " + source + ")";
                    if (why != lastWhy) { lastWhy = why; App.Log("telemetry: " + why); }
                    if (e.StatusCode == StatusCode.ResourceExhausted) { await Task.Delay(1500); continue; }
                }
                catch (Exception e)
                {
                    App.Log("telemetry: " + e.GetType().Name + " " + e.Message);
                    SetState("unavailable");
                }
                await Task.Delay(3000);
            }
        }

        /// <summary>Sends the summary when it changed, at most 8 times a second (and always within a second).</summary>
        static void Publish(Dictionary<string, object> data)
        {
            string json = App.Json().Serialize(data);
            Recorder.Telemetry(json);
            DateTime now = DateTime.UtcNow;
            lock (gate)
            {
                last = data;
                if (json == lastJson && (now - lastSent).TotalMilliseconds < 1000) return;
                if ((now - lastSent).TotalMilliseconds < 125) return;
                lastJson = json;
                lastSent = now;
            }
            if (App.Server != null) App.Server.Broadcast(Message());
        }

        static string Name(Enum e) { string s = e.ToString(); return s == "Unspecified" ? null : s.ToLowerInvariant(); }
        static double R(double v, int digits) { return Math.Round(v, digits); }
        static bool On(Availability a) { return a != null && a.Active; }
        static bool Enabled(Availability a) { return a != null && a.Enabled; }

        static string lastVtol = "";

        static Dictionary<string, object> Summarise(TelemetryStreamResponse f)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            ActorState a = f.Actor != null ? f.Actor.State : null;
            if (a != null)
            {
                Dictionary<string, object> me = new Dictionary<string, object>();
                me["move"] = Name(a.Locomotion);
                me["seat"] = a.SeatName;
                me["role"] = Name(a.CrewRole);
                me["uec"] = a.UecBalance;
                if (a.CrimeStat > 0) me["cs"] = (int)a.CrimeStat;
                if (a.HasOperatorMode) me["op"] = Name(a.OperatorMode);
                if (a.Location != null)
                {
                    List<string> where = new List<string>();
                    foreach (LocationName n in a.Location.Hierarchy) if (!string.IsNullOrEmpty(n.DisplayName)) where.Add(n.DisplayName);
                    me["where"] = where;
                    me["armistice"] = a.Location.ArmisticeZone;
                    if (a.Location.Jurisdiction != null) me["jurisdiction"] = a.Location.Jurisdiction.DisplayName;
                }
                if (f.Actor.Vitals != null && f.Actor.Vitals.Health != null && f.Actor.Vitals.Health.Max > 0)
                    me["hp"] = R(100.0 * f.Actor.Vitals.Health.Current / f.Actor.Vitals.Health.Max, 0);
                // Body and suit: food and water (100 = full), suit oxygen (0..1), pulse, body temperature (C),
                // gravity (g), pressure (atm), intoxication. Rounded so a twitching pulse does not flood the widget.
                ActorVitals vt = f.Actor.Vitals;
                if (vt != null)
                {
                    if (vt.Oxygen != null && vt.Oxygen.Max > 0) me["o2"] = R(vt.Oxygen.Current / vt.Oxygen.Max, 2);
                    if (vt.Hunger != null && vt.Hunger.Max > 0) me["food"] = R(100.0 * vt.Hunger.Current / vt.Hunger.Max, 0);
                    if (vt.Thirst != null && vt.Thirst.Max > 0) me["water"] = R(100.0 * vt.Thirst.Current / vt.Thirst.Max, 0);
                    if (vt.BodyTemperature != null && vt.BodyTemperature.Current > 0) me["temp"] = R(vt.BodyTemperature.Current, 1);
                    if (vt.HeartRate > 0) me["bpm"] = R(vt.HeartRate, 0);
                    if (vt.Gravity > 0) me["g"] = R(vt.Gravity, 2);
                    me["press"] = R(vt.Pressure, 2);
                    if (vt.IntoxicationLevel > 0) me["drunk"] = vt.IntoxicationLevel;
                }
                // The air where you stand: breathable or not, outside temperature (C), radiation.
                ActorEnvironment en = f.Actor.Environment;
                if (en != null)
                {
                    me["air"] = en.BreathableAtmosphere;
                    me["out"] = R(en.ExternalTemperature, 0);
                    if (en.AmbientRadiationRate > 0) me["rad"] = R(en.AmbientRadiationRate, 2);
                }
                d["me"] = me;
            }
            VehicleState v = f.Vehicle != null ? f.Vehicle.State : null;
            if (v != null && !string.IsNullOrEmpty(v.ClassName))
            {
                Dictionary<string, object> ship = new Dictionary<string, object>();
                ship["cls"] = v.ClassName;
                ship["make"] = v.Manufacturer;
                ship["type"] = Name(v.Type);
                if (v.LightsEnabled) seenLights = true;
                if (seenLights) ship["lights"] = v.LightsEnabled;
                if (v.HasHealth) ship["hull"] = R(v.Health, 2);
                if (v.MasterMode != null && v.MasterMode.Mode != VehicleMasterMode.Unspecified)
                {
                    ship["mode"] = Name(v.MasterMode.Mode);
                    ship["spooled"] = v.MasterMode.Spooled;
                }
                if (v.QuantumTravel != null)
                {
                    Dictionary<string, object> qt = new Dictionary<string, object>();
                    qt["state"] = Name(v.QuantumTravel.State);
                    qt["spool"] = R(v.QuantumTravel.SpoolRatio, 2);
                    qt["cal"] = R(v.QuantumTravel.CalibrationRatio, 2);
                    if (v.QuantumTravel.Destination != null) qt["dest"] = v.QuantumTravel.Destination.DisplayName;
                    if (v.QuantumTravel.HasEtaSeconds) qt["eta"] = R(v.QuantumTravel.EtaSeconds, 0);
                    ship["qt"] = qt;
                }
                if (v.Doors != null)
                {
                    if (v.Doors.OpenState != VehicleDoorState.Types.DoorOpenState.Unspecified) ship["doors"] = Name(v.Doors.OpenState);
                    if (v.Doors.LockState != VehicleDoorState.Types.DoorLockState.Unspecified) ship["locks"] = Name(v.Doors.LockState);
                }
                if (v.Power != null)
                {
                    VehiclePowerState p = v.Power;
                    Dictionary<string, object> pw = new Dictionary<string, object>();
                    pw["plant"] = p.Powerplants; pw["engines"] = p.Engines; pw["weapons"] = p.Weapons; pw["shields"] = p.ShieldGenerators || p.ShieldEmitters;
                    pw["coolers"] = p.Coolers; pw["life"] = p.LifeSupport; pw["gravity"] = p.GravityGenerators; pw["sensors"] = p.Sensors;
                    ship["power"] = pw;
                }
                if (v.Shields != null && (v.Shields.Level > 0 || v.Shields.Faces.Count > 0)) ship["shield"] = R(v.Shields.Level, 2);
                if (v.Annunciators != null)
                {
                    VehicleAnnunciator n = v.Annunciators;
                    Dictionary<string, object> warn = new Dictionary<string, object>();
                    VehicleAnnunciator.Types.AnnunciatorState[] states = { n.Pwr, n.Wpn, n.Thr, n.Shld, n.Cool, n.Qdrv, n.Radr, n.Prox, n.Hit, n.Misl };
                    string[] names = { "pwr", "wpn", "thr", "shld", "cool", "qdrv", "radr", "prox", "hit", "misl" };
                    for (int i = 0; i < names.Length; i++) { string s = Name(states[i]); if (s != null && s != "off" && s != "nominal") warn[names[i]] = s; }
                    ship["warn"] = warn;
                    // Annunciator field 6: GameGlass's schema calls it the QDRV lamp, the community schema used by the
                    // telemetry simulator calls it master_mode (1 NAV, 2 SCM). Keep the raw number so a recording can tell.
                    ship["a6"] = (int)n.Qdrv;
                }
                if (v.Flight != null)
                {
                    VehicleFlight fl = v.Flight;
                    if (fl.State != null)
                    {
                        ship["landed"] = fl.State.IsLanded;
                        if (fl.State.HasGear) ship["gear"] = Name(fl.State.Gear);
                        bool vtolSet;
                        string vtol = Vtol.Observe(v.ClassName, fl.State.HasVtol ? Name(fl.State.Vtol) : null, out vtolSet);
                        if (vtol != null) ship["vtol"] = vtol;
                        if (vtolSet) ship["vtolSet"] = true;   // what was last asked for, not a reading
                        if (fl.State.HasTransformation) ship["xform"] = Name(fl.State.Transformation);
                        // Some ships never change their VTOL reading. The log shows what each one sends around a press.
                        string vt5 = v.ClassName + ": vtol " + (fl.State.HasVtol ? Name(fl.State.Vtol) ?? "unspecified" : "not sent") +
                            ", transformation " + (fl.State.HasTransformation ? Name(fl.State.Transformation) ?? "unspecified" : "not sent");
                        if (vt5 != lastVtol) { lastVtol = vt5; App.Log("telemetry: " + vt5); }
                    }
                    if (fl.Settings != null)
                    {
                        VehicleFlightSettings s = fl.Settings;
                        Dictionary<string, object> ifcs = new Dictionary<string, object>();
                        ifcs["coupled"] = On(s.IfcsCoupled); ifcs["cruise"] = On(s.IfcsCruiseMode);
                        ifcs["gsafe"] = Enabled(s.IfcsGSafe); ifcs["esp"] = Enabled(s.IfcsEsp);
                        ifcs["limiter"] = On(s.IfcsSpeedLimiter); ifcs["gcomp"] = On(s.IfcsGravityCompensation);
                        ifcs["prox"] = Enabled(s.IfcsProximityAssist);
                        if (s.FlightLightAmplification) seenLightAmp = true;
                        if (seenLightAmp) ifcs["lightamp"] = s.FlightLightAmplification;
                        ship["ifcs"] = ifcs;
                    }
                    if (fl.Instruments != null)
                    {
                        VehicleFlightInstruments ins = fl.Instruments;
                        ship["speed"] = R(ins.Speed, 0);
                        ship["h2"] = R(ins.HydrogenFuel, 3);
                        if (ins.HasQuantumFuel) ship["qfuel"] = R(ins.QuantumFuel, 3);
                        if (ins.Boost != null) { ship["boost"] = R(ins.Boost.Reserves, 2); ship["boosting"] = ins.Boost.Engaged; }
                    }
                }
                d["ship"] = ship;
            }
            WeaponsFrame w = f.Weapons;
            if (w != null && d.ContainsKey("ship"))
            {
                int ready = 0, powered = 0;
                foreach (WeaponState ws in w.Weapons) { if (ws.ReadyToFire) ready++; if (ws.IsPowered) powered++; }
                Dictionary<string, object> wp = new Dictionary<string, object>();
                wp["guns"] = w.Weapons.Count; wp["ready"] = ready; wp["powered"] = powered;
                foreach (Countermeasures c in w.Countermeasures)
                {
                    string t = Name(c.Type);
                    if (t != null) wp[t] = (int)c.Amount;
                }
                if (w.Settings != null) wp["gimbalsLocked"] = w.Settings.GimbalsLocked;
                d["weapons"] = wp;
            }
            return d;
        }
    }

    /// <summary>Finds the 5.0 telemetry passphrase, as the official StarDeck plugin does (game_install.rs).</summary>
    static class Passphrase
    {
        public const string Attribute = "GameTelemetryPassphrase";

        public static string Find(out string source)
        {
            string p = Clean(App.Config.TelemetryPassphrase);
            if (p != null) { source = "config"; return p; }
            string root = App.Game.RunningGameFolder() ?? App.Config.GameFolder;
            p = Clean(FromUserCfg(Path.Combine(root, "user.cfg")));
            if (p != null) { source = "user.cfg"; return p; }
            p = Clean(FromProfiles(root));
            if (p != null) { source = "profile"; return p; }
            source = "none";
            return null;
        }

        /// <summary>Trimmed; null when empty, longer than 128 bytes, or not printable ASCII (the game refuses those).</summary>
        static string Clean(string s)
        {
            if (s == null) return null;
            s = s.Trim();
            if (s.Length == 0 || s.Length > 128) return null;
            foreach (char c in s) if (c < 0x20 || c > 0x7e) return null;
            return s;
        }

        static string FromUserCfg(string path)
        {
            try
            {
                if (!File.Exists(path)) return null;
                string found = null;
                foreach (string raw in File.ReadAllLines(path))
                {
                    string line = raw.Trim();
                    if (line.StartsWith(";") || line.StartsWith("--") || line.StartsWith("#")) continue;
                    const string key = "server.game.telemetry.passphrase";
                    if (!line.StartsWith(key, StringComparison.OrdinalIgnoreCase)) continue;
                    string rest = line.Substring(key.Length);
                    if (rest.Length > 0 && !(rest[0] == ' ' || rest[0] == '=' || rest[0] == '\t')) continue;
                    rest = rest.Trim();
                    if (rest.StartsWith("=")) rest = rest.Substring(1);
                    found = rest.Trim();   // the last line wins, as in the game
                }
                return found;
            }
            catch { return null; }
        }

        /// <summary>The newest &lt;root&gt;\USER\Client\*\Profiles\default\attributes.xml that has the passphrase row.</summary>
        static string FromProfiles(string root)
        {
            try
            {
                string clients = Path.Combine(root, "USER", "Client");
                if (!Directory.Exists(clients)) return null;
                IEnumerable<FileInfo> files = Directory.GetDirectories(clients)
                    .Select(d => new FileInfo(Path.Combine(d, "Profiles", "default", "attributes.xml")))
                    .Where(f => f.Exists)
                    .OrderByDescending(f => f.LastWriteTimeUtc);
                foreach (FileInfo f in files)
                {
                    try
                    {
                        XmlDocument doc = new XmlDocument { XmlResolver = null };
                        doc.LoadXml(File.ReadAllText(f.FullName));
                        XmlElement row = doc.SelectSingleNode("//Attr[@name='" + Attribute + "']") as XmlElement;
                        if (row != null && Clean(row.GetAttribute("value")) != null) return row.GetAttribute("value");
                    }
                    catch { }
                }
            }
            catch { }
            return null;
        }
    }
}
