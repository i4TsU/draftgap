import type {
    LolmixWinBuild,
    LolmixWinDecision,
    LolmixWinRow,
    LolmixWinStep,
    LolmixWinTables,
    LolmixWinView,
} from "../../api/lolmix-win-tables";
import {
    LOLMIX_WIN_DECISION_LABEL,
    formatLolmixWinGames,
    formatLolmixWinShare,
    lolmixWinBaselineText,
    lolmixWinNumber,
    lolmixWinPickReason,
    lolmixWinRowIdentity,
    lolmixWinRowTitle,
    lolmixWinTableFor,
    lolmixWinTableId,
    lolmixWinView,
    lolmixWinViewLabel,
    lolmixWinViewTable,
    type LolmixWinContext,
    type LolmixWinIcon,
    type LolmixWinNumber,
    type LolmixWinTableModel,
} from "./lolmix-win";

// The build steps of the win-rate panel, ready to draw: one row per decision
// in play order, with what the build takes, the rows tied with it and the most
// picked one.
//
// The rules:
//  - The pick's reason says why it is taken. The pick of a table without one row
//    above the games floor is only the most played row of few games; it is
//    `thin` and drawn quiet.
//  - A step whose numbers come from a first-item page says so (`mixedText`),
//    because that page mixes all keystones.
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
    lowSample: boolean;
    tied: boolean;
    mostPicked: boolean;
    title: string;
};

export type LolmixWinStepModel = {
    decision: LolmixWinDecision;
    // "Second item"
    label: string;
    viewKey: string;
    // The disclosure key of its full table.
    tableId: string;
    pick: LolmixWinStepOption;
    // No row above the games floor: the most played of few games.
    thin: boolean;
    // Why the pick is taken: "wins most", "tied · most played", with
    // "most picked" when it is that of the whole table.
    reason: { text: string; title: string };
    // Smaller, beside the pick: the tied rows, then the most picked one.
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
        const tied = [table.top, ...table.close]
            .filter((key) => key !== pick.key)
            .map(rowOf)
            .filter((row): row is NonNullable<typeof row> => !!row);
        const close = table.close.length > 0 ? tied.slice(0, 3) : [];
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
    marks: { tied: boolean; mostPicked: boolean },
    ctx: LolmixWinContext,
): LolmixWinStepOption {
    const identity = lolmixWinRowIdentity(step.decision, row, ctx);
    return {
        key: row.key,
        name: identity.name,
        icons: identity.icons,
        skills: SKILL_DECISIONS.includes(step.decision),
        diff: lolmixWinNumber(row.diff, row.margin),
        gamesText: formatLolmixWinGames(row.n),
        shareText: formatLolmixWinShare(row.share),
        lowSample: row.low_sample,
        ...marks,
        title: [
            lolmixWinRowTitle(identity.name, row, baselineText, undefined),
            marks.tied ? "tied with the row taken" : undefined,
            marks.mostPicked ? "most picked" : undefined,
            row.low_sample ? "low sample" : undefined,
        ]
            .filter(Boolean)
            .join(" · "),
    };
}

// In a step every pick is what the build takes, so the reason is plain text
// and no tag. "most picked" of the whole table includes "most played" of the
// tied rows.
function reasonOf(
    step: LolmixWinStep,
    mostPicked: boolean,
    ctx: LolmixWinContext,
) {
    const { label, text } = lolmixWinPickReason(step.pick_reason, ctx.floor);
    const plain = !mostPicked || step.pick_reason === "no_row_above_floor";
    return {
        text: plain
            ? label
            : step.pick_reason === "tied_most_games"
              ? "tied · most picked"
              : `${label} · most picked`,
        title: text,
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

export function lolmixWinSteps(
    block: LolmixWinTables,
    build: LolmixWinBuild | undefined,
    ctx: LolmixWinContext,
): LolmixWinStepModel[] {
    const list = lolmixWinStepList(block, build);
    return list.map((step, index): LolmixWinStepModel => {
        const view = lolmixWinView(block, step.view);
        const table = lolmixWinViewTable(view, step.decision);
        const baselineText =
            view && table ? lolmixWinBaselineText(table, view, ctx) : "";
        // `most_picked` is sent only when it is neither the pick nor tied;
        // otherwise it is the one of those with the most games.
        const mostPicked = step.most_picked
            ? step.most_picked.key
            : [step.pick, ...step.close].reduce((most, row) =>
                  row.n > most.n ? row : most,
              ).key;
        const option = (row: LolmixWinRow, tied: boolean) =>
            stepOption(
                step,
                row,
                baselineText,
                { tied, mostPicked: row.key === mostPicked },
                ctx,
            );
        const thin = step.pick_reason === "no_row_above_floor";
        const pick = option(step.pick, false);
        const mixedText =
            view?.kind === "first_item"
                ? lolmixWinViewLabel(view, ctx)
                : undefined;
        const viewText = view ? lolmixWinViewLabel(view, ctx) : undefined;
        return {
            decision: step.decision,
            label: LOLMIX_WIN_DECISION_LABEL[step.decision],
            viewKey: step.view,
            tableId: lolmixWinTableId(step.view, step.decision),
            pick,
            thin,
            reason: reasonOf(step, pick.mostPicked, ctx),
            others: [
                ...step.close.map((row) => option(row, true)),
                ...(step.most_picked ? [option(step.most_picked, false)] : []),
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
                `${LOLMIX_WIN_DECISION_LABEL[step.decision]}${viewText ? `, ${viewText}` : ""}. ${lolmixWinPickReason(step.pick_reason, ctx.floor).text}`,
                pick.title,
                "Click for every row.",
            ].join("\n"),
        };
    });
}

/**
 * The full table behind a step. In a later slot a build can take another row
 * than the table does: an item it already holds, or one the game does not
 * allow beside it, is not an option there. The tags then follow the build, and
 * a line says why.
 */
export function lolmixWinTableOfStep(
    block: LolmixWinTables,
    viewKey: string,
    decision: LolmixWinDecision,
    build: LolmixWinBuild | undefined,
    ctx: LolmixWinContext,
): LolmixWinTableModel | undefined {
    const model = lolmixWinTableFor(block, viewKey, decision, ctx);
    const index =
        build?.steps.findIndex(
            (step) => step.view === viewKey && step.decision === decision,
        ) ?? -1;
    const step = build?.steps[index];
    if (!model || !build || !step) return model;
    const own = model.rows.find((row) => row.picked);
    const taken = model.rows.find((row) => row.key === step.pick.key);
    if (!own || !taken || own === taken) return model;

    const held = build.steps
        .slice(0, index)
        .some((earlier) => earlier.pick.key === own.key);
    const why = held
        ? "it is already in the build"
        : "the game does not allow it beside an item the build already has";
    return {
        ...model,
        note: `The build does not take ${own.name} here: ${why}. It takes ${taken.name}, the next by the same rule.`,
        rows: model.rows.map((row) => {
            if (row === own) {
                return {
                    ...row,
                    picked: false,
                    tags: row.tags.map((tag) =>
                        tag.kind === "pick"
                            ? {
                                  kind: "tied" as const,
                                  label: held
                                      ? "already in the build"
                                      : tag.label,
                                  title: `The table's own pick. The build does not take it here: ${why}.`,
                              }
                            : tag,
                    ),
                };
            }
            if (row !== taken) return row;
            return {
                ...row,
                picked: true,
                tail: false,
                tags: [
                    {
                        kind: "pick" as const,
                        label: "in the build",
                        title: `The build takes this row. ${lolmixWinPickReason(step.pick_reason, ctx.floor).text} Items the build already has do not count.`,
                    },
                    ...row.tags,
                ],
            };
        }),
    };
}

/** "Arcane Comet games (198k)": the games of a step without a note of its own. */
export function lolmixWinStepsSource(
    view: LolmixWinView | undefined,
    ctx: LolmixWinContext,
) {
    if (!view) return;
    const label = lolmixWinViewLabel(view, ctx);
    if (view.kind === "all") {
        return `${label}, keystones mixed`;
    }
    return view.games === undefined
        ? label
        : `${label} (${formatLolmixWinGames(view.games)})`;
}
