/** True when Steam updated Dota 2 and reset `gameinfo_branchspecific.gi` or `dota.signatures` while our VPK is still present. */
export const isPatchReset = (
  status:
    { validDotaDir?: boolean; vpkFileExists?: boolean; gameinfoConfigured?: boolean; signaturesBypassed?: boolean } | null | undefined,
  autoDetect: boolean
): boolean =>
  Boolean(autoDetect && status?.validDotaDir && status.vpkFileExists && (!status.gameinfoConfigured || !status.signaturesBypassed))
