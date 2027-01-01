import { Icon } from "solid-heroicons";
import { chevronRight, xMark } from "solid-heroicons/solid";
import { Component, Index, Show, createMemo } from "solid-js";
import type {
    LolmixWinBuild,
    LolmixWinDecision,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import { cn } from "../../utils/style";
import { LolmixClientSpellHint } from "./LolmixClientSpellHint";
import type { IconSize } from "./LolmixIcons";
import {
    WinDiff,
    WinGamesShare,
    WinIcon,
    WinIcons,
    WinStrip,
} from "./LolmixWinParts";
import {
    LolmixWinFullTable,
    type LolmixWinDisclosure,
    type LolmixWinTableWidth,
} from "./LolmixWinTable";
import type { LolmixRowSize } from "./lolmix-layout";
import {
    lolmixWinView,
    type LolmixWinContext,
    type LolmixWinRowModel,
} from "./lolmix-win";
import {
    isLolmixWinPathDecision,
    lolmixWinBuildNow,
    lolmixWinPathEntries,
    lolmixWinPending,
    type LolmixWinChooser,
} from "./lolmix-win-path";
import {
    lolmixWinSteps,
    lolmixWinStepsSource,
    type LolmixWinStepModel,
    type LolmixWinStepOption,
} from "./lolmix-win-steps";

// The steps of the shown build in play order. Per step: what the build takes
// with its difference, games and share in columns shared by all steps, under
// its name the whole table as a strip of ticks, and smaller the rows tied with
// it and the most picked one. A step opens its full
// table in place; from there the same decision in the keystone's own games and
// in all games is one click away.
//
// Steps whose numbers come from a first-item page stand behind a rule under a
// line that names the item. A pick without one row above the cutoff is
// dimmed and its reason is a dashed low-sample tag.
//
// With a `chooser` (in game) the item steps take other items: a click on one of
// the other rows, or on a row of the opened table, takes it, and the line above
// the steps names the player's items and takes them back.
//
// The columns follow the width of the layout column (LolmixSizedColumn is the
// container): narrow, the label is above the pick and the other rows below it;
// from 28rem the label stands left; from 42rem the other rows stand right. A
// few chosen steps (`only`) keep them below: beside a single row that column
// is mostly empty, and the name needs its room.

const FEW_STEPS_GRID_CLASS =
    "grid gap-x-2.5 grid-cols-[minmax(0,1fr)_max-content_max-content_max-content] @md:grid-cols-[8.25rem_minmax(0,1fr)_max-content_max-content_max-content]";
const GRID_CLASS =
    "grid gap-x-2.5 grid-cols-[minmax(0,1fr)_max-content_max-content_max-content] @md:grid-cols-[8.25rem_minmax(0,1fr)_max-content_max-content_max-content] @2xl:gap-x-3 @2xl:grid-cols-[8.25rem_minmax(0,1fr)_max-content_max-content_max-content_15.5rem]";

const SIZES: Record<
    LolmixRowSize,
    {
        icon: IconSize;
        otherIcon: IconSize;
        name: string;
        diff: string;
        count: string;
        other: string;
        row: string;
    }
> = {
    compact: {
        icon: "md",
        otherIcon: "xs",
        name: "text-xs",
        diff: "text-sm",
        count: "text-xs",
        other: "text-[11px]",
        row: "py-1",
    },
    regular: {
        icon: "md",
        otherIcon: "sm",
        name: "text-sm",
        diff: "text-lg",
        count: "text-sm",
        other: "text-xs",
        row: "py-1.5",
    },
    large: {
        icon: "lg",
        otherIcon: "sm",
        name: "text-sm @2xl:text-base",
        diff: "text-xl",
        count: "text-base",
        other: "text-xs",
        row: "py-1.5",
    },
};

export const LolmixWinSteps: Component<{
    block: LolmixWinTables;
    // Undefined when no keystone page loaded: the tables over all games.
    build: LolmixWinBuild | undefined;
    ctx: LolmixWinContext;
    // The size its column fits (lolmixRowSize).
    size: LolmixRowSize;
    // The room of an opened table.
    width: LolmixWinTableWidth;
    disclosure: LolmixWinDisclosure;
    // The only steps to show, when given: champ select shows the summoners.
    only?: readonly LolmixWinDecision[];
    // Lets the player take other items, which needs a build to follow them.
    chooser?: LolmixWinChooser;
}> = (props) => {
    const steps = createMemo(() =>
        lolmixWinSteps(props.block, props.build, props.ctx, {
            only: props.only,
            chooser: props.chooser,
        }),
    );
    // What the tables behind the steps are drawn around.
    const buildNow = createMemo(() =>
        lolmixWinBuildNow(props.block, props.build, props.chooser),
    );
    // The line of the player's items stays when a build has no step to show:
    // it is the way back from them.
    const pathChooser = () =>
        props.build &&
        (steps().length > 0 ||
            Object.keys(props.chooser?.path ?? {}).length > 0)
            ? props.chooser
            : undefined;
    const source = createMemo(() =>
        lolmixWinStepsSource(
            lolmixWinView(props.block, props.build?.view ?? "all"),
            props.ctx,
        ),
    );

    return (
        <Show when={steps().length > 0 || pathChooser()}>
            <section class="min-w-0" aria-label="Build steps">
                <Show when={pathChooser()}>
                    {(chooser) => <PathLine {...props} chooser={chooser()} />}
                </Show>
                <Show when={steps().length > 0}>
                    <div class={props.only ? FEW_STEPS_GRID_CLASS : GRID_CLASS}>
                        <div class="col-span-full grid grid-cols-subgrid items-baseline pb-0.5 text-[10px] font-semibold uppercase leading-4 tracking-wide text-neutral-500">
                            <Show
                                when={!props.only}
                                // A few named steps: each row's own label is the
                                // heading, and this line only says whose games.
                                fallback={
                                    <>
                                        <span class="col-span-1 text-[11px] font-normal normal-case leading-tight tracking-normal @md:col-span-2">
                                            {source()}
                                        </span>
                                        <span class="text-right">Diff</span>
                                        <span class="text-right">Games</span>
                                        <span class="text-right">Share</span>
                                    </>
                                }
                            >
                                <span class="text-[11px] text-neutral-300">
                                    {props.build ? "Build" : "Steps"}
                                </span>
                                <span class="text-right @md:order-1">Diff</span>
                                <span class="text-right @md:order-1">
                                    Games
                                </span>
                                <span class="text-right @md:order-1">
                                    Share
                                </span>
                                <span class="col-span-full text-[11px] font-normal normal-case leading-tight tracking-normal @md:col-span-1">
                                    {source()}
                                </span>
                                <span class="col-span-full font-normal normal-case leading-tight tracking-normal @md:order-1 @md:col-start-2 @2xl:col-span-1 @2xl:col-start-auto">
                                    =: tied · ticks: the options by diff, tall =
                                    many games
                                </span>
                            </Show>
                        </div>
                        <Index each={steps()}>
                            {(step) => (
                                <Step
                                    {...props}
                                    build={buildNow()}
                                    step={step()}
                                />
                            )}
                        </Index>
                    </div>
                </Show>
            </section>
        </Show>
    );
};

// The player's own items, each with a way back. Without one it says how to
// take one.
const PathLine: Component<{
    block: LolmixWinTables;
    build: LolmixWinBuild | undefined;
    ctx: LolmixWinContext;
    chooser: LolmixWinChooser;
}> = (props) => {
    const entries = createMemo(() =>
        lolmixWinPathEntries(
            props.block,
            props.build,
            props.chooser.path,
            lolmixWinPending(props.block, props.build, props.chooser),
            props.ctx,
        ),
    );
    let line: HTMLDivElement | undefined;
    // The button that was clicked goes, and the keyboard's place stays here.
    const takeFocus = () => line?.focus({ preventScroll: true });
    return (
        <div
            ref={line}
            tabIndex={-1}
            class="pb-1.5 text-[11px] leading-snug text-neutral-400 outline-none"
        >
            <Show
                when={entries().length > 0}
                fallback={
                    <p>
                        Buying something else? Click it in its step (open the
                        step for the full list) and the rest of the build
                        follows.
                    </p>
                }
            >
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span class="font-semibold uppercase tracking-wide text-neutral-300">
                        Your picks
                    </span>
                    <Index each={entries()}>
                        {(entry) => (
                            <button
                                type="button"
                                class={cn(
                                    "flex items-center gap-1 rounded-md bg-neutral-800 py-0.5 pl-0.5 pr-1 text-neutral-200 transition hover:bg-neutral-700",
                                    entry().problem && "opacity-60",
                                )}
                                title={entry().title}
                                aria-label={entry().title}
                                onClick={() => {
                                    props.chooser.choose(
                                        entry().decision,
                                        undefined,
                                    );
                                    takeFocus();
                                }}
                            >
                                <WinIcon icon={entry().icon} size="sm" />
                                {entry().label}
                                <Icon
                                    path={xMark}
                                    class="h-3 w-3 text-neutral-400"
                                />
                            </button>
                        )}
                    </Index>
                    <button
                        type="button"
                        class="font-semibold uppercase text-blue-300 hover:text-blue-200"
                        title="Take every item of the build again."
                        onClick={() => {
                            props.chooser.clear();
                            takeFocus();
                        }}
                    >
                        Reset
                    </button>
                </div>
                <Index each={entries().filter((entry) => entry.problem)}>
                    {(entry) => (
                        <p class="pt-0.5 text-amber-200/90">
                            {entry().problem}
                        </p>
                    )}
                </Index>
            </Show>
        </div>
    );
};

const Step: Component<{
    step: LolmixWinStepModel;
    block: LolmixWinTables;
    build: LolmixWinBuild | undefined;
    ctx: LolmixWinContext;
    size: LolmixRowSize;
    width: LolmixWinTableWidth;
    disclosure: LolmixWinDisclosure;
    only?: readonly LolmixWinDecision[];
    chooser?: LolmixWinChooser;
}> = (props) => {
    let toggle: HTMLButtonElement | undefined;
    const sizes = () => SIZES[props.size];
    const open = () => props.disclosure.isOpen(props.step.tableId);
    // Taking the item the build would take is the same as having none.
    const choose = (option: { key: string; choice: number | undefined }) => {
        const { decision, pick, others } = props.step;
        if (option.choice === undefined || option.key === pick.key) return;
        if (!isLolmixWinPathDecision(decision)) return;
        const own = others.find((other) => other.insteadOf);
        props.chooser?.choose(
            decision,
            option.key === own?.key ? undefined : option.choice,
        );
        // The rest of the build is what the player wants to see next.
        if (open()) props.disclosure.setOpen(props.step.tableId, false);
        // What was clicked can be gone now, and the keyboard's place with it.
        toggle?.focus();
    };
    const rule = () =>
        props.step.mixedText ? "border-neutral-500" : "border-transparent";

    return (
        <>
            <Show when={props.step.mixedStart}>
                <p
                    class={cn(
                        "col-span-full border-l-2 border-t border-l-neutral-500 border-t-neutral-800 pl-1.5 pt-1 text-[11px] leading-4 text-neutral-300",
                        props.step.pending === "stale" && "opacity-50",
                    )}
                >
                    {props.step.mixedText}
                </p>
            </Show>
            {/* The whole row opens the table; the button in it is for the
                keyboard, and the other rows are buttons of their own. */}
            <div
                title={props.step.title}
                class={cn(
                    "col-span-full grid cursor-pointer grid-cols-subgrid items-center gap-y-1 border-l-2 pl-1 text-left transition hover:bg-neutral-800/50",
                    sizes().row,
                    rule(),
                    !props.step.mixedText || !props.step.mixedStart
                        ? "border-t border-t-neutral-800"
                        : undefined,
                    open() && "bg-neutral-800/40",
                    props.step.pending === "stale" && "opacity-50",
                )}
                onClick={() =>
                    props.disclosure.setOpen(props.step.tableId, !open())
                }
            >
                <span class="col-span-full flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 @md:col-span-1">
                    <button
                        ref={toggle}
                        type="button"
                        aria-expanded={open()}
                        class="flex items-center gap-1 text-left text-[11px] font-semibold uppercase tracking-wide text-neutral-400 @md:w-full"
                    >
                        <Icon
                            path={chevronRight}
                            class={cn(
                                "h-3 w-3 shrink-0 text-neutral-500 transition",
                                open() && "rotate-90",
                            )}
                        />
                        {props.step.label}
                    </button>
                    <span
                        class={cn(
                            "text-[10px] uppercase leading-[14px] tracking-wide",
                            props.step.chosen
                                ? "rounded-sm bg-neutral-200 px-1 font-semibold text-neutral-900 @md:ml-4"
                                : props.step.thin
                                  ? "rounded-sm border border-dashed border-neutral-600 px-1 text-neutral-400"
                                  : "text-neutral-300 @md:pl-4",
                        )}
                        title={props.step.reason.title}
                    >
                        {/* Breaks between its parts only. */}
                        {props.step.reason.text.replace(
                            "most picked",
                            "most\u00a0picked",
                        )}
                    </span>
                    <Show when={props.step.pending === "changed"}>
                        <span
                            class="text-[10px] uppercase leading-[14px] tracking-wide text-neutral-400 @md:pl-4"
                            role="status"
                        >
                            updating
                        </span>
                    </Show>
                </span>
                <span
                    class={cn(
                        "flex min-w-0 gap-1.5",
                        // The letters are the name: the strip goes below them.
                        props.step.pick.skills
                            ? "flex-col items-start"
                            : "items-center",
                    )}
                >
                    <PickIcons
                        option={props.step.pick}
                        ordered={props.step.decision === "skill_order"}
                        size={sizes().icon}
                        dim={props.step.thin}
                    />
                    <Show when={props.step.pick.skills}>
                        <Strip step={props.step} />
                    </Show>
                    <Show when={!props.step.pick.skills}>
                        <span class="flex min-w-0 flex-1 flex-col gap-1">
                            <span
                                class={cn(
                                    "line-clamp-2 min-w-0 leading-tight",
                                    sizes().name,
                                    props.step.thin
                                        ? "text-neutral-300"
                                        : "font-medium text-neutral-50",
                                )}
                            >
                                {props.step.pick.name}
                            </span>
                            <Strip step={props.step} />
                        </span>
                    </Show>
                </span>
                <WinDiff
                    number={props.step.pick.diff}
                    class={cn(
                        "text-right leading-none",
                        sizes().diff,
                        props.step.thin && "opacity-75",
                    )}
                    marginClass="text-[0.65em] text-neutral-400"
                />
                <span
                    class={cn(
                        "text-right tabular-nums",
                        sizes().count,
                        props.step.thin
                            ? "text-neutral-400"
                            : "text-neutral-100",
                    )}
                >
                    {props.step.pick.gamesText}
                </span>
                <span
                    class={cn(
                        "text-right tabular-nums",
                        sizes().count,
                        props.step.thin
                            ? "text-neutral-400"
                            : "text-neutral-100",
                    )}
                >
                    {props.step.pick.shareText}
                </span>
                <Show when={props.step.others.length > 0}>
                    <span
                        class={cn(
                            "col-span-full flex flex-wrap items-center gap-x-3 gap-y-1 pl-1 @md:col-span-4 @md:col-start-2 @md:pl-0",
                            !props.only &&
                                "@2xl:col-span-1 @2xl:col-start-auto",
                            sizes().other,
                        )}
                    >
                        <Index each={props.step.others}>
                            {(option) => (
                                <Other
                                    option={option()}
                                    size={sizes().otherIcon}
                                    onChoose={choose}
                                />
                            )}
                        </Index>
                    </span>
                </Show>
                <Show when={props.step.note}>
                    <span class="col-span-full text-[11px] leading-snug text-neutral-400 @md:col-start-2">
                        {props.step.note}
                    </span>
                </Show>
            </div>
            <Show when={props.step.decision === "summoners" && props.build}>
                <div class="col-span-full empty:hidden @md:col-start-2">
                    <LolmixClientSpellHint
                        dataset={props.ctx.dataset}
                        recommended={props.step.pick.icons.flatMap((icon) =>
                            icon.kind === "spell" ? [icon.id] : [],
                        )}
                        class={sizes().other}
                    />
                </div>
            </Show>
            <Show when={open()}>
                <Tables
                    {...props}
                    onSelect={(row) =>
                        choose({ key: row.key, choice: row.ids[0] })
                    }
                />
            </Show>
        </>
    );
};

// The table of a step, and the same decision in other games on demand.
const Tables: Component<{
    step: LolmixWinStepModel;
    block: LolmixWinTables;
    build: LolmixWinBuild | undefined;
    ctx: LolmixWinContext;
    width: LolmixWinTableWidth;
    disclosure: LolmixWinDisclosure;
    chooser?: LolmixWinChooser;
    onSelect: (row: LolmixWinRowModel) => void;
}> = (props) => {
    const chooseFor = () =>
        props.chooser && isLolmixWinPathDecision(props.step.decision)
            ? props.build
            : undefined;
    return (
        <div class="col-span-full flex min-w-0 flex-col gap-1 pb-2">
            <LolmixWinFullTable
                block={props.block}
                ctx={props.ctx}
                viewKey={props.step.viewKey}
                decision={props.step.decision}
                build={props.build}
                disclosure={props.disclosure}
                width={props.width}
                chooseFor={chooseFor()}
                onSelect={props.onSelect}
            />
            <Index each={props.step.otherViews}>
                {(other) => {
                    const open = () => props.disclosure.isOpen(other().id);
                    return (
                        <>
                            <button
                                type="button"
                                aria-expanded={open()}
                                class="flex items-center gap-1 rounded-sm px-1 text-left text-[11px] text-neutral-400 transition hover:text-neutral-100"
                                onClick={() =>
                                    props.disclosure.setOpen(
                                        other().id,
                                        !open(),
                                    )
                                }
                            >
                                <Icon
                                    path={chevronRight}
                                    class={cn(
                                        "h-3 w-3 shrink-0 transition",
                                        open() && "rotate-90",
                                    )}
                                />
                                {other().label}
                            </button>
                            <Show when={open()}>
                                <LolmixWinFullTable
                                    block={props.block}
                                    ctx={props.ctx}
                                    viewKey={other().key}
                                    decision={props.step.decision}
                                    disclosure={props.disclosure}
                                    width={props.width}
                                    chooseFor={chooseFor()}
                                    onSelect={props.onSelect}
                                />
                            </Show>
                        </>
                    );
                }}
            </Index>
        </div>
    );
};

const Strip: Component<{ step: LolmixWinStepModel }> = (props) => (
    <Show when={props.step.strip}>
        {(strip) => (
            <WinStrip
                strip={strip()}
                number={props.step.pick.diff}
                class={cn(
                    "h-3 w-full max-w-40",
                    props.step.thin && "opacity-75",
                )}
            />
        )}
    </Show>
);

const PickIcons: Component<{
    option: LolmixWinStepOption;
    ordered: boolean;
    size: IconSize;
    dim: boolean;
}> = (props) => (
    <span
        class={cn(
            "flex shrink-0 items-center",
            props.ordered ? "gap-1" : "gap-0.5",
            props.dim && "opacity-60",
        )}
    >
        <Show
            when={props.ordered}
            fallback={
                <WinIcons
                    icons={props.option.icons}
                    // Six letters stand in the room of an item and its name.
                    size={props.option.skills ? "sm" : props.size}
                    class={
                        props.option.skills && props.size === "lg"
                            ? "@min-[47rem]:h-7 @min-[47rem]:w-7 @min-[47rem]:text-xs"
                            : undefined
                    }
                />
            }
        >
            <Index each={props.option.icons}>
                {(icon, index) => (
                    <>
                        <Show when={index > 0}>
                            <span class="text-xs text-neutral-500">›</span>
                        </Show>
                        <WinIcons
                            icons={[icon()]}
                            size={props.size === "lg" ? "md" : props.size}
                        />
                    </>
                )}
            </Index>
        </Show>
    </span>
);

// A tied row, the most picked one or what the build would take: the icon stands
// for the name. Where the player can choose, a click takes it.
const Other: Component<{
    option: LolmixWinStepOption;
    size: IconSize;
    onChoose: (option: LolmixWinStepOption) => void;
}> = (props) => (
    <Show
        when={props.option.choice !== undefined}
        fallback={
            <span
                class="inline-flex items-center gap-1 whitespace-nowrap"
                title={props.option.title}
            >
                <OtherContent option={props.option} size={props.size} />
            </span>
        }
    >
        <button
            type="button"
            class="-mx-1 inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1 transition hover:bg-neutral-700"
            title={props.option.title}
            aria-label={props.option.title}
            onClick={(event) => {
                event.stopPropagation();
                props.onChoose(props.option);
            }}
        >
            <OtherContent option={props.option} size={props.size} />
        </button>
    </Show>
);

const OtherContent: Component<{
    option: LolmixWinStepOption;
    size: IconSize;
}> = (props) => (
    <>
        <Show when={props.option.insteadOf}>
            <span class="text-neutral-400">instead of</span>
        </Show>
        <Show when={props.option.tied}>
            <span class="text-neutral-400">=</span>
        </Show>
        <Show
            when={!props.option.skills}
            fallback={
                <span class="font-semibold text-neutral-300">
                    {props.option.name}
                </span>
            }
        >
            <WinIcons icons={props.option.icons} size={props.size} />
        </Show>
        <WinDiff
            number={{ ...props.option.diff, marginText: undefined }}
            class="ml-0.5"
        />
        <WinGamesShare
            gamesText={props.option.gamesText}
            shareText={props.option.shareText}
        />
        <Show when={props.option.mostPicked}>
            <span class="text-neutral-400">most picked</span>
        </Show>
    </>
);
