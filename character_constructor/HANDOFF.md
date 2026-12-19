# Character Constructor: project handoff

## 1. What this is

A browser-based character builder for tabletop/RPG-style characters. A user walks a character through a sequence of **lifestages** (Childhood, Occupation, …). Their choices modify the character's **stats**. The result is shown on a **character sheet** that the user can then edit freely, export to JSON and re-import later.

- **Stack:** plain HTML, CSS and JavaScript in one file, `index.html` (~410 lines). No framework, no bundler, no dependencies, no tests.
- **Hosting:** static, designed for GitHub Pages. Put `index.html` at the repo root (or `/docs`) and enable Pages. There is no build step.
- **Network use:** only Google Fonts (Alegreya, Alegreya Sans), with `Georgia` / `system-ui` fallbacks. Everything else is local.
- **Persistence:** `localStorage` key `character-constructor.v1` (autosave of the current character), plus JSON export/import.
- **Scope boundary:** no images are drawn (the portrait is a placeholder box) and the random name generator is a stub. Both are separate work items.

## 2. File layout

Everything is in `index.html`, in this order:

| Section | Content |
|---|---|
| `<style>` | Design tokens (`:root`), then base, header, lifestage view, character sheet, belongings grid, tooltips, slider styling, tab bar, and responsive `@media` blocks at the end |
| `<header>`, `#meter`, `#wizard`, `#sheet`, `#tabs`, `#toast` | Static shell. The JS fills `#meter`, `#wizard` and `#sheet` |
| `<script>` → utilities | `$`, `esc`, `clamp`, `fmt`, `uid`, constants `COLS`/`ROWS`/`KEY` |
| `/* Data definitions */` | `BASE_STATS`, `SELECTABLES`, `LIFESTAGES` (**the main extension points**) |
| `/* State */` | `blank()`, `normalise()`, `save()`, `toast()`, globals `ch`, `wiz`, `drag`, `tab` |
| `/* Lifestage engine */` | `run`, `complete`, `reachable`, wizard actions, `renderWizard` |
| `/* Character sheet */` | `renderSheet`, stats, selectables, tabs, name-generator stub |
| `/* Belongings grid */` | collision helpers, add/remove, `renderBag`, pointer-based drag (`setupBag`) |
| `/* Export / Import / render */` | `exportChar`, `importChar`, `render()` and boot code |

## 3. Core concepts and state

There are two global state objects and one router function.

- `ch` is the current **character** (or `null`). It is the thing that gets saved, exported and imported.
- `wiz` is the **lifestage session** (or `null`). Shape: `{ i, choices, isNew }`, where `i` is the current stage index and `choices` is `{ [stageId]: { [fieldKey]: value } }`. While `wiz` is set, the lifestage view is shown and the character sheet is hidden.
- `render()` is the router. If `wiz` is set it shows `#wizard` and `#meter`, otherwise `#sheet` and `#tabs`. It also enables or disables the Export and Change buttons based on whether `ch` exists.

On first load with no saved character, `wiz` is created automatically so the user starts in the lifestages.

### Header actions

| Button | Behaviour |
|---|---|
| Export | Downloads `ch` as `<name>.json` |
| Import | Reads a JSON file through `normalise()` and replaces `ch`. Invalid files show a toast |
| Create new | Confirms, then starts a wizard with empty choices (`isNew: true`). The old character stays saved until the new one is finished |
| Change | Starts a wizard pre-filled with `ch.lifestages`. On finish it recomputes the base stats and keeps the name, description, belongings and custom stats |

### Character data model (also the export format)

```json
{
  "version": 1,
  "name": "", "age": 25, "race": "Human", "gender": "male",
  "description": "",
  "stats":   { "opportunism": 0, "aggression": 0, "caution": 0 },
  "custom":  [ { "name": "Luck", "value": 2 } ],
  "selectables": { "clothing": "standard", "colour": "unknown" },
  "belongings":  [ { "id": "ab12cd3", "name": "House", "w": 3, "h": 4, "x": 0, "y": 0 } ],
  "lifestages":  { "childhood": { "quality": 40, "memorability": 80 } }
}
```

- Stat values are integers from -10 to +10.
- Belonging positions are grid cells with a top-left origin.
- `lifestages` stores the raw choices, so **Change** can reopen them.
- `normalise()` is the single gatekeeper for untrusted data (import and localStorage). It fills defaults, clamps values, drops bad items and discards unknown top-level keys. **Any new field on the character must be added to both `blank()` and `normalise()`**, or it will be lost on import and reload.
- `version` is written but not yet used for migrations. Bump it and branch in `normalise()` if the format changes incompatibly.

## 4. Lifestages (the main thing you will extend)

`LIFESTAGES` is an ordered array. Order is the order of the flow, and the meter, Previous/Next and Finish behaviour all derive from it. Adding an entry is the only change needed to add a stage.

```js
{
  id: 'childhood',                 // stable key; used in saved data, never rename casually
  title: 'Childhood',              // shown in the meter and as the page heading
  description: '…',                // shown under the heading
  fields: [ /* see below */ ],
  apply(choices, stats, ctx) { … } // mutates stats; see below
}
```

### Field types

1. **Slider** (the type currently in use):
   `{ type:'slider', key, left:'Bad', right:'Good', track:'rg'|'gg'|'acc', halo?:true }`
   - Value is an integer 0–100 and defaults to 50. An untouched slider is never stored; read it with `c[key] ?? 50`.
   - Helper `bi(c, key)` returns the value mapped to -1…+1.
   - `track` picks the fill gradient: `rg` is red→yellow→green, `gg` is grey→green, `acc` is the plain accent colour.
   - `halo:true` enables the glow effect that grows toward the right end.
   - Sliders have no visible heading; left and right labels sit under the track.
2. **Option field** (supported, currently unused, kept for future stages):
   `{ key, label, options:[{ value, label, hint, fx }] }`
   - Rendered as buttons. A stage is only "complete" when every option field has a value.
   - `opt(stage, key, choices)` returns the selected option object.

### The `apply` contract

- `apply(c, stats, ctx)` is called once per stage, in order, by `run(choices, upto)`.
- `c` is this stage's choices. `stats` is the running stat object, already modified by all earlier stages (this is how values pass down). `ctx.choices` holds every stage's choices (so Occupation can read Childhood), and `ctx.note(text)` records a message.
- Change stats with `bump(stats, {statKey: delta}, multiplier)`. It clamps to -10…+10. Stats are rounded to integers after each stage.
- `run()` always starts from zero and replays stages from scratch, so `apply` must be deterministic and must not hold state.
- Stat effects are not shown in the lifestage UI. They are only applied on **Finish**. If you want to show them again, `run()` already returns `{stats, notes}` for any stage index.

### Wizard UI behaviour

- Previous/Next sit on the sides of the screen (a fixed bottom bar on phones). The last stage's Next becomes "Finish".
- Next is disabled until the stage is `complete()`.
- The meter at the top is horizontally scrollable. A stage is clickable only if all earlier stages are complete (`reachable`).
- Each stage has a **Random** button that fills every field of the current stage (`randomize()`), and a "Back to character" button when a character already exists.

## 5. Character sheet

Three logical columns on desktop. At 1100px and below it becomes one section at a time, switched from the bottom tab bar.

| Region | Content |
|---|---|
| Left | **Stats**: three base stats (`BASE_STATS`) plus user-added custom stats, all -10…+10 sliders with hover tooltips. The "+" button adds a named custom stat. This column scrolls on its own because the list is expected to grow |
| Centre | **Character**: portrait placeholder, name (with a "Random" stub button), age, race (default Human), gender (male/female), description |
| Right, top (~1/3) | **Selectables**: compact dropdowns generated from `SELECTABLES`; scrolls |
| Right, bottom (~2/3) | **Belongings**: a 10×8 slot grid (`COLS`, `ROWS`) |

**Belongings.** Items have a width and height in cells (a house is 3×4, an apple 1×1) and are placed by CSS grid on top of the visible slot cells.
- Adding an item takes the first free spot (`findSpot`).
- Dragging uses Pointer Events, so mouse and touch work the same. It is validated by `fits()` and shows a red outline when a spot is invalid.
- Items are removed with the × button.

### Adding things to the sheet

| To add… | Do this |
|---|---|
| A **selectable** | Add `{key, label, options:[{v, l, h?}]}` to `SELECTABLES`, add a default under `selectables` in `blank()`. Rendering is automatic |
| A **base stat** | Add to `BASE_STATS` (key, label, tooltip). Also update: the three hard-coded stat objects in `blank()`, `run()` and (via `blank().stats`) `normalise()`. Search for `opportunism` to find them. Then give stages `fx` or `apply` logic for it |
| A **stat tooltip** | Tooltips are CSS-only (`data-tip` + `.tip::after`); on touch they show when the row is focused |
| A **character field** | Add to `blank()`, `normalise()`, `renderSheet()` markup with an `oninput` handler that sets `ch.x` and calls `save()` |

## 6. Rendering and coding conventions

- Views are rebuilt with template-string `innerHTML`. Event handlers are **inline** (`onclick="…"`), so every function they call must stay in the global scope. Do not convert the script to an ES module without rewiring them.
- **Always pass user text through `esc()`** when interpolating into markup or attributes.
- Inputs update state in place and call `save()`. They do not re-render, so focus and slider dragging stay smooth. Only structural changes (add/remove stat, belongings change, choosing an option) re-render their panel. Follow this pattern.
- `render()` rebuilds the whole sheet or wizard. The partial renderers are `renderStats`, `renderSel`, `renderBag`, `renderWizard`.
- Minified-style short code is the existing style. Keep functions small and grouped under the `/* ---------- … ---------- */` section comments.
- Typographic punctuation is used in user-facing text (’ “ ” …). Keep straight quotes in code.

## 7. Styling and responsiveness

- **Design tokens** are CSS variables on `:root` (`--bg`, `--panel`, `--line`, `--ink`, `--mute`, `--acc` verdigris, `--up`, `--down`, `--cell`). Dark theme only (`color-scheme: dark`). Fonts are Alegreya for headings and Alegreya Sans for body text.
- **Breakpoints:**
  - **≤1100px**: tab-bar mode, a single column that scrolls with the page, `--cell` computed from viewport width. Panels are hidden/shown by `#sheet[data-tab=…]` selectors, and `.right` uses `display:contents`.
  - **≤700px**: compact header, Previous/Next become a fixed bottom bar, option cards go single-column.
- `.sheet` height on desktop is `calc(100vh - 66px)`. The 66px is the header height, so update it if the header changes.
- `[hidden]` is forced to `display:none !important` globally, so elements with their own `display` still hide correctly.
- Respects `prefers-reduced-motion`, has visible `:focus-visible` outlines, and uses `env(safe-area-inset-*)` for phone notches.
- iOS zooms into inputs under 16px, so mobile dropdowns are set to 16px.

## 8. Known placeholders and limitations

- `generateName()` is a stub that only shows a toast ("not available yet").
- The portrait is a dashed placeholder box.
- Selectable options have an unused `c` (colour) property, and the engine's `ctx.note` / option-field paths are not exercised by the current stages. They are kept intentionally for future stages.
- Selectables do not yet influence stats.
- Gender is limited to male/female by design.
- Belongings have no categories or stats, only a name and size. The grid is fixed at 10×8.
- There is no undo, no multi-character library (a single character plus export/import), and no automated tests.
- `version` is not yet used for data migration.

## 9. Working on it

1. **Run:** open `index.html` directly in a browser, or serve the folder with `python3 -m http.server`. No install step.
2. **Edit:** change the single file. Most feature work is in the data definitions (section 4/5) and does not touch the renderers.
3. **Manual test checklist** (run after every change):
   - Fresh load (clear the `character-constructor.v1` localStorage key): the lifestages open and no sheet is visible.
   - Walk through every stage with Next, Previous, a meter jump and Random. Finish.
   - The sheet shows plausible stats. Reload: the character persists.
   - **Change** reopens the stages with the previous values and keeps name, belongings and custom stats.
   - **Create new** asks for confirmation and starts clean.
   - Export, clear storage, Import: everything restored, including belongings positions. Try a corrupt JSON file: a toast appears, no crash.
   - Add and remove a custom stat. Drag, add, remove and overflow-test belongings (try adding items until the grid is full).
   - Resize to ~1000px and ~375px: the tab bar appears, the bottom Previous/Next bar appears at ≤700px, the 10-column grid fits and drag works by touch.
4. **Deploying:** commit `index.html`, enable GitHub Pages for the branch/folder, and verify that the fonts load. The page still works if they do not.
