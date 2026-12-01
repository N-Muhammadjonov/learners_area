import policy from "../../js/generated/reading-legacy-map.json" with { type: "json" };
/** Four learner sections. Question-type practice belongs to General Reading. */
export const READING_DESTINATIONS = ["lessons", "academic", "general", "articles", "retention"];
/** Legacy Reading links open a live product and keep unrelated query parameters. */
export function readingLegacyDestination(params) {
    const query = params instanceof URLSearchParams
        ? new URLSearchParams(params)
        : new URLSearchParams(Object.entries(params).flatMap(([key, value]) => value === undefined ? [] : [[key, value]]));
    const tab = query.get("tab");
    const alias = tab !== null && Object.hasOwn(policy.aliases, tab)
        ? policy.aliases[tab] : undefined;
    const hasFilter = policy.filters.some(key => query.get(key));
    const destination = alias ?? (tab !== policy.retiredTab && hasFilter ? policy.filterDestination : policy.default);
    query.delete("tab");
    return `/app/reading/${destination}${query.size ? `?${query}` : ""}`;
}
