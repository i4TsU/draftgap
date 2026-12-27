// Probability mathematics for comparing candidates whose estimates carry an
// error. Deterministic: no random numbers, so a list never flickers between
// two verdicts.

// Standard normal distribution function (Abramowitz and Stegun 7.1.26,
// absolute error below 1.5e-7).
export function normalCdf(x: number) {
    const t = 1 / (1 + (0.3275911 * Math.abs(x)) / Math.SQRT2);
    const y =
        1 -
        ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t -
            0.284496736) *
            t +
            0.254829592) *
            t *
            Math.exp((-x * x) / 2);
    return x >= 0 ? 0.5 * (1 + y) : Math.max(0, 0.5 * (1 - y));
}

export function normalPdf(x: number) {
    return Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);
}

// A candidate this many standard deviations (of the difference) below the
// highest estimate is given probability 0 without integrating. At 5 the
// probability left out is below 3e-7 per candidate.
const NEGLIGIBLE_Z = 5;
const MIN_GRID_POINTS = 161;
const MAX_GRID_POINTS = 2001;

// For each candidate, the probability that its true value is the highest,
// when each true value is normal around its estimate with its error sd and
// the errors are independent. Sums to 1. Candidates with exactly equal
// estimates and errors get equal shares.
export function probabilityBest(
    estimates: readonly number[],
    errorSds: readonly number[],
) {
    const count = estimates.length;
    if (count === 0) return [];
    if (count === 1) return [1];

    let leader = 0;
    let maxSd = 0;
    for (let i = 0; i < count; i++) {
        if (estimates[i]! > estimates[leader]!) leader = i;
        maxSd = Math.max(maxSd, errorSds[i]!);
    }
    const top = estimates[leader]!;

    // No error anywhere: the highest estimate is the best, ties share.
    if (!(maxSd > 0)) {
        const ties = estimates.filter((estimate) => estimate === top).length;
        return estimates.map((estimate) => (estimate === top ? 1 / ties : 0));
    }

    // P(i is best) is at most P(i beats the leader), which is negligible for
    // most of a long list.
    const live: number[] = [];
    for (let i = 0; i < count; i++) {
        const sd = Math.hypot(errorSds[i]!, errorSds[leader]!);
        if (top - estimates[i]! <= NEGLIGIBLE_Z * sd) live.push(i);
    }

    // The best true value lies above the leader's estimate minus a few of
    // its own sds, and below the furthest any candidate can reach.
    let low = Infinity;
    let high = -Infinity;
    for (const i of live) {
        low = Math.min(low, estimates[i]! - 6 * errorSds[i]!);
        high = Math.max(high, estimates[i]! + 6 * errorSds[i]!);
    }
    low = Math.max(low, top - 6 * maxSd);
    const range = high - low;

    // The trapezoid rule is accurate when the step is no larger than the
    // narrowest error. An error far narrower than the range is widened to
    // what the largest grid can resolve; it then acts as a point value.
    const sdFloor = range / (MAX_GRID_POINTS - 1);
    const sds = live.map((i) => Math.max(errorSds[i]!, sdFloor));
    const points = Math.min(
        MAX_GRID_POINTS,
        Math.max(MIN_GRID_POINTS, Math.ceil(range / Math.min(...sds)) + 1),
    );
    const step = range / (points - 1);

    const sums = live.map(() => 0);
    const below = new Float64Array(live.length);
    const after = new Float64Array(live.length + 1);
    for (let point = 0; point < points; point++) {
        const x = low + point * step;
        const weight = point === 0 || point === points - 1 ? 0.5 : 1;

        // below[j] = P(candidate j's true value is under x); after[j] = the
        // product of below over the candidates from j on.
        after[live.length] = 1;
        for (let j = live.length - 1; j >= 0; j--) {
            below[j] = normalCdf((x - estimates[live[j]!]!) / sds[j]!);
            after[j] = after[j + 1]! * below[j]!;
        }

        let before = 1;
        for (let j = 0; j < live.length; j++) {
            if (before === 0) break;
            const density =
                normalPdf((x - estimates[live[j]!]!) / sds[j]!) / sds[j]!;
            sums[j]! += weight * density * before * after[j + 1]!;
            before *= below[j]!;
        }
    }

    const total = sums.reduce((sum, value) => sum + value, 0);
    const result = estimates.map(() => 0);
    if (!(total > 0)) {
        result[leader] = 1;
        return result;
    }
    live.forEach((i, j) => {
        result[i] = sums[j]! / total;
    });
    return result;
}

// exp(entropy) of the probabilities: 1 when one candidate holds all of the
// probability, n when n candidates share it equally.
export function effectiveCount(probabilities: readonly number[]) {
    let entropy = 0;
    for (const p of probabilities) {
        if (p > 0) entropy -= p * Math.log(p);
    }
    return Math.exp(entropy);
}
