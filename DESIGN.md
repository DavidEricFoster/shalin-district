# Turn-Based RPG — Design Document

> **For AI assistants reading this:** This document is the source of truth for the project's goals, locked design decisions, and plan. Decisions marked **Locked** were made deliberately by the developer after discussion. Do not re-propose alternatives to them unless asked or unless you find a concrete technical blocker (and then say so explicitly). Items under **Open Questions** are genuinely undecided: ask before assuming. Where this document says "illustrative", treat code as a starting sketch, not a fixed API.

---

## 1. Project Summary

A browser-based, single-player, mostly linear story JRPG built by a **solo JavaScript/TypeScript developer**. It's inspired by the *structure* of Final Fantasy 7–9 (not a recreation of any existing game):

- **Exploration areas:** AI-generated painted 2D backgrounds (1920×1080) with defined walkable areas, where 2D skeletal-animated character sprites walk around with depth scaling and occlusion.
- **Battle areas:** dedicated painted battle backgrounds where a 3-member active party fights enemies in **Conditional Turn-Based (CTB)** combat, viewed from an angled 3/4 perspective.

**Guiding priorities:**
1. Get something visible and playable early (vertical slice first).
2. Scale cheaply to many scenes: adding a scene should be mostly data and art, not code.
3. Keep game rules pure, deterministic and testable, separate from rendering.

---

## 2. Locked Decisions (Quick Reference)

| Area | Decision |
|---|---|
| Platform | **Browser only** (itch.io / own site). No desktop/mobile wrapper planned. |
| Language/build | **TypeScript + Vite** |
| Engine | **Phaser** (rendering, scenes, input plumbing, audio, tweens, camera, shaders) |
| UI | **React DOM overlay** over the canvas, in a 1920×1080 container scaled via CSS `transform` |
| State store | **Zustand** (shared by React UI and Phaser client) |
| Testing | **Vitest** for the pure core |
| Base resolution | **1920×1080** (all coordinates authored in this space) |
| Characters | **2D sprites**, **Spine skeletal animation** from AI-generated, layer-separated art (party *and* enemies) |
| Backgrounds | **AI-generated** painted backgrounds (exploration and battle) |
| Scene authoring | **Tiled** → converted into our own **Zod-validated TypeScript scene schema** |
| Occlusion | **Auto-generated depth maps** (monocular depth estimation) + shader, with optional per-scene hand fixes |
| Exploration directions | **3 animated (N, S, E; W = mirrored E)**, data model is **8-way** for future diagonals |
| Battle model | **CTB** (visible turn-order timeline, no real-time pressure) |
| Battle view | **Angled 3/4 view**, dedicated battle background per scene |
| Party | **5–9 playable characters**, **3 active** in battle, swappable per the rules in §5 |
| Encounters | **Random encounters** (per-scene rate + no-encounter flag) + **scripted battles** (bosses/story) |
| Progression | **Levels + stats; skills learned at fixed levels per character**; equipment modifies stats and may grant passives |
| Story | **Mostly linear** |
| Events/cutscenes | **TypeScript async scripts** via a typed `ctx` API |
| Dialogue text | **External YAML files keyed by line ID** (edits expected to be frequent) |
| Voice | Optional voice clip per line ID; text + blips fallback. Start with text + blips plus a few voiced battle barks. |
| Saves | **Save points + autosave**, versioned saves with migrations, IndexedDB behind a storage interface, export/import |
| Input | Unified input layer; **keyboard + gamepad from day one** |
| Art during development | **Placeholder art until the art pass milestone** |

---

## 3. Architecture

### 3.1 Layers

```
┌──────────────────────────────────────────────────────────┐
│ ui/      React DOM overlay (menus, dialogue box, CTB     │
│          timeline, battle commands, inventory, saves)    │
├──────────────────────────────────────────────────────────┤
│ client/  Phaser: renders scenes, sprites, depth shader,  │
│          battle event playback, world-anchored effects   │
│          (damage numbers, target cursors), audio         │
├──────────────────────────────────────────────────────────┤
│ store/   Zustand: holds core state; UI + client subscribe│
├──────────────────────────────────────────────────────────┤
│ core/    PURE TypeScript. No Phaser, React, DOM or        │
│          browser APIs. Rules, state, battle resolution,  │
│          progression, flags, save serialization/migration│
├──────────────────────────────────────────────────────────┤
│ data/    Zod schemas + definitions: characters, skills,  │
│          items, enemies, statuses, encounter tables      │
│ content/ Scenes (Tiled + converted), scripts, dialogue   │
│          YAML, audio, art                                │
└──────────────────────────────────────────────────────────┘
```

**Hard rule:** `core/` must never import from `client/`, `ui/`, Phaser, React, or browser APIs. It must be fully runnable under Vitest in Node.

### 3.2 Data Flow

1. Input (keyboard/gamepad) → input layer → abstract action (`confirm`, `cancel`, `menu`, `move`, …).
2. UI/client turns actions into **core actions** (e.g., `{type: 'attack', actor, target}`).
3. Core resolves: `(state, action, rng) → { state, events[] }`. Pure and deterministic given the seeded RNG.
4. New state goes into the Zustand store. React re-renders only subscribed slices. **React stays out of the per-frame loop.**
5. Client **plays back `events[]` in sequence** (animations, damage numbers, sounds). Animation timing never affects rules.

### 3.3 Suggested Repository Layout (illustrative)

```
src/
  core/
    battle/        # CTB timeline, action resolution, swaps, statuses, XP
    progression/   # levels, stat modifier stack
    state/         # game state types, flags, party, inventory
    save/          # serialization, versioning, migrations
    rng.ts         # seeded RNG
  data/
    schemas/       # Zod schemas
    characters/  skills/  items/  enemies/  statuses/  encounters/
  client/
    scenes/        # Phaser scenes: Boot, Title, Exploration, Battle
    exploration/   # walkmesh movement, depth scaling, depth shader
    battle/        # event playback
    audio/
    input/         # unified input layer
  ui/              # React components, focus manager
  store/           # Zustand stores
  scripting/       # ctx API implementation, script registry
content/
  scenes/<sceneId>/  # tiled .tmj, background.webp, depth.png, overrides
  battle-backgrounds/
  scripts/           # event scripts (TS) keyed by ID
  dialogue/          # YAML, one file per scene or chapter
  audio/ music/ sfx/ voice/
  spine/
tools/
  tiled-convert/     # Tiled export → scene schema JSON
  depth-gen/         # depth map generation pipeline
  validate/          # content validation checks
tests/
```

---

## 4. Exploration

### 4.1 Scenes

Each scene is a 1920×1080 background plus data authored in Tiled and converted into our schema. **The game never reads Tiled's format directly.** A converter (`tools/tiled-convert`) produces schema-valid JSON, so Tiled can later be replaced by a custom editor (expected around scene 10–15, only if Tiled becomes annoying to work with).

**Scene schema contents (illustrative):**

```ts
type Direction = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

interface SceneDef {
  id: string;
  background: string;          // asset path
  depthMap: string;            // auto-generated grayscale depth image
  depthOverrides?: string;     // optional hand-fix mask
  walkable: { outer: Point[]; holes: Point[][] };
  depthScale: {                // per-scene perspective (generated art varies)
    nearY: number; nearScale: number;
    farY: number;  farScale: number;
  };
  spawns: Record<string, { pos: Point; facing: Direction }>; // keyed by entrance id
  exits: Array<{ id: string; area: Point[]; toScene: string; toSpawn: string }>;
  triggers: Array<{ id: string; area: Point[]; scriptId: string; mode: 'onEnter' | 'onInteract' }>;
  npcs?: Array<{ id: string; spine: string; pos: Point; facing: Direction; scriptId?: string }>;
  encounters: { enabled: boolean; rate?: number; tableId?: string };
  battleBackground?: string;
  audio: { music?: string; ambient?: string };
  assets: string[];            // dependency list for per-scene loading manifests
}
```

### 4.2 Movement and Depth
- Characters move within the walkable polygon (minus holes). The core rules on how characters are controlled are not decided yet (see Open Questions). Assume direct keyboard/gamepad control.
- **Depth scaling:** sprite scale is interpolated by foot Y position between `farY/farScale` and `nearY/nearScale`.
- **Draw order:** sprites are Y-sorted.
- **Occlusion:** a shader compares the background depth map to the sprite's foot depth and hides sprite pixels that are behind scenery. Depth maps are generated automatically per background (e.g., Depth Anything). An optional override mask lets bad regions be fixed by hand.

### 4.3 Directions
- The data model and movement math are always **8-way**.
- Animations follow the naming convention `${action}_${direction}` (e.g., `walk_E`, `idle_S`).
- A **fallback table** maps missing directions to available ones (`NE → E`, `W → mirror(E)`, …). Adding diagonals later means adding animations and deleting fallback entries, with no code changes.

### 4.4 Encounters
- Random encounters: a step/distance counter, with per-scene `rate` and an encounter `tableId`. `enabled: false` for towns and story rooms.
- Scripted battles (bosses/story) start from triggers or scripts via `ctx.startBattle(...)`.
- An item or setting that lowers the encounter rate can be added later.

### 4.5 Asset Loading (browser concerns)
- Load assets per scene. Preload neighboring scenes (via `exits`) during exploration.
- Backgrounds as **WebP or AVIF**.
- A build step generates loading manifests from each scene's `assets`.

---

## 5. Battle System

### 5.1 Model: CTB
- No real-time element. The core is a pure function with no clock.
- A visible **timeline** shows upcoming turns. Turn order comes from each combatant's speed and the "weight" (delay) of the action they last took. **Exact formula TBD.**
- **Seeded RNG**, so any battle can be replayed exactly from seed + action log.
- A **headless battle simulator** in Vitest for balance testing (run thousands of fights).

### 5.2 Core API (illustrative)

```ts
type BattleAction =
  | { type: 'attack'; actor: Id; target: Id }
  | { type: 'skill'; actor: Id; skillId: string; targets: Id[] }
  | { type: 'item'; actor: Id; itemId: string; targets: Id[] }
  | { type: 'swap'; out: Id; in: Id }
  | { type: 'defend'; actor: Id }; // etc.

type BattleEvent =
  | { type: 'damage'; target: Id; amount: number; crit?: boolean }
  | { type: 'heal'; target: Id; amount: number }
  | { type: 'statusApplied' | 'statusRemoved'; target: Id; statusId: string }
  | { type: 'ko'; target: Id }
  | { type: 'swapped'; out: Id; in: Id }
  | { type: 'turnStart'; actor: Id }
  | { type: 'victory' | 'gameOver' }; // etc.

function resolveAction(state: BattleState, action: BattleAction, rng: Rng):
  { state: BattleState; events: BattleEvent[] };
```

### 5.3 Swap Rules (Locked — implement exactly)
1. **Only the character whose turn it is can swap, and only themselves.** Nobody swaps out a teammate.
2. **Swapping is free.** The incoming character **takes over the current turn and acts immediately**.
3. **Chained swaps are unlimited.** The incoming character may itself swap, and so on, with no limit per character. The turn ends only when the active character takes a non-swap action. (Chaining is expected to be rare, mostly player mistakes. The swap action should be quick in the UI but needn't be optimized for chaining.)
4. **Timeline after a swap:** after the incoming character's (non-swap) action, the rest of the timeline is calculated from **the incoming character's speed**.
5. **Only characters able to take actions can be swapped**, in either direction. KO'd or petrified (or otherwise unable to act) characters cannot be swapped out *or* in.
6. **KO'd active members are stuck in their slot** until revived. Once revived, they can swap out on their next turn.
7. If a character is **KO'd in an active slot at the start of a battle**, they're treated exactly as if they'd been KO'd during battle (stuck until revived).
8. **The bench cannot be targeted** by anything, ally or enemy.
9. Swaps are ordinary core actions (`{type:'swap'}`) that produce events, so they're replayable and testable.

### 5.4 Game Over (Locked)
- **Game over when all three active members are "down", whatever the state of the bench.**
- "Down" = KO'd, or under any status whose definition has `countsAsDown: true` (e.g., petrification). Statuses like sleep have `countsAsDown: false`.
- The final status list is not decided. The flag is part of the status schema.

### 5.5 Experience (Locked)
A character gets **full XP** if all three are true:
- they **took at least one action while in the active party** during the battle (being swapped in does not count by itself), **and**
- they are **not KO'd ("dead") at the end of battle**. Sleeping or otherwise non-KO statuses do *not* block XP.
- they do **not have a status that counts as down at the end of battle** (e. g., petrification).
Characters for whom at least one of these conditions is false get **no XP**.

Bench characters who never acted get nothing.

### 5.6 Presentation
- **Angled 3/4 view** on a dedicated battle background linked from the exploration scene.
- The client plays core events in sequence: Spine animations, effects, damage numbers (in Phaser), and sounds.
- **Spine animation events** (e.g., a `hit` event on the impact frame) trigger impact sounds and effects for exact timing.
- Each rig needs a battle-facing pose set (typically facing up-left toward enemies) as well as its exploration directions. Whether these share one Spine skeleton or use separate skeletons is decided after rigging the first character.

---

## 6. Progression and Game Data

- **Levels + stats; skills learned at fixed levels for each character.** Characters keep distinct identities.
- **Equipment** modifies stats and *may* grant passive effects.
- **Stats are calculated through a modifier stack:** base value + level growth + equipment + statuses. This leaves room for future progression sources (e.g., equipment-granted skills) as just another modifier source.
- **All definitions are data**, kept separate from logic: characters, skills, items, equipment, enemies, statuses, encounter tables. They're TypeScript data files validated by Zod schemas. A balance pass should only touch data.
- Party formation can be changed **outside battle** (formation screen). Warn when a KO'd member is in an active slot.

---

## 7. Events, Cutscenes and Dialogue

### 7.1 Scripts
Events are **TypeScript async functions** registered by string ID. Tiled triggers and NPCs refer to them by `scriptId`.

```ts
// illustrative
registerScript('cliff.intro', async (ctx) => {
  await ctx.fade('in');
  await ctx.walk('hero', 'cliffEdge');
  await ctx.face('hero', 'N');
  await ctx.say('cliff.hero.01');
  await ctx.say('cliff.rival.01');
  ctx.setFlag('sawCliff', true);
  await ctx.startBattle({ encounterId: 'boss.cliff' });
});
```

The `ctx` API (initial set): `say`, `walk`, `face`, `playAnim`, `cameraPan`, `fade`, `wait`, `giveItem`, `setFlag`/`getFlag`, `startBattle`, `playMusic`, `fadeMusic`, `playSfx`.

### 7.2 Dialogue
- **All dialogue text lives in YAML**, one file per scene or chapter, keyed by line ID (`dialogue/cliff.yaml` → `hero.01: "..."`). Scripts refer only to IDs.
- **Hot reload in dev** (Vite HMR), so edited lines show up in the running game.
- The story is **mostly linear**, so no Ink/Yarn for now. Consider Ink only if heavy branching appears later.

### 7.3 Flags
Story flags and variables live in the **typed core state**, so saves capture them and Vitest can test event conditions.

---

## 8. Audio

- **Background music** per scene (from scene schema) and via scripts.
- **Sound effects** triggered by battle events (attack/skill definitions name their SFX; Spine events give exact timing) and by story scripts (`ctx.playSfx`).
- **Voice / dialogue audio:** each line ID *may* have a voice clip (`voice/<lineId>.ogg`). Lines without a clip fall back to text + typing blips. Start with blips everywhere plus a few voiced battle barks.
  - Store a **hash of the line text each clip was recorded from**. Validation flags clips whose text has changed since (dialogue edits are expected to be frequent).
- **Three volume channels: music, SFX, voice**, saved in player preferences.
- Use Phaser's built-in audio.
- **Browser autoplay policy:** a "Press Start" title screen unlocks audio with a user gesture.

---

## 9. UI (React DOM Overlay)

- React renders all menus: battle command menu, target selection, CTB timeline display, dialogue box, inventory, equipment, party formation, shops, save/load, settings.
- The overlay is a 1920×1080 container scaled with CSS `transform` to match the canvas.
- A **custom focus manager**, driven by the unified input layer, gives console-style navigation (not browser tab order).
- UI reads from Zustand and sends core actions. It never mutates state directly.
- **World-anchored visuals** (damage numbers, target cursors over sprites) are drawn in **Phaser**, not React.

---

## 10. Input

- One input layer maps keyboard and gamepad (Gamepad API) to abstract actions: `confirm`, `cancel`, `menu`, `move(dir)`, etc.
- Gamepad is supported **from day one**. Every menu and the exploration controls go through the abstract actions.

---

## 11. Saves

- **Save points** (placed in scenes) plus **autosave** on scene changes and before scripted battles.
- A save is the serialized, Zod-validated core state.
- **Every save carries a version number.** A chain of migration functions (`v1 → v2 → …`) upgrades old saves. Add a migration whenever the state shape changes.
- **Storage interface** with an IndexedDB implementation. Call `navigator.storage.persist()` to make eviction less likely.
- **Save export/import** (download/upload a file) as the player's backup.

---

## 12. Art Pipeline

- **Backgrounds:** AI-generated at 1920×1080, exploration and battle. Each exploration background is run through depth estimation to produce its depth map. Expect perspective to vary between images, which is why `depthScale` is set per scene.
- **Characters and enemies:** generate *one* illustration per character, split into body-part layers. Rig in **Spine**, animate in the editor, render with Phaser's official Spine plugin. (Spine is a paid tool; check license tiers.)
- **Exploration animation set:** `idle`, `walk` × {N, S, E} (W mirrored). Diagonals may come later.
- **Battle animation set:** idle, attack, cast, hurt, KO, victory, plus per-skill animations as needed.
- **Placeholder art until milestone M5.** Use colored shapes or static images. Don't start Spine rigging before the vertical slice works.

---

## 13. Validation and Tooling

Automated checks (Vitest and/or CI scripts):
- All scene JSON validates against the scene schema. Exits point to existing scenes and spawns. Script IDs exist.
- All data definitions validate against their Zod schemas. Cross-references resolve (skills, items, encounter tables, statuses).
- **Dialogue:** every `ctx.say(id)` has text, and any text no script uses is flagged.
- **Voice:** clips with a mismatched text hash are flagged.
- Save migrations: fixtures for each past save version load and validate.
- The battle core has full unit tests for the swap, game-over and XP rules in §5.

---

## 14. Milestones

### Vertical Slice (first playable)
- **3 exploration scenes** connected by exits (Tiled → schema), with depth-map occlusion and depth scaling
- **1 NPC conversation** + **1 short cutscene** (ctx scripts + YAML dialogue)
- **1 random encounter table** + **1 scripted boss trigger**
- **Battle:** 3 active characters + **1 bench character** (to test swapping), 2 enemy types + 1 boss, CTB timeline, basic attack + one skill per character, one `countsAsDown` status and one non-down status, victory with the XP rules
- **1 save point**, autosave, save export/import, game over → title
- Keyboard + gamepad via the input layer
- Music + basic SFX + text blips

### Build Order
1. **M1 — Scene pipeline:** Tiled → converter → schema → walk a placeholder sprite around one background with walkable-polygon collision, depth scaling and depth-map occlusion.
2. **M2 — Battle core (pure TS, Vitest, no graphics):** CTB timeline, actions, swaps, statuses, XP, seeded RNG, headless simulator.
3. **M3 — Battle client:** Phaser event playback + React command menu and timeline.
4. **M4 — Glue:** encounters, scene ↔ battle transitions, scripts and dialogue, save system, audio.
5. **M5 — Art pass:** replace placeholders with Spine rigs and generated backgrounds.

---

## 15. Open Questions (ask; don't assume)

- **CTB formula:** how speed and action weight become turn delay, and how the incoming character's next turn is placed after a swap (the principle is locked, the math isn't).
- **Status effect list** and which ones `countsAsDown`. Also, which statuses persist after battle.
- **Does a swap action count as "taking an action" for XP?** (Current reading: no. Only non-swap actions count, since a swapped-in character always gets to act.)
- **Exploration control:** direct movement only, or also click/tap-to-move (which would need pathfinding on the walkable polygon)?
- **Spine structure:** one skeleton per character for both battle (3/4) and exploration directions, or separate skeletons. Decide after rigging the first character.
- **Exact stat, damage, XP curve and encounter-rate formulas.**
- **Tiled custom property conventions** (to be defined in M1).
- **Working title / setting / story.** Not covered yet.

---

## 16. Guidance for AI Assistants

- Respect the `core/` purity rule: no engine, DOM, or browser imports in `core/`.
- Prefer data over code: new content should be scene JSON, data definitions, scripts, and YAML, not new engine code.
- Write Vitest tests for any core rule you implement, especially §5.3–5.5.
- Use placeholder art until M5. Don't block progress on assets.
- Keep the 8-way direction model and animation naming convention even while only 3 directions are animated.
- Never let animation timing affect game rules. The client plays events the core already produced.
- When a decision isn't covered here, propose an option with a recommendation and ask, rather than silently choosing.
