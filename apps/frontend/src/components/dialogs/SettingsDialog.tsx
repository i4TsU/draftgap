import { Icon } from "solid-heroicons";
import { questionMarkCircle } from "solid-heroicons/solid-mini";
import { Show } from "solid-js";
import { ButtonGroup, ButtonGroupOption } from "../common/ButtonGroup";
import { Switch } from "../common/Switch";
import {
    RiskLevel,
    displayNameByRiskLevel,
} from "@draftgap/core/src/risk/risk-level";
import { useUser } from "../../contexts/UserContext";
import { useMedia } from "../../hooks/useMedia";
import {
    DraftTablePlacement,
    StatsSite,
} from "@draftgap/core/src/models/user/Config";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "../common/Dialog";
import { FAQDialog } from "./FAQDialog";
import { normalizeLolmixPort } from "../../api/lolmix-api";
import { LolmixConnectionStatusPanel } from "../lolmix/LolmixConnectionPanel";
import {
    LOLMIX_MIN_PICK_RATE_OPTIONS,
    formatLolmixMinPickRate,
    normalizeLolmixMinPickRate,
} from "../lolmix/lolmix-display";

export default function SettingsDialog() {
    const { isDesktop } = useMedia();
    const { config, setConfig } = useUser();

    const riskLevelOptions: ButtonGroupOption<RiskLevel>[] = RiskLevel.map(
        (level) => ({
            value: level,
            label: displayNameByRiskLevel[level],
        }),
    );

    const draftTablePlacementOptions = [
        {
            value: DraftTablePlacement.Bottom,
            label: "Bottom",
        },
        {
            value: DraftTablePlacement.InPlace,
            label: "In Place",
        },
        {
            value: DraftTablePlacement.Hidden,
            label: "Hidden",
        },
    ];

    const lolmixMinPickRateOptions: ButtonGroupOption<number>[] =
        LOLMIX_MIN_PICK_RATE_OPTIONS.map((rate) => ({
            value: rate,
            label: formatLolmixMinPickRate(rate),
        }));

    const statsSiteOptions = [
        {
            value: "lolalytics",
            label: "lolalytics",
        },
        {
            value: "u.gg",
            label: "u.gg",
        },
        {
            value: "op.gg",
            label: "op.gg",
        },
    ] as const;

    return (
        <DialogContent>
            <DialogHeader>
                <DialogTitle>Settings</DialogTitle>
            </DialogHeader>
            <div>
                <h3 class="text-3xl uppercase">Draft</h3>
                <div class="flex space-x-16 items-center justify-between mt-2">
                    <span class="text-lg uppercase">
                        Ignore individual champion winrates
                    </span>
                    <Switch
                        checked={config.ignoreChampionWinrates}
                        onChange={() =>
                            setConfig({
                                ignoreChampionWinrates:
                                    !config.ignoreChampionWinrates,
                            })
                        }
                    />
                </div>
                <div class="flex items-center mt-1 mb-1 gap-1">
                    <span class="text-lg uppercase block">Risk level</span>
                    <Dialog>
                        <DialogTrigger>
                            <Icon
                                path={questionMarkCircle}
                                class="w-5 inline text-neutral-400 -mt-1"
                            />
                        </DialogTrigger>
                        <FAQDialog />
                    </Dialog>
                </div>
                <ButtonGroup
                    options={riskLevelOptions}
                    selected={config.riskLevel}
                    size="sm"
                    onChange={(value: RiskLevel) =>
                        setConfig({
                            riskLevel: value,
                        })
                    }
                />
            </div>
            <div>
                <h3 class="text-3xl uppercase">UI</h3>
                <div class="flex space-x-8 items-center justify-between mt-2">
                    <span class="text-lg uppercase">
                        Place favourites at top of suggestions
                    </span>
                    <Switch
                        checked={config.showFavouritesAtTop}
                        onChange={() =>
                            setConfig({
                                showFavouritesAtTop:
                                    !config.showFavouritesAtTop,
                            })
                        }
                    />
                </div>

                <Show when={isDesktop}>
                    <div class="flex flex-col gap-1 mt-2">
                        <span class="text-lg uppercase">
                            Place banned champion suggestions at
                        </span>
                        <ButtonGroup
                            options={draftTablePlacementOptions}
                            selected={config.banPlacement}
                            size="sm"
                            onChange={(v) =>
                                setConfig({
                                    banPlacement: v,
                                })
                            }
                        />
                    </div>
                    <div class="flex flex-col gap-1 mt-2">
                        <span class="text-lg uppercase">
                            Place unowned champion suggestions at
                        </span>
                        <ButtonGroup
                            options={[
                                {
                                    value: DraftTablePlacement.Bottom,
                                    label: "Bottom",
                                },
                                {
                                    value: DraftTablePlacement.InPlace,
                                    label: "In Place",
                                },
                                {
                                    value: DraftTablePlacement.Hidden,
                                    label: "Hidden",
                                },
                            ]}
                            size="sm"
                            selected={config.unownedPlacement}
                            onChange={(v) =>
                                setConfig({
                                    unownedPlacement: v,
                                })
                            }
                        />
                    </div>
                </Show>

                <div class="flex space-x-8 items-center justify-between mt-2">
                    <span class="text-lg uppercase">
                        Show advanced winrates
                    </span>
                    <Switch
                        checked={config.showAdvancedWinrates}
                        onChange={() =>
                            setConfig({
                                showAdvancedWinrates:
                                    !config.showAdvancedWinrates,
                            })
                        }
                    />
                </div>
            </div>

            <Show when={isDesktop}>
                <div>
                    <h3 class="text-3xl uppercase">League Client</h3>
                    <div class="flex space-x-16 items-center justify-between mt-2">
                        <span class="text-lg uppercase">
                            Disable league client integration
                        </span>
                        <Switch
                            checked={config.disableLeagueClientIntegration}
                            onChange={() =>
                                setConfig({
                                    disableLeagueClientIntegration:
                                        !config.disableLeagueClientIntegration,
                                })
                            }
                        />
                    </div>
                </div>
            </Show>

            <div>
                <h3 class="text-3xl uppercase">Lolmix</h3>
                <div class="flex flex-col gap-2 mt-2">
                    <label class="flex space-x-8 items-center justify-between">
                        <span class="text-lg uppercase">Local server host</span>
                        <input
                            type="text"
                            value={config.lolmixServerHost}
                            class="bg-[#141414] border border-neutral-700 rounded-md px-3 py-1 text-lg text-neutral-100 w-44 text-right"
                            onInput={(event) =>
                                setConfig({
                                    lolmixServerHost: event.currentTarget.value,
                                })
                            }
                        />
                    </label>
                    <label class="flex space-x-8 items-center justify-between">
                        <span class="text-lg uppercase">Local server port</span>
                        <input
                            type="number"
                            min={1}
                            max={65535}
                            value={config.lolmixServerPort}
                            class="bg-[#141414] border border-neutral-700 rounded-md px-3 py-1 text-lg text-neutral-100 w-28 text-right"
                            onInput={(event) =>
                                setConfig({
                                    lolmixServerPort: normalizeLolmixPort(
                                        event.currentTarget.value,
                                    ),
                                })
                            }
                        />
                    </label>
                    <div class="flex space-x-8 items-center justify-between">
                        <span class="text-lg uppercase">
                            Use cached champion stats
                        </span>
                        <Switch
                            checked={config.lolmixUseCache}
                            onChange={() =>
                                setConfig({
                                    lolmixUseCache: !config.lolmixUseCache,
                                })
                            }
                        />
                    </div>
                    <div class="flex flex-col gap-1">
                        <span class="text-lg uppercase">Minimum pick rate</span>
                        <span class="text-sm text-neutral-400">
                            Build options picked less often than this are faded,
                            and recommended only when there is nothing else.
                        </span>
                        <ButtonGroup
                            options={lolmixMinPickRateOptions}
                            selected={normalizeLolmixMinPickRate(
                                config.lolmixPickRateFloor,
                            )}
                            size="sm"
                            onChange={(value: number) =>
                                setConfig({
                                    lolmixPickRateFloor: value,
                                })
                            }
                        />
                    </div>
                    <LolmixConnectionStatusPanel />
                </div>
            </div>

            <div>
                <h3 class="text-3xl uppercase">Misc</h3>
                <div class="flex flex-col gap-1 mt-2">
                    <span class="text-lg uppercase">Favourite builds site</span>
                    <ButtonGroup
                        options={statsSiteOptions}
                        selected={config.defaultStatsSite}
                        size="sm"
                        onChange={(value: StatsSite) =>
                            setConfig({
                                defaultStatsSite: value,
                            })
                        }
                    />
                </div>
            </div>
        </DialogContent>
    );
}
