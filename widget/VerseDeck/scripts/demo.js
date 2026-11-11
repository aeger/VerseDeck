/* Verse Deck - a scripted flight used only when the widget is opened outside iCUE (browser preview).
 * The lines follow the real Game.log formats so the demo exercises the same parser as live play. */
(function (VD) {
  'use strict';

  var ME = 'Nightrunner';
  var SHIP = 'DRAK_Corsair_850000000001';
  var M1 = '5e3a1c2d-0b7e-4f1a-9c3d-2a6b8e4f1d07';
  var M2 = '9d33a156-1111-2222-3333-800000000007';
  var ZERO = '00000000-0000-0000-0000-000000000000';
  var n = 0;

  function note(text, id) {
    n++;
    return '[Notice] <SHUDEvent_OnNotification> Added notification "' + text + ': " [' + n + '] to queue. New queue size: 1, MissionId: [' +
      (id || ZERO) + '], ObjectiveId: [] [Team_CoreGameplayFeatures][Missions][Comms]';
  }
  function loc(code) {
    return '[Notice] <RequestLocationInventory> Player[' + ME + '] requested inventory for Location[' + code + '] [Team_CoreGameplayFeatures][Inventory]';
  }
  function qt(tag, fn, msg) {
    return '[Notice] <' + tag + '> [ItemNavigation][CL][100] | NOT AUTH | ' + SHIP + '[850000000001]|CSCItemNavigation::' + fn + '|' + msg + ' [Team_CGP4][QuantumTravel]';
  }

  var SCRIPT = [
    [0, 'Log started on Tue Nov 10 18:00:00 2026'],
    [0, 'Executable: C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE\\Bin64\\StarCitizen.exe'],
    [0, 'FileVersion: 4.10.197.2878'],
    [1, '[Notice] <Legacy login response> [CIG-net] User Login Success - Handle[' + ME + '] - Time[1] [Team_GameServices][Login]'],
    [2, '[Notice] <Join PU> address[192.0.2.10] port[64321] shard[pub_use1b_12660092_040] locationId[-1] [Team_GameServices][GIM][Matchmaking]'],
    [3, '[Notice] <Context Establisher Done> establisher="Network" runningTime=12.1 map="megamap" gamerules="SC_Default" sessionId="demo" [Team_Network]'],
    [4, '[CSessionManager::OnClientSpawned] Spawned!'],
    [5, loc('Stanton3_Area18')],
    [6, note('Entering Armistice Zone - Combat Prohibited')],
    [6, note('Entered ArcCorp Jurisdiction')],
    [7, note('Entered Monitored Space')],
    [10, note('Contract Accepted: Covalex Priority Haul', M1)],
    [11, note('New Objective: Deliver 0/96 SCU of Titanium to Baijini Point')],
    [15, note('Hangar Request Completed')],
    [18, note("You have joined channel 'Drake Corsair : " + ME + "'.")],
    [19, "[Notice] <Vehicle Control Flow> CVehicleMovementBase::SetDriver: Local client node [200000000001] requesting control token for '" + SHIP + "' [850000000001] [Team_CGP4][Vehicle]"],
    [24, note('Leaving Armistice Zone - Caution Advised')],
    [27, qt('Player Selected Quantum Target - Local', 'OnPlayerSelectedQuantumTarget', 'Player has selected point RR_ARC_LEO as their destination, routing locally')],
    [27, qt('Calculate Route', 'CalculateRoute', 'Projected Start Location is Area18 for route to destination RR_ARC_LEO')],
    [39, qt('Quantum Drive Arrived - Arrived at Final Destination', 'OnQuantumDriveArrived', 'Quantum Drive has arrived at final destination')],
    [41, note('Entering Armistice Zone - Combat Prohibited')],
    [43, loc('RR_ARC_LEO')],
    [47, '[Notice] <CEntityComponentCommodityUIProvider::SendCommoditySellRequest> Sending SShopCommoditySellRequest - playerId[200000000001] shopId[5] shopName[SCShop_Admin_arc_leo] kioskId[6] amount[412800.000000] resourceGUID[7f4599b0-0000-0000-0000-800000000002] autoLoading[1] quantity[96] transactionMode[ResourceContainer] Cargo Box Data: [boxSize[32] | unitAmount[3]] [Team_Shops][Shops]'],
    [48, note('Objective Complete: Deliver 96/96 SCU of Titanium to Baijini Point')],
    [49, note('Contract Complete: Covalex Priority Haul', M1)],
    [49, '[Notice] <EndMission> Ending mission for player. MissionId[' + M1 + '] Player[' + ME + '] PlayerId[200000000001] CompletionType[Complete] Reason[Mission Ended] [Team_MissionFeatures][Missions]'],
    [53, note('Party Vexa_Corr connected.')],
    [58, note('Contract Accepted: Bounty: Suspect in Hurston Orbit (HRT)', M2)],
    [59, note('New Objective: Neutralize the target')],
    [63, note('Leaving Armistice Zone - Caution Advised')],
    [66, qt('Player Selected Quantum Target - Local', 'OnPlayerSelectedQuantumTarget', 'Player has selected point RR_HUR_LEO as their destination, routing locally')],
    [66, qt('Calculate Route', 'CalculateRoute', 'Projected Start Location is Baijini Point for route to destination RR_HUR_LEO')],
    // ---- the still preview stops here (CUT) ----
    [80, qt('Quantum Drive Arrived - Arrived at Final Destination', 'OnQuantumDriveArrived', 'Quantum Drive has arrived at final destination')],
    [83, note('Entered Hurston Dynamics Jurisdiction')],
    [88, note('Minor Injury Detected - Torso - Tier 3 Treatment Required ')],
    [96, note('Objective Complete: Neutralize the target')],
    [97, note('Contract Complete: Bounty: Suspect in Hurston Orbit (HRT)', M2)],
    [97, '[Notice] <EndMission> Ending mission for player. MissionId[' + M2 + '] Player[' + ME + '] PlayerId[200000000001] CompletionType[Complete] Reason[Mission Ended] [Team_MissionFeatures][Missions]'],
    [101, note('Vexa_Corr has sent you: 35,000 aUEC')],
    [106, note('Received Blueprint: Attrition-3 Repeater <EM4>[BP]</EM4>')],
    [112, "[Notice] <Vehicle Control Flow> CVehicleMovementBase::ClearDriver: Local client node [200000000001] releasing control token for '" + SHIP + "' [850000000001] [Team_CGP4][Vehicle]"],
    [118, note('Crime Committed: Trespassing')],
    [119, note('CrimeStat Rating Increased')],
    [126, "[Notice] <[ActorState] Dead> [ACTOR STATE][CSCActorControlStateDead::PrePhysicsUpdate] Actor '" + ME + "' [200000000001] ejected from zone '" + SHIP + "' [850000000001] to zone 'stanton1' [830000000001] due to previous zone being in a destroyed vehicle with detached interior. [Team_ActorFeatures][Actor]"]
  ];
  var CUT = 70;
  var END = 138;

  function stamp(base, at, body) {
    return '<' + new Date(base + at * 1000).toISOString() + '> ' + body;
  }

  VD.demo = {
    CUT: CUT,
    END: END,
    /** Lines up to `until` seconds, stamped so the last one is "now". */
    lines: function (base, until) {
      var out = [];
      for (var i = 0; i < SCRIPT.length; i++) {
        if (SCRIPT[i][0] <= until) out.push(stamp(base, SCRIPT[i][0], SCRIPT[i][1]));
      }
      return out;
    },
    /** Plays the script in real time, calling emit(line) for each entry, and loops. */
    play: function (emit, onRestart) {
      var timers = [];
      function run() {
        var base = Date.now();
        onRestart();
        SCRIPT.forEach(function (s) {
          timers.push(setTimeout(function () { emit(stamp(base, s[0], s[1])); }, s[0] * 1000));
        });
        timers.push(setTimeout(run, END * 1000));
      }
      run();
      return function stop() { timers.forEach(clearTimeout); timers = []; };
    }
  };
})(globalThis.VD = globalThis.VD || {});
