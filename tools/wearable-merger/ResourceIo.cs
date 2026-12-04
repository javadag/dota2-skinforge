using System.Text;
using ValveKeyValue;
using ValveResourceFormat;
using ValveResourceFormat.Blocks;
using ValveResourceFormat.ResourceTypes;
using KV3ID = ValveKeyValue.KeyValues3.KV3ID;

/// <summary>
/// Shared Source 2 compiled resource (`.vmdl_c`, `.vpcf_c`, `.vmat_c`) binary I/O and KV3 helpers.
/// </summary>
static class ResourceIo
{
    public static byte[] Slice(byte[] source, Block block) =>
        source.AsSpan((int)block.Offset, (int)block.Size).ToArray();

    public static ulong ToMaskUInt64(KVObject value) =>
        value.ValueType is KVValueType.Int64 or KVValueType.Int32
            ? unchecked((ulong)value.ToInt64())
            : value.ToUInt64();

    public static BinaryKV3 ReadKv(Resource resource, byte[] bytes, BlockType type)
    {
        var block = resource.Blocks.Single(b => b.Type == type);
        var binary = new BinaryKV3(BlockType.Undefined) { Resource = resource, Size = block.Size };
        using var reader = new BinaryReader(new MemoryStream(Slice(bytes, block)));
        binary.Read(reader);
        return binary;
    }

    public static KVObject Change(KVObject source, Dictionary<string, KVObject> changes)
    {
        if (changes.Keys.Except(source.Children.Select(kv => kv.Key)).Any())
            throw new Exception("Unknown field in compiled model.");
        return KVObject.ListCollection(
            source.Children.Select(kv => new KeyValuePair<string, KVObject>(kv.Key, changes.GetValueOrDefault(kv.Key, kv.Value))));
    }

    public static byte[] Encode(BinaryKV3 template, KVObject root, BlockType type) =>
        Encode(template.Resource, template.Data.Header.Format, root, type);

    public static byte[] Encode(Resource resource, KV3ID format, KVObject root, BlockType type)
    {
        var target = new BinaryKV3(root, format, type)
        {
            Resource = resource,
            SerializationVersion = 5,
            SerializationCompressionMethod = KV3BinaryCompressionMethod.Uncompressed
        };
        using var stream = new MemoryStream();
        target.Serialize(stream);
        return stream.ToArray();
    }

    /// <summary>Pack a Valve Resource v12 block list with 16-byte aligned payloads.</summary>
    public static byte[] PackBlocks(byte[] headerSource, IReadOnlyList<(BlockType Type, byte[] Payload)> blocks, bool upgradeVersionFromZero = false)
    {
        using var output = new MemoryStream();
        using var writer = new BinaryWriter(output, Encoding.ASCII, leaveOpen: true);
        writer.Write(0);
        // Bytes 4..5 are header version (12); bytes 6..7 are resource version.
        // Converting an old NTRO material (version 0) to KV3 requires resource version 1.
        writer.Write(headerSource.AsSpan(4, 2));
        ushort resourceVersion = BitConverter.ToUInt16(headerSource, 6);
        if (upgradeVersionFromZero && resourceVersion == 0) resourceVersion = 1;
        writer.Write(resourceVersion);
        writer.Write(8);
        writer.Write(blocks.Count);
        for (int i = 0; i < blocks.Count; i++)
        {
            writer.Write(Encoding.ASCII.GetBytes(blocks[i].Type.ToString()));
            writer.Write(0);
            writer.Write(blocks[i].Payload.Length);
        }
        for (int i = 0; i < blocks.Count; i++)
        {
            while (output.Position % 16 != 0) writer.Write((byte)0);
            long start = output.Position;
            long offsetField = 20 + i * 12;
            output.Position = offsetField;
            writer.Write((uint)(start - offsetField));
            output.Position = start;
            writer.Write(blocks[i].Payload);
        }
        var end = output.Position;
        output.Position = 0;
        writer.Write((uint)end);
        return output.ToArray();
    }

    public static void WriteResourceWithUpdatedData(Resource resource, byte[] inputBytes, BinaryKV3 dataKv, KVObject updatedRoot, string outputPath) =>
        WriteResourceWithKv3Data(resource, inputBytes, dataKv.Data.Header.Format, updatedRoot, outputPath, dropNtro: false);

    public static void WriteResourceWithKv3Data(Resource resource, byte[] inputBytes, KV3ID format, KVObject updatedRoot, string outputPath, bool dropNtro)
    {
        var blocks = resource.Blocks
            .Where(blk => !dropNtro || blk.Type != BlockType.NTRO)
            .Select(blk => (blk.Type, Payload: Slice(inputBytes, blk)))
            .ToList();
        int dataIndex = blocks.FindIndex(blk => blk.Type == BlockType.DATA);
        blocks[dataIndex] = (BlockType.DATA, Encode(resource, format, updatedRoot, BlockType.DATA));

        var resultBytes = PackBlocks(inputBytes, blocks, upgradeVersionFromZero: dropNtro);
        using var check = new Resource { FileName = outputPath };
        check.Read(new MemoryStream(resultBytes));
        File.WriteAllBytes(outputPath, resultBytes);
    }
}
