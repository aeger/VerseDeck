// Presses game actions through Star Citizen's own telemetry service (TriggerGameAction, 5.0 and later) instead of
// sending keys. The game must allow it: Options > Comms > Game Telemetry Actions = Yes, or in user.cfg
// server.game.telemetry.trigger.actions.enabled = 1. Only actions the game lists (ListTriggerableActions) go this
// way; everything else, and every press the game turns down, falls back to the keyboard as before.
// The game needs no focus and no keybind for these. Star Citizen developer terms: only send what the player
// deliberately pressed, never from telemetry alone. This class is only called from a deck key press.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Net.Http;
using System.Threading;
using Grpc.Core;
using Grpc.Net.Client;
using VerseDeckLink.Telemetry;

namespace VerseDeckLink
{
    static class GameActions
    {
        /// <summary>What the press came to.</summary>
        public enum Outcome { Done, Refused, UseKeys }

        static readonly object gate = new object();
        static Dictionary<string, bool> actions;   // name -> holdable; null = not known
        static DateTime fetched = DateTime.MinValue;
        static string lastNote = "";
        static GrpcChannel channel;
        static GameTelemetryService.GameTelemetryServiceClient client;

        /// <summary>off (not live), unknown, on (N actions), disabled (the game does not take actions).</summary>
        public static volatile string State = "off";
        public static int Count { get { lock (gate) return actions == null ? 0 : actions.Count; } }

        static GameTelemetryService.GameTelemetryServiceClient Client()
        {
            lock (gate)
            {
                if (client == null)
                {
                    channel = GrpcChannel.ForAddress(TelemetryLink.Address, new GrpcChannelOptions { HttpHandler = new SocketsHttpHandler { ConnectTimeout = TimeSpan.FromSeconds(2) } });
                    client = new GameTelemetryService.GameTelemetryServiceClient(channel);
                }
                return client;
            }
        }

        static Metadata Headers()
        {
            Metadata h = new Metadata();
            string pass = TelemetryLink.Pass;
            if (pass != null) h.Add("authorization", "Bearer " + pass);
            return h;
        }

        static void Note(string s) { if (s != lastNote) { lastNote = s; App.Log("game actions: " + s); } }

        /// <summary>Telemetry went live, or left: (re)learn the list. Runs off the telemetry thread.</summary>
        public static void TelemetryChanged(bool live)
        {
            if (!live)
            {
                lock (gate) { actions = null; fetched = DateTime.MinValue; }
                State = "off";
                Tell();
                return;
            }
            ThreadPool.QueueUserWorkItem(_ => Refresh());
        }

        static string told = "";

        /// <summary>The deck actions that press through the game right now, so the deck does not ask for a keybind they don't need.</summary>
        public static Dictionary<string, object> Message()
        {
            List<string> l = new List<string>();
            if (App.Config.GameActions && TelemetryLink.State == "live" && App.Deck != null)
                foreach (DeckKey k in App.Deck.All())
                    lock (gate)
                        if (actions != null && k.Seq == null && k.Mode != "hold" && k.Mode != "latch" && !string.IsNullOrEmpty(k.Sc) && actions.ContainsKey(k.Sc)) l.Add(k.Id);
            l.Sort(StringComparer.Ordinal);
            return new Dictionary<string, object> { { "t", "acts" }, { "keys", l } };
        }

        /// <summary>Sends that list to the widgets when it changed.</summary>
        static void Tell()
        {
            Dictionary<string, object> m = Message();
            string s = string.Join(",", ((List<string>)m["keys"]).ToArray());
            lock (gate) { if (s == told) return; told = s; }
            if (App.Server != null) App.Server.Broadcast(m);
        }

        static void Refresh()
        {
            try { Learn(); }
            finally { Tell(); }
        }

        static void Learn()
        {
            try
            {
                ListTriggerableActionsResponse r = Client().ListTriggerableActions(new ListTriggerableActionsRequest(), Headers(), DateTime.UtcNow.AddSeconds(3));
                Dictionary<string, bool> map = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
                foreach (TriggerableAction a in r.Actions) if (!string.IsNullOrEmpty(a.ActionName)) map[a.ActionName] = a.Holdable;
                lock (gate) { actions = map; fetched = DateTime.UtcNow; }
                int onDeck = 0;
                foreach (DeckKey k in App.Deck.All()) if (k.Seq == null && !string.IsNullOrEmpty(k.Sc) && map.ContainsKey(k.Sc)) onDeck++;
                State = map.Count > 0 ? "on" : "disabled";
                Note(map.Count > 0 ? map.Count + " the game takes, " + onDeck + " deck keys press through the game" : "the game lists none (Game Telemetry Actions is off?)");
            }
            catch (RpcException e)
            {
                lock (gate) { actions = null; fetched = DateTime.UtcNow; }
                State = "disabled";
                Note("cannot list them: " + e.StatusCode + " " + e.Status.Detail);
            }
            catch (Exception e)
            {
                lock (gate) { actions = null; fetched = DateTime.UtcNow; }
                State = "disabled";
                Note("cannot list them: " + e.GetType().Name + " " + e.Message);
            }
        }

        /// <summary>Whether a deck key's action can go through the game right now.</summary>
        public static bool Takes(string action)
        {
            if (!App.Config.GameActions || string.IsNullOrEmpty(action) || TelemetryLink.State != "live") return false;
            bool stale;
            lock (gate) stale = (DateTime.UtcNow - fetched).TotalSeconds > 60;
            if (stale) { lock (gate) fetched = DateTime.UtcNow; ThreadPool.QueueUserWorkItem(_ => Refresh()); }
            lock (gate) return actions != null && actions.ContainsKey(action);
        }

        /// <summary>Presses the action through the game. holdMs 0 = tap; a hold is only sent for actions the game
        /// lists as holdable. err is the text the deck shows when the game refused.</summary>
        public static Outcome Press(string action, int holdMs, out string err)
        {
            err = null;
            bool holdable = false;
            lock (gate) if (actions != null) actions.TryGetValue(action, out holdable);
            TriggerGameActionRequest req = new TriggerGameActionRequest { ActionName = action };
            if (holdMs > 0 && holdable) req.HoldMs = (uint)Math.Min(holdMs, 10000);
            Stopwatch sw = Stopwatch.StartNew();
            try
            {
                if (App.DryRun) { App.Log("[dry] game action " + action + (req.HasHoldMs ? " hold " + req.HoldMs + " ms" : "")); return Outcome.Done; }
                TriggerGameActionResponse r = Client().TriggerGameAction(req, Headers(), DateTime.UtcNow.AddSeconds(2));
                string tail = " (" + sw.ElapsedMilliseconds + " ms)" + (string.IsNullOrEmpty(r.Message) ? "" : " " + r.Message);
                switch (r.Status)
                {
                    case TriggerGameActionStatus.Ok:
                        App.Log("game action " + action + (req.HasHoldMs ? " hold " + req.HoldMs + " ms" : "") + ": ok" + tail);
                        return Outcome.Done;
                    case TriggerGameActionStatus.RateLimited:
                        App.Log("game action " + action + ": too soon" + tail);
                        err = "too soon, try again"; return Outcome.Refused;
                    case TriggerGameActionStatus.Filtered:
                        App.Log("game action " + action + ": the game blocked it" + tail);
                        err = "the game blocked it"; return Outcome.Refused;
                    case TriggerGameActionStatus.UnknownAction:
                        lock (gate) if (actions != null) actions.Remove(action);
                        App.Log("game action " + action + ": unknown to the game, using keys" + tail);
                        return Outcome.UseKeys;
                    default:
                        App.Log("game action " + action + ": " + r.Status + ", using keys" + tail);
                        return Outcome.UseKeys;
                }
            }
            catch (RpcException e)
            {
                App.Log("game action " + action + ": " + e.StatusCode + " " + e.Status.Detail + ", using keys");
                if (e.StatusCode == StatusCode.Unauthenticated) TelemetryChanged(false);
                return Outcome.UseKeys;
            }
            catch (Exception e)
            {
                App.Log("game action " + action + ": " + e.GetType().Name + " " + e.Message + ", using keys");
                return Outcome.UseKeys;
            }
        }
    }
}
