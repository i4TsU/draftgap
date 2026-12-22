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
- ThinMark and OffRoleMark: what qualifies a row.
- AnswersCell: the open picks of the other team the row's players win least
  against, for the contenders a list names.

What is shown follows the width of the table, not of the window (the team
sidebars take a fixed share of it): the rail and the thin mark always, the
off-role mark from 560px, the edge bars from 700px, the answers from 768px.
From 560px the champion's name is cut short before the table would scroll
sideways.

Words and sizes come from draft-evidence.ts.
*/
import { Icon } from "solid-heroicons";
import {
    arrowsRightLeft,
    exclamationTriangle,
    user,
    users,
} from "solid-heroicons/solid-mini";
import { For, JSX, Show, createMemo } from "solid-js";
import type { CounterExposure } from "@draftgap/core/src/draft/exposure";
import type {
    RoleLandscape,
    SuggestionStanding,
} from "@draftgap/core/src/draft/landscape";
import type { Suggestion } from "@draftgap/core/src/draft/suggestions";
import { getStats } from "@draftgap/core/src/draft/utils";
import { ROLES } from "@draftgap/core/src/models/Role";
import { useDataset } from "../../contexts/DatasetContext";
import { useUser } from "../../contexts/UserContext";
import { tooltip } from "../../directives/tooltip";
import { championName } from "../../utils/i18n";
import { ChampionIcon } from "../icons/ChampionIcon";
import { RoleIcon } from "../icons/roles/RoleIcon";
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
} from "./draft-evidence";
// eslint-disable-next-line
tooltip;

function useChampionName() {
    const { dataset } = useDataset();
    const { config } = useUser();
    return (championKey: string) =>
        championName(dataset()!.championData[championKey], config);
}

// Drawn inside a `relative` cell, at its right edge. Rows of one run join
// into a bracket: a tick closes it above its first row and below its last.
// A row on its own gets the rail without ticks.
export function ContentionRail(props: {
    standing: SuggestionStanding | undefined;
    landscape: RoleLandscape | undefined;
    run: RunPosition | undefined;
}) {
    const name = useChampionName();
    const opens = () => props.run === "start" || props.run === "single";
    const closes = () => props.run === "end" || props.run === "single";
    return (
        <Show when={props.landscape && props.run && props.standing}>
            {(standing) => (
                <span
                    class="absolute -top-px bottom-0 right-0 w-3"
                    data-contention={standing().tier}
                    data-run={props.run}
                    // @ts-ignore
                    use:tooltip={{
                        content: standingTitle(
                            standing(),
                            props.landscape!,
                            name(props.landscape!.leader.championKey),
                        ),
                        placement: "left",
                    }}
                >
                    <span
                        class="absolute right-0 w-2 border-r-2 border-neutral-500"
                        classList={{
                            "top-2.5": opens(),
                            "top-0": !opens(),
                            "bottom-2.5": closes(),
                            "bottom-0": !closes(),
                            "border-t-2": props.run === "start",
                            "border-b-2": props.run === "end",
                        }}
                    />
                    <Show when={standing().tier === "leader"}>
                        <span class="absolute right-[-3px] top-1/2 -mt-1 h-2 w-2 rounded-full bg-neutral-200 ring-2 ring-primary" />
                    </Show>
                </span>
            )}
        </Show>
    );
}

// Drawn left of the win rate without taking room: the numbers are narrower
// than their column's heading.
export function ThinMark(props: { suggestion: Suggestion }) {
    const name = useChampionName();
    return (
        <Show when={thinTermWarning(props.suggestion.evidence)}>
            {(thin) => (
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
            )}
        </Show>
    );
}

// The champion and its name, as ChampionCell draws them, with the off-role
// mark after the name. The name gives way first when the cell is too narrow.
export function CandidateCell(props: {
    suggestion: Suggestion;
    // Whether the row takes part in the comparison of its role.
    eligible: boolean;
}) {
    const name = useChampionName();
    return (
        <div class="flex gap-2 min-w-0">
            <ChampionIcon
                championKey={props.suggestion.championKey}
                size={36}
                class="shrink-0"
            />
            <span class="uppercase truncate">
                {name(props.suggestion.championKey)}
            </span>
            <Show when={props.eligible}>
                <OffRoleMark suggestion={props.suggestion} />
            </Show>
        </div>
    );
}

function OffRoleMark(props: { suggestion: Suggestion }) {
    const { dataset30Days } = useDataset();
    const name = useChampionName();
    const off = createMemo(() => {
        const share = props.suggestion.evidence?.roleShare;
        // Most rows are not off role; only those read the games per role.
        if (share === undefined || share >= 0.5 || !dataset30Days()) {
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
    });
    const text = () =>
        offRoleText(
            off()!,
            props.suggestion.role,
            name(props.suggestion.championKey),
        );

    return (
        <Show when={off()}>
            <span
                class="hidden @min-[560px]:inline-flex shrink-0 self-center items-center gap-1 ml-1 text-[10px] font-medium uppercase leading-4 tracking-wide text-neutral-500"
                data-off-role
                // @ts-ignore
                use:tooltip={{ content: text().title }}
            >
                {text().label}
                <RoleIcon role={off()!.mainRole} class="h-4 text-neutral-400" />
            </span>
        </Show>
    );
}

const EDGE_ICON: Record<EdgeTerm["key"], { path: JSX.Element }> = {
    own: user,
    matchups: arrowsRightLeft,
    duos: users,
};

const EDGE_SLOT = "w-10";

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
                        class="flex gap-1.5"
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
                    >
                        <For each={edgeTerms(standing())}>
                            {(term) => (
                                <span class={`${EDGE_SLOT} relative h-2`}>
                                    <span class="absolute inset-x-0 top-1/2 h-px bg-neutral-800" />
                                    <span
                                        class="absolute inset-y-0 rounded-[1px]"
                                        classList={{
                                            "bg-neutral-300": term.fraction > 0,
                                            "bg-neutral-500": term.fraction < 0,
                                        }}
                                        style={{
                                            left:
                                                term.fraction >= 0
                                                    ? "50%"
                                                    : `${50 + term.fraction * 50}%`,
                                            width: `${Math.abs(term.fraction) * 50}%`,
                                        }}
                                    />
                                    <span class="absolute -inset-y-1 left-1/2 w-px bg-neutral-600" />
                                </span>
                            )}
                        </For>
                    </div>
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
    const summary = createMemo(() =>
        props.exposures
            ? summarizeExposure(props.exposures, props.otherTeam, name)
            : null,
    );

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
                            <span class="text-[10px] font-medium uppercase leading-4 tracking-wide text-neutral-600">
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
