# Caption rules

The rules every Character 6 caption follows. **The goal is comments**: real
women answering with their own story or their honest opinion (Garreth,
2026-11-02 and 2026-11-30).

**One writer since 2026-11-30.** Every Character 6 caption comes from the n8n
workflow **[Captions] Character 6 Caption Maker** (`SSw8zmGThQNAmng1`, hourly).
The lane writers save their decks with the caption empty and the maker fills
it, 10 posts per lane per run. To change a rule, change it there and here.

- Each lane is one entry in `LANES` in the "Build caption requests" step: what
  the post is, what to show the writer, and a few example questions.
- The shared rules are `RULES` in the same step. The checks are in "Check
  caption rules". A caption that fails a check is not saved and is tried again
  next hour.

## Lanes

| Lane | Table | Where its real story comes from |
|---|---|---|
| 3-Slide Journey | `journey_3slide_carousel` | none saved (old prompt) |
| Viral Theories | `viral_theories_carousel` | her own words in `slots` |
| Comparison Carousel | `comparison_carousel` | `story_uses` (deck_ref = carousel_id) |
| Jealousy Carousel | `jealousy_carousels` | `story_uses`, else `source_url` in `story_bank` |
| Divorce Recovery | `divorce_recovery_carousel` | `story_uses` |
| Camera Roll Story | `camera_roll_story_carousel` | `story_uses`, else `source_url` |
| Women's Complaints | `womens_complaints_carousel` | `story_id` |
| Kitchen Quote Video | `quote_video_posts` | `source_quote` (the real line) |
| Story Wall | `story_wall_posts` | `story_id` |

When a story is found, the writer gets her real post (title, text, best line,
how women reacted) and up to six of the top real comments from
`story_reactions`. It takes its detail or its question from them, in her
words, and never copies six or more words in a row.

## Version 4.1 changes (2026-11-30, Garreth's review of the samples)

- **Her voice comes from the writers' guide.** The maker reads
  `writer_resources.story_voice` live (the sections "What Garreth picked",
  "Not polished" and "How women her age actually talk"), so captions and
  slides share one voice. Change that guide and both follow.
- **Questions are blunt and everyday**, about the real people and things in the
  post, typed like a comment. Therapist wording fails the check: moment,
  realize, journey, shift, "what made you", "the first time you", "the one
  thing", "small thing", "hits different", healing, growth.
- **Emoji on about 2 in 3 captions**, at most two.
- **Light Her Typing pass** after the checks: sometimes a lowercase start, no
  final period, "??", u / bc / gonna / prob / ok, lowercase i. The clean
  version is kept in `caption_log.clean_caption`.
- **Loosened:** full forms like "was NOT" are allowed; one rhetorical question
  before the real one is fine; a missing "?" is added; long captions get 8 more
  words of slack. Open questions no longer have to start with what/how/who.
- **Tracking:** every saved caption gets a `caption_log` row (post, caption,
  rules version, question type, length, story id, n8n run).

## The rules (version 4, 2026-11-30)

1. **She types it under her own post.** First person, contractions, plain
   words, a little dry or warm. Never writerly, never a coach or an ad.
2. **Add something the post doesn't say.** One real detail, how it sits with
   her now, or what she did after. Never repeat the slides.
3. **The ending is picked at random for each post:**
   - 55%: an **open question** asking other women for their own version of
     this exact moment ("who in your life took your weight loss the worst?").
   - 20%: a **question asking for their take** on what happened ("would you
     still go to the wedding?", "too petty or exactly right?").
   - 25%: **no question**, so the two can still be compared.
4. **Never a generic question.** No "anyone else?", "same?", "just me?",
   "normal?", "thoughts?" or any short question that would fit any post. An
   open question must start from what/how/when/who/which/why or "tell me".
5. **Length is picked per post:** short 8–18 words (30%), medium 18–32 (40%),
   long 30–45 (30%, two or three sentences).
6. **Sometimes says who it's for** (3 in 10), the way she'd say it to a friend
   ("if you left a long marriage after 40…").
7. **Mostly normal capitals.** All lowercase 1 in 4; one feeling emoji 1 in 4.
8. **She is divorced in every lane.** Any husband in the story is "my ex"; a
   caption that says "my husband" fails.
9. **No engagement bait:** never "comment", "follow", "share", "tag", "DM",
   "link in bio". "Tell me" is fine.
10. **No hashtags for now** (Garreth, 2026-11-20). `NO_HASHTAGS` in both steps
    turns them back on.
11. **Never:** a product, drug, peptide, shot, pill, app or brand; pounds or a
    clothing size; GLP-1, Ozempic, Wegovy, Mounjaro, Zepbound, semaglutide,
    tirzepatide, cure, guaranteed, miracle, dosing; where the story came from
    (Reddit, TikTok, a thread). No em or en dashes, no semicolons, at most one
    "!".
12. **She is American** (added 2026-12-04, after Yurie found £ in Divorce
    captions). Money in dollars with the $ sign, Mom not Mum, American words
    and spelling. A caption with £ or a British word or spelling (mum,
    mate, bloody, colour, favourite, neighbour, realise, apologising,
    fortnight, jumper, "the tip", "car park", "12 December" and others)
    fails the check. The same list runs in the Divorce writer and in the
    nightly Pre-Publish Gate, which rejects the post in every lane.

## What the rules are based on

From the 2026-11-30 study: 1,672 real English captions on viral TikTok and
Instagram posts in our niche (`story_bank`, 10,000+ views), measured in comments
per 1,000 views. The median was 0.96.

| Caption habit | With it | Without it |
|---|---|---|
| Names a group of women | 2.57 | 0.93 |
| Open question asking for her own story | 1.81 | 0.94 with no question |
| Short yes/no question ("anyone else?") | 1.10 | 0.94 with no question |
| 26–50 words | 1.31 | 13–25 words: 0.84 |
| All lowercase | 0.72 | 1.02 |

Caveats: 87% of the most-commented posts had no question at all, because the
video does most of the work. Some groups are small (45 captions named a group).
Our own Character 6 posts had too few comments to test any of this: 16 real
comments on 328 posts between 2026-10-15 and 2026-11-28.

**To check later:** comments per 1,000 views on posts captioned after
2026-11-30, open question vs take-on-it vs no question, per lane.

## Earlier versions

v1–v3.2 (2026-11-02): about half the captions ended in a short question like
"anyone else?", one flat sentence of 12–16 words, mostly lowercase, each lane
writer with its own copy of the rules. Their record is in
`git show c0850b9:docs/CAPTION-RULES.md` (branch
`garrethdev/wire-jealousy-carousel`, which never reached `main`).
