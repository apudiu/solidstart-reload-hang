import { For } from "solid-js";

// Eagerly (statically) import every generated module so the dev server serves
// each as its own ES module on every page load. The COUNT is the variable that
// triggers the bug — see scripts/generate-modules.mjs (MODULES env, default 160).
const modules = import.meta.glob("../generated/*.tsx", { eager: true }) as Record<
  string,
  { default: () => unknown }
>;
const components = Object.values(modules).map((m) => m.default);

export default function Home() {
  return (
    <main style={{ "font-family": "system-ui, sans-serif", padding: "1.5rem", "line-height": "1.5" }}>
      <h1>SolidStart dev reload-hang repro</h1>
      <p>
        This page statically imports <b>{components.length}</b> trivial modules.
        Reload it (Ctrl/Cmd+R) repeatedly in the <b>same tab</b> — after ~7–8
        reloads the tab hangs and the renderer crashes. See the README.
      </p>
      <div>
        <For each={components}>{(C) => <C />}</For>
      </div>
    </main>
  );
}
