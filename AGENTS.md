# AI Agent Guidelines — Dota 2 SkinForge

This file helps AI coding assistants navigate, modify, and verify the repository safely without breaking game compatibility or user data.

## 1. Repository Map

| Path                            | Responsibility                                                                                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main/index.ts`             | Electron app lifecycle, window creation, single-instance lock                                                                                                                   |
| `src/main/ipc/`                 | Domain IPC routers (`mods`, `settings`, `system`, `update`, `bugReport`)                                                                                                        |
| `src/main/services/app/`        | App paths, settings persistence, proxy configuration                                                                                                                            |
| `src/main/services/updates/`    | Release discovery, verified downloads, installer and portable updates                                                                                                           |
| `src/main/services/bugReports/` | Diagnostics, screenshots, local report tracking, relay requests                                                                                                                 |
| `src/main/services/dota/`       | Steam/Dota detection, `gameinfo_branchspecific.gi`, `dota.signatures`, VPK reader/packer, schema drift baseline                                                                 |
| `src/main/services/assets/`     | Armory lookups, cosmetic overlays, R2 package downloads, icon packs & `skinforge-icon://` protocol, ability icon resolver                                                       |
| `src/main/services/modifier/`   | Span-preserving VDF parser, schema index, loadout planner, `items_game.txt` compiler, and item-block patching (`itemBlocks.ts`)                                                 |
| `src/main/services/pipeline/`   | Mod build (`selectionBuilder.ts`), install/uninstall (`packInstaller.ts`), status (`pipelineStatus.ts`), and post-compile passes coordinated by `applySelectionSchemaPasses.ts` |
| `src/preload/index.ts`          | Secure `contextBridge` exposing `window.skinforge` and `window.appInfo`                                                                                                         |
| `src/renderer/`                 | React UI under `features/`, shared UI and layout under `components/`, and Zustand store composition and storage under `state/`                                                  |
| `src/shared/`                   | Portable contracts and logic grouped by domain, including `ipc/`, `settings/`, `armory/`, `assets/`, and `bugReports/`                                                          |
| `tools/wearable-merger/`        | .NET 10 AOT C# tool that merges `.vmdl_c` models for reconnect safety                                                                                                           |
| `workers/bug-report/`           | Cloudflare Worker relay that turns sanitized in-app bug reports into GitHub Issues                                                                                              |
| `scripts/`                      | Catalog maintenance in `armory/`, packaging and inspection in `assets/`, and local validation in `smoke/`                                                                       |
| `test/`                         | Unit and data-integrity tests (`tsx --test test/*.test.ts`)                                                                                                                     |

## 2. Critical Invariants (Do Not Break)

1. **Keep `src/shared/` pure:** Never import `electron`, `fs`, `path`, or DOM APIs inside `src/shared/`. Both the Electron renderer and the Cloudflare Worker (`workers/bug-report`) import from `src/shared/`.
2. **Never ship an unvalidated `items_game.txt`:** `compileItemsGame` validates the compiled VDF, and `selectionBuilder.ts` runs a final `readItemsSection(schemaContent)` check after all post-compile passes. Never bypass validation.
3. **Preserve post-compile pass order in `applySelectionSchemaPasses.ts`:**
   1. Overlay schema patches
   2. `stripReplacedBodyWearableModel`
   3. `routeWearableModelMerges` (must run _before_ empty-slot attachment routing)
   4. `routeEmptySlotWearables`
   5. `resolveOverlayParticleConflicts`
   6. `resolveOverlayAbilityIcons`
   7. `neutralizePersonaAdultWearables`
   8. `applyAbilityIconOverrides` (must run _last_ so user overrides win)
4. **Preserve user persistence compatibility:** Do not rename `localStorage` keys in `src/renderer/state/storage.ts`, `skinforge_settings.json` fields, `IPC_CHANNELS` strings, or `skinforge-icon://` URLs without a migration path.
5. **Never touch Dota 2 while running or leave unsigned `gameinfo`:** `packInstaller.ts` refuses to install/uninstall while `dota2.exe` is running and rolls back `gameinfo_branchspecific.gi` if `dota.signatures` fails to update.
6. **Never commit secrets or local machine paths:** Keep `.env`, `docs/d2c-investigation/`, and personal `D:\...` paths out of tracked source code.
7. **Cosmetic cleanup & reconnect work:** Follow [docs/COSMETICS_AND_RECONNECT.md](docs/COSMETICS_AND_RECONNECT.md) before editing `data/cosmetic-assets.json`, `assets/reconnect/`, or compiled `.vmdl_c` files.

## 3. Coding Style

- Prefer simple, explicit code over clever abstractions.
- Reuse `src/renderer/components/ui/Modal.tsx` for all dialogs and `src/renderer/state/storage.ts` for `localStorage`.
- React components: export single-component `.tsx` files with `export default ComponentName` at the end of the file, declare prop types with `interface ComponentNameProps`, avoid `React.FC` and `import React`, and use `cn` from `cn` for Tailwind class merging.
- Write comments that explain **why** (game quirks, Source 2 reconnect rules, precedence) in plain English rather than restating what the code does.
- Keep `tsconfig.node.json` and `tsconfig.web.json` clean; no `any` (`@typescript-eslint/no-explicit-any` is an error).

## 4. Required Verification

Before finishing any code change, run:

```powershell
npm run typecheck
npm run lint
npm test
```

If you changed main, preload, renderer, or Vite config, also verify the production bundle:

```powershell
npm run build
```

## 5. Releases

Follow [RELEASE_GUIDE.md](RELEASE_GUIDE.md) for version bumps, R2 package preparation, tagging, and post-release updates. Keep GitHub release notes simple and player-friendly (no internal file paths, VDF keys, or compiler jargon).
