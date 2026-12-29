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
} from "./lolmix-win";

// The build steps of the win-rate panel, ready to draw: one row per decision
// in play order, with what the build takes, the rows tied with it and the most
// picked one.
//
// The rules:
//  - The pick's reason says why it is taken. The pick of a table without one row
//    above the cutoff is only the most picked of its rows; it is `thin` and
//    drawn quiet.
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
    underCutoff: boolean;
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
    // No row above the cutoff: only the most picked one.
    thin: boolean;
    // Why the pick is taken: "wins most", "tied · more games", with
    // "most picked" when it is that of the whole table.
    reason: { text: string; title: string };
    // The options of the step's table, small; undefined when the pick is the
    // only one.
    strip: LolmixWinStrip | undefined;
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

const HELD_TEXT =
    "Items the build already has, or that the game does not allow beside them, do not count.";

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
        shareText: lolmixWinRowShare(row, ctx),
        underCutoff: isLolmixWinUnderCutoff(row),
        ...marks,
        title: [
            lolmixWinRowTitle(identity.name, row, baselineText, undefined, ctx),
            marks.tied ? "tied with the row taken" : undefined,
            marks.mostPicked ? "most picked" : undefined,
            lolmixWinCutoffLabel(row, ctx),
        ]
            .filter(Boolean)
            .join(" · "),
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
        text:
            mostPicked && !label.includes("most picked")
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

// The rows of the table a step cannot take, for its strip: items the build
// already has, and the table's own pick when the step takes another row. When
// the server says that no option, or only the pick, is above the cutoff, the
// other rows above it are none either: the game does not allow them here.
function rowsWithoutOption(
    step: LolmixWinStep,
    table: LolmixWinTable,
    earlier: readonly LolmixWinStep[],
    held: boolean,
) {
    const alone =
        step.pick_reason === "no_row_above_floor" ||
        step.pick_reason === "only_option";
    return new Set([
        ...earlier.map((other) => other.pick.key),
        ...(held && table.top ? [table.top] : []),
        ...(alone
            ? table.rows
                  .filter(
                      (row) =>
                          !isLolmixWinUnderCutoff(row) &&
                          row.key !== step.pick.key,
                  )
                  .map((row) => row.key)
            : []),
    ]);
}

export function lolmixWinSteps(
    block: LolmixWinTables,
    build: LolmixWinBuild | undefined,
    ctx: LolmixWinContext,
    // The only decisions to show, when given (champ select).
    only?: readonly LolmixWinDecision[],
): LolmixWinStepModel[] {
    const list = lolmixWinStepList(block, build);
    const steps = list.map((step, index): LolmixWinStepModel => {
        const view = lolmixWinView(block, step.view);
        const table = lolmixWinViewTable(view, step.decision);
        const baselineText =
            view && table ? lolmixWinBaselineText(table, view, ctx) : "";
        const mostPicked = mostPickedKey(step);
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
        // The table's highest row is neither the pick nor one of its ties.
        const held =
            table?.top !== undefined &&
            ![step.pick, ...step.close].some((row) => row.key === table.top);
        const reason = reasonOf(step, pick.mostPicked, held, ctx);
        return {
            decision: step.decision,
            label: LOLMIX_WIN_DECISION_LABEL[step.decision],
            viewKey: step.view,
            tableId: lolmixWinTableId(step.view, step.decision),
            pick,
            thin,
            reason,
            strip: table
                ? lolmixWinStrip(
                      table,
                      step.pick.key,
                      // Without a build no step knows the others.
                      build
                          ? rowsWithoutOption(
                                step,
                                table,
                                list.slice(0, index),
                                held,
                            )
                          : undefined,
                  )
                : undefined,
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
                `${LOLMIX_WIN_DECISION_LABEL[step.decision]}${viewText ? `, ${viewText}` : ""}. ${reason.title}`,
                pick.title,
                "Click for every row.",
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

// The pick is the same, but the table ranks it against an item the build
// already has. The step does not, so the pick's tag says what the step says
// and the held row what it is.
function withoutHeldRows(
    model: LolmixWinTableModel,
    step: LolmixWinStep,
    earlier: ReadonlySet<string>,
    ctx: LolmixWinContext,
): LolmixWinTableModel {
    const compared = (tag: { kind: string }) =>
        tag.kind === "tied" || tag.kind === "most-picked";
    const isHeld = (row: LolmixWinTableModel["rows"][number]) =>
        !row.picked && earlier.has(row.key) && row.tags.some(compared);
    if (!model.rows.some(isHeld)) {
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
            if (isHeld(row)) {
                return {
                    ...row,
                    tags: [
                        {
                            kind: "tied" as const,
                            label: "already in the build",
                            title: "The build has this item by now, so it is no option here.",
                        },
                        ...row.tags.filter((tag) => !compared(tag)),
                    ],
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
                        (tag) => tag.kind !== "pick" && !compared(tag),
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
    if (own.key === step.pick.key) {
        const earlier = new Set(
            build.steps.slice(0, index).map((other) => other.pick.key),
        );
        return withoutHeldRows(
            lolmixWinTableModel(table, view, ctx),
            step,
            earlier,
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
