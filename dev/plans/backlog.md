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
