import {
    LOLMIX_WIN_PATH_DECISIONS,
    type LolmixWinBuild,
    type LolmixWinDecision,
    type LolmixWinDroppedChoice,
    type LolmixWinPath,
    type LolmixWinPathDecision,
    type LolmixWinRow,
    type LolmixWinStep,
    type LolmixWinTables,
} from "../../api/lolmix-win-tables";
import {
    LOLMIX_WIN_DECISION_LABEL,
    lolmixWinIcon,
    lolmixWinView,
    lolmixWinViewTable,
    type LolmixWinContext,
    type LolmixWinIcon,
    type LolmixWinTableModel,
} from "./lolmix-win";

// The player's own items ("I go this one instead"). LoLMix makes the builds
// follow them; here they are only named, marked and, while LoLMix works the new
// build out, shown in the old one.
//
// What can follow an item is what Lolalytics splits its games by. After another
// first item every later step is from the games that had it. No page splits
// games by a later item or by boots, so those only decide what the other steps
// can still take.

/** What the steps need to be a chooser. Absent where nothing can be chosen. */
export type LolmixWinChooser = {
    // The player's items as they are now, which a response follows with a delay.
    path: LolmixWinPath;
    // A request with other items is on its way.
    updating: boolean;
    // Undefined takes the build's own item again.
    choose: (
        decision: LolmixWinPathDecision,
        itemId: number | undefined,
    ) => void;
    clear: () => void;
};

/**
 * The step whose item Lolalytics splits its games by: a support's quest item,
 * otherwise the first item. Read from the response and not from a build, which
 * can lack the step.
 */
export function lolmixWinBranchStep(block: Pick<LolmixWinTables, "notes">) {
    return block.notes.includes("support_first_slot_is_quest_item")
        ? "support_item"
        : "item_1";
}

export function isLolmixWinPathDecision(
    decision: LolmixWinDecision,
): decision is LolmixWinPathDecision {
    return LOLMIX_WIN_PATH_DECISIONS.some((name) => name === decision);
}

/**
 * The item a row stands for, when the player can take it in this step. A row
 * shown for comparison ("no boots", a quest item in an item slot) is none; an
 * item bought when ahead is.
 */
export function lolmixWinChoiceOf(
    decision: LolmixWinDecision,
    row: Pick<LolmixWinRow, "ids" | "marks">,
) {
    if (!isLolmixWinPathDecision(decision) || row.ids.length !== 1) return;
    return row.marks.every((mark) => mark === "snowball")
        ? row.ids[0]
        : undefined;
}

// --- while a new build is on its way -----------------------------------------

export type LolmixWinPending = {
    // The steps the player just changed.
    changed: ReadonlySet<LolmixWinDecision>;
    // The steps whose numbers the change can move.
    stale: ReadonlySet<LolmixWinDecision>;
};

const NOTHING_PENDING: LolmixWinPending = {
    changed: new Set(),
    stale: new Set(),
};

/** What differs between the player's items and those a response follows. */
export function lolmixWinPending(
    block: LolmixWinTables,
    build: LolmixWinBuild | undefined,
    chooser: Pick<LolmixWinChooser, "path" | "updating"> | undefined,
): LolmixWinPending {
    if (!chooser?.updating || !build) return NOTHING_PENDING;
    const changed = new Set<LolmixWinDecision>(
        LOLMIX_WIN_PATH_DECISIONS.filter(
            (name) => chooser.path[name] !== block.item_path?.[name],
        ),
    );
    if (changed.size === 0) return NOTHING_PENDING;
    const all = changed.has(lolmixWinBranchStep(block));
    // What a step is without its choice (`instead_of`) holds while the other
    // choices stay. When more than one thing changed, as with Reset, a step
    // whose item was taken back keeps it, faded, until the answer is here.
    if (changed.size > 1) {
        for (const name of LOLMIX_WIN_PATH_DECISIONS) {
            if (chooser.path[name] === undefined) changed.delete(name);
        }
    }
    return {
        changed,
        stale: new Set(
            build.steps
                .map((step) => step.decision)
                .filter(
                    (name) =>
                        !changed.has(name) &&
                        name !== "summoners" &&
                        (all || isLolmixWinPathDecision(name)),
                ),
        ),
    };
}

/**
 * The build as the panel draws it: with the steps the player changed since the
 * answer. The steps, the tables behind them and the tags of "All items" all
 * follow this one, or they would name two builds at once.
 */
export function lolmixWinBuildNow(
    block: LolmixWinTables,
    build: LolmixWinBuild | undefined,
    chooser: Pick<LolmixWinChooser, "path" | "updating"> | undefined,
) {
    return lolmixWinPendingBuild(
        block,
        build,
        chooser?.path ?? {},
        lolmixWinPending(block, build, chooser),
    );
}

/**
 * The build with the changed steps as the player set them, so a click shows at
 * once. The numbers are those of the same row in the tables already here.
 */
export function lolmixWinPendingBuild(
    block: LolmixWinTables,
    build: LolmixWinBuild | undefined,
    path: LolmixWinPath,
    pending: LolmixWinPending,
): LolmixWinBuild | undefined {
    if (!build || pending.changed.size === 0) return build;
    // Items the changes took out of the steps so far. What a later step says
    // about them ("already in the build") holds no longer.
    const replaced = new Set<string>();
    const withoutReplaced = (step: LolmixWinStep): LolmixWinStep => {
        if (replaced.size === 0) return step;
        const { skipped } = step;
        const over =
            skipped &&
            [skipped.key, ...skipped.by.map(String)].some((key) =>
                replaced.has(key),
            );
        return {
            ...step,
            unavailable: step.unavailable?.filter((key) => !replaced.has(key)),
            skipped: over ? undefined : skipped,
        };
    };
    return {
        ...build,
        steps: build.steps.map((answered): LolmixWinStep => {
            const step = withoutReplaced(answered);
            if (
                !pending.changed.has(step.decision) ||
                !isLolmixWinPathDecision(step.decision)
            ) {
                return step;
            }
            const id = path[step.decision];
            // Without `instead_of` the build takes the same item.
            const own = step.instead_of
                ? {
                      row: step.instead_of,
                      view: step.instead_of_view ?? step.view,
                  }
                : { row: step.pick, view: step.view };
            const taken =
                id === undefined || own.row.ids[0] === id
                    ? own
                    : rowOf(block, build, step, id);
            if (!taken) return step;
            if (taken.row.key !== step.pick.key) replaced.add(step.pick.key);
            const same = id === undefined || own.row.key === taken.row.key;
            return {
                ...step,
                // The numbers say whose games they are from.
                view: taken.view,
                pick: taken.row,
                close: [],
                most_picked: undefined,
                pick_reason: id === undefined ? undefined : "chosen",
                chosen: id !== undefined,
                instead_of: same ? undefined : own.row,
                instead_of_view: same ? undefined : own.view,
                skipped: undefined,
            };
        }),
    };
}

function rowOf(
    block: LolmixWinTables,
    build: LolmixWinBuild,
    step: LolmixWinStep,
    itemId: number,
) {
    const keys = [step.view, build.view, ...block.views.map((v) => v.key)];
    for (const key of keys) {
        const row = lolmixWinViewTable(
            lolmixWinView(block, key),
            step.decision,
        )?.rows.find((r) => r.ids.length === 1 && r.ids[0] === itemId);
        if (row) return { row, view: key };
    }
}

// --- the line above the steps --------------------------------------------------

export type LolmixWinPathEntry = {
    decision: LolmixWinPathDecision;
    // "First item"
    label: string;
    icon: LolmixWinIcon;
    title: string;
    // Why the build does not follow it, or not further than its own step.
    problem: string | undefined;
};

function droppedText(
    dropped: LolmixWinDroppedChoice,
    name: string,
    label: string,
    ctx: LolmixWinContext,
) {
    const by = dropped.by
        .map((id) => lolmixWinIcon("item", id, ctx).name)
        .join(" and ");
    switch (dropped.reason) {
        case "held":
            return `${name} is in the build before that.`;
        case "excluded":
            return `The game does not allow ${name} beside ${by || "an item that comes before it"}.`;
        case "marked":
            return `${name} is not an item to take as ${label.toLowerCase()}.`;
        default:
            return `No game here has ${name} as ${label.toLowerCase()}.`;
    }
}

/** The player's items in play order. */
export function lolmixWinPathEntries(
    block: LolmixWinTables,
    build: LolmixWinBuild | undefined,
    path: LolmixWinPath,
    pending: LolmixWinPending,
    ctx: LolmixWinContext,
): LolmixWinPathEntry[] {
    const order = (decision: LolmixWinPathDecision) =>
        build?.steps.findIndex((step) => step.decision === decision) ?? -1;
    const decisions = [...LOLMIX_WIN_PATH_DECISIONS].sort(
        (a, b) => order(a) - order(b),
    );
    return decisions.flatMap((decision) => {
        const id = path[decision];
        if (id === undefined) return [];
        const label = LOLMIX_WIN_DECISION_LABEL[decision];
        const icon = lolmixWinIcon("item", id, ctx);
        const dropped = build?.dropped_choices?.find(
            (entry) => entry.decision === decision && entry.id === id,
        );
        const followed =
            decision !== lolmixWinBranchStep(block) ||
            block.pages.first_items_loaded.includes(id);
        const problem = dropped
            ? droppedText(dropped, icon.name, label, ctx)
            : followed
              ? undefined
              : `The page of ${icon.name} games did not load, so the other steps are not from games with it.`;
        return [
            {
                decision,
                label,
                icon,
                title: `${label}: ${icon.name}, your pick. Click to take the build's own again.`,
                problem: pending.changed.has(decision) ? undefined : problem,
            },
        ];
    });
}

/**
 * The way back from the player's items where the line above the steps is not
 * there, because it belongs to a build: after a failed request, and with an
 * answer that has no build.
 */
export function lolmixWinPathWayBack(input: {
    failed: boolean;
    // Undefined without an answer.
    builds: number | undefined;
}) {
    if (input.failed) {
        return {
            text: "This was the build with your own items.",
            action: "Show the build without them",
        };
    }
    return input.builds === 0
        ? {
              text: "There is no build here that follows your own items.",
              action: "Take them back",
          }
        : undefined;
}

// --- the tables behind the steps -----------------------------------------------

const ROW_MARK_TEXT = "Shown for comparison, not an item to choose here.";

/**
 * The table of a step as a chooser: which rows the player can take, and what
 * a click does.
 */
export function lolmixWinChooserTable(
    model: LolmixWinTableModel,
    build: LolmixWinBuild,
): LolmixWinTableModel {
    const decision = model.decision;
    const index = build.steps.findIndex((step) => step.decision === decision);
    const step = build.steps[index];
    if (!step || !isLolmixWinPathDecision(decision)) return model;
    const label = LOLMIX_WIN_DECISION_LABEL[decision].toLowerCase();
    // Boots and quest items are decisions of their own: no slot is taken.
    const held = new Map(
        decision === "boots" || decision === "support_item"
            ? []
            : build.steps
                  .slice(0, index)
                  .filter((other) => other.decision.startsWith("item_"))
                  .map((other) => [other.pick.key, other.decision]),
    );
    const later = new Map(
        build.steps
            .slice(index + 1)
            .filter((other) => other.chosen)
            .map((other) => [other.pick.key, other.decision]),
    );
    const selectOf = (row: LolmixWinTableModel["rows"][number]) => {
        const no = (title: string) => ({ available: false, title });
        const yes = (title: string) => ({ available: true, title });
        if (lolmixWinChoiceOf(decision, row) === undefined) {
            return no(ROW_MARK_TEXT);
        }
        if (row.key === step.pick.key) {
            return yes(
                step.chosen ? "Your pick." : "The build takes this item.",
            );
        }
        // Before what the build has now: without the choice an earlier step can
        // have another item, which makes room for this one.
        if (row.key === step.instead_of?.key) {
            return yes(`Take the build's own ${label} again.`);
        }
        const before = held.get(row.key);
        if (before) {
            return no(
                `Already in the build as ${LOLMIX_WIN_DECISION_LABEL[before].toLowerCase()}.`,
            );
        }
        if (step.unavailable?.includes(row.key)) {
            return no(
                "The game does not allow it beside an item the build already has.",
            );
        }
        const moved = later.get(row.key);
        return yes(
            moved
                ? `Take ${row.name} as ${label} instead of ${LOLMIX_WIN_DECISION_LABEL[moved].toLowerCase()}.`
                : `Take ${row.name} as ${label}.`,
        );
    };
    return {
        ...model,
        rows: model.rows.map((row) => ({ ...row, select: selectOf(row) })),
    };
}
