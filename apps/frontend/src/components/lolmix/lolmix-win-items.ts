import type {
    LolmixWinBuild,
    LolmixWinItemRow,
    LolmixWinMatchup,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import { formatLolmixCount } from "./lolmix-display";
import {
    LOLMIX_WIN_DECISION_LABEL,
    LOLMIX_WIN_TAIL_MIN_ROWS,
    formatLolmixWinGames,
    formatLolmixWinRate,
    isLolmixWinUnderCutoff,
    lolmixWinAxis,
    lolmixWinAxisMark,
    lolmixWinCutoffLabel,
    lolmixWinCutoffText,
    lolmixWinEnemyName,
    lolmixWinExact,
    lolmixWinIcon,
    lolmixWinMarkTag,
    lolmixWinNumber,
    lolmixWinRowShare,
    type LolmixWinAxis,
    type LolmixWinAxisMark,
    type LolmixWinContext,
    type LolmixWinIcon,
    type LolmixWinNumber,
    type LolmixWinTag,
} from "./lolmix-win";

// "All items": every completed item, whatever the slot, in the games against
// this lobby. Both differences compare an item with the average of the slots it
// was bought in, so one that comes late in won games is not on top for that.
//
// The number against the lobby comes first and orders the rows, as the server
// sends them. The one over all games stands beside it: it has many times the
// games, and what an item does changes little from enemy to enemy.

export type LolmixWinItemEnemy = {
    slot: string;
    enemy: string;
    // The item's difference in the games against that enemy.
    diff: LolmixWinNumber | undefined;
    gamesText: string | undefined;
    // Outside its margin from what the item does in the other games.
    moved: "up" | "down" | undefined;
    title: string;
};

export type LolmixWinItemModel = {
    key: string;
    name: string;
    icon: LolmixWinIcon;
    // The games against this lobby. Before an enemy is known, and for an item
    // nobody had against them, all three are undefined.
    lobby: LolmixWinNumber | undefined;
    lobbyGamesText: string | undefined;
    lobbyWrText: string | undefined;
    // All games.
    all: LolmixWinNumber;
    gamesText: string;
    wrText: string;
    shareText: string | undefined;
    // Under a cutoff, or only bought when ahead: quieter, never hidden.
    dim: boolean;
    // Part of the long tail that folds behind one control.
    tail: boolean;
    inBuild: boolean;
    tags: LolmixWinTag[];
    axis: LolmixWinAxisMark | undefined;
    enemies: LolmixWinItemEnemy[];
    title: string;
};

export type LolmixWinItemsModel = {
    // At least one enemy's page is in the numbers.
    hasLobby: boolean;
    // "Lobby", or "Diff" without one: the number the rows are ordered by.
    mainLabel: string;
    mainTitle: string;
    allTitle: string;
    headText: string;
    rows: LolmixWinItemModel[];
    axis: LolmixWinAxis;
    tailCount: number;
    tailLabel: string | undefined;
    cutText: string | undefined;
    note: string | undefined;
};

const SLOT_TEXT = "the average of its slot";

function itemEnemy(
    entry: LolmixWinMatchup,
    ctx: LolmixWinContext,
): LolmixWinItemEnemy {
    const enemy = lolmixWinEnemyName(entry, ctx);
    const diff =
        entry.diff === undefined
            ? undefined
            : lolmixWinNumber(entry.diff, undefined);
    const shift = lolmixWinNumber(entry.shift, entry.margin);
    return {
        slot: entry.slot,
        enemy,
        diff,
        gamesText:
            entry.n === undefined ? undefined : formatLolmixWinGames(entry.n),
        moved:
            entry.notable && shift.direction !== "flat"
                ? shift.direction
                : undefined,
        title: [
            `vs ${enemy}: ${entry.diff === undefined ? "" : `${lolmixWinExact(entry.diff, undefined)} points against ${SLOT_TEXT}`}`,
            entry.n === undefined
                ? undefined
                : `${formatLolmixCount(entry.n)} games`,
            `${lolmixWinExact(entry.shift, entry.margin)} compared with the other games${entry.notable ? ", outside its margin" : ""}`,
            entry.low_sample ? "low sample" : undefined,
        ]
            .filter(Boolean)
            .join(" · "),
    };
}

function rowTags(
    row: LolmixWinItemRow,
    lobbyLow: boolean,
    step: string | undefined,
    ctx: LolmixWinContext,
): LolmixWinTag[] {
    const tags: LolmixWinTag[] = [];
    if (step) {
        tags.push({
            kind: "pick",
            label: step,
            title: `The build above has it as ${step.toLowerCase()}.`,
        });
    }
    const label =
        lolmixWinCutoffLabel(row, ctx) ?? (lobbyLow ? "low sample" : undefined);
    if (label) {
        tags.push({
            kind: "low-sample",
            label,
            title: row.low_sample
                ? `Under ${formatLolmixCount(ctx.floor)} games: the margin is wide.`
                : row.low_share
                  ? `Bought in ${label} of these games.`
                  : `Under ${formatLolmixCount(ctx.floor)} games against this lobby: the margin is wide.`,
        });
    }
    return [
        ...tags,
        ...row.marks.map((mark) => lolmixWinMarkTag(mark, "item_1")),
    ];
}

export function lolmixWinItems(
    block: LolmixWinTables,
    build: LolmixWinBuild | undefined,
    ctx: LolmixWinContext,
): LolmixWinItemsModel | undefined {
    const items = block.items;
    if (!items) return;
    const hasLobby = items.enemies > 0;
    // While an answer is on its way an item can be in two steps: where the
    // player just put it, and where it was. The player's step counts then, and
    // of two the earlier.
    const inBuild = new Map<string, string>();
    for (const chosen of [true, false]) {
        for (const step of build?.steps ?? []) {
            if (
                step.decision.startsWith("item_") &&
                (step.chosen ?? false) === chosen &&
                !inBuild.has(step.pick.key)
            ) {
                inBuild.set(
                    step.pick.key,
                    LOLMIX_WIN_DECISION_LABEL[step.decision],
                );
            }
        }
    }
    const isLow = (row: LolmixWinItemRow) =>
        isLolmixWinUnderCutoff(row) ||
        (hasLobby && row.lobby_low_sample !== false);
    // The number a row is ordered by.
    const main = (row: LolmixWinItemRow) =>
        hasLobby
            ? { diff: row.lobby_diff, margin: row.lobby_margin }
            : { diff: row.diff, margin: row.margin };
    const axis = lolmixWinAxis(
        items.rows.flatMap((row) => {
            const { diff, margin } = main(row);
            return diff === undefined
                ? []
                : [
                      {
                          diff,
                          margin,
                          scale: !isLow(row) && row.marks.length === 0,
                      },
                  ];
        }),
    );
    // Few games against the lobby alone fold nothing: on a champion few people
    // play that would be every row.
    const inTail = (row: LolmixWinItemRow) =>
        isLolmixWinUnderCutoff(row) && !inBuild.has(row.key);
    const tailCount = items.rows.filter(inTail).length;
    const folds =
        tailCount >= LOLMIX_WIN_TAIL_MIN_ROWS && tailCount < items.rows.length;

    const rows = items.rows.map((row): LolmixWinItemModel => {
        const icon = lolmixWinIcon("item", row.ids[0] ?? 0, ctx);
        const { diff, margin } = main(row);
        const lobby =
            hasLobby && row.lobby_diff !== undefined
                ? lolmixWinNumber(row.lobby_diff, row.lobby_margin)
                : undefined;
        const share = lolmixWinRowShare(row, ctx);
        return {
            key: row.key,
            name: icon.name,
            icon,
            lobby,
            lobbyGamesText:
                lobby && row.lobby_n !== undefined
                    ? formatLolmixWinGames(row.lobby_n)
                    : undefined,
            lobbyWrText:
                lobby && row.lobby_wr !== undefined
                    ? formatLolmixWinRate(row.lobby_wr)
                    : undefined,
            all: lolmixWinNumber(row.diff, row.margin),
            gamesText: formatLolmixWinGames(row.n),
            wrText: formatLolmixWinRate(row.wr),
            shareText: share,
            dim: isLow(row) || row.marks.length > 0,
            tail: folds && inTail(row),
            inBuild: inBuild.has(row.key),
            tags: rowTags(
                row,
                hasLobby && row.lobby_low_sample !== false,
                inBuild.get(row.key),
                ctx,
            ),
            axis:
                diff === undefined
                    ? undefined
                    : lolmixWinAxisMark(axis, diff, margin),
            enemies: row.vs.map((entry) => itemEnemy(entry, ctx)),
            title: [
                icon.name,
                lobby && row.lobby_diff !== undefined
                    ? `Against this lobby: ${lolmixWinExact(row.lobby_diff, row.lobby_margin)} points against ${SLOT_TEXT}${row.lobby_n === undefined ? "" : `, ${formatLolmixCount(row.lobby_n)} games`}${row.lobby_wr === undefined ? "" : `, ${formatLolmixWinRate(row.lobby_wr)} win rate`}`
                    : undefined,
                `All ${ctx.championName} games: ${lolmixWinExact(row.diff, row.margin)} points, ${formatLolmixCount(row.n)} games, ${formatLolmixWinRate(row.wr)} win rate${share ? `, bought in ${share} of them` : ""}`,
                row.minute === undefined
                    ? undefined
                    : `Finished at minute ${Math.round(row.minute)} on average`,
            ]
                .filter(Boolean)
                .join("\n"),
        };
    });

    const enemies = `${items.enemies} ${items.enemies === 1 ? "enemy" : "enemies"}`;
    return {
        hasLobby,
        mainLabel: hasLobby ? "Lobby" : "Diff",
        mainTitle: hasLobby
            ? `Win-rate difference in points against ${SLOT_TEXT}, in the games against any of these ${enemies}, with its 95% margin. The rows are in this order.`
            : `Win-rate difference in points against ${SLOT_TEXT}, over all ${ctx.championName} games, with its 95% margin.`,
        allTitle: `The same difference over all ${ctx.championName} games.`,
        headText: `any slot, each against ${SLOT_TEXT}${hasLobby ? ` · games against ${enemies}` : ""}`,
        rows,
        axis,
        tailCount: folds ? tailCount : 0,
        tailLabel: folds
            ? `${tailCount} more with under ${lolmixWinCutoffText(ctx, "or")}`
            : undefined,
        cutText:
            items.rows_cut > 0
                ? `${items.rows_cut} rarely bought ${items.rows_cut === 1 ? "item is" : "items are"} not listed`
                : undefined,
        note: hasLobby
            ? "What an item does changes little from enemy to enemy, usually by less than half a point. Where Lobby and All games are further apart than that, it is mostly chance."
            : undefined,
    };
}
