/**
 * How many comments a set gets: asked when Generate is pressed on the Comment
 * Generator (2026-12-01), 10 unless changed. The database keeps the same range
 * (comment_sets.comment_target). Its own file so the page can use it without
 * pulling in the server-side reads.
 */
export const COMMENT_COUNT = { min: 5, max: 30, default: 10 } as const;
