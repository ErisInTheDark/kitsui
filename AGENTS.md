# 🚨 CRITICAL RULES

- Bug fixes should add or update tests before the fix attempt so the failure is proven first.
- New feature tests should be added after the feature exists, and they should be exhaustive enough to cover core behavior and meaningful edge cases.

## 📐 REQUIRED PATTERNS

- kitsui never throws into a caller while components and states are used. Disposed targets: `rejectDisposed` (report once, no-op). Fan-out of others' listeners/cleanups: catch each, `reportUncaught`, keep going (hot loops: one try per loop, resume past the failed index). Misuse, typed or not: `reportUncaught(new TypeError(...))`, then a skip that leaves nothing half-registered (return `this`, no-op cleanup, value unchanged, inert stand-in). Make misuse a type error where types can express it (eg `class.animate` takes `Style.Animated`), and still report and skip at runtime. Only definitions properly-written code runs on import may throw (`Style.Class` conflicts, StyleAnimation/container names, `Fields.define` duplicates and identifiers); so may internal invariants only a kitsui bug reaches, and rethrowing a failure of a callback passed into that same call.

- Every method or getter that returns a State starts with `$` (`state.$map`, `component.$hovered`, `Holder.$of`), like `$x` fields; constructors (`State(...)`, `State.Group`, `State.List`) don't.
- New *suites* of `Component` or `State` methods (not one-off core features) belong in their own extension files rather than growing the base classes.
- New manipulators should be created just-in-time and memoized on the component instance: a field initialized to `undefined` for ones most components use (like `.class`), otherwise a lazy own property (like `.attribute`).
  - Extension getters should use the lazy own property pattern when a manipulator is introduced outside `Component.ts`.
- Component-specific custom events must use the event extension system instead of augmenting the base component event map.
  - `ComponentHTMLElementEventMap` is only for events available on every component.
  - Feature-specific events belong in their own event map and component interface using `Component.WithEvents<Events>`.
  - Custom kitsui component event names must be `PascalCase`, such as `DragStart` or `WidgetCommit`, so they stay distinct from native DOM events like `click` and `pointerdown`.
  - Do not module-augment `ComponentHTMLElementEventMap` from feature modules such as Draggable, DropTarget, or Sortable.
  - Raw `element.addEventListener(...)` is fine for internal DOM coordination, but the public typed `component.event.*` API should expose feature-specific events only through the owning component interface.

## 📦 PACKAGE

- npm package `@inthedark/kitsui`; import specifier everywhere (types bundle, docs, examples) is `@inthedark/kitsui`.
- `pnpm run build:package` stages publishable contents in `build/` (`scripts/publish-package.ts` owns what ships).
- `.github/workflows/publish-package.yml` (manual dispatch) verifies, bumps version on main, publishes via npm trusted publishing, then deploys docs to the `pages` branch. No push CI.
- Node + pnpm versions pinned in `package.json` via `vp env pin`.

## ⚡ PERFORMANCE

- `pnpm agents:bench` measures heavy realistic scenarios in happy-dom; `--save <name>`, `--compare <name>`, `--source <old src/index.ts>` for before/after. Compare kitsui scenarios against the raw-DOM control; happy-dom inflates DOM costs.
- `pnpm agents:bench:dom --base <git ref> [<src file>...]` writes `.bench/dom/index.html`: kitsui at the ref (or just the listed files at the ref) against the working tree, interleaved tree build/append/dispose rounds, for a real browser (file:// works). Use it for DOM-path changes happy-dom can't time.
- `pnpm agents:bench:sizes` prints retained bytes per State, link, derived and model host shape; `--save`/`--compare <name>`. Check it when changing their fields.
- Hot paths avoid per-instance closures, eager collections, and `State.Readonly` wrappers for static values. Owner cleanups and State subscriptions are link objects (`CleanupLink`, `StateLink`).

## 🌿 ARC VIEW

- Agents run only `agents:`-prefixed scripts (`agents:verify`, `agents:test`, `agents:typecheck`, `agents:bench*`, `agents:build`); unprefixed ones are for humans and CI.
- `agents:` scripts read the calling agent's Workbench arc view (`arcTree()` from `@inthedark/wb`): files other threads hold read at this thread's baseline. Outside agent threads it is the plain filesystem.
- One core per agent: `agents:` scripts run through `scripts/arc/run.ts --one-core` (`GOMAXPROCS=1` for tsgo/esbuild), tests use one vitest worker; human/CI scripts keep every core. Only `agents:verify` runs typecheck and tests in parallel, for top-level threads and outside Workbench; subagents run them serially (`scripts/arc/WorkbenchThread.ts`).
- Validation never writes disk: typecheck/emit go through the TypeScript 7 API (`scripts/arc/TypeScriptCompiler.ts`); tests build with `write: false`. Only `agents:build`/`build:docs`/watch/publish write `dist/` and `docs/`, which other projects read.
- Tests run under `scripts/arc/run.ts`, whose Node preload serves held files to every Node child. Go binaries (esbuild, tsgo) bypass it: give esbuild `arcSourcePlugin(tree)`.
- TypeDoc needs TypeScript 6 (`typescript`); everything else uses TypeScript 7 (`typescript-7`).

## ✅ VALIDATION

- Run `pnpm agents:verify` (typecheck + tests). In VSCode, `agent: verify` runs the same scripts.
