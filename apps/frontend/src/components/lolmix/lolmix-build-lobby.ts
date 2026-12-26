import type {
    LolmixBuildPlan,
    LolmixPlanAdaptation,
    LolmixPlanLobbyChange,
    LolmixPlanLobbySection,
    LolmixPlanOptionIds,
    LolmixPlanSituationalItem,
} from "../../api/lolmix-build-plan";
import type {
    LolmixBuildAdaptation,
    LolmixBuildEnemy,
    LolmixBuildItem,
    LolmixBuildItemOption,
    LolmixBuildResolver,
    LolmixBuildSkillSlot,
    LolmixBuildSpell,
} from "./lolmix-build";

// What this lobby changes about the build. The server says it in three ways
// that overlap: notes about one enemy each, an estimate per decision for all
// known enemies together, and items bought more or less often at any time.
// The card says each thing once:
//
// - A lobby change stands in the row of its decision and replaces the notes
//   about the same options.
// - An item bought more or less often replaces the item notes about it, unless
//   such a note also carries a win-rate signal; then the note stays instead.
// - Whatever belongs to another way of building the champion goes on one
//   line that says so and is never shown as an item tip.
// - A note the whole lobby cancels or reverses is no advice any more. It ends
//   up on a muted line per enemy that says so.
// - An item note is about one slot, while the items bought more or less often
//   are counted at any time. Where both can name the same item, the note says
//   its slot, or the two would contradict each other.
//
// Every lobby share is an estimate: it assumes that the effects of the enemies
// add up. It moves picks, and says nothing about results.

export type LolmixBuildOptionVisual = {
    items: LolmixBuildItem[];
    spells: LolmixBuildSpell[];
    sequence: LolmixBuildSkillSlot[];
    label: string;
};

export type LolmixBuildLobbyChange = LolmixBuildOptionVisual & {
    // "leads" or, when the estimate is less sure, "may lead".
    text: string;
    // "26%→49%", or only the lobby share when the option leads without rising.
    shares: string;
    // The enemies without whom nothing changes.
    restsOn: LolmixBuildEnemy[];
    // Kept from the replaced notes when all that have a signal agree. It holds
    // for the games against `signalEnemies`, not for the lobby.
    wrSignal: "better" | "worse" | undefined;
    signalEnemies: LolmixBuildEnemy[];
    title: string;
};

export type LolmixBuildLobbyItem = {
    item: LolmixBuildItem;
    // "34%→56%"; undefined when only a single-enemy note names the item.
    shares: string | undefined;
    // Set when one enemy accounts for most of the shift.
    mainEnemy: LolmixBuildEnemy | undefined;
    title: string;
};

export type LolmixBuildUndoneNotes = {
    enemy: LolmixBuildEnemy;
    text: string;
    options: LolmixBuildOptionVisual[];
    title: string;
};

export type LolmixBuildLobbyView = {
    changes: Partial<Record<LolmixPlanLobbySection, LolmixBuildLobbyChange>>;
    adaptations: LolmixBuildAdaptation[];
    // Undefined when the lobby changes nothing worth a line.
    lobby:
        | {
              more: LolmixBuildLobbyItem[];
              less: LolmixBuildLobbyItem[];
              otherBuild: LolmixBuildLobbyItem[] | undefined;
              undone: LolmixBuildUndoneNotes[];
          }
        | undefined;
};

export type LolmixBuildBootsNote = {
    // "rare": the boots pick is hardly ever bought with the plan's core.
    // "follows": the boots are chosen among the games with the core, because
    // the most common boots over all games do not go with it.
    kind: "rare" | "follows";
    text: string;
    // What is bought with the core instead; empty for "follows".
    options: LolmixBuildItemOption[];
    title: string;
};

// One enemy stands for a shift when it holds at least this part of the pushes
// in that direction. A display choice: it only decides whose icon is shown.
export const LOLMIX_MAIN_ENEMY_MIN_PART = 0.6;
// Smaller single-enemy pushes are not worth naming in a tooltip.
const NAMED_PUSH_MIN = 0.01;

const LOBBY_SECTIONS: readonly LolmixPlanLobbySection[] = [
    "summoners",
    "skills_start",
    "starter",
    "boots",
];

const SECTION_LABELS: Record<string, string> = {
    summoners: "Summoners",
    skills_start: "Skills",
    starter: "Starter",
    boots: "Boots",
};

export function lolmixShortPercent(value: number) {
    if (value > 0 && value < 0.01) return "<1%";
    return `${Math.round(value * 100)}%`;
}

export function lolmixShareShift(from: number, to: number) {
    return `${lolmixShortPercent(from)}→${lolmixShortPercent(to)}`;
}

export function lolmixOptionKey(ids: LolmixPlanOptionIds) {
    if (ids.item_ids?.length) return `items:${ids.item_ids.join("_")}`;
    if (ids.spell_ids?.length) {
        // The order of the two summoners is not part of the choice.
        return `spells:${[...ids.spell_ids].sort((a, b) => a - b).join("_")}`;
    }
    return ids.sequence ? `skills:${ids.sequence}` : "";
}

export function lolmixSkillSlots(sequence: string): LolmixBuildSkillSlot[] {
    return /^[QWER]+$/.test(sequence)
        ? (sequence.split("") as LolmixBuildSkillSlot[])
        : [];
}

export function lolmixLobbyView(
    plan: LolmixBuildPlan,
    resolver: LolmixBuildResolver,
): LolmixBuildLobbyView {
    const changes: LolmixBuildLobbyView["changes"] = {};
    const replaced = new Set<LolmixPlanAdaptation>();
    const otherBuild = new Map<number, LolmixBuildLobbyItem>();
    // Skill starts and summoners cannot be checked against the core, so while
    // the boots point to another build theirs may be part of it as well.
    const buildSwitch = plan.lobby.boots?.change?.kind === "build";

    for (const item of plan.situational?.other_build ?? []) {
        if (item.kind === "more") {
            otherBuild.set(item.item_ids[0], lobbyItem(item, resolver));
        }
    }
    for (const section of LOBBY_SECTIONS) {
        const change = plan.lobby[section]?.change;
        if (!change) continue;
        if (change.kind === "build") {
            for (const id of change.item_ids ?? []) {
                if (otherBuild.has(id)) continue;
                otherBuild.set(id, {
                    item: resolver.item(id),
                    shares: risingShares(change),
                    mainEnemy: undefined,
                    title: `${resolver.item(id).name}: ${lobbyShareText(change)}`,
                });
            }
            continue;
        }
        const pick = sectionPick(plan, section);
        if (!pick || !isShownChange(change, section, buildSwitch)) continue;
        if (lolmixOptionKey(change) === lolmixOptionKey(pick)) continue;
        // The change already says what the notes on its two options say.
        const about = new Set([lolmixOptionKey(change), lolmixOptionKey(pick)]);
        const notes = plan.adaptations.filter(
            (note) =>
                note.section === section &&
                !isUndone(note) &&
                about.has(lolmixOptionKey(note)),
        );
        for (const note of notes) replaced.add(note);
        changes[section] = lobbyChange(plan, section, change, notes, resolver);
    }

    const shifted = (plan.situational?.items ?? []).filter(
        (item) =>
            !plan.adaptations.some(
                (note) => note.wr_signal && isSameItemShift(note, item),
            ),
    );
    const kept: LolmixPlanAdaptation[] = [];
    const undone: LolmixPlanAdaptation[] = [];
    let noteOnly = false;
    for (const note of plan.adaptations) {
        if (replaced.has(note)) continue;
        if (isUndone(note)) {
            undone.push(note);
        } else if (note.other_build && note.kind !== "less") {
            // The items bought more often over the whole game say it better.
            if (otherBuild.size > 0 && !noteOnly) continue;
            noteOnly = true;
            for (const id of note.item_ids ?? []) {
                if (otherBuild.has(id)) continue;
                otherBuild.set(id, {
                    item: resolver.item(id),
                    shares: undefined,
                    mainEnemy: undefined,
                    title: noteTitle(planAdaptation(note, resolver)),
                });
            }
        } else if (!shifted.some((item) => isSameItemShift(note, item))) {
            kept.push(note);
        }
    }

    const items = (kind: "more" | "less") =>
        shifted
            .filter((item) => item.kind === kind)
            .map((item) => lobbyItem(item, resolver, plan.adaptations));
    const lobby = {
        more: items("more"),
        less: items("less"),
        otherBuild: otherBuild.size > 0 ? [...otherBuild.values()] : undefined,
        undone: undoneNotes(undone, resolver),
    };
    const hasLobby =
        lobby.more.length > 0 ||
        lobby.less.length > 0 ||
        lobby.otherBuild !== undefined ||
        lobby.undone.length > 0;

    return {
        changes,
        adaptations: kept.map((note) => ({
            ...planAdaptation(note, resolver),
            // Only an item the lobby moves the other way is still in both.
            text: noteText(
                note,
                resolver,
                shifted.some((item) => item.item_ids[0] === note.item_ids?.[0]),
            ),
            // The card then shows boots shares among the games with the core;
            // a matchup page only has them over all games.
            otherPopulation:
                note.section === "boots" &&
                plan.boots?.chosen_among === "core_games",
        })),
        lobby: hasLobby ? lobby : undefined,
    };
}

// An option whose players win clearly less is no suggestion, whatever the
// lobby does to its popularity; its own mark on the card says so.
function isShownChange(
    change: LolmixPlanLobbyChange,
    section: LolmixPlanLobbySection,
    buildSwitch: boolean,
) {
    if (change.wr_flag === "lower") return false;
    return !buildSwitch || section === "boots";
}

function isUndone(note: LolmixPlanAdaptation) {
    return (
        note.lobby_effect === "cancelled" || note.lobby_effect === "reversed"
    );
}

function isSameItemShift(
    note: LolmixPlanAdaptation,
    item: LolmixPlanSituationalItem,
) {
    return (
        !isUndone(note) &&
        !note.other_build &&
        note.section.startsWith("item_") &&
        (note.kind === "less") === (item.kind === "less") &&
        note.item_ids?.[0] === item.item_ids[0]
    );
}

function sectionPick(
    plan: LolmixBuildPlan,
    section: LolmixPlanLobbySection,
): LolmixPlanOptionIds | undefined {
    if (section === "skills_start") return plan.skills?.start?.pick;
    return plan[section]?.pick;
}

function lobbyChange(
    plan: LolmixBuildPlan,
    section: LolmixPlanLobbySection,
    change: LolmixPlanLobbyChange,
    notes: LolmixPlanAdaptation[],
    resolver: LolmixBuildResolver,
): LolmixBuildLobbyChange {
    const option = optionVisual(change, resolver);
    const restsOn = change.rests_on.map((slot) => resolver.enemy(slot));
    const pickKey = lolmixOptionKey(sectionPick(plan, section) ?? {});
    const pick = plan.lobby[section]?.options.find(
        (candidate) => lolmixOptionKey(candidate) === pickKey,
    );
    const signalled = notes.filter(
        (note) =>
            note.wr_signal && lolmixOptionKey(note) === lolmixOptionKey(change),
    );
    const signals = new Set(signalled.map((note) => note.wr_signal));
    const agreed = signals.size === 1;
    const title = [
        `Estimate for this lobby: ${option.label} ${lobbyShareText(change)}`,
        pick && `${optionVisual(pick, resolver).label} ${lobbyShareText(pick)}`,
        restsOn.length > 0
            ? `Rests on ${lolmixJoinNames(restsOn)}`
            : "No single enemy decides it",
        change.confidence === "leaning" &&
            "Less certain: it may not hold for this lobby",
    ];
    return {
        ...option,
        text: change.confidence === "supported" ? "leads" : "may lead",
        shares: risingShares(change),
        restsOn,
        wrSignal: agreed ? signalled[0].wr_signal : undefined,
        signalEnemies: agreed
            ? signalled.map((note) =>
                  resolver.enemy(note.slot, note.enemy_champion_id),
              )
            : [],
        title: title.filter(Boolean).join(" · "),
    };
}

// An option can lead in the lobby while its own share falls; an arrow would
// then read as if players moved away from it.
function risingShares(shift: { share: number; lobby_share: number }) {
    return shift.lobby_share > shift.share
        ? lolmixShareShift(shift.share, shift.lobby_share)
        : lolmixShortPercent(shift.lobby_share);
}

function lobbyShareText(shift: { share: number; lobby_share: number }) {
    return `${longPercent(shift.share)} in all games → about ${lolmixShortPercent(
        shift.lobby_share,
    )} here`;
}

function lobbyItem(
    shift: LolmixPlanSituationalItem,
    resolver: LolmixBuildResolver,
    notes: LolmixPlanAdaptation[] = [],
): LolmixBuildLobbyItem {
    const item = resolver.item(shift.item_ids[0]);
    const sign = shift.kind === "more" ? 1 : -1;
    const pushes = Object.entries(shift.by_enemy)
        .map(([slot, value]) => ({ slot, push: sign * value }))
        .filter(({ push }) => push > 0)
        .sort((left, right) => right.push - left.push);
    const total = pushes.reduce((sum, { push }) => sum + push, 0);
    const main = pushes[0];
    const named = pushes
        .filter(({ push }) => push >= NAMED_PUSH_MIN)
        .slice(0, 2)
        .map(
            ({ slot, push }) =>
                `${sign > 0 ? "+" : "−"}${(push * 100).toFixed(0)} points vs ${
                    resolver.enemy(slot).name
                } alone`,
        );
    const details = notes
        .filter((note) => isSameItemShift(note, shift))
        .map((note) => noteTitle(planAdaptation(note, resolver)));

    return {
        item,
        shares: lolmixShareShift(shift.share, shift.lobby_share),
        mainEnemy:
            main && main.push >= total * LOLMIX_MAIN_ENEMY_MIN_PART
                ? resolver.enemy(main.slot)
                : undefined,
        title: [
            `${item.name}, bought at any time: ${lobbyShareText(shift)}`,
            ...named,
            ...details,
        ].join(" · "),
    };
}

function undoneNotes(
    notes: LolmixPlanAdaptation[],
    resolver: LolmixBuildResolver,
): LolmixBuildUndoneNotes[] {
    const groups = new Map<string, LolmixPlanAdaptation[]>();
    for (const note of notes) {
        const key = [
            note.slot,
            note.kind === "less",
            itemSlotText(note),
            isOnlySmaller(note),
        ].join(":");
        groups.set(key, [...(groups.get(key) ?? []), note]);
    }
    return [...groups.values()].map((group) => {
        const enemy = resolver.enemy(group[0].slot, group[0].enemy_champion_id);
        const verb = group[0].kind === "less" ? "less" : "more";
        const shift = `${verb} common${itemSlotText(group[0])} vs ${enemy.name}`;
        return {
            enemy,
            text: isOnlySmaller(group[0])
                ? `${shift}, little change in the lobby estimate`
                : `${shift} alone, not in this lobby`,
            options: group.map((note) => optionVisual(note, resolver)),
            title: group.map((note) => undoneTitle(note, resolver)).join("\n"),
        };
    });
}

// The server also cancels a note when no enemy pushes the other way and its
// careful estimate just leaves too little of the shift. That enemy can be the
// whole lobby, so the line must not set the two against each other.
function isOnlySmaller(note: LolmixPlanAdaptation) {
    return note.lobby_effect === "cancelled" && !note.lobby_against;
}

function undoneTitle(
    note: LolmixPlanAdaptation,
    resolver: LolmixBuildResolver,
) {
    const parts = [noteTitle(planAdaptation(note, resolver))];
    if (note.lobby_share !== undefined) {
        parts.push(
            `about ${lolmixShortPercent(note.lobby_share)} in this lobby`,
        );
    }
    if (note.lobby_against) {
        parts.push(
            `${resolver.enemy(note.lobby_against).name} pushes the other way`,
        );
    }
    return parts.join(" · ");
}

function planAdaptation(
    adaptation: LolmixPlanAdaptation,
    resolver: LolmixBuildResolver,
): LolmixBuildAdaptation {
    return {
        ...optionVisual(adaptation, resolver),
        section: adaptation.section,
        sectionLabel: sectionLabel(adaptation.section),
        enemy: resolver.enemy(adaptation.slot, adaptation.enemy_champion_id),
        kind: adaptation.kind,
        applied: adaptation.applied,
        text: noteText(adaptation, resolver),
        shareFrom: adaptation.share_from,
        shareTo: adaptation.share_to,
        n: adaptation.n,
        slotGames: adaptation.slot_games,
        wrSignal: adaptation.wr_signal,
        wrDid: adaptation.wr_did,
        lobbyShare: adaptation.lobby_share,
    };
}

function noteText(
    note: LolmixPlanAdaptation,
    resolver: LolmixBuildResolver,
    withSlot = false,
) {
    const verb =
        note.kind === "swap" || note.top_in_matchup
            ? "top pick"
            : note.kind === "more"
              ? "more common"
              : "less common";
    const enemy = resolver.enemy(note.slot, note.enemy_champion_id);
    return `${verb}${withSlot ? itemSlotText(note) : ""} vs ${enemy.name}`;
}

// " as item 2" for a note about an item slot, else nothing.
function itemSlotText(note: LolmixPlanAdaptation) {
    const slot = itemSlot(note.section);
    return slot ? ` as item ${slot}` : "";
}

export function lolmixAdaptationTitle(adaptation: LolmixBuildAdaptation) {
    const parts = [noteTitle(adaptation)];
    if (adaptation.slotGames !== undefined) {
        parts.push(
            `${Math.round(adaptation.slotGames).toLocaleString()} games vs ${adaptation.enemy.name}`,
        );
    }
    if (adaptation.lobbyShare !== undefined) {
        parts.push(
            `about ${lolmixShortPercent(adaptation.lobbyShare)} with all known enemies counted`,
        );
    }
    return parts.join(" · ");
}

function noteTitle(note: LolmixBuildAdaptation) {
    return `${note.sectionLabel}: ${note.label} · ${longPercent(
        note.shareFrom,
    )} overall → ${longPercent(note.shareTo)} vs ${note.enemy.name}`;
}

function optionVisual(
    ids: LolmixPlanOptionIds,
    resolver: LolmixBuildResolver,
): LolmixBuildOptionVisual {
    const items = (ids.item_ids ?? []).map(resolver.item);
    const spells = (ids.spell_ids ?? []).map(resolver.spell);
    const sequence = ids.sequence ? lolmixSkillSlots(ids.sequence) : [];
    return {
        items,
        spells,
        sequence,
        label:
            items.map((item) => item.name).join(" + ") ||
            spells.map((spell) => spell.name).join(" + ") ||
            sequence.join(""),
    };
}

function sectionLabel(section: string) {
    const known = SECTION_LABELS[section];
    if (known) return known;
    const slot = itemSlot(section);
    return slot ? `Item ${slot}` : section;
}

function itemSlot(section: string) {
    return /^item_(\d+)$/.exec(section)?.[1];
}

// --- boots and the core ----------------------------------------------------

// The boots pick and the core pick are each the most common in their own
// table, so a champion with two builds can get the boots of one and the items
// of the other. A newer server then takes the boots from the games with the
// core and says so ("follows"); where it does not, the mismatch is shown
// ("rare").
export function lolmixBootsNote(
    boots: LolmixBuildPlan["boots"],
    toOption: (
        option: NonNullable<LolmixBuildPlan["boots"]>["pick"],
    ) => LolmixBuildItemOption,
): LolmixBuildBootsNote | undefined {
    if (!boots) return;
    const pickName = optionName(toOption(boots.pick));

    if (boots.chosen_among === "core_games") {
        const overall = boots.most_picked_overall;
        const overallName = overall && optionName(toOption(overall.pick));
        const title = [
            "Boots and their numbers are from the games with this core",
            overall &&
                `over all games ${overallName} are the most common (${lolmixShortPercent(
                    overall.pick.share,
                )})`,
            overall?.core_share !== undefined &&
                `with this core they are at ${lolmixShortPercent(overall.core_share)}`,
        ];
        return {
            kind: "follows",
            text: "with this core",
            options: [],
            title: title.filter(Boolean).join(" · "),
        };
    }

    const fit = boots.with_core;
    if (!fit || fit.pick_fits) return;
    const others = fit.options
        .filter((option) => option.item_ids[0] !== boots.pick.item_ids[0])
        .map(toOption);
    const games =
        fit.games !== undefined
            ? `the ${Math.round(fit.games).toLocaleString()} games with this core`
            : "the games with this core";
    const title = [
        fit.pick_share !== undefined &&
            `${pickName}: ${lolmixShortPercent(fit.pick_share)} of ${games}`,
        "The most common boots and the most common core come from two different builds",
    ];
    return {
        kind: "rare",
        text: others.length
            ? "Rare with this core, usually"
            : "Rare with this core",
        options: others,
        title: title.filter(Boolean).join(" · "),
    };
}

function optionName(option: LolmixBuildItemOption) {
    return option.items.map((item) => item.name).join(" + ");
}

// --- formatting ------------------------------------------------------------

function longPercent(value: number) {
    return `${(value * 100).toFixed(1)}%`;
}

export function lolmixJoinNames(enemies: LolmixBuildEnemy[]) {
    const names = enemies.map((enemy) => enemy.name);
    if (names.length < 2) return names.join("");
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
