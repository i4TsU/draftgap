/*
What a row of the suggestion table shows besides its win rate. Each part is
quiet and renders nothing when it has nothing to say:

- ContentionRail: a rail at the right of the win rate of every row that is in
  contention for its role, with a dot on the leader. Neighbouring rows join
  into one bracket, so the eye sees where the group ends in whatever order
  the table is in.
- EdgeCell: three small bars for the row's edge over its role's field (own
  win rate, matchups, duos, the order and icons of the Draft Analysis tab).
  A bar to the right is above the field, to the left below it.
- The thin mark (WinrateText) and OffRoleMark: what qualifies a row.
- AnswersCell: the open picks of the other team against which the row's
  players fall furthest short of what the two win rates predict, for the
  contenders a list names.

What is shown follows the width of the table, not of the window (the team
sidebars take a fixed share of it): tableLayout in draft-evidence.ts decides
it from the measured width. The rail and the thin mark take no room and are
always there. A narrow table shows nothing else and is as wide as it was.

The table makes every row it shows anew on each pick and as rows scroll into
view, so a row is kept to few elements: what is not shown is not made, the
bars are one element and the off-role mark is text. DraftTable also holds
the bars and the answers back for rows made while the table is scrolling.

Words and sizes come from draft-evidence.ts.
*/
import { Icon } from "solid-heroicons";
import {
    arrowsRightLeft,
    exclamationTriangle,
    user,
    users,
} from "solid-heroicons/solid-mini";
import { For, JSX, Show } from "solid-js";
import type { CounterExposure } from "@draftgap/core/src/draft/exposure";
import {
    MIN_LEADER_ROLE_SHARE,
    type RoleLandscape,
    type SuggestionStanding,
} from "@draftgap/core/src/draft/landscape";
import type { Suggestion } from "@draftgap/core/src/draft/suggestions";
import { getStats } from "@draftgap/core/src/draft/utils";
import { ROLES } from "@draftgap/core/src/models/Role";
import { useDataset } from "../../contexts/DatasetContext";
import { useUser } from "../../contexts/UserContext";
import { tooltip } from "../../directives/tooltip";
import { championName } from "../../utils/i18n";
import { cn } from "../../utils/style";
import { RatingText } from "../common/RatingText";
import { ChampionIcon } from "../icons/ChampionIcon";
import {
    edgeTerms,
    edgeTitle,
    offRole,
    offRoleText,
    standingTitle,
    summarizeExposure,
    thinTermTitle,
    thinTermWarning,
    type EdgeTerm,
    type RunPosition,
    type TableLayout,
} from "./draft-evidence";
// eslint-disable-next-line
tooltip;

function useChampionName() {
    const { dataset } = useDataset();
    const { config } = useUser();
    return (championKey: string) =>
        championName(dataset()!.championData[championKey], config);
}

// Drawn inside a `relative` cell, at its right edge, as one element. Rows of
// one run join into a bracket: a tick closes it above its first row and
// below its last. A row on its own gets the rail without ticks. The leader
// carries a dot.
export function ContentionRail(props: {
    standing: SuggestionStanding | undefined;
    landscape: RoleLandscape | undefined;
    run: RunPosition | undefined;
    pool: string;
    // Whether the cell leaves room for the rail. Without it the rail is
    // drawn in the gap to the next cell, clear of the number.
    room: boolean;
}) {
    const name = useChampionName();
    const opens = () => props.run === "start" || props.run === "single";
    const closes = () => props.run === "end" || props.run === "single";
    return (
        <Show when={props.landscape && props.run && props.standing}>
            {(standing) => (
                <span
                    class="absolute w-2 border-r-2 border-neutral-500"
                    classList={{
                        "right-0": props.room,
                        "-right-1": !props.room,
                        "top-2.5": opens(),
                        "-top-px": !opens(),
                        "bottom-2.5": closes(),
                        "bottom-0": !closes(),
                        "border-t-2": props.run === "start",
                        "border-b-2": props.run === "end",
                        "after:absolute after:right-[-5px] after:-mt-1 after:h-2 after:w-2 after:rounded-full after:bg-neutral-200 after:ring-2 after:ring-primary":
                            standing().tier === "leader",
                        // The dot sits at the middle of the row, which is
                        // not the middle of a rail that a tick cuts short.
                        "after:top-1/2": opens() === closes(),
                        "after:top-[calc(50%-5px)]": opens() && !closes(),
                        "after:top-[calc(50%+5px)]": !opens() && closes(),
                    }}
                    data-contention={standing().tier}
                    data-run={props.run}
                    // @ts-ignore
                    use:tooltip={{
                        content: standingTitle(
                            standing(),
                            props.landscape!,
                            name(props.landscape!.leader.championKey),
                            props.pool,
                        ),
                        placement: "left",
                    }}
                />
            )}
        </Show>
    );
}

// The win rate, with a mark at its left when a thin pair carries much of the
// row's margin of error. The mark takes no room: the numbers are narrower
// than their column's heading.
export function WinrateText(props: {
    suggestion: Suggestion;
    marked: boolean;
}) {
    const name = useChampionName();
    const rating = () => props.suggestion.draftResult.totalRating;
    return (
        <Show
            when={props.marked && thinTermWarning(props.suggestion.evidence)}
            fallback={<RatingText rating={rating()} />}
        >
            {(thin) => (
                <span class="relative">
                    <span
                        class="absolute right-full top-1/2 -translate-y-1/2 mr-1.5 inline-flex"
                        data-thin-term
                        // @ts-ignore
                        use:tooltip={{
                            content: thinTermTitle(
                                thin(),
                                name(thin().championKey),
                            ),
                            placement: "left",
                        }}
                    >
                        <Icon
                            path={exclamationTriangle}
                            class="w-4 h-4 text-yellow-500"
                        />
                    </span>
                    <RatingText rating={rating()} />
                </span>
            )}
        </Show>
    );
}

// The champion and its name, as ChampionCell draws them, with the off-role
// mark after the name.
export function CandidateCell(props: {
    suggestion: Suggestion;
    // Whether the row takes part in the comparison of its role.
    eligible: boolean;
    layout: TableLayout;
}) {
    const name = useChampionName();
    return (
        <div class="flex gap-2">
            <ChampionIcon
                championKey={props.suggestion.championKey}
                size={36}
            />
            <span
                class={cn("uppercase truncate", {
                    "max-w-[8.5rem]": props.layout.capName,
                })}
            >
                {name(props.suggestion.championKey)}
            </span>
            <Show when={props.eligible && props.layout.offRole !== "none"}>
                <OffRoleMark
                    suggestion={props.suggestion}
                    layout={props.layout}
                />
            </Show>
        </div>
    );
}

function OffRoleMark(props: { suggestion: Suggestion; layout: TableLayout }) {
    const { dataset30Days } = useDataset();
    const name = useChampionName();
    const off = () => {
        const share = props.suggestion.evidence?.roleShare;
        // Most rows are not off role; only those read the games per role.
        if (
            share === undefined ||
            share >= MIN_LEADER_ROLE_SHARE ||
            !dataset30Days()
        ) {
            return null;
        }
        return offRole(
            props.suggestion.role,
            share,
            ROLES.map(
                (role) =>
                    getStats(
                        dataset30Days()!,
                        props.suggestion.championKey,
                        role,
                    ).games,
            ),
        );
    };

    return (
        <Show when={off()}>
            {(found) => {
                const text = () =>
                    offRoleText(
                        found(),
                        props.suggestion.role,
                        name(props.suggestion.championKey),
                    );
                return (
                    <span
                        class="shrink-0 self-center ml-1 text-[10px] font-medium uppercase leading-4 tracking-wide text-neutral-500"
                        data-off-role
                        // @ts-ignore
                        use:tooltip={{ content: text().title }}
                    >
                        {props.layout.offRole === "word"
                            ? text().label
                            : text().short}
                    </span>
                );
            }}
        </Show>
    );
}

const EDGE_ICON: Record<EdgeTerm["key"], { path: JSX.Element }> = {
    own: user,
    matchups: arrowsRightLeft,
    duos: users,
};

// A bar's slot and the gap between slots, in rem: w-9 and gap-1.5, which the
// heading uses for its icons.
const EDGE_SLOT = "w-9";
const EDGE_SLOT_REM = 2.25;
const EDGE_GAP_REM = 0.375;

// The three bars of a row as the background of one element.
function edgeBarsBackground(terms: readonly EdgeTerm[]) {
    const layer = (colour: string, x: number, width: string, height: string) =>
        `linear-gradient(var(--color-neutral-${colour}), var(--color-neutral-${colour})) ${x}rem 50% / ${width} ${height} no-repeat`;
    const half = EDGE_SLOT_REM / 2;
    return terms
        .flatMap((term, i) => {
            const slot = i * (EDGE_SLOT_REM + EDGE_GAP_REM);
            const length = Math.abs(term.fraction) * half;
            return [
                // The centre: the average candidate of the role.
                layer("600", slot + half, "1px", "100%"),
                ...(length > 0
                    ? [
                          layer(
                              term.fraction > 0 ? "300" : "500",
                              slot + (term.fraction > 0 ? half : half - length),
                              `${length}rem`,
                              "0.5rem",
                          ),
                      ]
                    : []),
                layer("800", slot, `${EDGE_SLOT_REM}rem`, "1px"),
            ];
        })
        .join(", ");
}

export function EdgeHeader() {
    return (
        <div
            class="flex gap-1.5"
            // @ts-ignore
            use:tooltip={{
                content:
                    "Why a row is where it is: its edge over the average candidate of its role, split into the champion's own win rate, its matchups against the enemies picked and its duos with the allies picked. A bar to the right is above the average, to the left below it.",
                placement: "bottom",
            }}
        >
            <For each={["own", "matchups", "duos"] as const}>
                {(key) => (
                    <span class={`${EDGE_SLOT} flex justify-center`}>
                        <Icon
                            path={EDGE_ICON[key]}
                            class="w-4 h-4 text-neutral-400"
                        />
                    </span>
                )}
            </For>
        </div>
    );
}

export function EdgeCell(props: {
    suggestion: Suggestion;
    standing: SuggestionStanding | undefined;
    pool: string;
}) {
    const name = useChampionName();
    return (
        <Show when={props.standing}>
            {(standing) => {
                const title = () =>
                    edgeTitle(
                        standing(),
                        name(props.suggestion.championKey),
                        props.pool,
                    );
                return (
                    <div
                        class="h-4 w-[7.5rem]"
                        style={{
                            background: edgeBarsBackground(
                                edgeTerms(standing()),
                            ),
                        }}
                        data-edge
                        // @ts-ignore
                        use:tooltip={{
                            content: (
                                <>
                                    <span class="block">{title().heading}</span>
                                    <span class="mt-1 grid grid-cols-[auto_1fr_auto] items-center gap-x-2 text-neutral-300">
                                        <For each={title().rows}>
                                            {(row) => (
                                                <>
                                                    <Icon
                                                        path={
                                                            EDGE_ICON[row.key]
                                                        }
                                                        class="w-4 h-4 text-neutral-400"
                                                    />
                                                    <span>{row.label}</span>
                                                    <span
                                                        class="pl-2 text-right"
                                                        style={{
                                                            "font-variant-numeric":
                                                                "tabular-nums",
                                                        }}
                                                    >
                                                        {row.value}
                                                    </span>
                                                </>
                                            )}
                                        </For>
                                    </span>
                                </>
                            ),
                            placement: "left",
                        }}
                    />
                );
            }}
        </Show>
    );
}

export function AnswersCell(props: {
    // Undefined for a row that does not show its exposure.
    exposures: readonly CounterExposure[] | undefined;
    otherTeam: string;
    championKey: string;
}) {
    const name = useChampionName();
    const summary = () =>
        props.exposures
            ? summarizeExposure(props.exposures, props.otherTeam, name)
            : null;

    return (
        <Show when={summary()}>
            {(exposure) => (
                <div
                    class="flex items-center gap-1"
                    data-answers={exposure().status}
                    // @ts-ignore
                    use:tooltip={{
                        content: (
                            <>
                                <span class="block">
                                    {name(props.championKey)} against the picks{" "}
                                    {props.otherTeam} still has open in lane
                                </span>
                                <For each={exposure().lines}>
                                    {(line) => (
                                        <span class="block mt-1 text-neutral-300">
                                            {line.text}
                                        </span>
                                    )}
                                </For>
                                <span class="block mt-1 text-neutral-400">
                                    {exposure().note}
                                </span>
                            </>
                        ),
                        placement: "left",
                    }}
                >
                    <Show
                        when={exposure().answers.length > 0}
                        fallback={
                            <span class="text-[10px] font-medium uppercase leading-4 tracking-wide text-neutral-500">
                                {exposure().status === "ok"
                                    ? "none stand out"
                                    : "not enough data"}
                            </span>
                        }
                    >
                        <For each={exposure().answers}>
                            {(answer) => (
                                <ChampionIcon
                                    championKey={answer.championKey}
                                    size={24}
                                    class="opacity-80"
                                />
                            )}
                        </For>
                    </Show>
                </div>
            )}
        </Show>
    );
}
