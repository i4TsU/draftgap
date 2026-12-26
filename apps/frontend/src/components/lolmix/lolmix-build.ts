import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import type {
    LolmixAnalyzeResponse,
    LolmixRecommendationEntry,
    LolmixRecommendationSection,
} from "../../api/lolmix-api";
import type {
    LolmixBuildPlan,
    LolmixPlanHighlight,
} from "../../api/lolmix-build-plan";
import {
    lolmixBootsNote,
    lolmixLobbyView,
    lolmixOptionKey,
    lolmixSkillSlots,
    type LolmixBuildBootsNote,
    type LolmixBuildLobbyChange,
    type LolmixBuildLobbyView,
} from "./lolmix-build-lobby";
import type { LolmixContrast, LolmixShape } from "./lolmix-evidence";
import {
    LOLMIX_PSEUDO_BOOT_IDS,
    lolmixLaneLabel,
    lolmixSkillEarlyKey,
} from "./lolmix-display";

// View model for the build card. It reads the server's `build_plan` when
// present ("plan") and otherwise derives a popularity-first plan from the
// legacy sections ("fallback"). Names and icons come from the dataset.
//
// What the plan says beyond its picks (how a choice is spread, points worth a
// second look, what this lobby changes) is optional everywhere: a plan from an
// older server, and most plans from a new one, leave those fields empty and
// the card renders nothing for them. What the five enemies change is worked
// out in lolmix-build-lobby.ts.

export type LolmixBuildSkillSlot = "Q" | "W" | "E" | "R";
export type LolmixBuildWrFlag = "higher" | "lower";

export type LolmixBuildItem = {
    id: number;
    name: string;
    iconUrl: string | undefined;
};

export type LolmixBuildSpell = {
    id: number;
    name: string;
    iconUrl: string | undefined;
};

export type LolmixBuildStats = {
    // Plan: 0-1 share within the slot. Fallback: 0-1 share of all games.
    share: number | undefined;
    wr: number | undefined;
    n: number | undefined;
    wrDelta: number | undefined;
    // Set only when the win-rate gap goes beyond the usual spread for this
    // kind of decision (plan only).
    wrFlag: LolmixBuildWrFlag | undefined;
    // Set on the one or two options whose results and popularity point in
    // different directions. It restates the flag, so it is shown as the words
    // of that mark and never as a second remark.
    contrast?: LolmixContrast;
};

export type LolmixBuildSpread = {
    shape?: LolmixShape;
};

export type LolmixBuildItemOption = LolmixBuildStats & {
    items: LolmixBuildItem[];
    minute: number | undefined;
};

export type LolmixBuildSpellOption = LolmixBuildStats & {
    spellIds: number[];
    spells: LolmixBuildSpell[];
};

export type LolmixBuildSkillOption = LolmixBuildStats & {
    sequence: LolmixBuildSkillSlot[];
};

export type LolmixBuildEnemy = {
    slot: string;
    slotLabel: string;
    championId: number | undefined;
    // Dataset champion key when known, for ChampionIcon.
    championKey: string | undefined;
    name: string;
};

export type LolmixBuildChoice<T> = LolmixBuildSpread & {
    pick: T;
    alternatives: T[];
    // Set when an automatic matchup swap replaced the base pick.
    pickedFor: LolmixBuildEnemy | undefined;
    // An option worth a second look that is too rare to be an alternative.
    rare?: T;
    // Another option leads once all known enemies are counted.
    lobby?: LolmixBuildLobbyChange;
};

export type LolmixBuildSkillChoice =
    LolmixBuildChoice<LolmixBuildSkillOption> & {
        // The one other order worth its space beside the pick.
        shown?: LolmixBuildSkillOption;
    };

export type LolmixBuildBoots = LolmixBuildChoice<LolmixBuildItemOption> & {
    note?: LolmixBuildBootsNote;
};

// The second completed item among games that opened with `first`.
export type LolmixBuildSecondItem = LolmixBuildChoice<LolmixBuildItemOption> & {
    first: LolmixBuildItem[];
    title: string;
};

export type LolmixBuildPathItem = LolmixBuildItem & {
    minute: number | undefined;
    isBoots: boolean;
};

export type LolmixBuildCore = LolmixBuildStats &
    LolmixBuildSpread & {
        // The two non-boots core items in their usual order.
        items: LolmixBuildItem[];
        minutes: (number | undefined)[];
        // 1-3 when boots usually come within the first three items.
        bootsPosition: number | undefined;
        // Most common ordered first three items including boots.
        path: LolmixBuildPathItem[];
        pathShare: number | undefined;
    };

export type LolmixBuildLaterSlot = LolmixBuildSpread & {
    slot: number;
    minute: number | undefined;
    options: LolmixBuildItemOption[];
};

export type LolmixBuildAdaptation = {
    section: string;
    sectionLabel: string;
    enemy: LolmixBuildEnemy;
    kind: "swap" | "more" | "less";
    applied: boolean;
    items: LolmixBuildItem[];
    spells: LolmixBuildSpell[];
    sequence: LolmixBuildSkillSlot[];
    label: string;
    // "more common vs Zed", "top pick vs Zed", "less common vs Zed".
    text: string;
    shareFrom: number;
    shareTo: number;
    n: number | undefined;
    slotGames: number | undefined;
    // Change in the option's win-rate gap to the other choices, matchup vs
    // overall (fraction). The signal is set only when that change is real.
    wrSignal: "better" | "worse" | undefined;
    wrDid: number | undefined;
    // The option's share once all known enemies are counted.
    lobbyShare?: number;
    // The shares are from other games than those of the decision's own row, so
    // the card leaves them to the tooltip.
    otherPopulation?: boolean;
};

export type LolmixBuildView = {
    source: "plan" | "fallback";
    shareBasis: "slot" | "games";
    championId: number;
    championName: string;
    lane: string;
    games: number | undefined;
    enemiesKnown: number;
    enemiesTotal: number;
    enemiesLabel: string;
    summoners: LolmixBuildChoice<LolmixBuildSpellOption> | undefined;
    // Recommended summoner pair as spell keys (e.g. [4, 14]).
    summonerSpellIds: number[] | undefined;
    skills: {
        start: LolmixBuildSkillChoice | undefined;
        maxOrder: LolmixBuildSkillChoice | undefined;
        // Level 1-6 skill sequence and max order of the recommendation.
        sequence: LolmixBuildSkillSlot[] | undefined;
        maxOrderSequence: LolmixBuildSkillSlot[] | undefined;
    };
    starter: LolmixBuildChoice<LolmixBuildItemOption> | undefined;
    boots: LolmixBuildBoots | undefined;
    core: LolmixBuildCore | undefined;
    // Why the plan has no core: "boots_unknown" when the boots table was
    // missing, so boots could not be told apart from core items.
    coreNote?: "boots_unknown";
    coreAlternatives: LolmixBuildCore[];
    // Set only when it shows a choice the listed cores do not.
    secondItem?: LolmixBuildSecondItem;
    // A first item worth a second look; the card has no row for first items.
    // On a support it is the upgrade of the quest item, which costs nothing.
    firstItem?: LolmixBuildItemOption & { label: string };
    later: LolmixBuildLaterSlot[];
    // Notes about one enemy that still hold for the whole lobby and are not
    // already told by a lobby change or by `lobby`.
    adaptations: LolmixBuildAdaptation[];
    // What the whole lobby changes besides the picks; undefined when nothing.
    lobby?: LolmixBuildLobbyView["lobby"];
};

export const LOLMIX_BUILD_ENEMIES_TOTAL = 5;
// Fallback thresholds, as shares of all games (legacy pick rates).
export const LOLMIX_FALLBACK_ALT_MIN_SHARE = 0.15;
export const LOLMIX_FALLBACK_STARTER_ALT_MIN_SHARE = 0.1;
export const LOLMIX_FALLBACK_CORE_ALT_RATIO = 0.25;
export const LOLMIX_FALLBACK_LATER_RATIO = 0.2;
export const LOLMIX_FALLBACK_MAX_ALTERNATIVES = 2;
export const LOLMIX_FALLBACK_MAX_LATER_OPTIONS = 3;
// A champion whose R is commonly ranked before level 6 levels it like a basic
// ability (Udyr); everyone else may only take R at level 6.
const LOLMIX_EARLY_R_PICK_RATE = 0.2;

const NO_BOOTS_ITEM_ID = 9999;
const DDRAGON_CDN = "https://ddragon.leagueoflegends.com/cdn";

export function lolmixBuildView(
    data: LolmixAnalyzeResponse,
    dataset: Dataset | undefined,
): LolmixBuildView | undefined {
    const resolver = createResolver(data, dataset);
    const fromPlan = data.build_plan
        ? planView(data, data.build_plan, resolver)
        : undefined;
    if (fromPlan && hasContent(fromPlan)) return fromPlan;
    // No plan, or a plan without usable parts: derive one from the legacy
    // sections.
    const fallback = fallbackView(data, resolver);
    return hasContent(fallback) ? fallback : undefined;
}

// --- plan ------------------------------------------------------------------

type LolmixPlanCore = NonNullable<LolmixBuildPlan["core"]>;
type LolmixPlanItemOption = NonNullable<LolmixBuildPlan["starter"]>["pick"];
type LolmixPlanSpellOption = NonNullable<LolmixBuildPlan["summoners"]>["pick"];
type LolmixPlanSkillOption = NonNullable<
    NonNullable<LolmixBuildPlan["skills"]>["start"]
>["pick"];
type LolmixPlanOptionStats = Pick<
    LolmixPlanItemOption,
    "share" | "wr" | "n" | "wr_delta" | "wr_flag"
>;
type LolmixPlanChoice<T> = {
    shape?: LolmixShape;
    pick: T;
    alternatives: T[];
    pick_source?: { slot: string; enemy_champion_id?: number };
};

function planView(
    data: LolmixAnalyzeResponse,
    plan: LolmixBuildPlan,
    resolver: LolmixBuildResolver,
): LolmixBuildView {
    const choice = <T, U>(
        value: LolmixPlanChoice<T> | undefined,
        map: (option: T) => U,
    ): LolmixBuildChoice<U> | undefined =>
        value && {
            ...planSpread(value),
            pick: map(value.pick),
            alternatives: value.alternatives.map(map),
            pickedFor: value.pick_source
                ? resolver.enemy(
                      value.pick_source.slot,
                      value.pick_source.enemy_champion_id,
                  )
                : undefined,
        };
    const itemOption = (option: LolmixPlanItemOption) => ({
        ...planStats(option),
        items: option.item_ids.map(resolver.item),
        minute: option.minute,
    });
    const spellOption = (option: LolmixPlanSpellOption) => ({
        ...planStats(option),
        spellIds: option.spell_ids,
        spells: option.spell_ids.map(resolver.spell),
    });
    const skillOption = (option: LolmixPlanSkillOption) => ({
        ...planStats(option),
        sequence: lolmixSkillSlots(option.sequence),
    });

    const highlightOn = (section: LolmixPlanHighlight["section"]) =>
        plan.highlights.find((highlight) => highlight.section === section);
    const rareItem = (point: LolmixPlanHighlight) =>
        point.item_ids &&
        itemOption({ ...point, item_ids: point.item_ids, minute: undefined });

    const lobby = lolmixLobbyView(plan, resolver);
    const summoners = withLobby(
        withHighlight(
            choice(plan.summoners, spellOption),
            highlightOn("summoners"),
            (point) =>
                point.spell_ids &&
                spellOption({ ...point, spell_ids: point.spell_ids }),
        ),
        lobby.changes.summoners,
    );
    const start = withLobby(
        skillChoice(
            choice(plan.skills?.start, skillOption),
            highlightOn("skills_start"),
            skillOption,
        ),
        lobby.changes.skills_start,
    );
    const maxOrder = skillChoice(
        choice(plan.skills?.max_order, skillOption),
        highlightOn("skills_max_order"),
        skillOption,
    );
    const starter = withLobby(
        withHighlight(
            choice(plan.starter, itemOption),
            highlightOn("starter"),
            rareItem,
        ),
        lobby.changes.starter,
    );
    const boots = withLobby(
        withHighlight(
            choice(plan.boots, itemOption),
            highlightOn("boots"),
            rareItem,
        ),
        lobby.changes.boots,
    );
    const firstItem = highlightOn("first_item");
    const bootIds = new Set(
        [plan.boots?.pick, ...(plan.boots?.alternatives ?? [])].flatMap(
            (option) => option?.item_ids ?? [],
        ),
    );

    return {
        source: "plan",
        shareBasis: "slot",
        championId: data.champion_id,
        championName: data.champion_name,
        lane: data.lane,
        games: plan.games,
        ...enemiesCount(data, plan.enemies_known, plan.enemies_total),
        summoners,
        summonerSpellIds: summoners?.pick.spellIds,
        skills: {
            start,
            maxOrder,
            sequence: start?.pick.sequence,
            maxOrderSequence: maxOrder?.pick.sequence,
        },
        starter,
        boots: boots && {
            ...boots,
            note: lolmixBootsNote(plan.boots, itemOption),
        },
        core: plan.core && planCore(plan.core, resolver, bootIds),
        coreNote:
            !plan.core && plan.notes.includes("core_omitted_boots_unknown")
                ? "boots_unknown"
                : undefined,
        coreAlternatives: plan.core_alternatives.map((core) =>
            planCore(core, resolver, bootIds),
        ),
        secondItem: planSecondItem(
            plan,
            withHighlight(
                choice(plan.second_after_first, itemOption),
                highlightOn("second_after_first"),
                rareItem,
            ),
            resolver,
        ),
        firstItem:
            firstItem?.item_ids &&
            withContrast(
                {
                    ...itemOption({
                        ...firstItem,
                        item_ids: firstItem.item_ids,
                        minute: undefined,
                    }),
                    label: plan.first_item?.support_quest
                        ? "Quest upgrade"
                        : "First item",
                },
                firstItem,
            ),
        later: plan.later.map((slot) => ({
            ...planSpread(slot),
            slot: slot.slot,
            minute: slot.minute,
            options: slot.options.map(itemOption),
        })),
        adaptations: lobby.adaptations,
        lobby: lobby.lobby,
    };
}

function planSpread(value: { shape?: LolmixShape }): LolmixBuildSpread {
    return {
        shape: value.shape,
    };
}

function withLobby<T extends object>(
    value: T | undefined,
    lobby: LolmixBuildLobbyChange | undefined,
) {
    return value && { ...value, lobby };
}

function withContrast<T extends LolmixBuildStats>(
    option: T,
    highlight: LolmixPlanHighlight,
): T {
    return {
        ...option,
        contrast: highlight.type,
        wrFlag:
            option.wrFlag ??
            (highlight.type === "popular_weaker" ? "lower" : "higher"),
    };
}

type KeyedOption = LolmixBuildStats & {
    items?: LolmixBuildItem[];
    spellIds?: number[];
    sequence?: LolmixBuildSkillSlot[];
};

function optionKey(option: KeyedOption) {
    return lolmixOptionKey({
        item_ids: option.items?.map((item) => item.id),
        spell_ids: option.spellIds,
        sequence: option.sequence?.join(""),
    });
}

// Puts a highlight where the card already shows its option, as the words of
// that option's mark. Only an option the card does not list becomes an extra
// entry.
function withHighlight<T extends KeyedOption>(
    value: LolmixBuildChoice<T> | undefined,
    highlight: LolmixPlanHighlight | undefined,
    toOption: (highlight: LolmixPlanHighlight) => T | undefined,
): LolmixBuildChoice<T> | undefined {
    if (!value || !highlight) return value;
    const key = lolmixOptionKey(highlight);
    const mark = (option: T) =>
        optionKey(option) === key ? withContrast(option, highlight) : option;
    const listed = [value.pick, ...value.alternatives].some(
        (option) => optionKey(option) === key,
    );
    const extra = listed ? undefined : toOption(highlight);
    return {
        ...value,
        pick: mark(value.pick),
        alternatives: value.alternatives.map(mark),
        rare: extra && withContrast(extra, highlight),
    };
}

// The skills row has room for one other order: a marked one first, otherwise
// the most played one when the choice is a real one.
function skillChoice(
    value: LolmixBuildChoice<LolmixBuildSkillOption> | undefined,
    highlight: LolmixPlanHighlight | undefined,
    toOption: (
        option: LolmixPlanOptionStats & { sequence: string },
    ) => LolmixBuildSkillOption,
): LolmixBuildSkillChoice | undefined {
    if (!value) return;
    if (value.shape === undefined) {
        // Older servers flag most options, and the card never showed their
        // flags on skills.
        const plain = (option: LolmixBuildSkillOption) => ({
            ...option,
            wrFlag: undefined,
        });
        return {
            ...value,
            pick: plain(value.pick),
            alternatives: value.alternatives.map(plain),
        };
    }
    const marked = withHighlight(value, highlight, (point) =>
        point.sequence !== undefined
            ? toOption({ ...point, sequence: point.sequence })
            : undefined,
    )!;
    const real = value.shape === "split" || value.shape === "open";
    return {
        ...marked,
        shown:
            marked.rare ??
            marked.alternatives.find((option) => option.contrast) ??
            marked.alternatives.find((option) => option.wrFlag) ??
            (real ? marked.alternatives[0] : undefined),
    };
}

// The core rows already show pairs of items with their share of all games.
// The second item given the first is worth a line only when it holds a pair
// they do not, or when it is itself a real choice.
function planSecondItem(
    plan: LolmixBuildPlan,
    second: LolmixBuildChoice<LolmixBuildItemOption> | undefined,
    resolver: LolmixBuildResolver,
): LolmixBuildSecondItem | undefined {
    const firstIds = plan.second_after_first?.first_item_ids;
    if (!second || !firstIds || !plan.core) return;
    const pair = (ids: number[]) => [...ids].sort((a, b) => a - b).join("_");
    const listed = new Set(
        [plan.core, ...plan.core_alternatives].map((core) =>
            pair(core.item_ids),
        ),
    );
    const options = [second.pick, ...second.alternatives];
    const unlisted = options.some(
        (option) =>
            !listed.has(
                pair([...firstIds, ...option.items.map((item) => item.id)]),
            ),
    );
    const realChoice =
        second.alternatives.length > 0 &&
        (second.shape === "split" || second.shape === "open");
    const point = second.rare ?? options.find((option) => option.contrast);
    if (!unlisted && !realChoice && !point) return;

    const first = firstIds.map(resolver.item);
    const name = first.map((item) => item.name).join(" + ");
    const games = plan.second_after_first?.games;
    const quest =
        plan.first_item?.support_quest === true &&
        pair(plan.first_item.pick.item_ids) === pair(firstIds);
    return {
        ...second,
        first,
        title: [
            quest
                ? `Next item after the quest upgrade ${name}`
                : `Second item in games that opened with ${name}`,
            games !== undefined
                ? `${Math.round(games).toLocaleString()} games`
                : undefined,
        ]
            .filter(Boolean)
            .join(" · "),
    };
}

// What the in-game layout leaves out. It is read at a glance, so it gets at
// most one line the older card did not have, the most useful one: boots that
// do not go with the core, then boots this lobby favours, then items bought
// more often in it. Decisions that are over by then lose their remarks.
export function lolmixInGameBuildView(view: LolmixBuildView): LolmixBuildView {
    const quiet = <T extends LolmixBuildStats, C extends LolmixBuildChoice<T>>(
        value: C | undefined,
    ): C | undefined =>
        value && {
            ...value,
            pick: { ...value.pick, contrast: undefined },
            alternatives: value.alternatives.map((option) => ({
                ...option,
                contrast: undefined,
            })),
            rare: undefined,
            lobby: undefined,
        };
    const decided = <
        T extends LolmixBuildStats,
        C extends LolmixBuildChoice<T>,
    >(
        value: C | undefined,
    ): C | undefined => {
        const out = quiet<T, C>(value);
        return out && { ...out, shape: undefined, shown: undefined };
    };
    const misfit = view.boots?.note?.kind === "rare";
    const bootsChange = misfit ? undefined : view.boots?.lobby;
    const boots = quiet<LolmixBuildItemOption, LolmixBuildBoots>(view.boots);
    const more = misfit || bootsChange ? [] : (view.lobby?.more ?? []);

    return {
        ...view,
        summoners: decided<
            LolmixBuildSpellOption,
            LolmixBuildChoice<LolmixBuildSpellOption>
        >(view.summoners),
        skills: {
            ...view.skills,
            start: decided<LolmixBuildSkillOption, LolmixBuildSkillChoice>(
                view.skills.start,
            ),
            maxOrder: decided<LolmixBuildSkillOption, LolmixBuildSkillChoice>(
                view.skills.maxOrder,
            ),
        },
        starter: decided<
            LolmixBuildItemOption,
            LolmixBuildChoice<LolmixBuildItemOption>
        >(view.starter),
        boots: boots && { ...boots, lobby: bootsChange },
        secondItem: undefined,
        firstItem: undefined,
        lobby:
            more.length > 0
                ? { more, less: [], otherBuild: undefined, undone: [] }
                : undefined,
    };
}

function planStats(option: LolmixPlanOptionStats): LolmixBuildStats {
    return {
        share: option.share,
        wr: option.wr,
        n: option.n,
        wrDelta: option.wr_delta,
        wrFlag: option.wr_flag,
    };
}

function planCore(
    core: LolmixPlanCore,
    resolver: LolmixBuildResolver,
    bootIds: ReadonlySet<number>,
): LolmixBuildCore {
    return {
        ...planStats(core),
        ...planSpread(core),
        items: core.item_ids.map(resolver.item),
        minutes: core.minutes,
        bootsPosition: core.boots_position,
        path: core.path_item_ids.map((id, index) => ({
            ...resolver.item(id),
            minute:
                core.path_minutes[index] ??
                core.minutes[core.item_ids.indexOf(id)],
            isBoots: bootIds.has(id) || core.boots_position === index + 1,
        })),
        pathShare: core.path_share,
    };
}

// --- fallback (older servers) ----------------------------------------------

function fallbackView(
    data: LolmixAnalyzeResponse,
    resolver: LolmixBuildResolver,
): LolmixBuildView {
    const section = (name: string) =>
        data.sections.find((candidate) => candidate.name === name);

    const summoners = fallbackChoice(
        section("summoners"),
        LOLMIX_FALLBACK_ALT_MIN_SHARE,
        (entry) => {
            const ids = decodeCompositeIds(entry.id);
            if (!ids) return;
            return {
                ...entryStats(entry),
                spellIds: ids,
                spells: ids.map(resolver.spell),
            };
        },
    );
    const starter = fallbackChoice(
        section("starters"),
        LOLMIX_FALLBACK_STARTER_ALT_MIN_SHARE,
        (entry) => fallbackItemOption(entry, resolver),
    );
    const boots = fallbackChoice(
        section("boots"),
        LOLMIX_FALLBACK_ALT_MIN_SHARE,
        (entry) =>
            LOLMIX_PSEUDO_BOOT_IDS.has(entry.id)
                ? undefined
                : fallbackItemOption(entry, resolver),
    );
    const maxOrder = fallbackChoice(
        section("skill_order"),
        LOLMIX_FALLBACK_ALT_MIN_SHARE,
        (entry) => {
            const sequence = lolmixSkillSlots(entry.name.trim().toUpperCase());
            if (sequence.length === 0) return;
            return { ...entryStats(entry), sequence };
        },
    );
    const startSequence = greedySkillStart(section("skill_early"));
    const start: LolmixBuildChoice<LolmixBuildSkillOption> | undefined =
        startSequence && {
            pick: {
                share: undefined,
                wr: undefined,
                n: undefined,
                wrDelta: undefined,
                wrFlag: undefined,
                sequence: startSequence,
            },
            alternatives: [],
            pickedFor: undefined,
        };

    const bootIds = new Set(
        (section("boots")?.entries ?? []).map((entry) => entry.id),
    );
    // Without a real boots row, boots cannot be told apart from core items
    // (a boot would be shown as a core item), so the derived core is left out
    // and the card says why, as it does for a plan with the same gap.
    const bootsKnown = [...bootIds].some(
        (id) => !LOLMIX_PSEUDO_BOOT_IDS.has(id),
    );
    const derivedCores = fallbackCores(
        data,
        bootIds,
        boots?.pick.items[0]?.id,
        resolver,
    );
    const cores = bootsKnown ? derivedCores : [];
    const core = cores[0];
    const coreIds = new Set(core?.items.map((item) => item.id) ?? []);
    const later = fallbackLater(data, coreIds, bootIds, resolver);
    const loaded = data.enemies.filter(
        (enemy) =>
            enemy.slot &&
            !data.warnings.some((warning) => warning.slot === enemy.slot),
    ).length;

    return {
        source: "fallback",
        shareBasis: "games",
        championId: data.champion_id,
        championName: data.champion_name,
        lane: data.lane,
        games: undefined,
        ...enemiesCount(data, loaded, LOLMIX_BUILD_ENEMIES_TOTAL),
        summoners,
        summonerSpellIds: summoners?.pick.spellIds,
        skills: {
            start,
            maxOrder,
            sequence: startSequence,
            maxOrderSequence: maxOrder?.pick.sequence,
        },
        starter,
        boots,
        core,
        coreNote:
            !bootsKnown && derivedCores.length > 0
                ? "boots_unknown"
                : undefined,
        coreAlternatives: cores
            .slice(1)
            .filter(
                (alternative) =>
                    core?.share !== undefined &&
                    (alternative.share ?? 0) >=
                        core.share * LOLMIX_FALLBACK_CORE_ALT_RATIO,
            )
            .slice(0, LOLMIX_FALLBACK_MAX_ALTERNATIVES),
        later,
        adaptations: [],
    };
}

// The fallback picks by base-page popularity (overall pick rate), like the
// plan: matchup-weighted rates would silently swap picks per enemy, which the
// conservative plan only reports as notes.
function basePickRate(entry: LolmixRecommendationEntry) {
    return entry.overall_pr > 0 ? entry.overall_pr : entry.combined_pr;
}

function byPopularity(section: LolmixRecommendationSection | undefined) {
    return [...(section?.entries ?? [])].sort(
        (left, right) =>
            basePickRate(right) - basePickRate(left) ||
            right.combined_pr - left.combined_pr ||
            right.total_n_max - left.total_n_max,
    );
}

function fallbackChoice<T extends LolmixBuildStats>(
    section: LolmixRecommendationSection | undefined,
    altMinShare: number,
    map: (entry: LolmixRecommendationEntry) => T | undefined,
): LolmixBuildChoice<T> | undefined {
    const options = byPopularity(section)
        .map(map)
        .filter((option): option is T => option !== undefined);
    const [pick, ...rest] = options;
    if (!pick) return;
    return {
        pick,
        alternatives: rest
            .filter((option) => (option.share ?? 0) >= altMinShare)
            .slice(0, LOLMIX_FALLBACK_MAX_ALTERNATIVES),
        pickedFor: undefined,
    };
}

function entryStats(entry: LolmixRecommendationEntry): LolmixBuildStats {
    return {
        share: basePickRate(entry),
        wr: entry.overall_wr,
        n: Math.max(entry.overall_n, entry.total_n_max),
        wrDelta: undefined,
        wrFlag: undefined,
    };
}

function fallbackItemOption(
    entry: LolmixRecommendationEntry,
    resolver: LolmixBuildResolver,
): LolmixBuildItemOption | undefined {
    const ids = decodeCompositeIds(entry.id);
    if (!ids) return;
    return {
        ...entryStats(entry),
        items: ids.map(resolver.item),
        minute: undefined,
    };
}

type FallbackCoreGroup = {
    pickRate: number;
    wins: number;
    n: number;
    orders: Map<string, { ids: number[]; pickRate: number }>;
    // Buy paths with every pair of boots written as FALLBACK_BOOTS_STEP, so
    // when boots are bought does not depend on which boots they are.
    paths: Map<string, { ids: number[]; pickRate: number }>;
    boots: Map<string, { ids: number[]; pickRate: number }>;
};

const FALLBACK_BOOTS_STEP = 0;

// `bootsPickId` is the boots pick shown on the card. The core path names it
// in its boots step, as the server's plan does: taking the boots from the
// single most common build row can show another pair than the pick when two
// pairs are close.
function fallbackCores(
    data: LolmixAnalyzeResponse,
    bootIds: ReadonlySet<number>,
    bootsPickId: number | undefined,
    resolver: LolmixBuildResolver,
): LolmixBuildCore[] {
    const fullBuild = data.sections.find(
        (section) => section.name === "full_build",
    );
    const groups = new Map<string, FallbackCoreGroup>();

    for (const entry of byPopularity(fullBuild)) {
        const ids = decodeCompositeIds(entry.id);
        if (!ids) continue;
        const nonBoots = ids.filter((id) => !bootIds.has(id)).slice(0, 2);
        if (nonBoots.length < 2) continue;
        const key = [...nonBoots].sort((a, b) => a - b).join("_");
        const pickRate = basePickRate(entry);
        const group = groups.get(key) ?? {
            pickRate: 0,
            wins: 0,
            n: 0,
            orders: new Map(),
            paths: new Map(),
            boots: new Map(),
        };
        group.pickRate += pickRate;
        group.wins += entry.overall_wr * pickRate;
        group.n += Math.max(entry.overall_n, entry.total_n_max);
        addWeighted(group.orders, nonBoots, pickRate);
        addWeighted(
            group.paths,
            ids.map((id) => (bootIds.has(id) ? FALLBACK_BOOTS_STEP : id)),
            pickRate,
        );
        for (const id of ids) {
            if (bootIds.has(id)) addWeighted(group.boots, [id], pickRate);
        }
        groups.set(key, group);
    }

    if (groups.size === 0) {
        return firstTwoItemsCore(data, bootIds, resolver);
    }

    return [...groups.values()]
        .sort((left, right) => right.pickRate - left.pickRate)
        .map((group) => {
            const order = heaviest(group.orders)!;
            const path = heaviest(group.paths)!;
            const bootsIndex = path.ids.indexOf(FALLBACK_BOOTS_STEP);
            const bootsId = bootsPickId ?? heaviest(group.boots)?.ids[0];
            const pathIds = path.ids.map((id) =>
                id === FALLBACK_BOOTS_STEP && bootsId !== undefined
                    ? bootsId
                    : id,
            );
            return {
                share: group.pickRate,
                wr:
                    group.pickRate > 0
                        ? group.wins / group.pickRate
                        : undefined,
                n: group.n,
                wrDelta: undefined,
                wrFlag: undefined,
                items: order.ids.map(resolver.item),
                minutes: order.ids.map(() => undefined),
                bootsPosition: bootsIndex >= 0 ? bootsIndex + 1 : undefined,
                path: pathIds.map((id, index) => ({
                    ...resolver.item(id),
                    minute: undefined,
                    isBoots: path.ids[index] === FALLBACK_BOOTS_STEP,
                })),
                pathShare:
                    group.pickRate > 0
                        ? path.pickRate / group.pickRate
                        : undefined,
            };
        });
}

function firstTwoItemsCore(
    data: LolmixAnalyzeResponse,
    bootIds: ReadonlySet<number>,
    resolver: LolmixBuildResolver,
): LolmixBuildCore[] {
    const picks: LolmixRecommendationEntry[] = [];
    for (const name of ["first_completed_item", "second_item"]) {
        const section = data.sections.find(
            (candidate) => candidate.name === name,
        );
        const pick = byPopularity(section).find(
            (entry) =>
                !bootIds.has(entry.id) &&
                !picks.some((picked) => picked.id === entry.id),
        );
        if (pick) picks.push(pick);
    }
    if (picks.length < 2) return [];

    return [
        {
            share: undefined,
            wr: undefined,
            n: undefined,
            wrDelta: undefined,
            wrFlag: undefined,
            items: picks.map((entry) => resolver.item(entry.id)),
            minutes: [undefined, undefined],
            bootsPosition: undefined,
            path: picks.map((entry) => ({
                ...resolver.item(entry.id),
                minute: undefined,
                isBoots: false,
            })),
            pathShare: undefined,
        },
    ];
}

function fallbackLater(
    data: LolmixAnalyzeResponse,
    coreIds: ReadonlySet<number>,
    bootIds: ReadonlySet<number>,
    resolver: LolmixBuildResolver,
): LolmixBuildLaterSlot[] {
    const used = new Set([...coreIds, ...bootIds]);
    const out: LolmixBuildLaterSlot[] = [];

    for (const [slot, name] of [
        [3, "third_item"],
        [4, "fourth_item"],
    ] as const) {
        const section = data.sections.find(
            (candidate) => candidate.name === name,
        );
        const candidates = byPopularity(section).filter(
            (entry) => !used.has(entry.id),
        );
        const top = candidates[0];
        if (!top) continue;
        const floor = basePickRate(top) * LOLMIX_FALLBACK_LATER_RATIO;
        const options = candidates
            .filter((entry) => basePickRate(entry) >= floor)
            .slice(0, LOLMIX_FALLBACK_MAX_LATER_OPTIONS)
            .map((entry) => ({
                ...entryStats(entry),
                items: [resolver.item(entry.id)],
                minute: undefined,
            }));
        out.push({ slot, minute: undefined, options });
        used.add(top.id);
    }

    return out;
}

// Build a legal level 1-6 start from the per-level skill grid: at each level
// take the most-picked skill that is still legal (a basic rank r needs level
// 2r - 1; R needs level 6 unless the champion levels R like a basic).
export function greedySkillStart(
    section: LolmixRecommendationSection | undefined,
): LolmixBuildSkillSlot[] | undefined {
    const cells = new Map<string, number>();
    for (const entry of section?.entries ?? []) {
        const key = lolmixSkillEarlyKey(entry);
        if (!key) continue;
        const id = `${key.level}${key.slot}`;
        cells.set(id, Math.max(cells.get(id) ?? 0, basePickRate(entry)));
    }
    if (cells.size === 0) return;

    const rIsBasic = [1, 2, 3, 4, 5].some(
        (level) => (cells.get(`${level}R`) ?? 0) >= LOLMIX_EARLY_R_PICK_RATE,
    );
    const ranks: Record<LolmixBuildSkillSlot, number> = {
        Q: 0,
        W: 0,
        E: 0,
        R: 0,
    };
    const sequence: LolmixBuildSkillSlot[] = [];

    for (let level = 1; level <= 6; level++) {
        const legal = (["Q", "W", "E", "R"] as const).filter((slot) => {
            const next = ranks[slot] + 1;
            if (slot === "R" && !rIsBasic) return level >= 6 && next === 1;
            return level >= 2 * next - 1;
        });
        const best = [...legal].sort(
            (left, right) =>
                (cells.get(`${level}${right}`) ?? 0) -
                (cells.get(`${level}${left}`) ?? 0),
        )[0];
        if (!best) return;
        ranks[best] += 1;
        sequence.push(best);
    }

    return sequence;
}

// Legacy composite rows pack ordered ids as base-10000 digits
// ("1055_2003" -> 10552003).
export function decodeCompositeIds(id: number): number[] | undefined {
    if (!Number.isSafeInteger(id) || id <= 0) return;
    const ids: number[] = [];
    let rest = id;
    while (rest > 0) {
        const part = rest % 10000;
        if (part === 0) return;
        ids.unshift(part);
        rest = Math.floor(rest / 10000);
    }
    return ids;
}

function addWeighted(
    map: Map<string, { ids: number[]; pickRate: number }>,
    ids: number[],
    pickRate: number,
) {
    const key = ids.join("_");
    const current = map.get(key);
    if (current) current.pickRate += pickRate;
    else map.set(key, { ids, pickRate });
}

function heaviest(map: Map<string, { ids: number[]; pickRate: number }>) {
    let best: { ids: number[]; pickRate: number } | undefined;
    for (const value of map.values()) {
        if (!best || value.pickRate > best.pickRate) best = value;
    }
    return best;
}

// --- shared ----------------------------------------------------------------

export type LolmixBuildResolver = {
    item: (id: number) => LolmixBuildItem;
    spell: (id: number) => LolmixBuildSpell;
    enemy: (slot: string, championId?: number) => LolmixBuildEnemy;
};

function createResolver(
    data: LolmixAnalyzeResponse,
    dataset: Dataset | undefined,
): LolmixBuildResolver {
    const cdn = dataset ? `${DDRAGON_CDN}/${dataset.version}/img` : undefined;
    return {
        item: (id) => {
            const item = dataset?.itemData[id];
            return {
                id,
                name:
                    item?.name ??
                    (id === NO_BOOTS_ITEM_ID ? "No boots" : `Item ${id}`),
                iconUrl: item && cdn ? `${cdn}/item/${id}.png` : undefined,
            };
        },
        spell: (id) => {
            const spell = dataset?.summonerSpellData[id];
            return {
                id,
                name: spell?.name ?? `Spell ${id}`,
                iconUrl:
                    spell && cdn ? `${cdn}/spell/${spell.id}.png` : undefined,
            };
        },
        enemy: (slot, championId) => {
            const responseEnemy =
                data.enemies.find(
                    (enemy) =>
                        championId !== undefined &&
                        enemy.champion_id === championId,
                ) ?? data.enemies.find((enemy) => enemy.slot === slot);
            const id = championId ?? responseEnemy?.champion_id;
            const champion =
                id !== undefined
                    ? dataset?.championData[String(id)]
                    : undefined;
            return {
                slot,
                slotLabel: lolmixLaneLabel(slot),
                championId: id,
                championKey: champion ? String(id) : undefined,
                name:
                    responseEnemy?.champion_name ??
                    champion?.name ??
                    lolmixLaneLabel(slot),
            };
        },
    };
}

// The server's `enemies_known` counts the matchup pages that loaded, while the
// response lists every enemy it was asked about. The two differ when a page
// failed, and only then does the label need both.
function enemiesCount(
    data: LolmixAnalyzeResponse,
    loaded: number,
    total: number,
) {
    const known = Math.max(data.enemies.length, loaded);
    const label = `${known} of ${total} enemies known`;
    return {
        enemiesKnown: known,
        enemiesTotal: total,
        enemiesLabel: loaded < known ? `${label}, ${loaded} loaded` : label,
    };
}

function hasContent(view: LolmixBuildView) {
    return Boolean(
        view.summoners ||
        view.skills.start ||
        view.skills.maxOrder ||
        view.starter ||
        view.boots ||
        view.core ||
        view.later.length,
    );
}
