# Architecture Overview

Dota 2 SkinForge is an Electron desktop application split into four layers — **Main**, **Preload**, **Renderer**, and **Shared** — plus two small companion projects: a C# `.vmdl_c` merger (`tools/wearable-merger`) and a Cloudflare Worker bug-report relay (`workers/bug-report`).

```text
┌───────────────────────────┐     IPC (contextBridge)     ┌───────────────────────────────┐
│   Renderer (React 19)     │ ◄─────────────────────────► │   Main Process (Node/Electron)│
│   features/, modals/,     │     src/preload/index.ts    │   ipc/ -> services/           │
│   components/, state/     │     shared/ipc/bridge.types.ts   │     app/, dota/, assets/,     │
└───────────────────────────┘                             │     modifier/, pipeline/      │
              │                                           └───────────────┬───────────────┘
              │ skinforge-icon://                                         │
              ▼                                                           ▼
   Bundled WebP Icon Packs                                  Dota 2 game/ directory
   (assets/icon-pack.tar.br)                                - <modFolder>/pak01_*.vpk
                                                            - dota/gameinfo_branchspecific.gi
                                                            - bin/win64/dota.signatures
```

---

## Major Systems

### 1. Renderer (`src/renderer/`)
- **`features/`** holds armory, presets, launch, settings, updates, bug reporting, and About. Shared dialogs live in `modals/`. Dialogs use `components/ui/Modal.tsx`.
- **`components/layout/`**: Persistent chrome (`Sidebar`, `Topbar`, `ConsoleFooter`).
- **`features/armory/`** contains the hero and category browser, loadout grid, cosmetic picker, preview, and ability icons. Armory and preset slices live with their features and compose into the same Zustand store.
- **`state/`**: Zustand store (`useAppStore.ts`) composed of 7 domain slices (`navigation`, `loadout`, `presets`, `settings`, `pipeline`, `update`, `logs`) plus `storage.ts` for safe `localStorage` persistence.
- **`utils/`**: Renderer-only thumbnail and procedural SVG fallback generators (`itemImages.ts`, `cardSvgGenerator.ts`, `slotSvgIcons.ts`).

### 2. Shared (`src/shared/`)
Pure TypeScript with **no Electron, Node `fs`, or DOM dependencies**:
- **`armory/`** owns the catalog loader (`armoryCatalog.ts`), domain declarations (`armory.types.ts`), identifier normalization and validation (`armoryIdentifiers.ts`), and catalog rules. Renderer loadout slot helpers live in `features/armory/state/loadoutSlots.ts`.
- **`armory/`** also owns category metadata, hero aliases, customization and ability-icon types, and reconnect rules.
- **`ipc/`** holds channel names, the preload bridge interface, and desktop transport payloads. The renderer declares its `Window` augmentation in `env.types.d.ts`.
- **`settings/`** holds persisted settings, defaults, and Steam launch options. Application metadata lives in `constants/appConfig.ts`.
- **`assets/`** holds the package manifest used by both the desktop downloader and maintenance CLI.
- **`bugReports/`** holds relay declarations (`bugReport.types.ts`), validation, redaction, and formatting shared with the Worker.

### 3. Main Process (`src/main/`)
- **`ipc/`**: Thin IPC handlers that validate arguments and delegate to `services/`.
- **`services/app/`** handles application paths, settings persistence, and proxy configuration.
- **`services/updates/`** handles release discovery, verified downloads, and installation.
- **`services/bugReports/`** handles diagnostics, screenshot encoding, local tracking, and requests to the relay.
- **`services/dota/`**: Steam/Dota detection & launching (`dotaService.ts`), `gameinfo_branchspecific.gi` search-path injection (`gameinfoService.ts`), `dota.signatures` SHA-1/CRC32 signing (`signatureService.ts`), Source 2 VPK v2 reader/packer (`vpkService.ts`), CRC32 (`crc32.ts`), and patch-drift tracking (`itemsGameBaseline.ts`).
- **`services/assets/`**: Main-process armory lookup (`armoryService.ts`), overlay manifest & staging (`cosmeticAssets.ts`), on-demand R2 package downloader (`assetDeliveryService.ts`), bundled icon pack extraction & `skinforge-icon://` protocol (`iconPackService.ts`), VPK ability icon resolver (`abilityIconResolver.ts`), `.tar.br` archive utilities (`archiveUtils.ts`), portrait remapping & background preservation (`heroPortraits.ts`, `heroPortraitCards.ts`, `portraitBackground.ts`, `loadoutPortraits.ts`), and item dependency receipts (`assetReceipt.ts`).
- **`services/modifier/`**: Span-preserving KeyValues/VDF parser (`vdf.ts`), typed `items_game.txt` index (`schema.ts`), style & visual transforms (`visuals.ts`), hero base model map (`heroBaseModels.ts`), selection planner (`plan.ts`), and schema compiler + validator (`compile.ts`).
- **`services/pipeline/`** coordinates pack builds, installs, and status checks. `selectionBuilder.ts` resolves selections, stages assets and portrait files (`stageSelectionAssets.ts`, `stageOverlayPortraits.ts`), calls `applySelectionSchemaPasses.ts`, and packs the result. Item-block parsing and patching live in `services/modifier/itemBlocks.ts`.

---

## What Happens When You Click "Apply Mods"

1. **Renderer (`pipelineSlice.applyMods`)** filters active slots by each hero's active stance (`default` vs `persona`) and invokes `window.skinforge.installMods(...)`.
2. **Main IPC (`modsIpc.ts`)** resolves the Dota 2 directory and calls `pipeline.installMods(...)`.
3. **Selection Builder (`pipeline/selectionBuilder.ts`)**:
   - Reads Valve's stock `scripts/items/items_game.txt` from `game/dota/pak01_dir.vpk` and parses it once.
   - Checks for Valve patch drift (`itemsGameBaseline.ts`).
   - Resolves armory picks to Valve item IDs, styles, and overlay groups (`resolveSelectionPicks`).
   - Compiles `items_game.txt` via `modifier.compileItemsGame` (reusing the parsed VDF document and schema).
   - Downloads any missing R2 cosmetic asset packages (`assetDeliveryService.ts`).
   - Stages root model overrides, reconnect-safe model swaps, and overlay assets (`cosmeticAssets.ts`).
   - Runs eight post-compile stages in this order:
     1. Overlay `items_patch.txt` merge (`applyOverlaySchemaPatches.ts`)
     2. `overlayCleanup.ts` (strip `model_player` on patchless body replacements)
     3. `mergeReconnectWearables.ts` (merge empty-slot wearables into host models using the native merger and host preferences from `data/reconnect-rules.json`)
     4. `routeEmptySlotAttachments.ts` (route remaining empty-slot wearables via `additional_wearable`)
     5. `resolveOverlayParticles.ts` (let explicit wearable particles win over overlay conflicts)
     6. `resolveOverlayAbilityIcons.ts` (let preferred wearable ability icons win over overlay redirects)
     7. `neutralizePersonaAdultWearables.ts` (mirror the active Persona's slot defaults onto adult wearables)
     8. `applyUserAbilityIcons.ts` (apply the user's custom ability icon picks last)
   - Verifies final `items_game.txt` structure and packs `pak01_dir.vpk` + `pak01_000.vpk` (`vpkService.ts`).
4. **Installer (`pipeline/packInstaller.ts`)**:
   - Confirms `dota2.exe` is not running.
   - Copies the VPKs into `game/<modFolder>/`.
   - Injects `Game` / `Mod` search paths into `gameinfo_branchspecific.gi` (backing up the original).
   - Updates `dota.signatures` with the new SHA-1/CRC32 (rolling back `gameinfo` if signing fails).

Clicking **Restore** reverses step 4: restores the backed-up `gameinfo_branchspecific.gi` and `dota.signatures`, then deletes `game/<modFolder>/`.
