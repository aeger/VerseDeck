// The Controls window (tray menu > Controls and hotkeys): feature settings on top, the hotkey list below.
// Every change applies at once and is saved to controls.json. New features add a group box here and
// register their commands with ControlHub.Register, which puts them in the hotkey list.

using System;
using System.Collections.Generic;
using System.Drawing;
using System.Windows.Forms;

namespace VerseDeckLink
{
    class ControlsForm : Form
    {
        static ControlsForm open;

        public static void ShowOrFocus()
        {
            if (open != null && !open.IsDisposed) { open.WindowState = FormWindowState.Normal; open.Activate(); return; }
            open = new ControlsForm();
            open.Show();
        }

        CheckBox abOn, abReverse;
        ComboBox abStick, abAxis;
        NumericUpDown abEngage, abRelease, abDelay;
        ProgressBar abMeter;
        Label abNow, abStatus;
        ListView keys;
        Button change, clear;
        Timer timer;
        bool loading;
        List<string> stickIds = new List<string>();   // matches abStick items; "" = auto

        ControlsForm()
        {
            Text = App.Name + " - Controls and hotkeys";
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.Dpi;
            Font = new Font("Segoe UI", 9f);
            ClientSize = new Size(600, 520);
            Padding = new Padding(12);

            // ---- auto afterburner
            GroupBox ab = new GroupBox { Text = "Auto afterburner", Left = 12, Top = 10, Width = 576, Height = 226 };
            abOn = new CheckBox { Text = "On: hold afterburner while the stick is pushed fully forward", Left = 14, Top = 24, Width = 540 };
            abOn.CheckedChanged += (s, e) => { if (!loading) AutoAfterburner.SetEnabled(abOn.Checked, false); };

            Label l1 = new Label { Text = "Stick", Left = 14, Top = 60, Width = 60 };
            abStick = new ComboBox { Left = 80, Top = 56, Width = 300, DropDownStyle = ComboBoxStyle.DropDownList };
            Label l2 = new Label { Text = "Axis", Left = 392, Top = 60, Width = 34 };
            abAxis = new ComboBox { Left = 428, Top = 56, Width = 50, DropDownStyle = ComboBoxStyle.DropDownList };
            abAxis.Items.AddRange(StickInput.AxisNames);
            abReverse = new CheckBox { Text = "Reverse", Left = 488, Top = 57, Width = 80 };
            abStick.SelectedIndexChanged += (s, e) => SaveAb();
            abAxis.SelectedIndexChanged += (s, e) => SaveAb();
            abReverse.CheckedChanged += (s, e) => SaveAb();

            Label l3 = new Label { Text = "Engage at", Left = 14, Top = 96, Width = 64 };
            abEngage = Num(80, 92, 10, 100);
            Label l4 = new Label { Text = "%    release below", Left = 140, Top = 96, Width = 110 };
            abRelease = Num(252, 92, 5, 100);
            Label l5 = new Label { Text = "%    after holding", Left = 312, Top = 96, Width = 108 };
            abDelay = Num(422, 92, 0, 2000);
            abDelay.Increment = 50; abDelay.Width = 64;
            Label l6 = new Label { Text = "ms", Left = 490, Top = 96, Width = 30 };

            Label l7 = new Label { Text = "Stick now", Left = 14, Top = 134, Width = 64 };
            abMeter = new ProgressBar { Left = 80, Top = 132, Width = 300, Height = 18, Maximum = 100 };
            abNow = new Label { Left = 392, Top = 134, Width = 170 };
            abStatus = new Label { Left = 14, Top = 164, Width = 548, Height = 20 };
            Label hint = new Label
            {
                Left = 14, Top = 188, Width = 548, Height = 32, ForeColor = SystemColors.GrayText,
                Text = "Holds the game's afterburner key (Left Shift unless you rebound it). Only with the game in front, in the pilot seat, not landed and not in quantum travel."
            };
            ab.Controls.AddRange(new Control[] { abOn, l1, abStick, l2, abAxis, abReverse, l3, abEngage, l4, abRelease, l5, abDelay, l6, l7, abMeter, abNow, abStatus, hint });

            // ---- hotkeys
            GroupBox hk = new GroupBox { Text = "Hotkeys", Left = 12, Top = 246, Width = 576, Height = 226 };
            keys = new ListView { Left = 14, Top = 24, Width = 548, Height = 150, View = View.Details, FullRowSelect = true, MultiSelect = false, HideSelection = false };
            keys.Columns.Add("Command", 300);
            keys.Columns.Add("Hotkey", 240);
            keys.DoubleClick += (s, e) => Change();
            keys.SelectedIndexChanged += (s, e) => { change.Enabled = clear.Enabled = keys.SelectedItems.Count > 0; };
            change = new Button { Text = "Change...", Left = 14, Top = 184, Width = 100, Enabled = false };
            clear = new Button { Text = "Clear", Left = 122, Top = 184, Width = 80, Enabled = false };
            change.Click += (s, e) => Change();
            clear.Click += (s, e) => Clear();
            Label hint2 = new Label
            {
                Left = 212, Top = 182, Width = 350, Height = 34, ForeColor = SystemColors.GrayText,
                Text = "Best from a Stream Deck or macro pad: F13 to F24, the game sees nothing. Ctrl, Alt, Shift and stick buttons still reach the game."
            };
            hk.Controls.AddRange(new Control[] { keys, change, clear, hint2 });

            Button close = new Button { Text = "Close", Left = 508, Top = 482, Width = 80 };
            close.Click += (s, e) => Close();
            CancelButton = close;
            Controls.AddRange(new Control[] { ab, hk, close });

            LoadValues();
            FillKeys();
            StickInput.WindowOpen = true;
            timer = new Timer { Interval = 100 };
            timer.Tick += (s, e) => Live();
            timer.Start();
            FormClosed += (s, e) => { timer.Stop(); StickInput.WindowOpen = false; open = null; };
        }

        NumericUpDown Num(int left, int top, int min, int max)
        {
            NumericUpDown n = new NumericUpDown { Left = left, Top = top, Width = 54, Minimum = min, Maximum = max };
            n.ValueChanged += (s, e) => SaveAb();
            return n;
        }

        void LoadValues()
        {
            loading = true;
            abOn.Checked = AutoAfterburner.Enabled;
            FillSticks();
            abAxis.SelectedIndex = AutoAfterburner.AxisNo;
            abReverse.Checked = AutoAfterburner.Reverse;
            abEngage.Value = AutoAfterburner.OnPct;
            abRelease.Value = AutoAfterburner.OffPct;
            abDelay.Value = AutoAfterburner.DelayMs;
            AxisEnabled();
            loading = false;
        }

        void FillSticks()
        {
            abStick.Items.Clear();
            stickIds.Clear();
            string vp; int ax;
            bool auto = StickInput.AxisFor("v_strafe_longitudinal", out vp, out ax);
            abStick.Items.Add(auto ? "Auto: forward/back thrust (" + StickInput.NameOf(vp) + ", " + StickInput.AxisNames[ax] + ")" : "Auto: forward/back thrust (not on a stick)");
            stickIds.Add("");
            foreach (StickInput.Dev d in StickInput.Snapshot())
            {
                if (d.VidPid == "1234:BEAD") continue; // vJoy
                abStick.Items.Add(StickInput.NameOf(d.VidPid));
                stickIds.Add(d.VidPid);
            }
            if (AutoAfterburner.Device.Length > 0 && !stickIds.Contains(AutoAfterburner.Device))
            {
                abStick.Items.Add(StickInput.NameOf(AutoAfterburner.Device) + " (not connected)");
                stickIds.Add(AutoAfterburner.Device);
            }
            abStick.SelectedIndex = Math.Max(0, stickIds.IndexOf(AutoAfterburner.Device));
        }

        void AxisEnabled()
        {
            bool manual = abStick.SelectedIndex > 0;
            abAxis.Enabled = manual;
            if (!manual)
            {
                string vp; int ax;
                if (StickInput.AxisFor("v_strafe_longitudinal", out vp, out ax)) { bool was = loading; loading = true; abAxis.SelectedIndex = ax; loading = was; }
            }
        }

        void SaveAb()
        {
            if (loading) return;
            AutoAfterburner.Device = abStick.SelectedIndex >= 0 ? stickIds[abStick.SelectedIndex] : "";
            AxisEnabled();
            AutoAfterburner.AxisNo = Math.Max(0, abAxis.SelectedIndex);
            AutoAfterburner.Reverse = abReverse.Checked;
            if (abRelease.Value > abEngage.Value) { loading = true; abRelease.Value = abEngage.Value; loading = false; }
            AutoAfterburner.OnPct = (int)abEngage.Value;
            AutoAfterburner.OffPct = (int)abRelease.Value;
            AutoAfterburner.DelayMs = (int)abDelay.Value;
            ControlHub.Save();
        }

        void Live()
        {
            if (abOn.Checked != AutoAfterburner.Enabled) { loading = true; abOn.Checked = AutoAfterburner.Enabled; loading = false; }
            // The meter reads the stick even while the feature is off, so the axis can be checked first.
            string vp; int ax;
            double fwd = 0;
            bool have = AutoAfterburner.Source(out vp, out ax);
            StickInput.Dev d = have ? StickInput.Get(vp) : null;
            if (d != null) { double a = StickInput.Axis(d, ax); fwd = Math.Max(0, AutoAfterburner.Reverse ? a : -a) * 100; }
            abMeter.Value = (int)Math.Round(Math.Min(100, fwd));
            abNow.Text = d == null ? "no stick" : Math.Round(fwd) + "% forward";
            abStatus.Text = "Status: " + (AutoAfterburner.Enabled ? AutoAfterburner.Status : "off");
            abStatus.ForeColor = AutoAfterburner.Holding ? Color.FromArgb(0, 140, 60) : SystemColors.ControlText;
        }

        void FillKeys()
        {
            keys.Items.Clear();
            foreach (ControlHub.Command c in ControlHub.Commands)
            {
                Hotkey h = Hotkey.Parse(ControlHub.BindOf(c.Id));
                ListViewItem it = new ListViewItem(new[] { c.Label, h == null ? "(none)" : h.Describe() });
                it.Tag = c.Id;
                keys.Items.Add(it);
            }
            if (keys.Items.Count > 0) keys.Items[0].Selected = true;
        }

        string Selected() { return keys.SelectedItems.Count > 0 ? (string)keys.SelectedItems[0].Tag : null; }

        void Change()
        {
            string id = Selected();
            if (id == null) return;
            string spec;
            ControlHub.SuspendKeyboard();
            try
            {
                using (CaptureForm f = new CaptureForm(ControlHub.Find(id).Label))
                {
                    f.ShowDialog(this);
                    spec = f.Result;
                }
            }
            finally { ControlHub.ApplyKeyboard(); }
            if (spec == null) return;
            Hotkey h = Hotkey.Parse(spec);
            List<string> warn = new List<string>();
            ControlHub.Command other = ControlHub.Holder(spec, id);
            if (other != null) warn.Add("It is set for \"" + other.Label + "\" now; that one will be cleared.");
            if (!h.Joy && h.GameUses()) warn.Add("Star Citizen also uses " + h.Describe() + ". While it is a hotkey here, the game will not get it.");
            if (h.Joy)
            {
                List<string> uses = StickInput.GameUses(h.VidPid, h.Button);
                if (uses.Count > 0) warn.Add("In game this button also does: " + string.Join(", ", uses.ToArray()) + ". Both will happen.");
            }
            if (warn.Count > 0 && MessageBox.Show(this, h.Describe() + "\n\n" + string.Join("\n\n", warn.ToArray()) + "\n\nUse it anyway?", App.Name,
                    MessageBoxButtons.OKCancel, MessageBoxIcon.Warning) != DialogResult.OK) return;
            string err = ControlHub.SetBind(id, spec);
            if (err != null) MessageBox.Show(this, err, App.Name, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            FillKeys();
            Reselect(id);
        }

        void Clear()
        {
            string id = Selected();
            if (id == null) return;
            ControlHub.SetBind(id, null);
            FillKeys();
            Reselect(id);
        }

        void Reselect(string id)
        {
            foreach (ListViewItem it in keys.Items) it.Selected = (string)it.Tag == id;
        }
    }

    /// <summary>Waits for a key combo or a stick button. Esc cancels.</summary>
    class CaptureForm : Form
    {
        public string Result;
        Label shown;

        public CaptureForm(string what)
        {
            Text = "Set hotkey";
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = MinimizeBox = false;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.CenterParent;
            AutoScaleMode = AutoScaleMode.Dpi;
            Font = new Font("Segoe UI", 9f);
            ClientSize = new Size(420, 150);
            KeyPreview = true;

            Label l = new Label { Text = what, Left = 16, Top = 14, Width = 390, Font = new Font("Segoe UI", 10f, FontStyle.Bold) };
            Label l2 = new Label { Text = "Press a key or key combo (F13 to F24 are best), or a button on a stick.", Left = 16, Top = 44, Width = 390 };
            shown = new Label { Left = 16, Top = 72, Width = 390, Height = 24, Font = new Font("Segoe UI", 11f), ForeColor = Color.FromArgb(0, 110, 190) };
            Button cancel = new Button { Text = "Cancel", Left = 324, Top = 110, Width = 80, DialogResult = DialogResult.Cancel, TabStop = false };
            Controls.AddRange(new Control[] { l, l2, shown, cancel });

            ControlHub.CaptureJoy = spec => { try { BeginInvoke((Action)(() => Done(spec))); } catch { } };
            FormClosed += (s, e) => ControlHub.CaptureJoy = null;
        }

        void Done(string spec)
        {
            if (Result != null) return;
            Result = spec;
            ControlHub.CaptureJoy = null;
            DialogResult = DialogResult.OK;
        }

        protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
        {
            Keys key = keyData & Keys.KeyCode;
            Keys mods = keyData & Keys.Modifiers;
            if (key == Keys.Escape && mods == Keys.None) { DialogResult = DialogResult.Cancel; return true; }
            if (key == Keys.ControlKey || key == Keys.ShiftKey || key == Keys.Menu || key == Keys.LWin || key == Keys.RWin)
            {
                shown.Text = Hotkey.KeySpec(mods, Keys.None).Substring(3).Replace("ctrl", "Ctrl").Replace("alt", "Alt").Replace("shift", "Shift").Replace("None", "...");
                return true;
            }
            Done(Hotkey.KeySpec(mods, key));
            return true;
        }
    }
}
