import { ratingToWinrate } from "@draftgap/core/src/rating/ratings";

export function formatRating(rating: number): string {
    return formatPercentage(ratingToWinrate(rating));
}

export function formatPercentage(
    percentage: number,
    maxDecimals = 2,
    useMinDecimals = false,
): string {
    const p = (percentage * 100).toFixed(maxDecimals).toString();

    if (useMinDecimals) {
        return parseFloat(p).toString();
    }

    return p;
}

export function getRatingClass(rating: number, noOkay = false) {
    const winrate = ratingToWinrate(rating);

    if (winrate < 0.45) {
        return "text-winrate-shiggo";
    } else if (winrate < (noOkay ? 0.5 : 0.485)) {
        return "text-winrate-meh";
    } else if (winrate < 0.515 && !noOkay) {
        return "text-winrate-okay";
    } else if (winrate < 0.53) {
        return "text-winrate-good";
    } else if (winrate < 0.55) {
        return "text-winrate-great";
    } else if (isNaN(winrate)) {
        return "text-winrate-okay";
    }

    return "text-winrate-volxd";
}

// For the draft table's Others and Allies columns, which stand beside the lane
// and the score as background: the same hues dimmed, on a narrower scale.
// Nearly all of their values (97% of the top 15 rows over 40 sampled drafts)
// are within the 1.5 points that getRatingClass leaves white.
const SIDE_TINT_POINTS = 0.3;
const SIDE_STRONG_POINTS = 0.8;

export function getSideRatingClass(rating: number) {
    const points = (ratingToWinrate(rating) - 0.5) * 100;

    if (points <= -SIDE_STRONG_POINTS) return "text-winrate-shiggo/65";
    if (points <= -SIDE_TINT_POINTS) return "text-winrate-meh/55";
    if (points >= SIDE_STRONG_POINTS) return "text-winrate-good/85";
    if (points >= SIDE_TINT_POINTS) return "text-winrate-good/55";
    return "text-neutral-500";
}
