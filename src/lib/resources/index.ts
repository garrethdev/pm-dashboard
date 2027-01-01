/**
 * Reference documents listed on the Resources page (Garreth, 2026-11-03).
 * Each one is a live Claude Doc; the page only links to it, so edits made in
 * the doc show up without touching the dashboard. Add a document by adding an
 * entry here.
 */
export interface Resource {
  title: string;
  summary: string;
  url: string;
  /** A page inside the dashboard rather than a Claude Doc: opens in the same
   *  tab (Creators to follow, 2026-11-13). */
  internal?: boolean;
  /** An outside website (a supplier or tool) rather than a Claude Doc
   *  (SocialFlared, 2026-11-20). */
  site?: boolean;
  /** Name of a server environment variable holding access codes for the
   *  site, comma-separated (SynthID Study, 2026-12-08). The repo is public,
   *  so codes live in Vercel, never here. */
  codesEnv?: string;
}

export const RESOURCES: Resource[] = [
  {
    title: "AI Realism Guide: Images and Video",
    summary: "How a picture or clip of Character 6 passes as her own phone footage: the light card, the character picture, the real video reference, camera and movement, the finish, and the reads-as-AI checklist.",
    url: "https://claude.ai/artifact/N8YCubuxxN4jGx2PdUjmMu",
  },
  {
    title: "Character 6 Voice Bible",
    summary: "Who Character 6 is and how she sounds. Injected into every carousel writer prompt.",
    url: "https://claude.ai/artifact/CweNxev5SXHcRteQwVKSQg",
  },
  {
    title: "Carousel Render Blueprint",
    summary: "Font, sizes, placement and date and weight labels every jealousy carousel renders to.",
    url: "https://claude.ai/artifact/9CN9pvUkGhyQaiPBzNy5bb",
  },
  {
    title: "Hook Rules",
    summary: "The three rules of a hook, what makes one read as real, approved and rejected examples with reasons, and how the Comparison Carousel writer enforces them.",
    url: "https://claude.ai/artifact/21BD6CPdzo6H7eCoaQ7S21",
  },
  {
    title: "Story Research Agent and Writer Architecture",
    summary: "How real stories become Character 6 carousels: the story agent, lane matching, the six writers and renderers, the big writer changes, the writer rules and captions.",
    url: "https://claude.ai/artifact/SrXti77NWD4Tp11PY9Neng",
  },
  {
    title: "Buyer Psychology",
    summary: "Who the buyer is, why she starts now, what holds her back, who judges her, what she wants and her own words, with sources. A living doc that grows as new research comes in.",
    url: "https://claude.ai/artifact/5Pf5MV5T3eFCvzTDhJRGgF",
  },
  {
    title: "Wiring a New Content Type",
    summary: "The columns a new carousel table needs, the eight wiring steps across Supabase and n8n, and the query that proves a lane is live.",
    url: "https://claude.ai/artifact/XUj99rfkXJfy4HMzCYtLp2",
  },
  {
    title: "Warmup Upgrade Plan",
    summary: "What the Amine warm-up gap analysis means for us: seven warmup robot updates and six manual steps for Yurie, with a checklist to tick off.",
    url: "https://claude.ai/artifact/1WUDBxNyUJRmhr4KktS1fS",
  },
  {
    title: "Lighting Rules for Character 6 Images and Video",
    summary: "Name the light before generating: the light card, how to check it against a frame, putting it in picture and video prompts, backgrounds that read as real, and the realism grade and grain.",
    url: "https://claude.ai/artifact/FzEgdtK5JYSJbhKSMtNziP",
  },
  {
    title: "Microdrama Rulebook",
    summary: "How we write, light, film, edit and post a microdrama: ten core rules, hook and on-screen text pairs, dialogue that sounds human, a checklist before filming, and what to do when our guides disagree.",
    url: "https://claude.ai/artifact/CQiAEgqxVHoVex2JzckbrD",
  },
  {
    title: "Style Reference: Animated Explainer Shorts",
    summary: "The model for animated explainer shorts: one scenario in stylized 3D, cut across many camera angles, word-by-word captions and an on-screen symbol for every point.",
    url: "https://claude.ai/artifact/8uZiikfUJJDZ4TVTcG9sNR",
  },
  {
    title: "Creators to follow",
    summary: "Small weight-loss and midlife creators who reply to comments, for following by hand on the phones, with who has followed whom.",
    url: "/resources/follow-creators",
    internal: true,
  },
  {
    title: "SocialFlared",
    summary: "Where we buy followers, likes and comments, aged and warmed-up TikTok and Instagram accounts, and mobile proxies.",
    url: "https://socialflared.com/",
    site: true,
  },
  {
    title: "SynthID Study",
    summary: "Checks images and videos for the SynthID watermark, and can remove it.",
    url: "https://synthid-study.vercel.app/",
    site: true,
    codesEnv: "SYNTHID_ACCESS_CODES",
  },
];
