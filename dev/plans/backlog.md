# Backlog: for the next update

## On-foot camera switch out of sync (Jeff, 2026-12-06): done in widget 1.9.1 (2026-12-07)

The Suit block's view switch (`suit.cam`, action `thirdperson`, F4) is drawn as a two-way 1st / 3rd switch
and flips on every send (`FLIPS` in `ui.js`). On foot the game actually steps through three views:

1. first press: third person, close behind
2. second press: third person, further behind
3. third press: back to first person

So after one round the switch shows the wrong view.

Fix: make it a three-step cycle (1st -> 3rd near -> 3rd far -> 1st), drawn as three positions. Assume first
person as the starting view (Jeff: "you can assume you always start first person"). Reset it to first person
whenever the seat context comes back to on foot, a new session starts, or the player respawns. Telemetry
doesn't report the camera view yet; if a later build adds it, use that instead.

## Pop the Comms tab when the game asks you to accept or decline (Jeff, 2026-12-12): waiting on a recording

When the game puts up an accept / decline prompt (a party or friend invite, someone offering you an item,
and the like), the deck should switch to the Comms tab on its own so Accept (`[`, `notification_accept`) and
Decline (`]`, `notification_decline`) are under your finger. Go back to the previous tab once you answer or
the prompt goes away.

How to detect the prompt is still unknown. Neither the LIVE nor the PTU Game.log has any invite or
accept/decline lines (checked 2026-12-12), and telemetry has no field for it. So it most likely has to be read
from the screen, the way the mining panels are (`Mining.cs`: find a fixed word by OCR, then read a small crop).

Next step (Jeff): record a session with the tray's recorder while a friend sends a party invite and an item
or trade request. Leave each prompt on screen for a few seconds, then accept one and decline one, so the
frames show where the prompt sits, what it says, and how long it stays. Do it on foot and in a seat if you can.
Then: find the prompt's position and its fixed wording in the frames, check Game.log and telemetry around
those times once more, and build the detector plus the tab switch.
