using ValveKeyValue;
using ValveResourceFormat;
using ValveResourceFormat.Blocks;
using ValveResourceFormat.ResourceTypes;

static class AttachmentMerge
{
    public static string AttachmentName(KVObject att) =>
        att.TryGetValue("key", out var k) ? k.ToString() : att["value"]["m_name"].ToString();

    public static void MergeGuestAttachments(
        Resource host,
        Resource guest,
        byte[] hostBytes,
        byte[] guestBytes,
        KVObject[] originalMeshes,
        KVObject[] guestMeshes,
        int[] selectedIndices,
        List<(BlockType Type, byte[] Payload)> blocks)
    {
        var guestAttachments = new List<KVObject>();
        var guestAttachmentNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var guestIdx in selectedIndices)
        {
            var guestMdatIdx = EmbeddedMeshMerge.DataBlockIndex(guestMeshes[guestIdx]);
            var guestMdat = new BinaryKV3(BlockType.Undefined) { Resource = guest, Size = guest.Blocks[guestMdatIdx].Size };
            using (var gr = new BinaryReader(new MemoryStream(ResourceIo.Slice(guestBytes, guest.Blocks[guestMdatIdx]))))
                guestMdat.Read(gr);
            if (!guestMdat.Data.Root.TryGetValue("m_attachments", out var guestAtts)) continue;
            foreach (var att in guestAtts.Values)
            {
                if (guestAttachmentNames.Add(AttachmentName(att))) guestAttachments.Add(att);
            }
        }
        if (guestAttachments.Count == 0) return;

        foreach (var hostMesh in originalMeshes)
        {
            var hostMdatIdx = EmbeddedMeshMerge.DataBlockIndex(hostMesh);
            var hostMdat = new BinaryKV3(BlockType.Undefined) { Resource = host, Size = host.Blocks[hostMdatIdx].Size };
            using (var hr = new BinaryReader(new MemoryStream(ResourceIo.Slice(hostBytes, host.Blocks[hostMdatIdx]))))
                hostMdat.Read(hr);
            var mdatRoot = hostMdat.Data.Root;
            var existing = mdatRoot.TryGetValue("m_attachments", out var hostAtts)
                ? hostAtts.Values.ToList()
                : new List<KVObject>();
            var seenNames = existing.Select(AttachmentName).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var added = guestAttachments.Where(a => !seenNames.Contains(AttachmentName(a))).ToArray();
            if (added.Length == 0) continue;
            var mergedAtts = KVObject.Array(existing.Concat(added));
            KVObject updatedMdat = mdatRoot.ContainsKey("m_attachments")
                ? ResourceIo.Change(mdatRoot, new() { ["m_attachments"] = mergedAtts })
                : KVObject.ListCollection(mdatRoot.Children.Append(new KeyValuePair<string, KVObject>("m_attachments", mergedAtts)));
            blocks[hostMdatIdx] = (BlockType.MDAT, ResourceIo.Encode(hostMdat, updatedMdat, BlockType.MDAT));
        }
    }

}
