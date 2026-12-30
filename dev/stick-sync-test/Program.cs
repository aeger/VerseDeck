// Exercises the real launch poll against synthetic profiles, without starting the tray or game.
using System.Reflection;
using System.Xml.Linq;

if (args.Length != 1 || !bool.TryParse(args[0], out bool automatic))
    throw new ArgumentException("Pass true or false for automatic stick repair.");

var assembly = Assembly.Load("VerseDeckLink");
Type Type(string name) => assembly.GetType("VerseDeckLink." + name, throwOnError: true)!;
object New(string name) => Activator.CreateInstance(Type(name), nonPublic: true)!;
var root = Directory.CreateTempSubdirectory("versedeck-stick-test-");
try
{
    string[] channels = ["LIVE", "PTU", "EPTU"];
    string[] maps = channels.Select(channel => Path.Combine(root.FullName, channel,
        "user", "client", "0", "Profiles", "default", "actionmaps.xml")).ToArray();
    for (int i = 0; i < maps.Length; i++)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(maps[i])!);
        File.WriteAllText(maps[i], $"""
            <ActionMaps><ActionProfiles profileName="default">
              <options type="joystick" instance="1" Product="Fixture stick A"/>
              <options type="joystick" instance="2" Product="Fixture stick B"/>
              <actionmap name="flight">
                <action name="custom_{channels[i]}"><rebind input="js1_button{i + 1}"/></action>
                <action name="other"><rebind input="js2_button4"/></action>
              </actionmap>
            </ActionProfiles></ActionMaps>
            """);
    }
    byte[][] original = maps.Select(File.ReadAllBytes).ToArray();
    string live = Path.Combine(root.FullName, "LIVE");
    File.WriteAllLines(Path.Combine(live, "Game.log"),
        ["Connected joystick0: Fixture stick B", "Connected joystick1: Fixture stick A"]);
    string data = Directory.CreateDirectory(Path.Combine(root.FullName, "link-data")).FullName;
    var game = New("GameWatch");
    var config = New("Config");
    var running = Type("GameWatch").GetField("Running")!;
    Type("Config").GetField("GameFolder")!.SetValue(config, live);
    Type("Config").GetField("AutoFixSticks")!.SetValue(config, automatic);
    Type("App").GetField("DataDir")!.SetValue(null, data);
    Type("App").GetField("Game")!.SetValue(null, game);
    Type("App").GetField("Config")!.SetValue(null, config);

    var poll = Type("Sticks").GetMethod("Poll")!;
    void Launch()
    {
        running.SetValue(game, true);
        poll.Invoke(null, null);
        poll.Invoke(null, null); // The joystick order must be stable across two polls.
    }
    string[] Backups() => Directory.Exists(Path.Combine(data, "backups"))
        ? Directory.GetFiles(Path.Combine(data, "backups")) : [];
    void Require(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    Launch();
    Require(File.ReadAllText(Path.Combine(data, "link.log")).Contains("sticks: at launch:"),
        "The launch diagnostics did not run.");
    Require(File.ReadAllBytes(maps[0]).SequenceEqual(original[0]), "Launch rewrote LIVE.");
    if (!automatic)
    {
        for (int i = 1; i < maps.Length; i++)
            Require(File.ReadAllBytes(maps[i]).SequenceEqual(original[i]), $"Repair off rewrote {channels[i]}.");
        Require(Backups().Length == 0, "Repair off created a profile backup.");
    }
    else
    {
        byte[][] backups = Backups().Select(File.ReadAllBytes).ToArray();
        Require(backups.Length == 2, "Expected two inactive-channel backups.");
        for (int i = 1; i < maps.Length; i++)
        {
            var actions = XDocument.Load(maps[i]).Descendants("action").ToDictionary(
                a => (string)a.Attribute("name")!, a => (string)a.Element("rebind")!.Attribute("input")!);
            Require(actions.TryGetValue("custom_" + channels[i], out string? bind) &&
                bind == $"js2_button{i + 1}" && actions["other"] == "js1_button4",
                $"Wrong or missing custom binds in {channels[i]}.");
            Require(backups.Any(b => b.SequenceEqual(original[i])), $"Backup for {channels[i]} is missing.");
        }
        byte[][] synced = maps.Select(File.ReadAllBytes).ToArray();
        running.SetValue(game, false);
        poll.Invoke(null, null);
        Launch();
        Require(Backups().Length == 2 && maps.Select(File.ReadAllBytes)
            .Zip(synced).All(pair => pair.First.SequenceEqual(pair.Second)),
            "A second launch should not rewrite or back up matching profiles.");
    }
    Console.WriteLine($"PASS: launch with automatic repair {(automatic ? "on" : "off")}.");
}
finally
{
    root.Delete(recursive: true);
}
