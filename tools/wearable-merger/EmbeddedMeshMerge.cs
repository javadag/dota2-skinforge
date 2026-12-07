using ValveKeyValue;
using ValveResourceFormat;
using ValveResourceFormat.Blocks;
using ValveResourceFormat.ResourceTypes;

static class EmbeddedMeshMerge
{
    public static (KVObject[] AppendedMeshes, Dictionary<string, KVObject> DataUpdates) Merge(
        Resource guest, byte[] guestBytes, List<(BlockType Type, byte[] Payload)> blocks,
        KVObject hostRoot, KVObject guestRoot, KVObject[] originalMeshes, KVObject[] guestMeshes,
        int[] selectedIndices, int[] mergedIndices, KVObject hostSkel, Dictionary<string, KVObject> boneUpdates,
        bool hasGuestMeshGroups, ulong[] guestGroupMasks, bool checkedWearable)
    {
        var meshOffset = originalMeshes.Length;
        var blockIndices = new Dictionary<int, int>();
        int CopyMeshBlock(int oldIndex, BlockType expected)
        {
            if (guest.Blocks[oldIndex].Type != expected) throw new Exception("Unexpected mesh block type.");
            if (blockIndices.TryGetValue(oldIndex, out var mapped)) return mapped;
            var next = blocks.Count;
            blocks.Add((expected, ResourceIo.Slice(guestBytes, guest.Blocks[oldIndex])));
            blockIndices.Add(oldIndex, next);
            return next;
        }
        KVObject MapOptionalBlock(KVObject value, BlockType type)
        {
            int index = value.ToInt32();
            return index == -1 ? value : new KVObject(CopyMeshBlock(index, type));
        }

        var appendedMeshes = selectedIndices.Select((index, outIndex) =>
        {
            var mesh = guestMeshes[index];
            if (mesh.TryGetValue("mesh_index", out var oldIndex))
            {
                if (oldIndex.ToInt32() != index)
                    throw new Exception("Unexpected legacy guest mesh layout.");
                var bufferIndex = mesh["vbib_block"].ToInt32();
                var bufferType = guest.Blocks[bufferIndex].Type;
                if (bufferType != BlockType.MBUF && bufferType != BlockType.VBIB)
                    throw new Exception("Unexpected legacy mesh buffer type.");
                var updates = new Dictionary<string, KVObject>
                {
                    ["mesh_index"] = new KVObject(meshOffset + outIndex),
                    ["morph_block"] = MapOptionalBlock(mesh["morph_block"], BlockType.MRPH),
                    ["data_block"] = new KVObject(CopyMeshBlock(mesh["data_block"].ToInt32(), BlockType.MDAT)),
                    ["vbib_block"] = new KVObject(CopyMeshBlock(bufferIndex, bufferType)),
                };
                if (mesh.TryGetValue("tools_vb_block", out var toolsBuffer))
                    updates["tools_vb_block"] = MapOptionalBlock(toolsBuffer, BlockType.TBUF);
                return ResourceIo.Change(mesh, updates);
            }

            if (mesh["m_nMeshIndex"].ToInt32() != index)
                throw new Exception("Unexpected guest mesh layout.");
            KVObject CopyBuffers(string key, BlockType expected) => KVObject.Array(mesh[key].Values.Select(buffer =>
                ResourceIo.Change(buffer, new() { ["m_nBlockIndex"] = new KVObject(CopyMeshBlock(buffer["m_nBlockIndex"].ToInt32(), expected)) })));
            return ResourceIo.Change(mesh, new()
            {
                ["m_nMeshIndex"] = new KVObject(meshOffset + outIndex),
                ["m_nMorphBlock"] = MapOptionalBlock(mesh["m_nMorphBlock"], BlockType.MRPH),
                ["m_nDataBlock"] = new KVObject(CopyMeshBlock(mesh["m_nDataBlock"].ToInt32(), BlockType.MDAT)),
                ["m_vertexBuffers"] = CopyBuffers("m_vertexBuffers", BlockType.MVTX),
                ["m_indexBuffers"] = CopyBuffers("m_indexBuffers", BlockType.MIDX),
            });
        }).ToArray();

        var hostRemap = hostRoot["m_remappingTable"].Values.ToArray();
        var guestRemap = guestRoot["m_remappingTable"].Values.ToArray();
        var guestStarts = guestRoot["m_remappingTableStarts"].Values.Select(v => v.ToInt32()).ToArray();
        if (guestStarts.Length != guestMeshes.Length)
            throw new Exception("Unexpected guest remap table count.");

        var remappedGuestSlices = new List<KVObject>();
        var remappedGuestStarts = new List<KVObject>();
        foreach (var i in selectedIndices)
        {
            var mesh = guestMeshes[i];
            var dataIndex = DataBlockIndex(mesh);
            var dataBlock = guest.Blocks[dataIndex];
            var md = new BinaryKV3(BlockType.Undefined) { Resource = guest, Size = dataBlock.Size };
            using var reader = new BinaryReader(new MemoryStream(ResourceIo.Slice(guestBytes, dataBlock)));
            md.Read(reader);
            var from = guestStarts[i];
            var remapEnd = i + 1 < guestStarts.Length ? guestStarts[i + 1] : guestRemap.Length;
            var meshLength = md.Data.Root.TryGetValue("m_skeleton", out var meshBones) &&
                meshBones.IsCollection && meshBones.TryGetValue("m_bones", out var bones)
                ? bones.Values.Count() : remapEnd - from;
            if (meshLength > remapEnd - from) throw new Exception("Unexpected mesh remap table length.");
            remappedGuestStarts.Add(new KVObject(hostRemap.Length + remappedGuestSlices.Count));
            for (int j = from; j < remapEnd; j++)
            {
                var bone = guestRemap[j].ToInt32();
                if ((j >= from + meshLength && bone >= mergedIndices.Length) || (j >= from + meshLength && meshLength != 0))
                {
                    remappedGuestSlices.Add(guestRemap[j]);
                    continue;
                }
                if (bone >= mergedIndices.Length) throw new Exception("Unmapped guest mesh bone");
                remappedGuestSlices.Add(bone >= 0 ? new KVObject(mergedIndices[bone]) : guestRemap[j]);
            }
        }

        var dataUpdates = new Dictionary<string, KVObject>
        {
            ["m_modelSkeleton"] = ResourceIo.Change(hostSkel, boneUpdates),
            ["m_remappingTable"] = KVObject.Array(hostRemap.Concat(remappedGuestSlices)),
            ["m_remappingTableStarts"] = KVObject.Array(hostRoot["m_remappingTableStarts"].Values.Concat(remappedGuestStarts)),
        };

        var guestLodMasks = guestRoot["m_refLODGroupMasks"].Values.ToArray();
        dataUpdates["m_refLODGroupMasks"] = KVObject.Array(hostRoot["m_refLODGroupMasks"].Values.Concat(selectedIndices.Select(i => guestLodMasks[i])));
        var hostMeshGroupNames = hostRoot.TryGetValue("m_meshGroups", out var hostMeshGroupNode)
            ? hostMeshGroupNode.Values.Select(v => v.ToString()).ToArray()
            : Array.Empty<string>();
        var autoDefaultIndex = Array.IndexOf(hostMeshGroupNames, "autodefault");
        // The host keeps its bodygroup names. Guest meshes without their own groups
        // join autodefault, which keeps them visible while the default item hides
        // the stock bodygroup they replace.
        var guestMeshGroupMasks = selectedIndices
            .Select(i => autoDefaultIndex >= 0
                ? new KVObject(1UL << autoDefaultIndex)
                : hasGuestMeshGroups ? new KVObject(ulong.MaxValue) : new KVObject(guestGroupMasks[i]))
            .ToArray();
        dataUpdates["m_refMeshGroupMasks"] = KVObject.Array(hostRoot["m_refMeshGroupMasks"].Values.Concat(guestMeshGroupMasks));

        if (guestRoot.TryGetValue("m_AnimatedMaterialAttributes", out var guestAnimated) && guestAnimated.Values.Any())
            throw new Exception("Unexpected nonempty m_AnimatedMaterialAttributes");

        if (hostRoot["m_refMeshes"].Values.Concat(guestRoot["m_refMeshes"].Values).Any(v => v.ValueType != KVValueType.Null && v.ToString().Length != 0))
            throw new Exception("Unexpected external mesh.");
        IEnumerable<KVObject> MeshReferences(KVObject model, int slots)
        {
            var references = model["m_refMeshes"].Values.ToArray();
            if (!checkedWearable) return references.Length == 0 ? references : references.Take(slots);
            if (references.Length != 0 && references.Length < slots)
                throw new Exception("Unexpected embedded mesh reference count.");
            return Enumerable.Range(0, slots).Select(_ => new KVObject("") { Flag = KVFlag.Resource });
        }
        dataUpdates["m_refMeshes"] = KVObject.Array(MeshReferences(hostRoot, originalMeshes.Length)
            .Concat(MeshReferences(guestRoot, selectedIndices.Length)));

        return (appendedMeshes, dataUpdates);
    }

    public static int DataBlockIndex(KVObject mesh) =>
        mesh.TryGetValue("data_block", out var legacy) ? legacy.ToInt32() : mesh["m_nDataBlock"].ToInt32();
}
