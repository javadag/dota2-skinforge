using ValveKeyValue;
using ValveResourceFormat;

/// <summary>
/// Runtime `.vpcf_c` particle helpers (parent retargeting for body-merged wearables and Prismatic gem recoloring).
/// </summary>
static class ParticleTools
{
    public static void RetargetParticleParent(string inputPath, string outputPath)
    {
        using var resource = new Resource { FileName = inputPath };
        resource.Read(inputPath);
        var inputBytes = File.ReadAllBytes(inputPath);
        var dataKv = ResourceIo.ReadKv(resource, inputBytes, BlockType.DATA);

        var root = dataKv.Data.Root;
        if (!root.TryGetValue("m_controlPointConfigurations", out var configs) || !configs.IsArray)
        {
            File.WriteAllBytes(outputPath, inputBytes);
            return;
        }

        var changed = false;
        var updatedConfigs = configs.Values.Select(cfg =>
        {
            if (!cfg.TryGetValue("m_drivers", out var drivers) || !drivers.IsArray) return cfg;
            var updatedDrivers = drivers.Values.Select(drv =>
            {
                if (!drv.TryGetValue("m_entityName", out var entityName)) return drv;
                var name = entityName.ToString();
                if (!name.Equals("self", StringComparison.OrdinalIgnoreCase) &&
                    !name.Equals("self_with_wearables", StringComparison.OrdinalIgnoreCase))
                    return drv;
                changed = true;
                return KVObject.ListCollection(drv.Children.Select(kv =>
                    kv.Key == "m_entityName" ? new KeyValuePair<string, KVObject>(kv.Key, new KVObject("parent")) : kv));
            }).ToArray();
            return KVObject.ListCollection(cfg.Children.Select(kv =>
                kv.Key == "m_drivers" ? new KeyValuePair<string, KVObject>(kv.Key, KVObject.Array(updatedDrivers)) : kv));
        }).ToArray();

        if (!changed)
        {
            File.WriteAllBytes(outputPath, inputBytes);
            return;
        }

        var updatedRoot = KVObject.ListCollection(root.Children.Select(kv =>
            kv.Key == "m_controlPointConfigurations"
                ? new KeyValuePair<string, KVObject>(kv.Key, KVObject.Array(updatedConfigs))
                : kv));
        ResourceIo.WriteResourceWithUpdatedData(resource, inputBytes, dataKv, updatedRoot, outputPath);
    }

    public static void RecolorParticle(string inputPath, string outputPath, int r, int g, int b, bool onlyIfPrismaticCp15)
    {
        using var resource = new Resource { FileName = inputPath };
        resource.Read(inputPath);
        var inputBytes = File.ReadAllBytes(inputPath);
        var dataKv = ResourceIo.ReadKv(resource, inputBytes, BlockType.DATA);

        var root = dataKv.Data.Root;
        static bool IsCp15Remap(KVObject node)
        {
            if (!node.TryGetValue("_class", out var cls)) return false;
            var name = cls.ToString();
            if (name != "C_INIT_RemapCPtoVector" && name != "C_OP_RemapCPtoVector") return false;
            return node.TryGetValue("m_nCPInput", out var cp) && cp.ToInt32() == 15;
        }

        var hasCp15 =
            (root.TryGetValue("m_Initializers", out var initsCheck) && initsCheck.IsArray && initsCheck.Values.Any(IsCp15Remap)) ||
            (root.TryGetValue("m_Operators", out var opsCheck) && opsCheck.IsArray && opsCheck.Values.Any(IsCp15Remap));

        if (onlyIfPrismaticCp15 && !hasCp15) return;

        static KVObject ReplaceColorArray(KVObject existing, int r, int g, int b)
        {
            var vals = existing.IsArray ? existing.Values.ToArray() : [];
            if (vals.Length == 3)
                return KVObject.Array([new KVObject((long)r), new KVObject((long)g), new KVObject((long)b)]);
            long alpha = vals.Length >= 4 ? vals[3].ToInt64() : 255L;
            return KVObject.Array([new KVObject((long)r), new KVObject((long)g), new KVObject((long)b), new KVObject(alpha)]);
        }

        var hasConstantColor = false;
        var children = new List<KeyValuePair<string, KVObject>>();

        foreach (var kv in root.Children)
        {
            if (kv.Key == "m_ConstantColor")
            {
                hasConstantColor = true;
                children.Add(new KeyValuePair<string, KVObject>(kv.Key, ReplaceColorArray(kv.Value, r, g, b)));
            }
            else if (kv.Key == "m_Initializers" && kv.Value.IsArray)
            {
                var updated = new List<KVObject>();
                foreach (var init in kv.Value.Values)
                {
                    if (IsCp15Remap(init)) continue;
                    if (hasCp15 && init.TryGetValue("_class", out var cls) && cls.ToString() == "C_INIT_RandomColor")
                    {
                        updated.Add(KVObject.ListCollection(init.Children.Select(ckv =>
                            (ckv.Key == "m_ColorMin" || ckv.Key == "m_ColorMax")
                                ? new KeyValuePair<string, KVObject>(ckv.Key, ReplaceColorArray(ckv.Value, r, g, b))
                                : ckv)));
                    }
                    else
                    {
                        updated.Add(init);
                    }
                }
                children.Add(new KeyValuePair<string, KVObject>(kv.Key, KVObject.Array(updated)));
            }
            else if (kv.Key == "m_Operators" && kv.Value.IsArray)
            {
                var filtered = kv.Value.Values.Where(op => !IsCp15Remap(op)).ToArray();
                children.Add(new KeyValuePair<string, KVObject>(kv.Key, KVObject.Array(filtered)));
            }
            else
            {
                children.Add(kv);
            }
        }

        if (!hasConstantColor)
        {
            children.Add(new KeyValuePair<string, KVObject>(
                "m_ConstantColor",
                KVObject.Array([new KVObject((long)r), new KVObject((long)g), new KVObject((long)b), new KVObject(255L)])
            ));
        }

        ResourceIo.WriteResourceWithUpdatedData(resource, inputBytes, dataKv, KVObject.ListCollection(children), outputPath);
    }
}
