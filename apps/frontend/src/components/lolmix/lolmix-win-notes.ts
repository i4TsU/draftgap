import type {
    LolmixAnalyzeResponse,
    LolmixWarning,
} from "../../api/lolmix-api";
import type {
    LolmixWinFailedPage,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import {
    formatLolmixWinGames,
    lolmixWinIcon,
    lolmixWinView,
    lolmixWinViewTable,
    type LolmixWinContext,
} from "./lolmix-win";

// The quiet lines at the end of the win-rate panel: a page that did not load,
// and the notes of the block that change how a number should be read.
//
// Of the block's note codes (LoLMix README) two only describe the format and
// are not shown: `support_first_slot_is_quest_item` (the steps show it) and
// `tables_list_the_most_played_rows` (each table says how many rows it leaves
// out). Codes this version does not know are left out as well.

export type LolmixWinNote = {
    key: string;
    text: string;
    title: string | undefined;
};

const PAGE_SLOTS: readonly (string | undefined)[] = ["keystone", "first_item"];
const REASON_MAX_LENGTH = 70;
// The server's own limit for "games differ".
const GAMES_DIFFER = 0.1;

/**
 * The warnings for the band above the panel. Those about filter pages are left
 * to the notes, which also say what the player still sees.
 */
export function lolmixWinBandWarnings(warnings: readonly LolmixWarning[]) {
    return warnings.filter((warning) => !PAGE_SLOTS.includes(warning.slot));
}

function failedNote(
    kind: LolmixWinFailedPage["kind"],
    data: Pick<LolmixAnalyzeResponse, "warnings">,
    block: LolmixWinTables,
    ctx: LolmixWinContext,
): LolmixWinNote | undefined {
    const failed = block.pages.failed.filter((page) => page.kind === kind);
    const warnings = data.warnings.filter((warning) => warning.slot === kind);
    const names =
        failed.length > 0
            ? failed.map(
                  (page) =>
                      lolmixWinIcon(
                          kind === "keystone" ? "rune" : "item",
                          page.id,
                          ctx,
                      ).name,
              )
            : warnings
                  .map((warning) => warning.enemy_name)
                  .filter((name): name is string => !!name);
    if (names.length === 0) return;
    const messages = [...new Set(warnings.map((warning) => warning.message))];
    const first = messages[0];
    // One reason stands for all pages only when each of them gave it; a page
    // can also fail without a warning.
    const shared = messages.length === 1 && warnings.length >= names.length;
    const reason =
        first === undefined
            ? ""
            : !shared
              ? " (not all for the same reason)"
              : first.length > REASON_MAX_LENGTH
                ? ` (${first.slice(0, REASON_MAX_LENGTH).trimEnd()}…)`
                : ` (${first})`;
    // Which page each message is about.
    const details = warnings.map((warning) =>
        shared || !warning.enemy_name
            ? warning.message
            : `${warning.enemy_name}: ${warning.message}`,
    );
    const one = names.length === 1;
    const subject = `The ${one ? "page" : "pages"} of ${names.join(", ")} games could not be used${reason}.`;
    const effect =
        kind === "first_item"
            ? `After ${one ? "it" : "them"}, later items are from the keystone's own games.`
            : block.builds.length === 0
              ? "Without a keystone page there is no build; each step stands on its own, over all games."
              : `No build for ${one ? "it" : "them"}; the keystone table is not affected.`;
    return {
        key: `failed/${kind}`,
        text: `${subject} ${effect}`,
        title:
            details.length > 0 ? [...new Set(details)].join("\n") : undefined,
    };
}

// Names the pages whose games differ from their row over all games.
function differNote(
    kind: LolmixWinFailedPage["kind"],
    block: LolmixWinTables,
    ctx: LolmixWinContext,
): LolmixWinNote {
    const all = lolmixWinView(block, "all");
    const slot = lolmixWinViewTable(
        all,
        kind === "keystone"
            ? "keystone"
            : lolmixWinViewTable(all, "support_item")
              ? "support_item"
              : "item_1",
    );
    const pages = block.views.flatMap((view) => {
        if (view.kind !== kind || view.games === undefined) return [];
        const id = view.kind === "keystone" ? view.keystone_id : view.item_id;
        const row = slot?.rows.find((r) => r.ids[0] === id);
        if (!row || row.n === 0) return [];
        if (Math.abs(view.games / row.n - 1) <= GAMES_DIFFER) return [];
        const name = lolmixWinIcon(
            kind === "keystone" ? "rune" : "item",
            id,
            ctx,
        ).name;
        return [
            `${name} ${formatLolmixWinGames(view.games)} against ${formatLolmixWinGames(row.n)}`,
        ];
    });
    const what = kind === "keystone" ? "keystone" : "first-item";
    return {
        key: `differ/${kind}`,
        text: `Games on a ${what} page and in the table over all games differ by over 10%${pages.length > 0 ? ` (${pages.join(", ")})` : ""}: the pages are from different moments.`,
        title: `The numbers of a ${what} page are measured within that page, so they stay comparable with each other.`,
    };
}

export function lolmixWinNotes(
    data: Pick<LolmixAnalyzeResponse, "warnings" | "enemies">,
    block: LolmixWinTables,
    ctx: LolmixWinContext,
    // Champ select shows no items, so nothing is said about first-item pages.
    pregame = false,
): LolmixWinNote[] {
    const has = (code: string) => block.notes.includes(code);
    const keystones = failedNote("keystone", data, block, ctx);
    const notes: (LolmixWinNote | undefined)[] = [
        keystones,
        // The line above already says it.
        has("no_keystone_pages") && !keystones
            ? {
                  key: "no-keystone-pages",
                  text: "No keystone page loaded, so there is no build; each step stands on its own, over all games.",
                  title: undefined,
              }
            : undefined,
        pregame ? undefined : failedNote("first_item", data, block, ctx),
        // Before an enemy is known there is nothing to compare.
        has("no_matchup_pages") && data.enemies.length > 0
            ? {
                  key: "no-matchup-pages",
                  text: "No matchup page could be compared, so nothing here is about this lobby.",
                  title: undefined,
              }
            : undefined,
        has("keystone_page_games_differ_from_overall_row")
            ? differNote("keystone", block, ctx)
            : undefined,
        has("first_item_page_games_differ_from_overall_row") && !pregame
            ? differNote("first_item", block, ctx)
            : undefined,
    ];
    return notes.filter((note): note is LolmixWinNote => note !== undefined);
}
