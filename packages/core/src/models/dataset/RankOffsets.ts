// Result of fitRankOffsets (draft/rank-offsets.ts). Plain JSON data: it can be
// posted between threads and cached next to the dataset it was fitted on.
export type RankOffsets = {
    // The 30-day dataset the offsets were fitted on. Offsets from another
    // dataset must not be applied; withRankOffsets checks these.
    version: string;
    date: string;
    // RANK_OFFSETS_FIT_VERSION at the time of the fit, so a cached result is
    // not reused after the fit or its constants change.
    fit: number;
    // championKey -> one rating offset per role, indexed by Role. Positive
    // means the other champions' pages see the champion as weaker than its
    // own page does. 0 where no offset was fitted.
    byChampion: Record<string, number[]>;
};
