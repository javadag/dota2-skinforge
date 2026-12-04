using System.Text.Json;
using ValveKeyValue;
using ValveResourceFormat;
using ValveResourceFormat.ResourceTypes;
using KV3ID = ValveKeyValue.KeyValues3.KV3ID;

/// <summary>
/// Batch Prismatic gem recoloring for `.vpcf_c` particles and `.vmat_c` materials.
/// </summary>
static class MaterialRecolor
{
    public static void RecolorKv3Batch(string manifestPath)
    {
        using var doc = JsonDocument.Parse(File.ReadAllText(manifestPath));
        var rootEl = doc.RootElement;
        var rgbEl = rootEl.GetProperty("rgb");
        int r = Math.Clamp(rgbEl[0].GetInt32(), 0, 255);
        int g = Math.Clamp(rgbEl[1].GetInt32(), 0, 255);
        int b = Math.Clamp(rgbEl[2].GetInt32(), 0, 255);

        foreach (var job in rootEl.GetProperty("jobs").EnumerateArray())
        {
            var kind = job.GetProperty("kind").GetString() ?? "";
            var inputPath = job.GetProperty("input").GetString() ?? throw new Exception("Missing input path");
            var outputPath = job.GetProperty("output").GetString() ?? throw new Exception("Missing output path");
            var outDir = Path.GetDirectoryName(outputPath);
            if (!string.IsNullOrEmpty(outDir)) Directory.CreateDirectory(outDir);

            if (kind == "vpcf")
            {
                var onlyIfPrismaticCp15 = job.TryGetProperty("onlyIfPrismaticCp15", out var opt) && opt.GetBoolean();
                ParticleTools.RecolorParticle(inputPath, outputPath, r, g, b, onlyIfPrismaticCp15);
            }
            else if (kind == "vmat")
            {
                var onlyIfTintable = job.TryGetProperty("onlyIfTintable", out var opt) && opt.GetBoolean();
                RecolorMaterial(inputPath, outputPath, r, g, b, onlyIfTintable);
            }
            else
            {
                throw new Exception($"Unsupported recolor kind: {kind}");
            }
        }
    }

    public static void RecolorMaterial(string inputPath, string outputPath, int r, int g, int b, bool onlyIfTintable)
    {
        using var resource = new Resource { FileName = inputPath };
        resource.Read(inputPath);
        var inputBytes = File.ReadAllBytes(inputPath);
        if (resource.DataBlock is not KeyValuesOrNTRO kvOrNtro)
            throw new Exception($"Material DATA block is not KV3/NTRO: {inputPath}");

        var root = kvOrNtro.Data;
        if (onlyIfTintable)
        {
            var hasDynamicTint = root.TryGetValue("m_dynamicParams", out var dyn) && dyn.IsArray &&
                dyn.Values.Any(p => p.TryGetValue("m_name", out var n) && n.ToString() == "g_vDetail1ColorTint");
            var hasVectorTint = root.TryGetValue("m_vectorParams", out var vec) && vec.IsArray &&
                vec.Values.Any(p => p.TryGetValue("m_name", out var n) && n.ToString() == "g_vDetail1ColorTint");
            if (!hasDynamicTint && !hasVectorTint) return;
        }

        var tintVec = KVObject.Array([
            new KVObject(r / 255.0),
            new KVObject(g / 255.0),
            new KVObject(b / 255.0),
            new KVObject(0.0)
        ]);
        var tintEntry = KVObject.ListCollection([
            new KeyValuePair<string, KVObject>("m_name", new KVObject("g_vDetail1ColorTint")),
            new KeyValuePair<string, KVObject>("m_value", tintVec)
        ]);

        var children = new List<KeyValuePair<string, KVObject>>();
        var hasVectorParams = false;

        foreach (var kv in root.Children)
        {
            if (kv.Key == "m_dynamicParams" && kv.Value.IsArray)
            {
                var filtered = kv.Value.Values.Where(param =>
                    !param.TryGetValue("m_name", out var name) || name.ToString() != "g_vDetail1ColorTint"
                ).ToArray();
                children.Add(new KeyValuePair<string, KVObject>(kv.Key, KVObject.Array(filtered)));
            }
            else if (kv.Key == "m_vectorParams" && kv.Value.IsArray)
            {
                hasVectorParams = true;
                var foundTint = false;
                var updated = new List<KVObject>();
                foreach (var param in kv.Value.Values)
                {
                    if (param.TryGetValue("m_name", out var name) && name.ToString() == "g_vDetail1ColorTint")
                    {
                        foundTint = true;
                        updated.Add(tintEntry);
                    }
                    else
                    {
                        updated.Add(param);
                    }
                }
                if (!foundTint) updated.Add(tintEntry);
                children.Add(new KeyValuePair<string, KVObject>(kv.Key, KVObject.Array(updated)));
            }
            else if (kv.Key == "m_textureParams" && kv.Value.IsArray)
            {
                // NTRO materials decode m_pValue as plain strings and order m_pValue before m_name;
                // normalize to KV3 order (m_name first, unflagged; m_pValue second with KVFlag.Resource).
                var updatedTextures = kv.Value.Values.Select(tex =>
                {
                    var nameStr = tex.TryGetValue("m_name", out var n) ? n.ToString() : "";
                    var valStr = tex.TryGetValue("m_pValue", out var v) ? v.ToString() : "";
                    return KVObject.ListCollection([
                        new KeyValuePair<string, KVObject>("m_name", new KVObject(nameStr)),
                        new KeyValuePair<string, KVObject>("m_pValue", new KVObject(valStr) { Flag = KVFlag.Resource })
                    ]);
                }).ToArray();
                children.Add(new KeyValuePair<string, KVObject>(kv.Key, KVObject.Array(updatedTextures)));
            }
            else
            {
                children.Add(kv);
            }
        }

        if (!hasVectorParams)
        {
            children.Add(new KeyValuePair<string, KVObject>("m_vectorParams", KVObject.Array([tintEntry])));
        }

        // Standard Valve generic KV3 format ID used by compiled .vmat_c DATA blocks.
        var genericFormat = new KV3ID("generic", new Guid("7412167c-06e9-4698-aff2-e63eb59037e7"));
        ResourceIo.WriteResourceWithKv3Data(resource, inputBytes, genericFormat, KVObject.ListCollection(children), outputPath, dropNtro: true);
    }
}
