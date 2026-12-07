using ValveKeyValue;

static class SkeletonMerge
{
    public static Dictionary<string, KVObject> BuildUpdates(
        KVObject hostSkel, KVObject guestSkel, int hostCount, int[] mergedIndices,
        List<int> addedBones, int[] guestParents, string[] guestNames)
    {
        // Preserve FLAG_USED_BY_ATTACHMENT (0x20) from shared guest bones so Source 2
        // evaluates host bone transforms for attachments copied from the guest mesh.
        const int FlagUsedByAttachment = 0x20;
        var sharedFlagOr = new int[hostCount];
        if (guestSkel.TryGetValue("m_nFlag", out var guestFlagsField))
        {
            for (int i = 0; i < mergedIndices.Length; i++)
            {
                var j = mergedIndices[i];
                if (j < hostCount) sharedFlagOr[j] |= guestFlagsField[i].ToInt32() & FlagUsedByAttachment;
            }
        }

        var boneUpdates = new Dictionary<string, KVObject>();
        foreach (var (key, value) in hostSkel.Children)
        {
            var guestField = guestSkel.TryGetValue(key, out var field) ? field :
                key == "m_boneScaleParent" ? KVObject.Array(Enumerable.Repeat(new KVObject(1.0f), guestNames.Length)) :
                throw new Exception("Missing guest bone field " + key);
            if (!value.IsArray || value.Values.Count() != hostCount || guestField.Values.Count() != guestNames.Length)
                throw new Exception("Unexpected bone field " + key);
            var hostValues = key == "m_nFlag"
                ? value.Values.Select((v, j) => sharedFlagOr[j] != 0 ? new KVObject(v.ToInt32() | sharedFlagOr[j]) : v)
                : value.Values;
            boneUpdates[key] = KVObject.Array(hostValues.Concat(addedBones.Select(i =>
                key == "m_nParent"
                    ? new KVObject(guestParents[i] < 0 ? -1 : mergedIndices[guestParents[i]])
                    : guestField[i])));
        }

        if (!hostSkel.TryGetValue("m_boneScaleParent", out _) && guestSkel.TryGetValue("m_boneScaleParent", out var guestScale))
        {
            if (guestScale.Values.Any(v => Math.Abs(v.ToSingle() - 1.0f) > 0.001f))
                throw new Exception("Host cannot store non-unit guest bone scales.");
        }

        return boneUpdates;
    }
}
