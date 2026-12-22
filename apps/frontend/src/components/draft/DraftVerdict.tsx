/*
The line above the suggestion table: how settled the pick is, per role.

- One role in the list (a role filter is set, or one role is left open): the
  verdict, a sentence that names the leader and the contenders, and a muted
  line about the list as a whole.
- Several roles: one chip per role with its verdict and its leader. A chip
  sets the role filter, which is where the contenders of that role are
  named. The chips wrap in the desktop layout and scroll sideways in the
  mobile one, where the table has little height to give.
- No list to compare (a full team, a role with one candidate): nothing.

The words come from draft-evidence.ts. The verdict is about a named champion
and is not the first row of the table; see the rules there.
*/
import { For, Show, createMemo } from "solid-js";
import type {
    RoleLandscape,
    SuggestionLandscape,
    SuggestionVerdict,
} from "@draftgap/core/src/draft/landscape";
import { suggestionKey } from "@draftgap/core/src/draft/landscape";
import type { Suggestion } from "@draftgap/core/src/draft/suggestions";
import { ROLES } from "@draftgap/core/src/models/Role";
import { useDataset } from "../../contexts/DatasetContext";
import { useDraft } from "../../contexts/DraftContext";
import { useDraftFilters } from "../../contexts/DraftFiltersContext";
import { useUser } from "../../contexts/UserContext";
import { tooltip } from "../../directives/tooltip";
import { championName } from "../../utils/i18n";
import { cn } from "../../utils/style";
import { ChampionIcon } from "../icons/ChampionIcon";
import { RoleIcon } from "../icons/roles/RoleIcon";
import {
    ROLE_WORD,
    VERDICT_TEXT,
    listSentence,
    plainText,
    shownFirstSentence,
    summarizeList,
    summarizeVerdict,
    verdictSentence,
    type TextPart,
} from "./draft-evidence";
// eslint-disable-next-line
tooltip;

// The same small tag LoLMix uses for the shape of a choice, with the draft's
// own three words. "clear" is the only one that is bright.
export function VerdictTag(props: {
    verdict: SuggestionVerdict;
    class?: string;
}) {
    return (
        <span
            class={cn(
                "rounded-sm border px-1 text-[10px] font-medium uppercase leading-4 tracking-wide whitespace-nowrap",
                props.verdict === "clear"
                    ? "border-neutral-400 text-neutral-100"
                    : "border-neutral-700 text-neutral-400",
                props.class,
            )}
        >
            {VERDICT_TEXT[props.verdict].label}
        </span>
    );
}

export function DraftVerdict(props: {
    landscape: SuggestionLandscape;
    suggestions: readonly Suggestion[];
    // Picks of both teams the list is compared against.
    visiblePicks: number;
}) {
    const { dataset } = useDataset();
    const { config } = useUser();
    const { selection } = useDraft();
    const { favouriteFilter, setRoleFilterByUser } = useDraftFilters();

    const name = (championKey: string) =>
        championName(dataset()!.championData[championKey], config);

    const roles = createMemo(() =>
        ROLES.flatMap((role) => props.landscape.byRole.get(role) ?? []),
    );

    const summary = (landscape: RoleLandscape) =>
        summarizeVerdict(
            landscape,
            props.suggestions.find(
                (suggestion) =>
                    suggestionKey(suggestion.championKey, suggestion.role) ===
                    suggestionKey(landscape.leader.championKey, landscape.role),
            )?.evidence?.roleShare,
        );

    const pool = (landscape: RoleLandscape) =>
        favouriteFilter()
            ? `${ROLE_WORD[landscape.role]} favourites`
            : `${ROLE_WORD[landscape.role]} candidates`;

    const Sentence = (sentenceProps: { parts: readonly TextPart[] }) => (
        <For each={sentenceProps.parts}>
            {(part) =>
                typeof part === "string" ? (
                    part
                ) : (
                    <span class="whitespace-nowrap text-neutral-100">
                        <ChampionIcon
                            championKey={part.championKey}
                            size={16}
                            class="inline-block align-[-3px] mr-1"
                        />
                        {name(part.championKey)}
                    </span>
                )
            }
        </For>
    );

    return (
        <Show when={roles().length > 0}>
            <div id="draft-verdict" class="mb-3 px-1">
                <Show
                    when={roles().length === 1 && roles()[0]}
                    fallback={
                        <div class="flex items-center gap-x-2 gap-y-1 overflow-x-auto lg:flex-wrap lg:overflow-visible">
                            <For each={roles()}>
                                {(landscape) => {
                                    const verdict = () => summary(landscape);
                                    const others = () =>
                                        landscape.contenders.length - 1;
                                    return (
                                        <button
                                            type="button"
                                            class="flex shrink-0 items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-neutral-200 enabled:hover:bg-neutral-800 transition-colors disabled:cursor-default"
                                            disabled={!selection.team}
                                            onClick={() =>
                                                setRoleFilterByUser(
                                                    landscape.role,
                                                )
                                            }
                                            // @ts-ignore
                                            use:tooltip={{
                                                content: (
                                                    <>
                                                        <span class="block">
                                                            {plainText(
                                                                verdictSentence(
                                                                    verdict(),
                                                                ),
                                                                name,
                                                            )}
                                                        </span>
                                                        <Show
                                                            when={
                                                                selection.team
                                                            }
                                                        >
                                                            <span class="block mt-1 text-neutral-400">
                                                                Click to show{" "}
                                                                {
                                                                    ROLE_WORD[
                                                                        landscape
                                                                            .role
                                                                    ]
                                                                }{" "}
                                                                only.
                                                            </span>
                                                        </Show>
                                                    </>
                                                ),
                                                placement: "bottom",
                                            }}
                                        >
                                            <RoleIcon
                                                role={landscape.role}
                                                class="h-4 text-neutral-400"
                                            />
                                            <VerdictTag
                                                verdict={landscape.verdict}
                                            />
                                            <ChampionIcon
                                                championKey={
                                                    landscape.leader.championKey
                                                }
                                                size={18}
                                            />
                                            <span class="uppercase text-base leading-none">
                                                {name(
                                                    landscape.leader
                                                        .championKey,
                                                )}
                                            </span>
                                            <Show when={others() > 0}>
                                                <span class="text-sm leading-none text-neutral-500">
                                                    +{others()}
                                                </span>
                                            </Show>
                                        </button>
                                    );
                                }}
                            </For>
                        </div>
                    }
                >
                    {(landscape) => {
                        const verdict = () => summary(landscape());
                        const list = () =>
                            listSentence(
                                summarizeList(landscape()),
                                pool(landscape()),
                                props.visiblePicks,
                            );
                        return (
                            <>
                                <div class="flex items-start gap-2">
                                    <span
                                        class="flex shrink-0 items-center gap-1.5 pt-0.5"
                                        // @ts-ignore
                                        use:tooltip={{
                                            content:
                                                VERDICT_TEXT[verdict().verdict]
                                                    .title,
                                            placement: "bottom",
                                        }}
                                    >
                                        <RoleIcon
                                            role={landscape().role}
                                            class="h-4 text-neutral-400"
                                        />
                                        <VerdictTag
                                            verdict={verdict().verdict}
                                        />
                                    </span>
                                    <p class="font-body text-sm text-neutral-400">
                                        <Sentence
                                            parts={verdictSentence(verdict())}
                                        />
                                        <Show when={verdict().shownFirst}>
                                            {" "}
                                            <Sentence
                                                parts={shownFirstSentence(
                                                    verdict(),
                                                )}
                                            />
                                        </Show>
                                    </p>
                                </div>
                                <p class="mt-1 font-body text-xs text-neutral-500">
                                    <span
                                        // @ts-ignore
                                        use:tooltip={{
                                            content: list().title,
                                            placement: "bottom",
                                        }}
                                    >
                                        {list().label}
                                    </span>
                                </p>
                            </>
                        );
                    }}
                </Show>
            </div>
        </Show>
    );
}
