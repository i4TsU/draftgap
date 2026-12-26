/// <reference types="bun" />

/**
 * Imports a module as the browser would run it. Bun's test runner resolves
 * solid-js to its server build, in which nothing is reactive, so a test about
 * effects, `<Show>` or cleanup has to go through this. There is still no DOM.
 *
 * The bundle holds its own copy of Solid: a fixture has to export everything
 * the test needs, scenario functions rather than parts.
 */
export async function importForBrowser<T>(path: string): Promise<T> {
    const { outputs } = await Bun.build({
        entrypoints: [path],
        target: "browser",
        conditions: ["browser"],
        format: "esm",
    });
    const url = URL.createObjectURL(
        new Blob([await outputs[0]!.text()], { type: "text/javascript" }),
    );
    try {
        return (await import(url)) as T;
    } finally {
        URL.revokeObjectURL(url);
    }
}
