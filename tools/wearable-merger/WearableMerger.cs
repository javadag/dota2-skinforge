using ValveKeyValue;
using ValveResourceFormat;
using ValveResourceFormat.Blocks;
using ValveResourceFormat.ResourceTypes;

/// <summary>
/// Merges a guest wearable `.vmdl_c` into a host `.vmdl_c` (another wearable or hero body)
/// while keeping the host skeleton indices and animations intact.
/// </summary>
static class WearableMerger
{
    public static void Merge(string hostPath, string guestPath, string outputPath, bool checkedWearable, bool nearBind, string guestMeshGroupPrefix)
    {
        using var host = new Resource { FileName = hostPath };
        using var guest = new Resource { FileName = guestPath };
        host.Read(hostPath);
        guest.Read(guestPath);

        var hostBytes = File.ReadAllBytes(hostPath);
        var guestBytes = File.ReadAllBytes(guestPath);
        var blocks = host.Blocks.Select(b => (b.Type, Payload: ResourceIo.Slice(hostBytes, b))).ToList();
        var hostData = ResourceIo.ReadKv(host, hostBytes, BlockType.DATA);
        var guestData = ResourceIo.ReadKv(guest, guestBytes, BlockType.DATA);
        var hostCtrl = ResourceIo.ReadKv(host, hostBytes, BlockType.CTRL);
        var guestCtrl = ResourceIo.ReadKv(guest, guestBytes, BlockType.CTRL);

        var hostSkel = hostData.Data.Root["m_modelSkeleton"];
        var guestSkel = guestData.Data.Root["m_modelSkeleton"];
        var hostNames = hostSkel["m_boneName"].Values.Select(v => v.ToString()).ToList();
        var guestNames = guestSkel["m_boneName"].Values.Select(v => v.ToString()).ToArray();
        var hostCount = hostNames.Count;
        var mergedIndices = new int[guestNames.Length];
        var addedBones = new List<int>();
        for (int index = 0; index < guestNames.Length; index++)
        {
            var merged = hostNames.IndexOf(guestNames[index]);
            if (merged < 0)
            {
                merged = hostNames.Count;
                hostNames.Add(guestNames[index]);
                addedBones.Add(index);
            }
            mergedIndices[index] = merged;
        }

        var guestParents = guestSkel["m_nParent"].Values.Select(v => v.ToInt32()).ToArray();
        var hostParents = hostSkel["m_nParent"].Values.Select(v => v.ToInt32()).ToArray();
        var hostRoot = hostData.Data.Root;
        var guestRoot = guestData.Data.Root;
        var originalMeshes = hostCtrl.Data.Root.TryGetValue("embedded_meshes", out var hostEmbedded) ? hostEmbedded.Values.ToArray() : [];
        var guestMeshes = guestCtrl.Data.Root.TryGetValue("embedded_meshes", out var guestEmbedded) ? guestEmbedded.Values.ToArray() : [];
        if (guestMeshes.Length == 0)
            throw new Exception("Guest model has no embedded meshes.");

        var guestGroupMasks = guestRoot["m_refMeshGroupMasks"].Values.Select(ResourceIo.ToMaskUInt64).ToArray();
        if (guestGroupMasks.Length < guestMeshes.Length)
            throw new Exception("Guest mesh group mask count is smaller than embedded mesh count.");

        var hasGuestMeshGroups = guestRoot.TryGetValue("m_meshGroups", out var guestGroups) && guestGroups.Values.Any();
        var selectedIndices = GuestMeshSelection.SelectGuestMeshes(guestRoot, guestGroups, hasGuestMeshGroups, guestMeshes.Length, guestGroupMasks, guestMeshGroupPrefix);
        var selectedIndexSet = new HashSet<int>(selectedIndices);

        BindPoseValidation.ValidateBindPoses(
            host, guest, hostSkel, guestSkel, hostNames, guestNames, hostParents, guestParents,
            hostCount, mergedIndices, selectedIndexSet, checkedWearable, nearBind);


        var boneUpdates = SkeletonMerge.BuildUpdates(hostSkel, guestSkel, hostCount, mergedIndices, addedBones, guestParents, guestNames);
        var (appendedMeshes, dataUpdates) = EmbeddedMeshMerge.Merge(
            guest, guestBytes, blocks, hostRoot, guestRoot, originalMeshes, guestMeshes, selectedIndices,
            mergedIndices, hostSkel, boneUpdates, hasGuestMeshGroups, guestGroupMasks, checkedWearable);

        var hostGroups = hostRoot["m_materialGroups"].Values.ToArray();
        var guestMatGroups = guestRoot["m_materialGroups"].Values.ToArray();
        if (hostGroups.Length > 0)
        {
            var hostMaterials = host.Blocks.OfType<ResourceExtRefList>().Single().ResourceRefInfoList
                .Where(r => r.Name.EndsWith(".vmat", StringComparison.OrdinalIgnoreCase))
                .Select(r => r.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
            // When the guest defines multiple skins (m_materialGroups), append only its default skin (group 0)
            // materials to every host material group so the guest keeps its default appearance regardless of host skin.
            var guestMaterials = guestMatGroups.Length > 0
                ? guestMatGroups[0]["m_materials"].Values.Select(v => v.ToString())
                    .Where(n => n.EndsWith(".vmat", StringComparison.OrdinalIgnoreCase)).ToArray()
                : guest.Blocks.OfType<ResourceExtRefList>().Single().ResourceRefInfoList
                    .Where(r => r.Name.EndsWith(".vmat", StringComparison.OrdinalIgnoreCase)).Select(r => r.Name).ToArray();
            if (guestMaterials.Length == 0 || guestMaterials.Any(hostMaterials.Contains))
                throw new Exception("Material group overlap or missing guest materials.");
            var sharedGuestMaterials = guestMaterials.Select(name => new KVObject(name) { Flag = KVFlag.Resource }).ToArray();
            var sizes = hostGroups.Select(group => group["m_materials"].Values.Count()).Distinct().ToArray();
            if (sizes.Length != 1 || sizes[0] == 0) throw new Exception("Host material group lengths differ.");
            dataUpdates["m_materialGroups"] = KVObject.Array(hostGroups.Select(group => ResourceIo.Change(group, new()
            {
                ["m_materials"] = KVObject.Array(group["m_materials"].Values.Concat(sharedGuestMaterials))
            })));
        }

        void Replace(BlockType type, byte[] payload)
        {
            int index = blocks.FindIndex(b => b.Type == type);
            if (index < 0) throw new Exception("Missing " + type);
            blocks[index] = (type, payload);
        }

        var mergedData = ResourceIo.Change(hostRoot, dataUpdates);
        var mergedCtrl = ResourceIo.Change(hostCtrl.Data.Root, new() { ["embedded_meshes"] = KVObject.Array(originalMeshes.Concat(appendedMeshes)) });
        Replace(BlockType.DATA, ResourceIo.Encode(hostData, mergedData, BlockType.DATA));
        Replace(BlockType.CTRL, ResourceIo.Encode(hostCtrl, mergedCtrl, BlockType.CTRL));

        if (originalMeshes.Length > 0 && selectedIndices.Length > 0)
            AttachmentMerge.MergeGuestAttachments(host, guest, hostBytes, guestBytes, originalMeshes, guestMeshes, selectedIndices, blocks);

        var refs = host.Blocks.OfType<ResourceExtRefList>().Single();
        foreach (var item in guest.Blocks.OfType<ResourceExtRefList>().Single().ResourceRefInfoList)
        {
            var existing = refs.ResourceRefInfoList.SingleOrDefault(x => x.Id == item.Id);
            if (existing is not null && existing.Name != item.Name) throw new Exception("Duplicate resource ID.");
            if (existing is null) refs.ResourceRefInfoList.Add(item);
        }
        using (var r = new MemoryStream()) { refs.Serialize(r); Replace(BlockType.RERL, r.ToArray()); }

        var mergedBytes = ResourceIo.PackBlocks(hostBytes, blocks);
        MergedModelVerification.VerifyMergedOutput(outputPath, mergedBytes, host, guest, originalMeshes.Length, selectedIndices, hostNames.Count);
        File.WriteAllBytes(outputPath, mergedBytes);
    }
}
