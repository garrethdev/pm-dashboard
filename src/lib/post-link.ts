/**
 * One key per post from any copy of its link (Comment Generator search,
 * 2026-12-02), so a pasted link finds its post however it was copied:
 *
 *   Instagram  the post code: /p/CODE, /reel/CODE, /reels/CODE, /tv/CODE,
 *              with or without the account name in front, any query string.
 *   TikTok     the video or photo number: /@name/video/123, /photo/123.
 *   Facebook   the last long number in the address (reel, video, post or
 *              story id), else the address without its query string.
 *
 * Anything else falls back to host + path, lower case, no trailing slash.
 * Client-safe: no server code here.
 */
export function postLinkKey(raw: string | null | undefined): string | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.)/, "");
  const path = url.pathname.replace(/\/+$/, "");

  if (host === "instagram.com" || host.endsWith(".instagram.com")) {
    const code = path.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/)?.[1];
    return code ? `ig:${code}` : `ig:${path.toLowerCase()}`;
  }
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
    const id = path.match(/\/(?:video|photo)\/(\d+)/)?.[1];
    return id ? `tt:${id}` : `tt:${host}${path.toLowerCase()}`;
  }
  if (host === "facebook.com" || host.endsWith(".facebook.com") || host === "fb.com" || host === "fb.watch") {
    const ids = `${path}?${url.searchParams.get("v") ?? ""}${url.searchParams.get("story_fbid") ?? ""}`.match(/\d{8,}/g);
    return ids?.length ? `fb:${ids[ids.length - 1]}` : `fb:${host}${path.toLowerCase()}`;
  }
  return `${host}${path.toLowerCase()}`;
}

/** True when what was typed in a search box is a link rather than a name. */
export function looksLikeLink(text: string): boolean {
  const t = text.trim();
  return /^https?:\/\//i.test(t) || /^(www\.)?(instagram|tiktok|facebook|fb)\.(com|watch)\//i.test(t);
}
