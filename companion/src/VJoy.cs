// vJoy output: presses buttons on a vJoy virtual joystick.
//
// Some Star Citizen actions (Repair All, the mining and salvage mode toggles) refuse keyboard binds but
// accept a joystick button. Key setup binds those to a vJoy button and the deck presses it here.
// Needs the vJoy driver (2.2.x); without it these keys simply stay unbound.

using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace VerseDeckLink
{
    static class VJoy
    {
        const string Dll = "vJoyInterface";

        [DllImport(Dll)] static extern bool vJoyEnabled();
        [DllImport(Dll)] static extern int GetVJDStatus(uint id);
        [DllImport(Dll)] static extern bool AcquireVJD(uint id);
        [DllImport(Dll)] static extern void RelinquishVJD(uint id);
        [DllImport(Dll)] static extern bool SetBtn(bool value, uint id, byte button);
        [DllImport(Dll)] static extern int GetVJDButtonNumber(uint id);
        [DllImport(Dll)] static extern bool ResetButtons(uint id);

        const int StatOwn = 0, StatFree = 1;

        static readonly object gate = new object();
        static uint device;
        static int buttons;
        static DateTime lastTry = DateTime.MinValue;
        static bool missing;

        static VJoy()
        {
            try { NativeLibrary.SetDllImportResolver(typeof(VJoy).Assembly, Resolve); } catch (InvalidOperationException) { }
        }

        static IntPtr Resolve(string name, Assembly asm, DllImportSearchPath? path)
        {
            if (name != Dll) return IntPtr.Zero;
            foreach (string file in Candidates())
            {
                IntPtr h;
                if (File.Exists(file) && NativeLibrary.TryLoad(file, out h)) return h;
            }
            return IntPtr.Zero;
        }

        static string[] Candidates()
        {
            string installed = null;
            try
            {
                using (RegistryKey k = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\{8E31F76F-74C3-47F1-9550-E041EEDC5FBB}_is1"))
                    if (k != null) installed = k.GetValue("InstallLocation") as string;
            }
            catch { }
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            return new string[]
            {
                installed != null ? Path.Combine(installed, "x64", "vJoyInterface.dll") : "",
                Path.Combine(pf, "vJoy", "x64", "vJoyInterface.dll"),
            };
        }

        /// <summary>True once a vJoy device is acquired. Retries at most every 10 seconds.</summary>
        public static bool Ready()
        {
            lock (gate)
            {
                if (device != 0) return true;
                if ((DateTime.UtcNow - lastTry).TotalSeconds < 10) return false;
                lastTry = DateTime.UtcNow;
                try
                {
                    if (!vJoyEnabled()) { Note("vjoy: the driver is installed but disabled"); return false; }
                    for (uint id = 1; id <= 16; id++)
                    {
                        int st = GetVJDStatus(id);
                        if (st != StatFree && st != StatOwn) continue;
                        if (!AcquireVJD(id)) continue;
                        device = id;
                        buttons = GetVJDButtonNumber(id);
                        ResetButtons(id);
                        missing = false;
                        App.Log("vjoy: using device " + id + " (" + buttons + " buttons)");
                        return true;
                    }
                    Note("vjoy: no free vJoy device (another program may own it)");
                }
                catch (DllNotFoundException) { Note("vjoy: driver not installed"); }
                catch (EntryPointNotFoundException e) { Note("vjoy: " + e.Message); }
                return false;
            }
        }

        static void Note(string msg)
        {
            if (!missing) App.Log(msg);
            missing = true;
        }

        /// <summary>Buttons on the vJoy device (32 when it can't be asked).</summary>
        public static int Buttons
        {
            get { lock (gate) { if (device != 0 && buttons > 0) return buttons; } return Ready() && buttons > 0 ? buttons : 32; }
        }

        public static bool Installed()
        {
            try { return vJoyEnabled(); } catch { return false; }
        }

        public static void Set(int button, bool down)
        {
            string what = (down ? "down " : "up   ") + "vjoy button " + button;
            if (App.DryRun) { App.Log("[dry] " + what); return; }
            if (!Ready()) { App.Log(what + " not sent: no vJoy device"); return; }
            bool sent;
            lock (gate) { sent = device != 0 && SetBtn(down, device, (byte)button); }
            App.Log(what + (sent ? "" : " FAILED (vJoy refused it)"));
        }

        public static void Release()
        {
            lock (gate)
            {
                if (device == 0) return;
                try { ResetButtons(device); RelinquishVJD(device); } catch { }
                device = 0;
            }
        }
    }
}
