using ValveKeyValue;

static class GuestMeshSelection
{
    public static int[] SelectGuestMeshes(
        KVObject guestRoot,
        KVObject guestGroups,
        bool hasGuestMeshGroups,
        int guestMeshCount,
        ulong[] guestGroupMasks,
        string guestMeshGroupPrefix)
    {
        if (!hasGuestMeshGroups)
            return Enumerable.Range(0, guestMeshCount).ToArray();

        ulong selectMask;
        if (!string.IsNullOrEmpty(guestMeshGroupPrefix))
        {
            var guestGroupNames = guestGroups.Values.Select(v => v.ToString()).ToArray();
            var groupIndex = Array.FindIndex(guestGroupNames, n => n.StartsWith(guestMeshGroupPrefix, StringComparison.OrdinalIgnoreCase));
            if (groupIndex >= 0 && groupIndex < 64)
                selectMask = 1UL << groupIndex;
            else if (guestRoot.TryGetValue("m_nDefaultMeshGroupMask", out var fallbackMask))
                selectMask = ResourceIo.ToMaskUInt64(fallbackMask);
            else
                throw new Exception($"Guest mesh group '{guestMeshGroupPrefix}' not found.");
        }
        else if (guestRoot.TryGetValue("m_nDefaultMeshGroupMask", out var defaultMask))
        {
            selectMask = ResourceIo.ToMaskUInt64(defaultMask);
        }
        else
        {
            throw new Exception("Guest mesh groups are not supported.");
        }

        var selected = Enumerable.Range(0, guestMeshCount).Where(i => (guestGroupMasks[i] & selectMask) != 0).ToArray();
        if (selected.Length == 0)
            throw new Exception("No guest meshes matched the active mesh group mask.");
        return selected;
    }
}
