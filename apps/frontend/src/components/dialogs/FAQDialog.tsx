import { LANE_MATCHUP_WEIGHT } from "@draftgap/core/src/draft/suggestions";
import { DialogContent, DialogHeader, DialogTitle } from "../common/Dialog";

export function FAQDialog() {
    return (
        <DialogContent class="max-w-2xl">
            <DialogHeader>
                <DialogTitle>FAQ</DialogTitle>
            </DialogHeader>
            <div>
                <h2 class="text-2xl uppercase">What is DraftGap?</h2>
                <p class="font-body">
                    DraftGap is a tool to help you pick the best champion for
                    each situation. In the table, you can see all possible
                    champions to pick, and a score for how good each one is in
                    this draft.
                </p>
            </div>

            <div>
                <h2 class="text-2xl uppercase">How does this work?</h2>
                <p class="font-body">
                    The score of a pick adds up three things: the champion's own
                    winrate, its matchup against the lane opponent, and its
                    matchups against the other enemies. The lane matchup counts{" "}
                    {LANE_MATCHUP_WEIGHT} times, or less while it is not certain
                    that the enemy plays there, and in the bot lane both enemies
                    there are lane opponents. Synergy with allies does not
                    count; the allies column shows it. A score of 50 is an
                    average pick. It is not a winrate.
                </p>
                <p class="font-body mt-2">
                    The winrates of the two teams and the analysis tab count
                    every matchup once and include the duos within each team.
                    That method is based on the work of{" "}
                    <a
                        href="https://www.youtube.com/@Jayensee"
                        class="text-blue-500"
                        target="_blank"
                    >
                        Jayensee
                    </a>{" "}
                    and is explained in his{" "}
                    <a
                        href="https://www.youtube.com/watch?v=YQkWmysNBt8"
                        class="text-blue-500"
                        target="_blank"
                    >
                        great video
                    </a>
                    .
                </p>
            </div>

            <div>
                <h2 class="text-2xl uppercase">
                    Does DraftGap have any shortcomings?
                </h2>
                <p class="font-body">
                    DraftGap is not perfect, and there are several things to
                    keep in mind. The overall team comp identity is not taken
                    into account. The synergy of duos within a team is used in
                    the team winrates, but the tool does not know about team
                    comp identity like 'engage' or 'poke'. Damage composition is
                    also not used in the calculation (but it is shown, above the
                    team winrate), so you need to keep this in mind on you own.
                    <br />
                    These shortcomings result from the fact that there is not
                    enough data to make a perfect prediction. And we do not want
                    to incorporate opinions like 'malphite is an engage
                    champion' into the tool, as using just data is the most
                    objective way to make a decision.
                </p>
            </div>

            <div>
                <h2 class="text-2xl uppercase">Where is the data from?</h2>
                <p class="font-body">
                    The data used are the current Emerald+{" "}
                    <a
                        href="https://lolalytics.com"
                        class="text-blue-500"
                        target="_blank"
                    >
                        Lolalytics
                    </a>{" "}
                    solo/duo winrates from all regions of the last 30 days. The
                    data is updated every 12 hours.
                </p>
            </div>

            <div>
                <h2 class="text-2xl uppercase">
                    Why can I not filter data based on rank?
                </h2>
                <p class="font-body">
                    Since we are using data from Lolalytics, adding more ranks
                    to filter on will result in more than doubling the cost we
                    are imposing on Lolalytics. We do not want to impose any
                    more cost than we already are, thus we only support data for
                    one rank. Besides this reason, allowing for filtering by
                    higher ranks will also result in a lot more data sample size
                    issues, resulting in less accurate predictions.
                </p>
            </div>

            <div>
                <h2 class="text-2xl uppercase" id="faq-verdict">
                    What does the bracket beside the scores mean?
                </h2>
                <p class="font-body">
                    The champions that are in contention for a role carry a
                    bracket beside their scores, wherever they are in the table,
                    with a dot on the one with the highest estimate. Its tooltip
                    says how far ahead that champion is. Clear: it stands apart
                    from the other candidates on these numbers. Lean: it is
                    ahead, and others are close. Toss-up: the champions marked
                    are too close to tell apart, and their order means little.
                </p>
                <p class="font-body mt-2">
                    The comparison weighs the estimates against their margin of
                    error, which covers small samples and nothing else. A
                    champion that is played mostly in another role is called
                    lean at most, however far ahead it is, because its numbers
                    describe the players who take it there, not everyone who
                    might. It says what the numbers show. It does not say how
                    your game will go.
                </p>
            </div>

            <div>
                <h2 class="text-2xl uppercase" id="faq-risk-level">
                    How does the risk level work?
                </h2>
                <p class="font-body">
                    The risk level sets how much a duo or matchup with few games
                    is trusted. Every duo and matchup is pulled toward what the
                    two champions' own win rates predict, and the fewer games it
                    has, the further it is pulled.
                </p>
                <p class="font-body mt-2">
                    At Medium, the default, the strength of that pull is
                    measured from the data: it matches how much duos and
                    matchups of each kind really differ from that prediction.
                    Lower levels pull harder, so suggestions rest more on each
                    champion's own win rate. Higher levels pull less, so duos
                    and matchups with few games show larger swings: a niche
                    counter that is rarely seen can show up, and more of what
                    shows up is noise.
                </p>
                <p class="font-body mt-2">
                    The bracket on the champions in contention does not move
                    with the risk level. It is always measured at Medium, so a
                    higher level cannot make a pick look more settled than the
                    data say. The score column does follow the risk level, which
                    is why the champion with the dot is not always the one with
                    the highest score shown.
                </p>
            </div>

            <p class="font-body font-bold">
                If you have any other questions, feedback, bug reports or
                feature requests, feel free to send an email to:{" "}
                <a
                    href="mailto:vigovlugt+draftgap@gmail.com"
                    class="text-blue-500 font-normal"
                    target="_blank"
                >
                    vigovlugt+draftgap@gmail.com
                </a>
            </p>
        </DialogContent>
    );
}
