import type {
    LolmixWinDecision,
    LolmixWinPath,
    LolmixWinPathDecision,
} from "../../api/lolmix-win-tables";
import type { LolmixBuildView } from "./lolmix-build";
import type { LolmixBuildSize } from "./LolmixBuildCard";
import type { LolmixRuneView, LolmixRuneViewPage } from "./lolmix-rune-recs";
import type { GameStage } from "./lolmix-stage";

// Pure layout decisions for the LoLMix panel: which blocks show for the
// current point in the game cycle, and the small pieces of remembered state.

// Champ select (drafting, locked, or no client at all) puts runes first: they
// are set under time pressure after lock-in. In game, runes are fixed and the
// build becomes the hero.
export type LolmixLayoutStage = "champ-select" | "game";

export type LolmixStageChoice = "auto" | "champ-select" | "game";

export const LOLMIX_STAGE_CHOICES: {
    id: LolmixStageChoice;
    label: string;
    title: string;
}[] = [
    {
        id: "auto",
        label: "Auto",
        title: "Follow the League client (champ select layout without a client)",
    },
    {
        id: "champ-select",
        label: "Champ select",
        title: "Runes and summoners",
    },
    { id: "game", label: "In game", title: "Build path first" },
];

// What is settled before the game starts. The champ select layout of the
// win-rate panel shows these decisions and no others: items, boots and skills
// wait for the in-game layout, at the owner's request.
export const LOLMIX_PREGAME_DECISIONS: readonly LolmixWinDecision[] = [
    "keystone",
    "primary_1",
    "primary_2",
    "primary_3",
    "secondary_tree",
    "secondary",
    "shard_1",
    "shard_2",
    "shard_3",
    "summoners",
];

// The build steps among them; the others are on the rune page.
export const LOLMIX_PREGAME_STEPS: readonly LolmixWinDecision[] = ["summoners"];

export type LolmixBuildBlock =
    | "summoners"
    | "starter"
    | "skills"
    | "core"
    | "later"
    | "adaptations"
    | "alternatives";

// The blocks of the win-rate panel, shown when the response has `win_tables`.
export type LolmixWinBlock =
    // The keystone table over all games.
    | "winKeystones"
    // The shown build's keystone with its numbers.
    | "winHeading"
    // The build's rune page with the numbers of every option.
    | "winRunes"
    // The build steps in play order.
    | "winSteps"
    // The summoner spells alone, as a build step.
    | "winSummoners"
    // Every completed item against this lobby, whatever the slot.
    | "winItems"
    // Options this lobby moves.
    | "winLobby"
    // Failed pages and notes.
    | "winNotes"
    // One line: the build's keystone, with a control that shows the keystone
    // table and the rune page.
    | "winSummary";

export type LolmixLayoutBlock =
    | LolmixBuildBlock
    | LolmixWinBlock
    // The full rune card.
    | "runes"
    // One line: keystone + secondary tree, with a control to show the card.
    | "runeSummary"
    // One line of summoner icons.
    | "summonersLine";

export type LolmixStageLayout = {
    stage: LolmixLayoutStage;
    hero: "runes" | "build" | "none";
    // A single line above the columns.
    strip: LolmixLayoutBlock[];
    // Main comes first when stacked. Side by side, main is the wide left
    // column of the cards; in the win-rate panel side is, for the rune page.
    main: LolmixLayoutBlock[];
    side: LolmixLayoutBlock[];
    // Below the main column, beside a longer side column; after the side
    // column when stacked. The win-rate panel only.
    under: LolmixLayoutBlock[];
    // Behind a collapsed disclosure below the columns.
    more: LolmixLayoutBlock[];
    // Full width below the columns. The win-rate panel only.
    foot: LolmixLayoutBlock[];
    runeCompact: boolean;
};

export function lolmixLayoutStage(stage: GameStage): LolmixLayoutStage {
    return stage === "game" ? "game" : "champ-select";
}

export function lolmixStageChoice(
    override: GameStage | undefined,
): LolmixStageChoice {
    if (override === undefined) return "auto";
    return override === "game" ? "game" : "champ-select";
}

export function lolmixStageOverrideFor(
    choice: LolmixStageChoice,
): GameStage | undefined {
    if (choice === "auto") return undefined;
    return choice === "game" ? "game" : "locked";
}

export function lolmixAvailableBuildBlocks(
    view: LolmixBuildView | undefined,
): Set<LolmixBuildBlock> {
    const blocks = new Set<LolmixBuildBlock>();
    if (!view) return blocks;
    if (view.summoners) blocks.add("summoners");
    if (view.starter) blocks.add("starter");
    if (view.skills.sequence || view.skills.maxOrderSequence) {
        blocks.add("skills");
    }
    // A boots-unknown note still renders the Core row.
    if (view.core || view.boots || view.coreNote) blocks.add("core");
    if (view.later.length > 0) blocks.add("later");
    if (view.adaptations.length > 0 || view.lobby) blocks.add("adaptations");
    if (view.coreAlternatives.length > 0) blocks.add("alternatives");
    return blocks;
}

export function lolmixStageLayout(input: {
    stage: LolmixLayoutStage;
    hasRunes: boolean;
    buildBlocks: ReadonlySet<LolmixBuildBlock>;
}): LolmixStageLayout {
    const { stage, hasRunes, buildBlocks } = input;
    const build = (...blocks: LolmixBuildBlock[]) =>
        blocks.filter((block) => buildBlocks.has(block));
    const hasBuild = buildBlocks.size > 0;
    const base = {
        stage,
        strip: [] as LolmixLayoutBlock[],
        main: [] as LolmixLayoutBlock[],
        side: [] as LolmixLayoutBlock[],
        under: [] as LolmixLayoutBlock[],
        more: [] as LolmixLayoutBlock[],
        foot: [] as LolmixLayoutBlock[],
        runeCompact: false,
    };

    if (stage === "champ-select") {
        if (hasRunes) {
            return {
                ...base,
                hero: "runes",
                main: ["runes"],
                // Matchup notes change summoners, starter and boots, so they
                // stay in view before the game; later items can wait.
                side: build(
                    "summoners",
                    "starter",
                    "skills",
                    "core",
                    "adaptations",
                ),
                more: build("later", "alternatives"),
            };
        }
        if (hasBuild) {
            return {
                ...base,
                hero: "build",
                main: build("summoners", "starter", "skills", "core"),
                side: build("adaptations", "later", "alternatives"),
            };
        }
        return { ...base, hero: "none" };
    }

    if (hasBuild) {
        const strip: LolmixLayoutBlock[] = [];
        if (hasRunes) strip.push("runeSummary");
        if (buildBlocks.has("summoners")) strip.push("summonersLine");
        return {
            ...base,
            hero: "build",
            strip,
            main: build("starter", "skills", "core"),
            side: build("later", "adaptations", "alternatives"),
        };
    }
    if (hasRunes) {
        return { ...base, hero: "runes", main: ["runes"], runeCompact: true };
    }
    return { ...base, hero: "none" };
}

// The win-rate panel. Champ select shows what is set before the game and
// nothing else: the keystone table, then the shown build's rune page, wide,
// with the summoners and what this lobby moves beside it. In game the runes
// are fixed: one line that can be opened, and the build steps take the width,
// with the table of all items below them.
// Without a loaded keystone page there is no build; the summoners then come
// from the table over all games.
export function lolmixWinStageLayout(input: {
    stage: LolmixLayoutStage;
    hasKeystones: boolean;
    hasBuild: boolean;
    hasRunes: boolean;
    hasItems: boolean;
}): LolmixStageLayout {
    const { stage, hasKeystones, hasBuild, hasRunes, hasItems } = input;
    const base = {
        stage,
        under: [] as LolmixLayoutBlock[],
        more: [] as LolmixLayoutBlock[],
        foot: ["winLobby", "winNotes"] as LolmixLayoutBlock[],
        runeCompact: false,
    };
    if (stage === "game") {
        return {
            ...base,
            hero: hasBuild ? "build" : "runes",
            strip: hasKeystones || hasBuild ? ["winSummary"] : [],
            main: ["winSteps"],
            side: [],
            foot: hasItems ? ["winItems", ...base.foot] : base.foot,
        };
    }
    if (!hasBuild) {
        return {
            ...base,
            hero: "runes",
            strip: hasKeystones ? ["winKeystones"] : [],
            main: ["winSummoners"],
            side: [],
        };
    }
    return {
        ...base,
        hero: "runes",
        strip: hasKeystones ? ["winKeystones", "winHeading"] : ["winHeading"],
        // The summoners are one row: first when stacked. The rune page is
        // the side block, which the panel draws wide.
        main: ["winSummoners"],
        side: hasRunes ? ["winRunes"] : [],
        under: hasRunes ? ["winLobby"] : [],
        foot: hasRunes ? ["winNotes"] : base.foot,
    };
}

// --- row size ----------------------------------------------------------------

// Build rows read at a glance (second monitor, alt-tab), so they use the
// biggest size their column fits. The threshold is the rows' own @md
// container step (28rem): from there the row label sits beside the content
// instead of above it, so a bigger row does not cost an extra line.
export const LOLMIX_ROW_SIDE_LABEL_MIN_WIDTH = 448;

// LolmixBuildCard's sizes: compact (20 px icons), regular (28 px), large
// (40 px items, 32 px skill badges, larger text).
export type LolmixRowSize = LolmixBuildSize;

// Wide columns get large rows in both stages: beside the champ select rune
// card (about 430-460 px tall at 1600x850) the four essentials plus up to
// three matchup notes stay within the card's height. Narrow columns stack
// their labels, so champ select drops to compact there to keep its height;
// in game rows never go below regular.
export function lolmixRowSize(input: {
    stage: LolmixLayoutStage;
    // Column content width in px; undefined before the first measurement.
    width: number | undefined;
}): LolmixRowSize {
    const wide =
        input.width !== undefined &&
        input.width >= LOLMIX_ROW_SIDE_LABEL_MIN_WIDTH;
    if (wide) return "large";
    return input.stage === "game" ? "regular" : "compact";
}

// --- rune page selection ---------------------------------------------------

// The chosen rune page is remembered per champion and lane, so it survives a
// refetch when another enemy locks in, and resets when either changes.
export type LolmixRunePageSelection = { scope: string; pageId: string };

export function lolmixRunePageScope(championKey: string, lane: string) {
    return `${championKey}:${lane}`;
}

export function lolmixSelectedRunePageId(
    selection: LolmixRunePageSelection | undefined,
    scope: string | undefined,
    view: Pick<LolmixRuneView, "pages"> | undefined,
) {
    if (!selection || !scope || selection.scope !== scope) return;
    return view?.pages.some((page) => page.id === selection.pageId)
        ? selection.pageId
        : undefined;
}

// The page the card shows: the remembered one, else the view's default.
export function lolmixShownRunePage(
    view: LolmixRuneView,
    selectedPageId: string | undefined,
) {
    return (
        view.pages.find((page) => page.id === selectedPageId) ??
        view.pages.find((page) => page.id === view.defaultPageId) ??
        view.pages[0]
    );
}

// --- win-rate panel state ----------------------------------------------------

// The keystone whose build the win-rate panel shows, remembered like the rune
// page: per champion and lane, so a response for another enemy keeps it.
export type LolmixWinKeystoneSelection = { scope: string; keystoneId: number };

export function lolmixSelectedWinKeystoneId(
    selection: LolmixWinKeystoneSelection | undefined,
    scope: string | undefined,
) {
    if (!selection || !scope || selection.scope !== scope) return;
    return selection.keystoneId;
}

// What the player opened in the win-rate panel (a full table, a folded tail,
// a row's enemies), by key, for the same champion and lane.
export type LolmixWinOpenState = { scope: string; keys: readonly string[] };

export function lolmixWinIsOpen(
    state: LolmixWinOpenState | undefined,
    scope: string | undefined,
    key: string,
) {
    return (
        !!state && !!scope && state.scope === scope && state.keys.includes(key)
    );
}

export function lolmixWinOpenAfter(
    state: LolmixWinOpenState | undefined,
    scope: string | undefined,
    key: string,
    open: boolean,
): LolmixWinOpenState | undefined {
    if (!scope) return;
    const keys = (state?.scope === scope ? state.keys : []).filter(
        (existing) => existing !== key,
    );
    if (open) keys.push(key);
    return keys.length > 0 ? { scope, keys } : undefined;
}

// The items the player takes instead of the build's, for the same champion and
// lane.
export type LolmixWinPathState = { scope: string; items: LolmixWinPath };

const NO_PATH: LolmixWinPath = {};

export function lolmixWinPathItems(
    state: LolmixWinPathState | undefined,
    scope: string | undefined,
): LolmixWinPath {
    return state && state.scope === scope ? state.items : NO_PATH;
}

/**
 * The path with another item in one step, or without one (undefined). An item
 * is bought once, so choosing it for another slot moves it there.
 */
export function lolmixWinPathAfter(
    state: LolmixWinPathState | undefined,
    scope: string | undefined,
    decision: LolmixWinPathDecision,
    itemId: number | undefined,
): LolmixWinPathState | undefined {
    if (!scope) return;
    const items = Object.fromEntries(
        Object.entries(lolmixWinPathItems(state, scope)).filter(
            ([step, id]) => step !== decision && id !== itemId,
        ),
    ) as LolmixWinPath;
    if (itemId !== undefined) items[decision] = itemId;
    return Object.keys(items).length > 0 ? { scope, items } : undefined;
}

// "Show Lolalytics' highest-win version" is remembered per page: same scope
// as the page selection plus the page id, so it never carries over to another
// page, champion or lane, and survives the switch to the in-game layout.
export type LolmixRuneVariantSelection = { scope: string; pageId: string };

export function lolmixRuneVariantShown(
    selection: LolmixRuneVariantSelection | undefined,
    scope: string | undefined,
    page: Pick<LolmixRuneViewPage, "id" | "variant"> | undefined,
) {
    return (
        !!selection &&
        !!scope &&
        !!page?.variant &&
        selection.scope === scope &&
        selection.pageId === page.id
    );
}

export function lolmixRuneVariantSelectionAfter(
    scope: string | undefined,
    pageId: string,
    show: boolean,
): LolmixRuneVariantSelection | undefined {
    return show && scope ? { scope, pageId } : undefined;
}

export type LolmixRuneSummary = {
    pageId: string | undefined;
    // "Conqueror · Resolve"; the page label when a name is missing.
    text: string;
    keystoneIcon: string | undefined;
    pageLabel: string | undefined;
};

// One-line rune summary for the in-game layout: keystone and secondary tree
// of the page the card would show.
// When the variant is shown, the summary describes the variant's grid, so it
// always matches what the card draws.
export function lolmixRuneSummary(
    view: LolmixRuneView,
    selectedPageId: string | undefined,
    showVariant = false,
): LolmixRuneSummary {
    const page = lolmixShownRunePage(view, selectedPageId);
    const variant = showVariant ? page?.variant : undefined;
    const grid = variant?.grid ?? page?.grid;
    const keystoneOption = grid?.primary.rows[0]?.options.find(
        (option) => option.picked,
    );
    const keystone =
        (variant ? keystoneOption?.name : page?.keystone.name) ||
        keystoneOption?.name ||
        undefined;
    const secondaryTree = grid?.secondary.name || undefined;
    const text =
        keystone && secondaryTree
            ? `${keystone} · ${secondaryTree}`
            : (keystone ?? page?.label ?? "Rune page");
    return {
        pageId: page?.id,
        text,
        keystoneIcon: keystoneOption?.icon,
        pageLabel:
            page && variant ? `${page.label}: ${variant.label}` : page?.label,
    };
}

// --- summoner hint ---------------------------------------------------------

// The spells currently set in the client, when they differ from the
// recommended pair. Only for the local player's own pick during an active
// champ select: the session store keeps the last session after it ends.
export function lolmixClientSpellMismatch(input: {
    champSelectActive: boolean;
    showingLocalPick: boolean;
    recommended: readonly number[] | undefined;
    client: readonly number[] | undefined;
}) {
    const { champSelectActive, showingLocalPick, recommended, client } = input;
    if (!champSelectActive || !showingLocalPick) return;
    if (!recommended || recommended.length !== 2) return;
    if (!client || client.length !== 2 || client.some((id) => !(id > 0))) {
        return;
    }
    const sorted = (ids: readonly number[]) =>
        [...ids].sort((left, right) => left - right).join(",");
    return sorted(client) === sorted(recommended) ? undefined : [...client];
}

// --- disclosures -----------------------------------------------------------

export type LolmixPanelStatus =
    | "not-configured"
    | "invalid-draft"
    | "loading"
    | "idle"
    | "success"
    | "unavailable"
    | "validation-error"
    | "unexpected-error";

// LoLMix has data, or is about to: the native DraftGap build stats then sit
// behind a collapsed disclosure. Otherwise they stay open so nothing is lost.
export function lolmixCoversBuild(
    status: LolmixPanelStatus,
    connectionStatus: string,
) {
    if (status === "success" || status === "loading") return true;
    return (
        status === "idle" &&
        (connectionStatus === "connected" || connectionStatus === "checking")
    );
}

export function lolmixNativeStatsState(input: {
    lolmixCovers: boolean;
    userOpen: boolean | undefined;
}) {
    if (!input.lolmixCovers) return { collapsible: false, open: true };
    return { collapsible: true, open: input.userOpen ?? false };
}
