/**
 * "Fits us": how close a Handler pick is to what already works for us
 * (Garreth, 2026-12-02). It only ORDERS and LABELS picks in Trends; a pick
 * that does not fit is still shown, because a good reference can be tweaked
 * to fit.
 *
 * What works for us, as of 2026-12-02, and so what these rules reward:
 * - Story Wall: one whole story as a block of text over a short looping clip
 *   of her (SW-031, 258k Instagram views; SW-004, 48k). Handler calls that
 *   format "silent UGC" or "text heavy". The format itself came from Handler.
 * - Camera Roll Story: a photo slideshow that tells her story.
 * - The topics our stories win on: marriage and husbands, divorce and exes,
 *   mothers and mothers-in-law, friends' jealousy, weight-loss reactions,
 *   starting over, women over 40.
 * What does not carry over: posts that end on an app pitch (Handler's library
 * is app marketing), quizzes, someone talking to camera, games and finance.
 *
 * Rules, not a model: the AI account ran out of credit on 2026-12-01, and
 * rules are easy to read and change. An AI judge can replace this later.
 */

export interface FitInput {
  format: string | null;
  mediaType: string | null;
  niche: string | null;
  note: string | null;
  industry: string | null;
  durationSec: number | null;
  outlier: number | null;
  pullStars: number | null;
}

export type FitLabel = "fits" | "could" | "not_yet";

export interface Fit {
  score: number;
  label: FitLabel;
  reasons: string[];
}

const FORMAT_POINTS: Record<string, [number, string]> = {
  slideshow: [35, "Photo slideshow, like our Camera Roll posts"],
  silent_ugc: [35, "Text over silent footage, like our Story Wall videos"],
  text_heavy: [30, "Mostly text on screen, like our Story Wall videos"],
  talking_head: [10, "Someone talking to camera, which we don't film"],
  animation: [5, "Animation, which we don't make"],
  other: [10, "An unusual format"],
};

/**
 * Topic groups. The core ones are what our own stories win on; the others are
 * near them. Matching whole words only ("friendly" is not "friends").
 */
const CORE_TOPICS: [string, RegExp][] = [
  ["marriage", /\b(marriage|married|husband|wife|spouse)\b/],
  ["divorce and exes", /\b(divorce[ds]?|ex|ex[- ](husband|wife|boyfriend|girlfriend)|breakups?|break[- ]up|no contact|zero contact|heartbreak)\b/],
  ["family", /\b(mother[- ]in[- ]law|in[- ]laws?|moms?|mother|mum|family|sister|daughter|grandchild(ren)?|thanksgiving)\b/],
  // Not a bare "friend": "friend bets" and "friend-tagging" are not our friends-turning-jealous stories.
  ["friends and jealousy", /\b(jealous|jealousy|bestie|best friends?|fake friends?|friendship|betrayed?|betrayal)\b/],
  ["weight", /\b(weight|pounds|lbs|glp-?1|ozempic|glow[- ]?up|before and after)\b/],
  ["women over 40", /\b(over (40|50|60)|in (my|her) (40|50|60)s|menopause|empty nest|midlife)\b/],
];
const NEAR_TOPICS: [string, RegExp][] = [
  ["dating", /\b(relationships?|dating|boyfriend|girlfriend|partner|couples?|cheating|cheated|cheater)\b/],
  ["self-worth", /\b(confidence|self[- ]?(love|worth|care)|starting over|new chapter|revenge|healing)\b/],
];

const STORY = /\b(story|storytime|confession|timeline|journey|texts?|messages?|imessage|progression|diary|camera roll|pov|drama)\b/;
// Handler's notes name the app's part as "the tracker", "the leaderboard", "your approved profile" and the like.
const APP_PITCH = /(app store|play store|download|search (call|cta)|tracker|leaderboard|widget|gamified|in-app|app'?s (ui|screen|interface)|(reveal|show|flip to|cut to)\w* (the |a |your )?(full )?(app|profile|dashboard|feature)|app as the twist|streak|call[- ]to[- ]action)/;
const QUIZ = /\b(quiz|multiple[- ]choice|poll|questions? (for|to ask)|would you rather)\b/;
const FAR_INDUSTRIES = new Set(["games", "finance", "b2b", "education"]);

/** Where the labels start. Tuned on the first 58 picks (2026-12-02): at 60 three in four were "fits", too many to mean anything. */
export const FITS_AT = 70;
export const COULD_AT = 40;

/**
 * Handler writes every note for app makers ("A timeline slideshow you can use
 * to promote a lifestyle app - …"). That stock phrase is about Handler's
 * customers, not the post, so it is dropped before looking for an app pitch.
 */
export function stripStockPhrase(note: string): string {
  return note.replace(/\byou can use to (promote|market|sell|advertise|grow) (a|an|your) [^.,;–-]*?\bapp\b/gi, "");
}

export function fitOf(p: FitInput): Fit {
  const reasons: string[] = [];
  let score = 0;
  const fmt = (p.format ?? "other").toLowerCase();
  if (fmt === "app_demo") return { score: 0, label: "not_yet", reasons: ["Shows an app's screens"] };
  const [pts, why] = FORMAT_POINTS[fmt] ?? FORMAT_POINTS.other;
  score += pts;
  reasons.push(why);

  const text = `${p.niche ?? ""} . ${stripStockPhrase(p.note ?? "")}`.toLowerCase();
  const core = CORE_TOPICS.filter(([, re]) => re.test(text)).map(([name]) => name);
  const near = NEAR_TOPICS.filter(([, re]) => re.test(text)).map(([name]) => name);
  if (core.length) {
    score += Math.min(40, 30 + (core.length - 1) * 5 + (near.length ? 5 : 0));
    reasons.push(`Our topics: ${[...core, ...near].join(", ")}`);
  } else if (near.length) {
    score += 15;
    reasons.push(`Near our topics: ${near.join(", ")}`);
  } else {
    reasons.push("None of our topics");
  }
  if (STORY.test(text)) {
    score += 10;
    reasons.push("Tells a story");
  }
  if (p.mediaType === "video" && p.durationSec !== null && p.durationSec > 0 && p.durationSec <= 15 && (fmt === "silent_ugc" || fmt === "text_heavy")) {
    score += 5;
    reasons.push("Short loop, like Story Wall");
  }
  if ((p.pullStars ?? 0) >= 5) score += 5;
  if ((p.outlier ?? 0) >= 50) score += 5;

  // Cutting the ending means remaking the post, not copying it: "could fit" at best.
  if (APP_PITCH.test(text)) {
    score -= 25;
    reasons.push("Ends on an app pitch, which we would cut");
  }
  if (QUIZ.test(text)) {
    score -= 10;
    reasons.push("A quiz");
  }
  if (FAR_INDUSTRIES.has((p.industry ?? "").toLowerCase())) {
    score -= 15;
    reasons.push("Far from our audience");
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  return { score, label: score >= FITS_AT ? "fits" : score >= COULD_AT ? "could" : "not_yet", reasons };
}

/** Handler shows outliers as "55×" or "1.2k×"; this reads it as a number. */
export function outlierNumber(label: string | number | null | undefined): number | null {
  if (label === null || label === undefined || label === "") return null;
  if (typeof label === "number") return Number.isFinite(label) ? label : null;
  const m = /([\d.,]+)\s*(k)?/i.exec(label);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  return m[2] ? n * 1000 : n;
}
