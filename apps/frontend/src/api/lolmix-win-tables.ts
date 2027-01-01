// Types and a tolerant parser for the optional `win_tables` block of a LoLMix
// /analyze response (version 1): one table per decision, sorted by win-rate
// difference, and one build per loaded keystone page. The server sends it only
// to a request that lists "win_tables". An unknown version or a block without
// one readable table yields undefined, and the panel shows the cards it has
// without the block; malformed parts are dropped. Never throws.
//
// All rates and differences are fractions (0.041 is 4.1 points). `diff` is the
// row's win rate minus the table's `baseline_wr`, and `margin` the 95%
// half-width of the number beside it. The numbers describe the games in which
// an option was taken, not that the option is why they were won.

const LOLMIX_WIN_TABLES_VERSION = 1;

const DECISIONS = [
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
    "starter",
    "support_item",
    "boots",
    "item_1",
    "item_2",
    "item_3",
    "item_4",
    "skill_order",
    "skill_start",
] as const;

export type LolmixWinDecision = (typeof DECISIONS)[number];

// The steps whose item the player can choose: the request's `item_path`.
export const LOLMIX_WIN_PATH_DECISIONS = [
    "support_item",
    "boots",
    "item_1",
    "item_2",
    "item_3",
    "item_4",
] as const satisfies readonly LolmixWinDecision[];

export type LolmixWinPathDecision = (typeof LOLMIX_WIN_PATH_DECISIONS)[number];

// The player's own item per step. A step that is absent follows the build.
export type LolmixWinPath = Partial<Record<LolmixWinPathDecision, number>>;

const PICK_REASONS = [
    "wins_most",
    "wins_most_tied",
    "tied_most_games",
    "only_option",
    "no_row_above_floor",
    // The player's own item.
    "chosen",
] as const;

export type LolmixWinPickReason = (typeof PICK_REASONS)[number];

const SKIP_REASONS = ["held", "excluded", "reserved", "chosen_again"] as const;

// Why a step does not take the pick of its own table: the build has the item
// already, the game does not allow it beside an item the build has, the player
// chose it (or an item it is not allowed beside) for a later step, or it is an
// option and the choice without those items falls on another row.
export type LolmixWinSkipReason = (typeof SKIP_REASONS)[number];

const DROP_REASONS = ["no_row", "marked", "held", "excluded"] as const;

// Why a build does not follow an item of the player: nobody took it in that
// step, it is there for comparison only ("no boots"), or the build has it, or
// an item it is not allowed beside, by then.
export type LolmixWinDropReason = (typeof DROP_REASONS)[number];

export type LolmixWinRow = {
    // Stable within its table: "8229", "1102_2003", "11_14", "WEQ".
    key: string;
    // Rune, tree, item or spell ids; empty for skill rows.
    ids: number[];
    n: number;
    wr: number;
    diff: number;
    share?: number;
    margin?: number;
    low_sample: boolean;
    // Under the block's `min_share`. Works like `low_sample`.
    low_share: boolean;
    // Why a row is shown but is no option: "snowball", "pseudo", "unplayed"...
    marks: string[];
};

// How a row's difference moves against one enemy, compared with the champion's
// other games. `margin` belongs to `shift`.
export type LolmixWinMatchup = {
    slot: string;
    champion_id?: number;
    n?: number;
    wr?: number;
    diff?: number;
    shift: number;
    margin?: number;
    low_sample: boolean;
    notable: boolean;
};

// The average of the shifts over the enemies known so far, never a sum.
export type LolmixWinLobby = {
    shift: number;
    margin?: number;
    enemies?: number;
    notable: boolean;
};

export type LolmixWinTableRow = LolmixWinRow & {
    // Average minute bought: items and boots only.
    minute?: number;
    // Rows of the "all" view only.
    vs: LolmixWinMatchup[];
    lobby?: LolmixWinLobby;
};

export type LolmixWinTable = {
    decision: LolmixWinDecision;
    // "champion": the win rate of the view. "slot": of the table's own rows.
    baseline?: "champion" | "slot";
    baseline_wr?: number;
    games?: number;
    tree_id?: number;
    // Highest difference first, as the server sorted them.
    rows: LolmixWinTableRow[];
    // Rows the server left out as noise.
    rows_cut: number;
    // Keys of rows in `rows`; a key without its row is dropped.
    top?: string;
    close: string[];
    pick?: string;
    pick_reason?: LolmixWinPickReason;
    most_picked?: string;
    // The rows the page cannot tell from `pick`. `close` is measured against
    // `top` and can hold a row the pick clearly beats.
    pick_ties: string[];
    // The two runes a build takes. The "secondary" table only.
    pair?: [string, string];
};

type LolmixWinViewBase = {
    key: string;
    games?: number;
    wr?: number;
    // The view's win rate minus the champion's; absent for "all".
    diff?: number;
    tables: LolmixWinTable[];
};

export type LolmixWinView = LolmixWinViewBase &
    (
        | { kind: "all" }
        | { kind: "keystone"; keystone_id: number }
        | { kind: "first_item"; item_id: number }
    );

export type LolmixWinStep = {
    decision: LolmixWinDecision;
    // Key of the view the numbers are from. Items after the first can come
    // from the page of the build's first item.
    view: string;
    pick: LolmixWinRow;
    // The rows tied with the pick, three at most.
    close: LolmixWinRow[];
    // Set only when it is neither the pick nor in `close`.
    most_picked?: LolmixWinRow;
    pick_reason?: LolmixWinPickReason;
    // The pick of the step's table, when the step takes another row.
    skipped?: {
        key: string;
        reason?: LolmixWinSkipReason;
        // The items that exclude it: those of the build ("excluded"), or those
        // the player chose for a later step ("reserved").
        by: number[];
    };
    // Rows that are no option here: items the build has, and those the game
    // does not allow beside them. Of every table of this step, also those of
    // the keystone's own and of all games.
    unavailable?: string[];
    // Rows the build leaves alone here because of an item the player chose for
    // a later step.
    reserved?: string[];
    // `pick` is the player's own item (`pick_reason` is "chosen").
    chosen?: boolean;
    // What the build would take in a chosen step; absent when it is the same.
    instead_of?: LolmixWinRow;
    // Key of the view the numbers of `instead_of` are from, which has to be
    // another one when the step's own has no row of it.
    instead_of_view?: string;
};

// An item of the player that a build does not follow.
export type LolmixWinDroppedChoice = {
    decision: LolmixWinDecision;
    id: number;
    reason?: LolmixWinDropReason;
    // "excluded" only.
    by: number[];
};

export type LolmixWinRunePage = {
    primary_tree_id: number;
    secondary_tree_id: number;
    // Keystone first, four ids.
    primary: number[];
    secondary: number[];
    shards: number[];
};

export type LolmixWinBuild = {
    keystone_id: number;
    view: string;
    // The keystone's row in the "all" view.
    games?: number;
    wr?: number;
    diff?: number;
    margin?: number;
    low_sample: boolean;
    low_share: boolean;
    runes?: LolmixWinRunePage;
    steps: LolmixWinStep[];
    dropped_choices?: LolmixWinDroppedChoice[];
};

// A completed item over all its slots. The numbers of the row are over all
// games; those that start with `lobby_` over the games against this lobby's
// enemies, added together. Both differences compare an item with the average
// of the slots it was bought in.
export type LolmixWinItemRow = LolmixWinRow & {
    minute?: number;
    // Absent before an enemy is known and for an item nobody had against them.
    lobby_n?: number;
    lobby_wr?: number;
    lobby_diff?: number;
    lobby_margin?: number;
    lobby_low_sample?: boolean;
    vs: LolmixWinMatchup[];
};

export type LolmixWinItems = {
    // The champion's games, which the shares are of.
    games?: number;
    // Enemies whose page is in the `lobby_` numbers.
    enemies: number;
    // Highest `lobby_diff` first; by `diff` when there are no enemies.
    rows: LolmixWinItemRow[];
    rows_cut: number;
};

export type LolmixWinFailedPage = {
    kind: "keystone" | "first_item";
    id: number;
    reason?: string;
};

export type LolmixWinTables = {
    version: 1;
    // Rows with fewer games are marked `low_sample`.
    low_sample_games?: number;
    // Rows with a smaller share of their table's games are marked `low_share`.
    min_share?: number;
    // The player's items this response was made for.
    item_path?: LolmixWinPath;
    champion?: { games: number; wr: number };
    start_keystone_id?: number;
    // The "all" view first, then the keystones, then the first items.
    views: LolmixWinView[];
    // One per loaded keystone page, the one to open on first.
    builds: LolmixWinBuild[];
    // Every completed item, whatever the slot.
    items?: LolmixWinItems;
    pages: {
        keystones_wanted: number[];
        keystones_loaded: number[];
        first_items_wanted: number[];
        first_items_loaded: number[];
        failed: LolmixWinFailedPage[];
    };
    notes: string[];
};

export function parseLolmixWinTables(
    value: unknown,
): LolmixWinTables | undefined {
    try {
        return parseBlock(value);
    } catch {
        return undefined;
    }
}

function parseBlock(value: unknown): LolmixWinTables | undefined {
    const record = asRecord(value);
    if (!record || record.version !== LOLMIX_WIN_TABLES_VERSION) return;
    const views = list(record.views, view);
    if (!views.some((item) => item.tables.length > 0)) return;

    const champion = asRecord(record.champion);
    const games = num(champion?.games);
    const wr = num(champion?.wr);
    const pages = asRecord(record.pages);
    return {
        version: 1,
        low_sample_games: num(record.low_sample_games),
        min_share: num(record.min_share),
        item_path: itemPath(record.item_path),
        champion:
            games !== undefined && wr !== undefined ? { games, wr } : undefined,
        start_keystone_id: int(record.start_keystone_id),
        views,
        builds: list(record.builds, build),
        items: items(record.items),
        pages: {
            keystones_wanted: list(pages?.keystones_wanted, int),
            keystones_loaded: list(pages?.keystones_loaded, int),
            first_items_wanted: list(pages?.first_items_wanted, int),
            first_items_loaded: list(pages?.first_items_loaded, int),
            failed: list(pages?.failed, failedPage),
        },
        notes: list(record.notes, str),
    };
}

function itemPath(value: unknown): LolmixWinPath {
    const record = asRecord(value);
    const path: LolmixWinPath = {};
    for (const name of LOLMIX_WIN_PATH_DECISIONS) {
        const id = int(record?.[name]);
        if (id !== undefined) path[name] = id;
    }
    return path;
}

function items(value: unknown): LolmixWinItems | undefined {
    const record = asRecord(value);
    const rows = list(record?.rows, itemRow);
    if (!record || rows.length === 0) return;
    return {
        games: num(record.games),
        enemies: num(record.enemies) ?? 0,
        rows,
        rows_cut: num(record.rows_cut) ?? 0,
    };
}

function itemRow(value: unknown): LolmixWinItemRow | undefined {
    const base = row(value);
    const record = asRecord(value);
    if (!base || !record) return;
    return {
        ...base,
        minute: num(record.minute),
        lobby_n: num(record.lobby_n),
        lobby_wr: num(record.lobby_wr),
        lobby_diff: num(record.lobby_diff),
        lobby_margin: num(record.lobby_margin),
        lobby_low_sample: bool(record.lobby_low_sample),
        vs: list(record.vs, matchup),
    };
}

function view(value: unknown): LolmixWinView | undefined {
    const record = asRecord(value);
    const key = str(record?.key);
    if (!record || !key) return;
    const base = {
        key,
        games: num(record.games),
        wr: num(record.wr),
        diff: num(record.diff),
        tables: list(record.tables, table),
    };
    if (record.kind === "all") return { ...base, kind: "all" };
    if (record.kind === "keystone") {
        const id = int(record.keystone_id);
        return id === undefined
            ? undefined
            : { ...base, kind: "keystone", keystone_id: id };
    }
    if (record.kind === "first_item") {
        const id = int(record.item_id);
        return id === undefined
            ? undefined
            : { ...base, kind: "first_item", item_id: id };
    }
}

function table(value: unknown): LolmixWinTable | undefined {
    const record = asRecord(value);
    const name = decision(record?.decision);
    if (!record || !name) return;
    const rows = list(record.rows, tableRow);
    if (rows.length === 0) return;

    const listed = new Set(rows.map((item) => item.key));
    const rowKey = (candidate: unknown) => {
        const key = str(candidate);
        return key !== undefined && listed.has(key) ? key : undefined;
    };
    const pair = list(record.pair, rowKey);
    return {
        decision: name,
        baseline:
            record.baseline === "champion" || record.baseline === "slot"
                ? record.baseline
                : undefined,
        baseline_wr: num(record.baseline_wr),
        games: num(record.games),
        tree_id: int(record.tree_id),
        rows,
        rows_cut: num(record.rows_cut) ?? 0,
        top: rowKey(record.top),
        close: list(record.close, rowKey),
        pick: rowKey(record.pick),
        pick_reason: pickReason(record.pick_reason),
        most_picked: rowKey(record.most_picked),
        pick_ties: list(record.pick_ties, rowKey),
        pair: pair.length === 2 ? [pair[0], pair[1]] : undefined,
    };
}

function row(value: unknown): LolmixWinRow | undefined {
    const record = asRecord(value);
    const key = str(record?.key);
    const n = num(record?.n);
    const wr = num(record?.wr);
    const diff = num(record?.diff);
    if (
        !record ||
        !key ||
        n === undefined ||
        wr === undefined ||
        diff === undefined
    ) {
        return;
    }
    return {
        key,
        ids: list(record.ids, int),
        n,
        wr,
        diff,
        share: num(record.share),
        margin: num(record.margin),
        low_sample: record.low_sample === true,
        low_share: record.low_share === true,
        marks: list(record.marks, str),
    };
}

function tableRow(value: unknown): LolmixWinTableRow | undefined {
    const base = row(value);
    if (!base) return;
    const record = asRecord(value);
    return {
        ...base,
        minute: num(record?.minute),
        vs: list(record?.vs, matchup),
        lobby: lobby(record?.lobby),
    };
}

function matchup(value: unknown): LolmixWinMatchup | undefined {
    const record = asRecord(value);
    const slot = str(record?.slot);
    const shift = num(record?.shift);
    if (!record || !slot || shift === undefined) return;
    return {
        slot,
        champion_id: int(record.champion_id),
        n: num(record.n),
        wr: num(record.wr),
        diff: num(record.diff),
        shift,
        margin: num(record.margin),
        low_sample: record.low_sample === true,
        notable: record.notable === true,
    };
}

function lobby(value: unknown): LolmixWinLobby | undefined {
    const record = asRecord(value);
    const shift = num(record?.shift);
    if (!record || shift === undefined) return;
    return {
        shift,
        margin: num(record.margin),
        enemies: num(record.enemies),
        notable: record.notable === true,
    };
}

function build(value: unknown): LolmixWinBuild | undefined {
    const record = asRecord(value);
    const keystoneId = int(record?.keystone_id);
    if (!record || keystoneId === undefined) return;
    return {
        keystone_id: keystoneId,
        view: str(record.view) ?? `keystone:${keystoneId}`,
        games: num(record.games),
        wr: num(record.wr),
        diff: num(record.diff),
        margin: num(record.margin),
        low_sample: record.low_sample === true,
        low_share: record.low_share === true,
        runes: runePage(record.runes),
        steps: list(record.steps, step),
        dropped_choices: list(record.dropped_choices, droppedChoice),
    };
}

function droppedChoice(value: unknown): LolmixWinDroppedChoice | undefined {
    const record = asRecord(value);
    const name = decision(record?.decision);
    const id = int(record?.id);
    if (!record || !name || id === undefined) return;
    return {
        decision: name,
        id,
        reason: DROP_REASONS.find((reason) => reason === record.reason),
        by: list(record.by, int),
    };
}

// A page with a rune missing cannot be imported, so it is all or nothing.
function runePage(value: unknown): LolmixWinRunePage | undefined {
    const record = asRecord(value);
    const primaryTree = int(record?.primary_tree_id);
    const secondaryTree = int(record?.secondary_tree_id);
    const primary = list(record?.primary, int);
    const secondary = list(record?.secondary, int);
    const shards = list(record?.shards, int);
    if (
        primaryTree === undefined ||
        secondaryTree === undefined ||
        primary.length !== 4 ||
        secondary.length !== 2 ||
        shards.length !== 3
    ) {
        return;
    }
    return {
        primary_tree_id: primaryTree,
        secondary_tree_id: secondaryTree,
        primary,
        secondary,
        shards,
    };
}

function step(value: unknown): LolmixWinStep | undefined {
    const record = asRecord(value);
    const name = decision(record?.decision);
    const viewKey = str(record?.view);
    const pick = row(record?.pick);
    if (!record || !name || !viewKey || !pick) return;
    return {
        decision: name,
        view: viewKey,
        pick,
        close: list(record.close, row),
        most_picked: row(record.most_picked),
        pick_reason: pickReason(record.pick_reason),
        skipped: skipped(record.skipped),
        unavailable: list(record.unavailable, str),
        reserved: list(record.reserved, str),
        chosen: record.chosen === true,
        instead_of: row(record.instead_of),
        instead_of_view: str(record.instead_of_view),
    };
}

function skipped(value: unknown): LolmixWinStep["skipped"] {
    const record = asRecord(value);
    const key = str(record?.key);
    if (!record || !key) return;
    return {
        key,
        reason: SKIP_REASONS.find((reason) => reason === record.reason),
        by: list(record.by, int),
    };
}

function failedPage(value: unknown): LolmixWinFailedPage | undefined {
    const record = asRecord(value);
    const id = int(record?.id);
    const kind = record?.kind;
    if (!record || id === undefined) return;
    if (kind !== "keystone" && kind !== "first_item") return;
    return { kind, id, reason: str(record.reason) };
}

function decision(value: unknown) {
    return DECISIONS.find((name) => name === value);
}

function pickReason(value: unknown) {
    return PICK_REASONS.find((reason) => reason === value);
}

function list<T>(value: unknown, parse: (item: unknown) => T | undefined) {
    if (!Array.isArray(value)) return [];
    const out: T[] = [];
    for (const item of value) {
        const parsed = parse(item);
        if (parsed !== undefined) out.push(parsed);
    }
    return out;
}

function num(value: unknown) {
    return typeof value === "number" && Number.isFinite(value)
        ? value
        : undefined;
}

function int(value: unknown) {
    return Number.isInteger(value) ? (value as number) : undefined;
}

function bool(value: unknown) {
    return typeof value === "boolean" ? value : undefined;
}

function str(value: unknown) {
    return typeof value === "string" ? value : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
    if (value == null || typeof value !== "object" || Array.isArray(value)) {
        return;
    }
    return value as Record<string, unknown>;
}
