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

// The draft table's Others and Allies columns stay close to even: over 40
// sampled drafts, 97% of the values in the top 15 rows are within the 1.5
// points that getRatingClass leaves white. Each has a narrower scale.

const pointsFromEven = (rating: number) =>
    (ratingToWinrate(rating) - 0.5) * 100;

// Others: the colours of getRatingClass, from smaller differences on.
export function getOthersRatingClass(rating: number) {
    const points = pointsFromEven(rating);

    if (points <= -0.6) return "text-winrate-shiggo";
    if (points <= -0.2) return "text-winrate-meh";
    if (points >= 0.6) return "text-winrate-great";
    if (points >= 0.2) return "text-winrate-good";
    return "text-winrate-okay";
}

// Allies are not in the score, so the column has no hue: a better value is a
// lighter grey, and the lightest is still quieter than the other columns.
export function getAlliesRatingClass(rating: number) {
    const points = pointsFromEven(rating);

    if (points <= -0.7) return "text-neutral-300/38";
    if (points <= -0.25) return "text-neutral-300/47";
    if (points >= 0.7) return "text-neutral-300/86";
    if (points >= 0.25) return "text-neutral-300/70";
    return "text-neutral-300/57";
}
