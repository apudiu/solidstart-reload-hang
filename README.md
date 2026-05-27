# SolidStart dev: browser tab hangs & renderer crashes after repeated reloads of a page that imports many modules

Minimal reproduction for a SolidStart **dev-server** issue: a page that statically imports a few hundred ES modules makes the **browser tab hang and then the renderer crash** (DevTools: *"Render process gone"*) after only ~7–8 reloads **of the same tab**. It reproduces with **trivial, dependency-free modules** — so it is about the *number* of modules, not any particular library.

---

## TL;DR

- A route that statically imports **~160 trivial modules** (each `export default () => <span/>`), reloaded ~7–8 times in the same tab, **hangs the tab** (spinner/blank, all module requests stuck `pending`) and then the **renderer process crashes** (DevTools: *"Render process gone"*).
- It is **count-dependent**: more modules → fewer reloads to failure. **160 modules → dies at ~7 reloads; 50 modules → survives 15+ reloads.** Failure appears to track the *cumulative* number of module-loads in the tab (roughly on the order of ~1000), i.e. per-tab state that isn't released across same-origin reloads.
- A **fresh tab to the same URL works** — only the repeatedly-reloaded tab dies, and during the hang the **dev server still answers** `curl /` in milliseconds. So it's the browser renderer, not the server.
- Reproduced on **SolidStart 1.3.2 (Vinxi 0.5.11)** *and* **2.0.0-alpha.2 (`@solidjs/vite-plugin-nitro-2` 0.1.0)**; with a single `solid-js` and with mixed versions; with DevTools open and closed; independent of the host inotify watcher limit.

---

## Is ~160 modules realistic? Yes — this is how we actually hit it

We did **not** set out to "load 160 modules." We hit this in an ordinary app during normal development and only reduced it to trivial modules afterwards to isolate the cause.

That app uses a small in-house UI library — a **Kobalte-based design system** that re-exports its components from a single barrel (`index.ts` full of `export *`). Importing **even one** component from that barrel (e.g. a `Button`) makes the dev server load the **entire kit**: ~18 components plus their transitive deps (Kobalte, corvu, solid-sonner, …). In dev those Solid component libraries are served as **many small ESM source modules**, so a single, plain **login page came out to ~150 modules**.

For perspective, a normal Vite/SolidStart dev app routinely serves **300–1000+ modules** per page — so **~160 is on the low end** of a real app, not a contrived figure. In that app we observed exactly the pattern in this repo:

- the barrel page (~150 modules) → tab hangs after ~6–8 same-tab reloads
- a page importing a single component directly (a handful of modules) → never hangs

We swapped the libraries for trivial generated modules here only to prove the trigger is the **module count**, not any specific library.

---

## Reproduce

```bash
bun install
bun run dev          # generates 160 trivial modules, then starts the dev server
```

(Verified with `bun`; npm/pnpm should work the same — e.g. `npm install && npm run dev`.)

1. Open <http://localhost:3000> in **Google Chrome**.
2. **Reload the page (Ctrl/Cmd+R) repeatedly**, waiting for each load to finish — about 8 times.
3. Around the **7th–8th reload** the tab stops rendering: you get a spinner/blank page, the Network panel shows every module request as **`pending` (0 B, never resolves)**, and shortly after the renderer crashes — the page goes unresponsive and DevTools reports **"Render process gone"** (Chrome's "Aw, Snap!").
4. Open the **same URL in a new tab** → it loads fine. Only the hammered tab is dead.

### Tune the module count

Only the module count differs between these:

```bash
MODULES=50  bun run dev   # ~50 modules  -> does NOT hang (survived 15+ reloads)
MODULES=160 bun run dev   # ~160 modules -> hangs at ~7 reloads (default)
```

`scripts/generate-modules.mjs` writes `MODULES` trivial one-line components into `src/generated/`; `src/routes/index.tsx` eagerly imports them with `import.meta.glob` so the dev server serves each as its own ES module on every load. There are **no third-party imports** in the generated modules.

---

## Expected vs actual

**Expected:** reloading a dev page any number of times should be fine; each navigation should release the previous document's modules.

**Actual:** the tab hangs and the renderer crashes; how soon scales with the page's module count (160 → ~7 reloads, 50 → survives 15+). This points to per-tab state accumulating across same-origin reloads that isn't released on navigation.

---

## Environment

| | |
|---|---|
| `@solidjs/start` | **1.3.2** (this repro) — also reproduced on **2.0.0-alpha.2** |
| `vinxi` | **0.5.11** (v1) — v2-alpha uses `@solidjs/vite-plugin-nitro-2` **0.1.0** instead |
| Vite (bundled) | **6.x** under Vinxi (v1) / **7.x** (v2-alpha) |
| `solid-js` | **1.9.13** |
| `@solidjs/router` | 0.15.4 |
| Node | 24 (tested; `engines` allows ≥20) |
| OS | Linux |
| Browser | **Google Chrome 148** (Linux), default flags |

---

## Scenarios tested (to narrow it down)

Starting from the real app described above, we stripped it all the way down to this repo and confirmed:

- ✅ **Reproduces with trivial, zero-dependency modules** (this repo) — **not** caused by any specific library, component, or barrel file.
- ✅ **Count-dependent:** `MODULES=50` survives 15+ reloads; `MODULES=160` dies at ~7 — fewer modules tolerate more reloads, consistent with a roughly fixed per-tab budget of cumulative module-loads (order ~1000).
- ✅ **Per-tab / per-renderer:** a fresh tab to the same URL works; only the repeatedly-reloaded tab dies. State accumulates in the reused renderer across same-origin navigations.
- ✅ **Dev server is healthy throughout:** while a tab is hung, `curl /` returns 200 in milliseconds (measured ~9 ms and ~26 ms) and a fresh tab loads normally. It is the browser renderer, not the server.
- ✅ **SolidStart v1 and v2-alpha both affected:** `1.3.2` + `vinxi@0.5.11` **and** `2.0.0-alpha.2` + `@solidjs/vite-plugin-nitro-2@0.1.0`.
- ✅ **`solid-js` version / duplication is not the cause:** reproduced with a single `solid-js@1.9.13`, and also with mixed `1.9.12`/`1.9.13` in the tree.
- ✅ **DevTools open and closed** both hang (DevTools is not required).
- ✅ **Slow reloads (waiting for full load each time) and fast reloads** both hang.
- ✅ **Independent of the host inotify watcher limit:** reproduced with `fs.inotify.max_user_watches` at both 65,536 and 524,288, with no `ENOSPC` and a healthy file watcher.

### Ruled out

A specific library (Kobalte/etc.), barrel files, the `@solidjs/start` major version, `solid-js` version or duplication, SSR vs CSR specifics, DevTools, reload speed, and OS file-watcher limits.

---

## Also affected: SolidStart 2.0-alpha

We **first hit this on the 2.0-alpha line** (`@solidjs/start@2.0.0-alpha.2` + `@solidjs/vite-plugin-nitro-2@0.1.0`, Vite 7) in our app, then reproduced it on stable **1.3.2** (this repo). So it is not specific to either the Vinxi (v1) or the nitro-2 (v2-alpha) dev layer.

To exercise the alpha with this repro, swap the build layer (the app code is unchanged):

- `package.json`: replace `"@solidjs/start": "1.3.2"` + `"vinxi"` with `"@solidjs/start": "2.0.0-alpha.2"`, `"@solidjs/vite-plugin-nitro-2": "^0.1.0"`, `"vite": "^7"`, and change the `dev`/`build`/`start` scripts from `vinxi …` to `vite …`.
- Replace `app.config.ts` with a `vite.config.ts` using `solidStart()` + `nitroV2Plugin()`.

---

## Notes / where this might live

This may originate in the Vite/Vinxi dev module-serving layer or be a Chromium renderer behavior with very many native-ESM modules + repeated same-origin reloads — filing here because it reproduces cleanly in the SolidStart dev server out of the box. Happy to re-test against plain Vite or provide a CDP-automated reproducer if useful.

Real-world apps routinely have several hundred modules in dev, so a ~150-module page that dies after a handful of reloads is a meaningful dev-experience problem.

---

## What's in this repo

This is the stock `create-solid` **with-tailwindcss** starter (SolidStart 1.3.2), unchanged except:

- `scripts/generate-modules.mjs` — writes `MODULES` (default 160) trivial modules to `src/generated/` (git-ignored).
- `src/routes/index.tsx` — eagerly imports them via `import.meta.glob` and renders them.
- `package.json` — `dev`/`gen` scripts run the generator first.

Everything else (`app.config.ts`, entries, `app.tsx`, tsconfig) is untouched scaffold output.
