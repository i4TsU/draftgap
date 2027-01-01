import type {
    LolmixWinBuild,
    LolmixWinDecision,
    LolmixWinRow,
    LolmixWinStep,
    LolmixWinTable,
    LolmixWinTables,
    LolmixWinView,
} from "../../api/lolmix-win-tables";
import {
    LOLMIX_WIN_DECISION_LABEL,
    formatLolmixWinGames,
    isLolmixWinUnderCutoff,
    lolmixWinBaselineText,
    lolmixWinIcon,
    lolmixWinNumber,
    lolmixWinCutoffLabel,
    lolmixWinPickReason,
    lolmixWinRowIdentity,
    lolmixWinRowShare,
    lolmixWinRowTitle,
    lolmixWinStrip,
    lolmixWinTableId,
    lolmixWinTableModel,
    lolmixWinView,
    lolmixWinViewLabel,
    lolmixWinViewTable,
    type LolmixWinContext,
    type LolmixWinIcon,
    type LolmixWinNumber,
    type LolmixWinStrip,
    type LolmixWinTableModel,
    type LolmixWinTag,
} from "./lolmix-win";
import {
    lolmixWinBranchStep,
    lolmixWinChoiceOf,
    lolmixWinPending,
    lolmixWinPendingBuild,
    type LolmixWinChooser,
} from "./lolmix-win-path";

// The build steps of the win-rate panel, ready to draw: one row per decision
// in play order, with what the build takes, the rows tied with it and the most
// picked one.
//
// The rules:
//  - The pick's reason says why it is taken. The pick of a table without one row
//    above the cutoff is only the most picked of its rows; it is `thin` and
//    drawn quiet.
//  - A step whose numbers come from a first-item page, or from the page over
//    all games, says so (`mixedText`), because those mix all keystones.
//  - A step with an item of the player's own says "your pick", with what the
//    build would take beside it. While LoLMix works out the build for a new
//    one, the step shows it already and the steps it can move are faded.
//  - Skill order and first levels are two separate tables. The second one
//    says that the page does not connect them.
//  - A step opens its table in the view its numbers are from, and from there
//    the same decision in the keystone's own games and in all games.

export type LolmixWinStepOption = {
    key: string;
    name: string;
    icons: LolmixWinIcon[];
    // Skills: the letters are the name.
    skills: boolean;
    diff: LolmixWinNumber;
    gamesText: string;
    shareText: string | undefined;
    underCutoff: boolean;
    tied: boolean;
    mostPicked: boolean;
    // What the build would take in a step with an item of the player's own.
    insteadOf: boolean;
    // The item a click on it takes; undefined where nothing can be chosen.
    choice: number | undefined;
    title: string;
};

export type LolmixWinStepModel = {
    decision: LolmixWinDecision;
    // "Second item"
    label: string;
    viewKey: string;
    // The disclosure key of its full table. It is the step's and not the
    // view's: another first item moves the later steps to another page, and
    // what the player has open stays open.
    tableId: string;
    pick: LolmixWinStepOption;
    // No row above the cutoff: only the most picked one.
    thin: boolean;
    // The player's own item.
    chosen: boolean;
    // "changed": the player just set it, and its build is on its way. "stale":
    // the numbers of a step which that build can move.
    pending: "changed" | "stale" | undefined;
    // Why the pick is taken: "wins most", "tied · more games", with
    // "most picked" when it is that of the whole table.
    reason: { text: string; title: string };
    // The options of the step's table, small; undefined when the pick is the
    // only one.
    strip: LolmixWinStrip | undefined;
    // Smaller, beside the pick: what the build would take in a step with the
    // player's own item, the tied rows, then the most picked one.
    others: LolmixWinStepOption[];
    // "after Blackfire Torch, all keystones"; set when the numbers are from a
    // first-item page.
    mixedText: string | undefined;
    // The first of a run of steps from the same first-item page.
    mixedStart: boolean;
    // One line under the step.
    note: string | undefined;
    // The same decision in other games: the keystone's own, and all games.
    otherViews: { key: string; id: string; label: string }[];
    title: string;
};

// The order of a build's steps, for the tables that come without one.
const PLAY_ORDER: readonly LolmixWinDecision[] = [
    "summoners",
    "starter",
    "support_item",
    "item_1",
    "boots",
    "item_2",
    "item_3",
    "item_4",
    "skill_order",
    "skill_start",
];

const HELD_TEXT =
    "Items the build already has or you chose for a later slot, and those the game does not allow beside them, do not count.";

const NOT_SPLIT_TEXT =
    "Lolalytics does not split its games by this step, so the other steps only leave out what no longer fits.";

const SKILL_DECISIONS: readonly LolmixWinDecision[] = [
    "skill_order",
    "skill_start",
];

/**
 * The steps to show: the build's, or, when no keystone page loaded, what each
 * table over all games takes on its own.
 */
export function lolmixWinStepList(
    block: LolmixWinTables,
    build: LolmixWinBuild | undefined,
): LolmixWinStep[] {
    if (build) return build.steps;
    const view = lolmixWinView(block, "all");
    return PLAY_ORDER.flatMap((decision): LolmixWinStep[] => {
        const table = lolmixWinViewTable(view, decision);
        if (!table) return [];
        const rowOf = (key: string | undefined) =>
            table.rows.find((row) => row.key === key);
        const pick = rowOf(table.pick);
        if (!pick) return [];
        const close = table.pick_ties
            .map(rowOf)
            .filter((row): row is NonNullable<typeof row> => !!row)
            .slice(0, 3);
        const mostPicked = rowOf(table.most_picked);
        return [
            {
                decision: table.decision,
                view: "all",
                pick,
                close,
                most_picked:
                    mostPicked &&
                    ![pick, ...close].some((row) => row.key === mostPicked.key)
                        ? mostPicked
                        : undefined,
                pick_reason: table.pick_reason,
            },
        ];
    });
}

function stepOption(
    step: LolmixWinStep,
    row: LolmixWinRow,
    baselineText: string,
    marks: { tied: boolean; mostPicked: boolean; insteadOf: boolean },
    // Whose games its numbers are from, when they are not those of the step.
    fromText: string | undefined,
    // The step is a chooser.
    canChoose: boolean,
    ctx: LolmixWinContext,
): LolmixWinStepOption {
    const choice = canChoose
        ? lolmixWinChoiceOf(step.decision, row)
        : undefined;
    const identity = lolmixWinRowIdentity(step.decision, row, ctx);
    return {
        key: row.key,
        name: identity.name,
        icons: identity.icons,
        skills: SKILL_DECISIONS.includes(step.decision),
        diff: lolmixWinNumber(row.diff, row.margin),
        gamesText: formatLolmixWinGames(row.n),
        shareText: lolmixWinRowShare(row, ctx),
        underCutoff: isLolmixWinUnderCutoff(row),
        ...marks,
        choice,
        title: [
            lolmixWinRowTitle(identity.name, row, baselineText, undefined, ctx),
            marks.insteadOf
                ? `what the build would take${fromText ? ` (${fromText})` : ""}`
                : undefined,
            marks.tied ? "tied with the row taken" : undefined,
            marks.mostPicked ? "most picked" : undefined,
            lolmixWinCutoffLabel(row, ctx),
        ]
            .filter(Boolean)
            .join(" · ")
            .concat(
                choice === undefined || row === step.pick
                    ? ""
                    : marks.insteadOf
                      ? "\nClick to take it again."
                      : "\nClick to take it instead.",
            ),
    };
}

// `most_picked` is sent only when it is neither the pick nor tied; otherwise
// it is the one of those with the most games.
function mostPickedKey(step: LolmixWinStep) {
    return step.most_picked
        ? step.most_picked.key
        : [step.pick, ...step.close].reduce((most, row) =>
              row.n > most.n ? row : most,
          ).key;
}

// In a step every pick is what the build takes, so the reason is plain text
// and no tag.
function reasonOf(
    step: LolmixWinStep,
    mostPicked: boolean,
    // The table has a higher row the build cannot take here.
    held: boolean,
    ctx: LolmixWinContext,
) {
    const { label, text } = lolmixWinPickReason(step.pick_reason, ctx, {
        highest: step.close.every((row) => row.diff <= step.pick.diff),
        mostPicked,
    });
    return {
        // Why the player takes an item is not for the tables to say.
        text:
            mostPicked && !step.chosen && !label.includes("most picked")
                ? `${label} · most picked`
                : label,
        title: held ? `${text} ${HELD_TEXT}` : text,
    };
}

function otherViews(
    block: LolmixWinTables,
    build: LolmixWinBuild | undefined,
    step: LolmixWinStep,
    ctx: LolmixWinContext,
) {
    const keys = [build?.view, "all"].filter(
        (key): key is string => key !== undefined && key !== step.view,
    );
    return keys.flatMap((key) => {
        const view = lolmixWinView(block, key);
        if (!view || !lolmixWinViewTable(view, step.decision)) return [];
        return [
            {
                key,
                id: lolmixWinTableId(key, step.decision),
                label: `${LOLMIX_WIN_DECISION_LABEL[step.decision]} in ${lolmixWinViewLabel(view, ctx)}${view.kind === "all" ? ", keystones mixed" : ""}`,
            },
        ];
    });
}

/** Whose games a step is from, when it is not the build's keystone. */
function mixedLabel(
    view: LolmixWinView | undefined,
    build: LolmixWinBuild | undefined,
    decision: LolmixWinDecision,
    ctx: LolmixWinContext,
) {
    if (view?.kind === "first_item") {
        // Boots, skills and the starter do not come "after" it.
        return decision.startsWith("item_")
            ? lolmixWinViewLabel(view, ctx)
            : `games with ${lolmixWinIcon("item", view.item_id, ctx).name} first, all keystones`;
    }
    // Only an item nobody took on the keystone's own page is from there.
    return view?.kind === "all" && build
        ? `${lolmixWinViewLabel(view, ctx)}, keystones mixed`
        : undefined;
}

export function lolmixWinSteps(
    block: LolmixWinTables,
    shown: LolmixWinBuild | undefined,
    ctx: LolmixWinContext,
    options: {
        // The only decisions to show, when given (champ select).
        only?: readonly LolmixWinDecision[];
        // Lets the player take other items. Nothing can be chosen without a
        // build: there is none to follow the choice.
        chooser?: LolmixWinChooser;
    } = {},
): LolmixWinStepModel[] {
    const { only, chooser } = options;
    const pending = lolmixWinPending(block, shown, chooser);
    const build = lolmixWinPendingBuild(
        block,
        shown,
        chooser?.path ?? {},
        pending,
    );
    const canChoose = chooser !== undefined && build !== undefined;
    const list = lolmixWinStepList(block, build);
    const steps = list.map((step, index): LolmixWinStepModel => {
        const view = lolmixWinView(block, step.view);
        const table = lolmixWinViewTable(view, step.decision);
        const baselineIn = (from: LolmixWinView | undefined) => {
            const rows = lolmixWinViewTable(from, step.decision);
            return from && rows ? lolmixWinBaselineText(rows, from, ctx) : "";
        };
        // A step the player just changed has only its pick, which says nothing
        // about what most take.
        const mostPicked = pending.changed.has(step.decision)
            ? undefined
            : mostPickedKey(step);
        const option = (
            row: LolmixWinRow,
            marks: { tied?: boolean; insteadOf?: boolean } = {},
            // The view its numbers are from, when that is not the step's.
            other?: LolmixWinView,
        ) =>
            stepOption(
                step,
                row,
                baselineIn(other ?? view),
                {
                    tied: marks.tied ?? false,
                    insteadOf: marks.insteadOf ?? false,
                    mostPicked: row.key === mostPicked,
                },
                other && lolmixWinViewLabel(other, ctx),
                canChoose,
                ctx,
            );
        const chosen = step.chosen ?? false;
        const thin =
            step.pick_reason === "no_row_above_floor" ||
            (chosen && isLolmixWinUnderCutoff(step.pick));
        const pick = option(step.pick);
        const mixedText = mixedLabel(view, build, step.decision, ctx);
        const viewText = view ? lolmixWinViewLabel(view, ctx) : undefined;
        // The table's highest row is neither the pick nor one of its ties.
        const held =
            !chosen &&
            table?.top !== undefined &&
            ![step.pick, ...step.close].some((row) => row.key === table.top);
        const reason = reasonOf(step, pick.mostPicked, held, ctx);
        if (chosen && step.decision !== lolmixWinBranchStep(build)) {
            reason.title = `${reason.title} ${NOT_SPLIT_TEXT}`;
        }
        return {
            decision: step.decision,
            label: LOLMIX_WIN_DECISION_LABEL[step.decision],
            viewKey: step.view,
            tableId: lolmixWinTableId("step", step.decision),
            pick,
            thin,
            chosen,
            pending: pending.changed.has(step.decision)
                ? "changed"
                : pending.stale.has(step.decision)
                  ? "stale"
                  : undefined,
            reason,
            strip: table
                ? lolmixWinStrip(
                      table,
                      step.pick.key,
                      new Set([
                          ...(step.unavailable ?? []),
                          ...(step.reserved ?? []),
                      ]),
                  )
                : undefined,
            others: [
                ...(step.instead_of
                    ? [
                          option(
                              step.instead_of,
                              { insteadOf: true },
                              block.views.find(
                                  (v) =>
                                      v.key === step.instead_of_view &&
                                      v.key !== step.view,
                              ),
                          ),
                      ]
                    : []),
                ...step.close.map((row) => option(row, { tied: true })),
                ...(step.most_picked &&
                step.most_picked.key !== step.instead_of?.key
                    ? [option(step.most_picked)]
                    : []),
            ],
            mixedText,
            mixedStart:
                mixedText !== undefined && list[index - 1]?.view !== step.view,
            note:
                step.decision === "skill_start" &&
                list.some((other) => other.decision === "skill_order")
                    ? "Counted apart from the skill order: the page does not say which start goes with which order."
                    : undefined,
            otherViews: otherViews(block, build, step, ctx),
            title: [
                `${LOLMIX_WIN_DECISION_LABEL[step.decision]}${viewText ? `, ${viewText}` : ""}. ${reason.title}`,
                pick.title,
                canChoose && pick.choice !== undefined
                    ? "Click for every item, and to take another one."
                    : "Click for every row.",
            ].join("\n"),
        };
    });
    return only ? steps.filter((step) => only.includes(step.decision)) : steps;
}

// Says on the tag of the row a build takes that the build takes it. That tag is
// the first one of the picked row.
function withPickTitle(
    model: LolmixWinTableModel,
    reason: (title: string) => string,
): LolmixWinTableModel {
    return {
        ...model,
        rows: model.rows.map((row) => {
            const [tag, ...others] = row.tags;
            if (!row.picked || !tag) return row;
            const title = `The build takes this row. ${reason(tag.title)}`;
            return { ...row, tags: [{ ...tag, title }, ...others] };
        }),
    };
}

// The rows of a step's table that are no option there, with the tag that says
// so: items of an earlier step, those the game does not allow beside them, and
// those left for a later step at the player's wish.
function goneRows(build: LolmixWinBuild, step: LolmixWinStep, index: number) {
    const gone = new Map<string, LolmixWinTag>();
    const add = (
        keys: readonly string[] | undefined,
        label: string,
        title: string,
    ) => {
        for (const key of keys ?? []) {
            if (!gone.has(key)) gone.set(key, { kind: "tied", label, title });
        }
    };
    add(
        build.steps.slice(0, index).map((other) => other.pick.key),
        "already in the build",
        "The build has this item by now, so it is no option here.",
    );
    add(
        step.unavailable,
        "not allowed here",
        "The game does not allow it beside an item the build already has.",
    );
    add(
        step.reserved,
        "kept for later",
        "You chose this item, or one it is not allowed beside, for a later slot.",
    );
    return gone;
}

const isCompared = (tag: LolmixWinTag) =>
    tag.kind === "tied" || tag.kind === "most-picked";

// The pick is the same, but the table ranks it against an item the build
// already has. The step does not, so the pick's tag says what the step says
// and the held row what it is.
function withoutHeldRows(
    model: LolmixWinTableModel,
    step: LolmixWinStep,
    gone: ReadonlyMap<string, LolmixWinTag>,
    ctx: LolmixWinContext,
): LolmixWinTableModel {
    const goneTag = (row: LolmixWinTableModel["rows"][number]) =>
        !row.picked && row.tags.some(isCompared)
            ? gone.get(row.key)
            : undefined;
    if (!model.rows.some(goneTag)) {
        return withPickTitle(model, (title) => title);
    }
    const { text, title } = reasonOf(
        step,
        mostPickedKey(step) === step.pick.key,
        true,
        ctx,
    );
    return {
        ...model,
        rows: model.rows.map((row) => {
            const tag = goneTag(row);
            if (tag) {
                return {
                    ...row,
                    tags: [tag, ...row.tags.filter((t) => !isCompared(t))],
                };
            }
            if (!row.picked) return row;
            return {
                ...row,
                tags: [
                    {
                        kind: "pick" as const,
                        label: text,
                        title: `The build takes this row. ${title}`,
                    },
                    ...row.tags.filter(
                        (tag) => tag.kind !== "pick" && !isCompared(tag),
                    ),
                ],
            };
        }),
    };
}

// Why the build does not take the table's own pick, as the server says it, and
// what that row's tag says. Without a reason the row may well be allowed, so
// nothing is said about the game's rules.
function skippedWords(
    step: LolmixWinStep,
    names: { own: string; taken: string },
    ctx: LolmixWinContext,
) {
    const next = `It takes ${names.taken}, the next by the same rule.`;
    switch (step.skipped?.reason) {
        case "held":
            return {
                label: "already in the build",
                note: `The build does not take ${names.own} here: it is already in the build. ${next}`,
            };
        case "reserved": {
            const by = step.skipped.by
                .map((id) => lolmixWinIcon("item", id, ctx).name)
                .join(" and ");
            return {
                label: "kept for later",
                note: by
                    ? `The build does not take ${names.own} here: the game does not allow it beside ${by}, which you chose for later. ${next}`
                    : `The build does not take ${names.own} here: you chose it for later. ${next}`,
            };
        }
        case "excluded": {
            const by = step.skipped.by
                .map((id) => lolmixWinIcon("item", id, ctx).name)
                .join(" and ");
            return {
                label: "not allowed here",
                note: `The build does not take ${names.own} here: the game does not allow it beside ${by || "an item the build already has"}. ${next}`,
            };
        }
        default:
            return {
                label: "pick of this table",
                note: `The build takes ${names.taken} here, not ${names.own}: the choice is made again without the items it already has or cannot add.`,
            };
    }
}

/**
 * The full table behind a step. In a later slot a build can take another row
 * than the table does, because the items it already holds, and those the game
 * does not allow beside them, are no options there. The table is then drawn
 * around the build's row, and a line says why.
 */
export function lolmixWinTableOfStep(
    block: LolmixWinTables,
    viewKey: string,
    decision: LolmixWinDecision,
    build: LolmixWinBuild | undefined,
    ctx: LolmixWinContext,
): LolmixWinTableModel | undefined {
    const view = lolmixWinView(block, viewKey);
    const table = lolmixWinViewTable(view, decision);
    if (!view || !table) return;
    const index =
        build?.steps.findIndex(
            (step) => step.view === viewKey && step.decision === decision,
        ) ?? -1;
    const step = build?.steps[index];
    const own = table.rows.find((row) => row.key === table.pick);
    if (!build || !step || !own) return lolmixWinTableModel(table, view, ctx);
    const gone = goneRows(build, step, index);
    if (step.chosen) return chosenTable(table, view, step, gone, ctx);
    if (own.key === step.pick.key) {
        return withoutHeldRows(
            lolmixWinTableModel(table, view, ctx),
            step,
            gone,
            ctx,
        );
    }

    const nameOf = (row: LolmixWinRow) =>
        lolmixWinRowIdentity(decision, row, ctx).name;
    const words = skippedWords(
        step,
        { own: nameOf(own), taken: nameOf(step.pick) },
        ctx,
    );
    const listed = table.rows.some((row) => row.key === step.pick.key);
    // With the build's row as its pick, so that tags and folding follow it.
    // A row that is not listed leaves the table without a pick.
    const mostPicked = mostPickedKey(step) === step.pick.key;
    const model = withPickTitle(
        lolmixWinTableModel(
            { ...table, pick: step.pick.key, pick_reason: undefined },
            view,
            ctx,
            new Set([own.key]),
        ),
        () => reasonOf(step, mostPicked, true, ctx).title,
    );
    return {
        ...model,
        note: listed
            ? words.note
            : `${words.note} That row is not in this list.`,
        rows: model.rows.map((row) =>
            row.key === own.key
                ? {
                      ...row,
                      tags: [
                          {
                              kind: "tied" as const,
                              label: words.label,
                              title: `The table's own pick. ${words.note}`,
                          },
                          ...row.tags,
                      ],
                  }
                : row,
        ),
    };
}

// The table of a step with an item of the player's own: that row is the pick,
// and the one the build would take says so.
function chosenTable(
    table: LolmixWinTable,
    view: LolmixWinView,
    step: LolmixWinStep,
    gone: ReadonlyMap<string, LolmixWinTag>,
    ctx: LolmixWinContext,
): LolmixWinTableModel {
    const model = lolmixWinTableModel(
        { ...table, pick: step.pick.key, pick_reason: "chosen" },
        view,
        ctx,
        new Set(step.instead_of ? [step.instead_of.key] : []),
    );
    const buildTag: LolmixWinTag = {
        kind: "tied",
        label: "the build's own",
        title: "What the build takes without your pick.",
    };
    return {
        ...model,
        rows: model.rows.map((row) => {
            const isBuilds = row.key === step.instead_of?.key;
            const tag = isBuilds
                ? buildTag
                : !row.picked && row.tags.some(isCompared)
                  ? gone.get(row.key)
                  : undefined;
            if (!tag) return row;
            return {
                ...row,
                tags: [
                    tag,
                    ...row.tags.filter((t) =>
                        isBuilds ? t.kind !== "tied" : !isCompared(t),
                    ),
                ],
            };
        }),
    };
}

/** "Arcane Comet games": the games of a step without a note of its own. */
export function lolmixWinStepsSource(
    view: LolmixWinView | undefined,
    ctx: LolmixWinContext,
) {
    if (!view) return;
    const label = lolmixWinViewLabel(view, ctx);
    if (view.kind === "all") {
        return `${label}, keystones mixed`;
    }
    // Without a count: the page's own differs a little from the keystone's row
    // over all games, which stands above.
    return label;
}
