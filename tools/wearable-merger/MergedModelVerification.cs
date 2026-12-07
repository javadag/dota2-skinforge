using ValveResourceFormat;
using ValveResourceFormat.ResourceTypes;

static class MergedModelVerification
{
    public static void VerifyMergedOutput(
        string outputPath,
        byte[] mergedBytes,
        Resource host,
        Resource guest,
        int originalMeshCount,
        int[] selectedIndices,
        int expectedBoneCount)
    {
        using var check = new Resource { FileName = outputPath };
        check.Read(new MemoryStream(mergedBytes));
        if (ResourceIo.ReadKv(check, mergedBytes, BlockType.CTRL).Data.Root["embedded_meshes"].Values.Count() != originalMeshCount + selectedIndices.Length)
            throw new Exception("Merged mesh count mismatch.");
        if (ResourceIo.ReadKv(check, mergedBytes, BlockType.DATA).Data.Root["m_modelSkeleton"]["m_boneName"].Values.Count() != expectedBoneCount)
            throw new Exception("Merged skeleton count mismatch.");
        var cached = (Model)check.DataBlock!;
        if (cached.GetEmbeddedMeshes().Count() != originalMeshCount + selectedIndices.Length)
            throw new Exception("Decoded mesh count mismatch.");
        var selectedSet = selectedIndices.ToHashSet();
        var guestLod0Count = ((Model)guest.DataBlock!).GetEmbeddedMeshesForLod(0).Count(m => selectedSet.Contains(m.MeshIndex));
        if (cached.GetEmbeddedMeshesForLod(0).Count() != ((Model)host.DataBlock!).GetEmbeddedMeshesForLod(0).Count() + guestLod0Count)
            throw new Exception("LOD0 dropped an input mesh.");
    }

}
