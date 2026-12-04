// CLI entrypoint for SkinForge's native Apply-time Source 2 resource tool:
//   wearable-merger --recolor-kv3 <manifest.json>
//   wearable-merger --retarget-particle-parent <in.vpcf_c> <out.vpcf_c>
//   wearable-merger <host.vmdl_c> <guest.vmdl_c> <out.vmdl_c> [--check-weighted-bind|--check-near-bind] [--guest-mesh-group <prefix>]

if (args.Length == 2 && args[0] == "--recolor-kv3")
{
    return Run(() => MaterialRecolor.RecolorKv3Batch(args[1]));
}

if (args.Length == 3 && args[0] == "--retarget-particle-parent")
{
    return Run(() => ParticleTools.RetargetParticleParent(args[1], args[2]));
}

if (args.Length < 3) return 1;

var nearBind = false;
var checkedWearable = false;
var guestMeshGroupPrefix = "";
for (int a = 3; a < args.Length; a++)
{
    if (args[a] == "--check-near-bind") { nearBind = true; checkedWearable = true; }
    else if (args[a] == "--check-weighted-bind") { checkedWearable = true; }
    else if (args[a] == "--guest-mesh-group" && a + 1 < args.Length) { guestMeshGroupPrefix = args[++a]; }
    else return 1;
}

return Run(() => WearableMerger.Merge(args[0], args[1], args[2], checkedWearable, nearBind, guestMeshGroupPrefix));

static int Run(Action action)
{
    try
    {
        action();
        return 0;
    }
    catch (Exception ex)
    {
        Console.Error.WriteLine(ex.Message);
        return 2;
    }
}
