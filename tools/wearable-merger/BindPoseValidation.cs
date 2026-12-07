using System.Numerics;
using ValveKeyValue;
using ValveResourceFormat;
using ValveResourceFormat.Blocks;
using ValveResourceFormat.ResourceTypes;

static class BindPoseValidation
{
    public static void ValidateBindPoses(
        Resource host,
        Resource guest,
        KVObject hostSkel,
        KVObject guestSkel,
        List<string> hostNames,
        string[] guestNames,
        int[] hostParents,
        int[] guestParents,
        int hostCount,
        int[] mergedIndices,
        HashSet<int> selectedIndexSet,
        bool checkedWearable,
        bool nearBind)
    {
        HashSet<int> protectedGuestBones = null;
        var hostBind = BindTransforms(hostSkel, hostParents);
        var guestBind = BindTransforms(guestSkel, guestParents);

        for (int i = 0; i < mergedIndices.Length; i++)
        {
            var j = mergedIndices[i];
            if (j >= hostCount) continue;
            var a = hostBind[j];
            var b = guestBind[i];
            if (!Matrix4x4.Decompose(a, out var aScale, out var aRot, out var aPos) ||
                !Matrix4x4.Decompose(b, out var bScale, out var bRot, out var bPos))
                throw new Exception("Could not decompose bind pose for " + guestNames[i]);
            float distance = Vector3.Distance(aPos, bPos);
            if ((distance > (nearBind ? 1.0f : checkedWearable ? 0.25f : 0.05f) ||
                 Math.Abs(Quaternion.Dot(aRot, bRot)) < (nearBind ? 0.9989f : 0.9999f) ||
                 Vector3.Distance(aScale, bScale) > (checkedWearable ? 0.005f : 0.001f)) &&
                (!checkedWearable || (protectedGuestBones ??= CollectProtectedGuestBones(
                    host, guest, hostNames, guestNames, guestParents, hostCount, mergedIndices, selectedIndexSet)).Contains(i)))
                throw new Exception($"Different world bind pose for {guestNames[i]} (position {distance}, rotation {Quaternion.Dot(aRot, bRot)}).");
        }
    }

    static HashSet<int> CollectProtectedGuestBones(
        Resource host,
        Resource guest,
        List<string> hostNames,
        string[] guestNames,
        int[] guestParents,
        int hostCount,
        int[] mergedIndices,
        HashSet<int> selectedIndexSet)
    {
        var protectedBones = new HashSet<int>();
        var model = (Model)guest.DataBlock!;
        if (model.GetReferenceMeshNamesAndLoD().Any()) throw new Exception("Cannot prove bone usage on an external mesh.");
        var meshes = model.GetEmbeddedMeshes().Where(m => selectedIndexSet.Contains(m.MeshIndex)).ToArray();
        if (meshes.Length == 0) throw new Exception("Cannot prove bone usage without a mesh.");

        var hostModel = (Model)host.DataBlock!;
        var hostAttachmentNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (hm, _, _) in hostModel.GetEmbeddedMeshes())
        {
            if (hm.Data.TryGetValue("m_attachments", out var hAtts))
            {
                foreach (var a in hAtts.Values) hostAttachmentNames.Add(AttachmentMerge.AttachmentName(a));
            }
        }

        foreach (var (mesh, index, _) in meshes)
        {
            var remap = model.GetRemapTable(index) ?? throw new Exception("Mesh has no bone remap.");
            if (mesh.Data.TryGetValue("m_attachments", out var attachments))
            {
                foreach (var attachment in attachments.Values)
                {
                    if (hostAttachmentNames.Contains(AttachmentMerge.AttachmentName(attachment))) continue;
                    foreach (var value in attachment["value"]["m_influenceNames"].Values)
                    {
                        var name = value.ToString();
                        if (name.Length == 0) continue;
                        int joint = Array.IndexOf(guestNames, name);
                        if (joint < 0 && hostNames.Take(hostCount).Contains(name)) continue;
                        if (joint < 0) throw new Exception("Unmapped guest attachment influence: " + name);
                        for (int ancestor = joint; ancestor >= 0; ancestor = guestParents[ancestor])
                            protectedBones.Add(ancestor);
                    }
                }
            }

            bool verified = false;
            foreach (var buffer in mesh.VBIB.VertexBuffers)
            {
                var indexFields = buffer.InputLayoutFields.Where(f => f.SemanticName.Equals("BLENDINDICES", StringComparison.OrdinalIgnoreCase)).ToArray();
                foreach (var field in indexFields)
                {
                    var weightFields = buffer.InputLayoutFields.Where(f =>
                        f.SemanticName.Equals("BLENDWEIGHT", StringComparison.OrdinalIgnoreCase) && f.SemanticIndex == field.SemanticIndex).ToArray();
                    if (weightFields.Length == 0)
                    {
                        var rigidIndices = VBIB.GetBlendIndicesArray(buffer, field, remap);
                        foreach (var bone in rigidIndices)
                        {
                            if (bone >= mergedIndices.Length) throw new Exception("Invalid rigid mesh remap.");
                            protectedBones.Add(bone);
                        }
                        verified = true;
                        continue;
                    }
                    if (weightFields.Length != 1)
                        throw new Exception("Unpaired blend indices in vertex buffer.");
                    var indices = VBIB.GetBlendIndicesArray(buffer, field, remap);
                    var weights = VBIB.GetBlendWeightsArray(buffer, weightFields[0]);
                    if (indices.Length != weights.Length * 4 || weights.Length != buffer.ElementCount)
                        throw new Exception("Unexpected joint weight layout.");
                    for (int v = 0; v < weights.Length; v++)
                    for (int k = 0; k < 4; k++)
                    {
                        if (weights[v][k] <= 0) continue;
                        var bone = indices[v * 4 + k];
                        if (bone >= mergedIndices.Length) throw new Exception("A weighted bone was outside the model skeleton.");
                        protectedBones.Add(bone);
                    }
                    verified = true;
                }
            }
            if (!verified) throw new Exception("No resolved blend weights for guest mesh.");
        }

        if (protectedBones.Count == 0) throw new Exception("Cannot prove unused bones on a rigid mesh.");
        foreach (var i in protectedBones.ToArray())
            for (int ancestor = guestParents[i]; ancestor >= 0; ancestor = guestParents[ancestor])
                protectedBones.Add(ancestor);
        return protectedBones;
    }

    static Matrix4x4[] BindTransforms(KVObject skeleton, int[] parents)
    {
        var matrices = new Matrix4x4[parents.Length];
        for (int i = 0; i < parents.Length; i++)
        {
            var p = skeleton["m_bonePosParent"][i].Values.Select(v => v.ToSingle()).ToArray();
            var q = skeleton["m_boneRotParent"][i].Values.Select(v => v.ToSingle()).ToArray();
            var s = skeleton.TryGetValue("m_boneScaleParent", out var scales) ? scales[i].ToSingle() : 1.0f;
            var local = Matrix4x4.CreateScale(s)
                * Matrix4x4.CreateFromQuaternion(new Quaternion(q[0], q[1], q[2], q[3]))
                * Matrix4x4.CreateTranslation(p[0], p[1], p[2]);
            if (parents[i] >= i) throw new Exception("Unsorted input skeleton");
            matrices[i] = parents[i] < 0 ? local : local * matrices[parents[i]];
        }
        return matrices;
    }
}
