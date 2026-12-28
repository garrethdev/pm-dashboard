# Backlog

Six lists. Check which one you are in before picking something up — they have
different bars for "done".

- **[Carousel Generator — issues found before merging PR #31](#carousel-generator--issues-found-before-merging-pr-31)** (merged 2026-09-29; what is still open is listed there)
  is what the 2026-09-29 review and Garreth's own try-out found on this
  branch. It is the bar for merging: nothing in its first two groups should
  reach `main` unfixed.
- **[From the 2026-09-09 code review](#from-the-2026-09-09-external-code-review)**
  is what is still open from the first review of this codebase by someone
  outside the project. **Nearly all of it is now closed** — as of 2026-09-11
  only the anon-key hardening and the unmonitored Virlo pipeline remain. Grouped by where it came from rather than by tier, because it
  shares one set of caveats about how far to trust it. Each entry says which
  tier it would otherwise sit in.
- **[Phone farm — dashboard tickets](#phone-farm--dashboard-tickets)** is
  the move off Geelark onto real iPhones, as numbered tickets PF-01 to PF-16,
  each marked ready now or blocked by what. Czedrick's list; build order is
  the table order.
- **[V1 — open work](#v1--open-work)** is the shipping product. Bugs, unverified
  fixes and decisions still owed. These block or degrade what is live now — with
  one deliberate exception at the end of the list, the anon-key security
  finding, which degrades nothing visible and is held open by instruction.
- **[V2 — deferred features](#v2--deferred-features)** is work that was
  understood, costed and consciously postponed. Nothing here is broken; none of
  it is blocked on discovery. Do not start one of these while a V1 item is open.
- **[V3 — architecture](#v3--architecture)** is structural work on how the
  automations are built, not on what the dashboard shows. Nothing here changes a
  screen. These are safe to do in any order and none of them block a release.

Newest first within each list.

---

# Carousel Generator — issues found before merging PR #31

Found 2026-09-29. Garreth asked whether PR #31 (`claude/carousel-generator-connect`)
had been checked. It had passed the automatic checks, but nobody had reviewed
it. So a code review was run against `main`, and Garreth then tried the branch
himself on his own computer.

**How far each item has been checked.** The image-view item was checked on the
live database. Garreth's four items are things he saw himself. **Every other
item comes from reading the code and has not been reproduced yet.** Try each
one on the running app before fixing it, and do not close an item just because
the review said so.

## Fixed on the branch 2026-09-29

Items 1, 2.1 to 2.4, 5, 8 and 9 were each reproduced on the running branch,
fixed, and tried again. The detail is in `CHANGELOG.md` under "Fixes from
the PR #31 review". Garreth's decisions that shaped them: Approve is blocked
until every deck is rendered, discarded or dropped; a batch pressed while
another of its type runs waits its turn; the strict template rules apply to
new types only; yes to locking the image view.

## Still open from the review

6. **The compliance check reads words inside other words, and never reads the
   caption.** "insecure" and "manicure" are flagged because they contain
   "cure", and in Auto mode such a deck is rewritten three times and then
   dropped. Meanwhile a caption saying "this cures bloating, guaranteed"
   passes, because the caption is skipped. **Garreth, 2026-09-29: ignore for
   now.** `src/server/carousel/services/gate.ts` lines 45 and 58.
Item 7, the music lookup, was settled and built 2026-09-29: a swapped track
is labelled on the deck card. See the changelog.

## 5. What Garreth saw trying the branch (2026-09-29)

- **Trends shows only the cover of most carousels; the other slides read
  "Image gone".** Mostly fixed on this branch 2026-09-29, and it was partly
  a screen bug after all: see the changelog, and "Slide images expire before
  anyone looks at them" in this file for the 607 slides still gone.
- **The AI in the conversation does not work.** Done on this branch
  2026-09-29 for the Writing tab and the Studio; see the changelog.
- **The Studio should let you skip the image library.** Done on this branch
  2026-09-29; see the changelog.
- **The Studio should let you add a new library.** Done on this branch
  2026-09-29 with the rest of DEV-29; see the changelog.

## 6. Merged 2026-09-29

PR #31 was merged to `main` on Garreth's word and is live. What this
section used to hold, and where each point went:

- **The clash with `main`** was resolved on the branch before the merge.
- **Codex's branch** (`codex/carousel-backend-foundation`) was not merged
  and should not be merged whole. It is 44 commits of library code that no
  screen uses. Its mention editor was brought over. **Still to bring over,
  as its own pull request:** the PNG painter with its fonts and uploads,
  which is the piece that lets a rendered deck reach a lane table and the
  scheduler. Its batch runner and status words are left behind; the ones on
  `main` are the ones that were run against the live database.
- **Test data** was deleted, with a backup on Garreth's Mac.
- **Review:** the branch was reviewed by the session that built it and by
  the 2026-09-29 code review. Nobody else approved it on GitHub.
- **The daily copy of reference pictures** is switched on: `CRON_SECRET` is
  set on Vercel and the live site answers for it. Its first scheduled run
  is 11:00 UTC on 2026-09-30; check the next day that new carousels on
  Trends show pictures from our own storage.

---

# Carousel Generator — round two (2026-10-08)

Czedrick tested the merged app on his own computer and sent nine pages of
screenshots ("Issues with Carousel App"). Garreth answered the questions on
2026-10-08. Everything he asked for is built, merged to `main` as PR #51 on
2026-10-09, and in the changelog, except what is listed here.

## Open

- **Nothing checks whether phone proxies are healthy (found 2026-11-06).** The
  Proxy & Account Health Audit was retired because it could only test proxies
  through Geelark. The expiry email says when a proxy runs out, but nothing
  says whether a working proxy has gone bad or leaks its location. If this
  matters it needs a new build for the phones, using the `devices` table.
- **OpenRouter is now the only AI account in n8n (2026-11-06).** It held $9.53
  after the move, far too little for the content pipeline, so top it up first.
  Nothing alerts anyone when it runs out; when it does, all 62 AI workflows fail
  together. Worth a bell item or a low-balance alarm.
- **Content Risk Gate ran short of credit on 2026-11-06.** It uses a different
  n8n login ("OpenRouter Carousel"), so check that key's limit. If it runs out,
  new content stops being audited.
- **Pasted keys need moving and replacing (2026-11-06).** The Proxy & Number
  Expiry Alert holds proxy and phone-number keys in its code, and the Content
  Analysis Heartbeat holds an n8n key. Parts of those and of the old Anthropic
  keys printed in a Claude session log. The Anthropic keys are out of the live
  workflows but stay in n8n's version history, so cancel them at Anthropic.

- **`FIGMA_TOKEN`.** The Figma import is built (see the changelog) but has
  only run against a fixture, because the app has no Figma token. Garreth
  makes a personal access token in Figma (Settings → Security → Personal
  access tokens, with file content read) and adds it as `FIGMA_TOKEN` in
  `.env.local` and on Vercel; then the sample link
  (`figma.com/design/ZqDGTufoZyJX3EnRvdJyVi`, "3-Slide Journey Carousel")
  should be imported once for real and the result checked on the canvas.
- **`OPENROUTER_API_KEY` on the live site.** It was missing on Vercel
  (confirmed 2026-10-08 in Garreth's own browser), which is why Czedrick saw
  "Api key not set" on every AI feature. Garreth added it on 2026-10-08; it
  takes effect on the next deployment. The key was pasted into a chat on the
  way, so it should be rotated on OpenRouter afterwards.
- **Generate images and Tag with AI are built (DEV-30, DEV-41,
  2026-10-22).** Generate images now runs through the Higgsfield account
  connected on Settings (the Ultra plan, through Higgsfield's MCP server),
  not the API key, so the empty API wallet no longer matters; the
  OpenRouter key is on Vercel but not on the dev machine. Open for Garreth:
  one Soul ID per character ($2.50 each, trained from library photos) so a
  run can hold a face across several base images; today one base image is
  passed by link. Also to measure: what a Tag with AI pass over a full
  library costs.
- **Face-focused thumbnails (Czedrick, 2026-10-22).** Small tiles (the
  base-image picker, the grids) show the whole picture, so a face is small.
  Supabase's resizer crops to the centre only; a face-aware crop needs a
  face detector on the server writing a focal point per image, which the
  tiles would then crop to. Not started.
- **A generated picture's shape is only its width and height.** The ticket
  asked for the shape to be recorded; it is derivable from the row, not a
  column. Fine until something needs to filter by it.
- **The degrade pass on uploads to AI libraries.** Agreed with Garreth
  2026-10-12: a per-library switch, on for AI character libraries, so a
  picture made outside the app (Higgsfield by hand, the Mac scripts) is
  degraded when it is uploaded. Not built: on 2026-10-12 he narrowed the
  work to the app's own AI image step first.
- **Backfilling the images already stored.** A scan on 2026-10-12 of all
  498 stored images (`carousel_images`, the Glow Up and Covered Eye banks)
  found no C2PA manifest anywhere, but only 36 degraded files. Ten
  `character_2_*.png` files (rows 104–115) carry an AI-content label in a
  text tag, and about 50 more carry ordinary EXIF, XMP or IPTC. The four
  shipped files that were never degraded (rows 425, 428, 430, 431) were
  fixed that day; a trial on five more looked right, and the remaining 458
  were paused by Garreth. Before a full run, decide where the degraded
  copies go: the Character 6 library lists its folder live, and decks
  already drawn point at the original files.
- **A copy made from a degraded image does not say so.** A black and white
  copy or cut-out of an AI edit is saved with `degraded = false`, though its
  pixels went through the pass. It only matters once uploads can be
  degraded, where it is what stops a picture being degraded twice.
- **The PNG painter's upload, when it is ported**, should run
  `assertNoMetadata` on each slide before it is stored. Not the degrade
  itself: that would grain the text and degrade the photo a second time.
- **Rendered PNGs.** The Studio's preview is SVG drawn in the browser. The
  painter that writes JPEGs for a lane table is still Codex's unported
  branch (see the PR #31 section). The free anchor, per-box fonts, stroke and
  shadow, and pinned pictures are all in the template model and in the SVG
  painter, so the PNG painter will have them to read when it is ported.
- **Linked libraries and the ten fonts on the live renderer.** A deck from a
  linked library points at public bucket links, which the renderer can fetch.
  The ten Google fonts are loaded in the browser only; the `fonts` entries in
  a template name a `.ttf` file that the future PNG painter must have on
  disk.

- **The database stall of 2026-10-09 15:20 UTC.** Fixed on the app side the
  same day (the bell and the to-do list now read from a one-minute cache; see
  the changelog), but the source of the burst of rejected pooler connections
  was never named: the pooler refused them before they said who they were,
  and Postgres connection logging is off. Two things worth doing: turn on
  connection logging in Supabase so the next burst names its client, and
  look at the home page's phone-farm views (account warmup health, scheduler
  pool, account health v3), which average a quarter of a second but reach
  twenty to thirty seconds whenever the database is busy.

## Decided

- **Delete rules** (Garreth: "Question 9 ignore"): deletion is refused while
  a carousel type draws from the library; the two seeded banks cannot be
  deleted; removing a link never touches the folder in the bucket.
- **Pinning** is per slide, never per deck or per type ("Just that one slide,
  not every deck").
- **Text placement** is free ("Free placement").
- **Start from scratch** is five plain slides with sample lines and no AI
  call ("make it easy and flexible").

---

# From the 2026-09-09 external code review

`PM-CODEBASE-REVIEW-2026-09-09.md` — the first review of this codebase by
someone outside the project. **Read this before picking up anything below it.**

**Almost all of it is now closed.** Six of its eight numbered findings were
fixed by 2026-09-10; the remaining two, plus every one of its smaller cautions,
were fixed on 2026-09-11 — including the last one, "no test suite and no CI".
All of it is in `CHANGELOG.md`. **Two things are left**, and they are both
below.

**How far to trust the document.** It was written against a ZIP snapshot rather
than this repo, so:

- **Every source link in it is dead** — they point into a deleted
  `/private/tmp/pm-review.*` folder.
- **Its line numbers are close but no longer exact.**
- **It cannot tell fixed from broken.** It predates six migrations and several
  commits, and it was already wrong about one finding when it was written.

Re-confirm anything from it against the live code before acting. Do not close an
item here by agreeing with the review.

## Who can reach the database — answered, hardening open in V1

**The review's only genuine security finding, and the one thing from it still
open by instruction rather than by effort.**

**The answer, measured live 2026-09-11 against `qlcmgxgwpzmiebzxflai`:** the
review was right, and it is worse than a ZIP could show. 155 of the 180 tables
in `public` have row-level security off *and* grant `anon` full
`SELECT/INSERT/UPDATE/DELETE`. A `GET /rest/v1/content_type_registry` carrying
only the anon key returned `200` with live rows from the open internet.

**Nothing has been revoked, per Garreth's instruction 2026-09-11 — do not
revoke.** The full finding, the counts, the blast-radius question and the
hardening plan live in
[Close the anon-key hole on the database](#close-the-anon-key-hole-on-the-database),
**last in V1**.

**Why it moved rather than closed.** The dashboard itself is not the exposure —
the anon key never reaches the browser and every read already goes through the
service role. What is left is a database-side hardening pass across 155 tables
and 172 functions, held open by an explicit instruction rather than by
uncertainty about what to do.

**Standing rule while it is open:** a migration that touches an existing
function must leave its grants alone. `content_type_stats` was rewritten on
09-11 and its `anon`/`authenticated` EXECUTE grants were deliberately preserved
— hardening one function inside an unrelated fix would make the eventual audit
harder, not easier, because the count would no longer mean what it says here.

## Slide images expire before anyone looks at them

Found 2026-09-26, widened 2026-09-29. TikTok's signed slide links expire
about two weeks after a scrape, and about half are HEIC files no browser
can show. The dashboard now copies slides into its own bucket
(`reference-slides`, recorded in `reference_slide_images`) with
`scripts/rehost-reference-slides.mjs`, and reads pictures from the
analysis, its own copy and the evidence row in that order. What is left:

- **231 slides on 48 carousels are still gone** after the re-download of
  2026-09-29. Seven posts returned nothing from ScrapeCreators, most likely
  deleted at TikTok. Nothing more can be done for those.
- **The daily copy is on a once-a-day schedule** (11:00 UTC), and does as
  much as fits in its time. If a day's scrape is ever larger than one run
  can copy, run `scripts/copy-reference-slides.mjs` against the live site
  to clear the rest; TikTok's links last about a fortnight.
- **New references still arrive with zero views** (the bridge writes zeros;
  Garreth chose to leave it, 2026-09-26). The Trends reader shows the
  snapshot's numbers, but ranking uses the stored score, so the one-off
  backfill has to be repeated for new rows to rank.

## The Virlo research pipeline is not monitored

**A caution from the review. V1. Not part of the 2026-09-11 batch — still
open.** *Partly covered since 2026-09-28:* the bell now says when n8n as a
whole stops running workflows (it did for two days in September, unnoticed).
A single research workflow failing on its own is still not flagged.

The automation card tracks a fixed list of 14 workflows by ID. The Virlo
research, analysis and bridge workflows are not in it, so if they stop, nothing
on the dashboard says so.

Two things to keep in mind while fixing it: the card's state is derived from n8n
executions, which is not evidence that expected rows arrived; and
`analytics_freshness_check()` may already cover some feeds, but its SQL is not
in the repo.

**It happened (found 2026-11-12).** The Virlo receiver stopped saving posts to
`content_posts` around Sept 12, and the Virlo → machine_hooks robot failed
every run from at least Oct 28 ("Unregistered API key"). Nothing reached
`machine_hooks` for two months and nobody was told. The robot is now off and
the Story Research Agent replaces it, but the receiver's old branch is still
disconnected: anything else that reads `content_posts` in the bw project is
reading data frozen at Sept 12. The new agent (`iW82SsE2IcVucaZY`) should be on
whatever watch list this item produces: the check that matters is "new rows in
`story_bank` in the last 4 days", not "the workflow ran".

## The daily Facebook fetch misses some of our posts (found 2026-12-28)

From 25 November to 25 December, 48 of the 310 Facebook posts we have a link for
are not in `fb_post_performance`, most of them on Charlotte Williams (13, 4 of
them share links this count cannot check) and Imani Vaughn (11). The fetch reads
ScrapeCreators' list of an account's reels, and the list leaves some out. Those
posts have no views on the dashboard and do not show on the account page, even
when the robot has read their watch time. A possible fix: look up each missing
post by its own link, which costs ScrapeCreators credits, so ask first.

## Comment reply videos follow-ups (CS-10, 2026-12-21)

- **Lanes not made from the story bank cannot link a reply video.** Rules
  List, Thursday Story, Women's Complaints and Age Statement do not mark
  stories used, which is how a made video finds its reply. Their replies stay
  "To make" on the Comment Strategy page. If a picked post comes from one of
  them, they need a way to say "this video answers that comment".
- **The story writers are not told they are answering a comment.** The
  packet `next_story` hands them carries a `comment_reply` block (the comment
  and the post), but the n8n writers' prompts do not read it yet, so the deck
  is written from the comment as from any story.

## Smart Scheduler 1.6.0 follow-ups (2026-12-15)

- **Six lanes are still missing from the scheduler's media list:**
  kitchen_quote_video, womens_complaints, trend_format_video,
  rules_list_video, thursday_story_video, rich_life_carousel. Their pool reads
  skip the "picture or video is there" check. Their database triggers are the
  only net.
- **The weekly-goal warning only reaches the dashboard.** It is a Shortfall
  row, and the scheduler's email goes to Czedrick and only on errors. If
  Garreth wants it by email, the email step needs a new condition and his
  address.

## Hand warm-up list follow-ups (2026-12-06)

- **No Facebook pages to follow yet.** `follow_creators` has Instagram and
  TikTok creators only, so Facebook accounts get one "reply to your own
  comments" task a day. Pages need adding (by hand or a ScrapeCreators search,
  which costs credits: ask first).
- **The Instagram list is small** (11 live creators). With 6 accounts each
  taking 2 follows on day 1, it runs low within a week. The refresh job's
  target of 40 would cover it once it fills.
- **Check the repost button.** Instagram's repost is newer and may not be on
  every phone's app version. If Yurie cannot find it, "Couldn't do it" moves
  the run on, but the task shape should change.

## Trends: Handler picks follow-ups (2026-12-02)

- **Handler's slide pictures are on Handler's own storage**
  (`aaas-handler.com/posts/slideshows/<id>/<n>`). If Handler drops them, the
  slides show "Image gone". Copying them into `reference_slide_images` the way
  the copy-slides job does for other carousels would protect them.
- **"Fits us" is rules, not a judge.** Written from our winners and tuned on
  the first 58 picks (6 fit, 35 could, 17 not yet). An AI read (story shape,
  who is speaking, whether it could be told by a woman over 40) would be
  better once OpenRouter has credit again. `?rescore=1` on
  /api/carousel-generator/trends/handler-picks/robot/run re-scores everything
  after a rules change.
- **Handler picks are not analysed.** The Analysis and Transcription tabs say
  "Not transcribed or analysed yet" for them. Handler's `explain_post` has a
  transcript, why it works and a comment read (1 call each), which could fill
  those tabs for the ones that fit.
- **Handler's library is app marketing.** Few picks touch our core topics
  (mothers-in-law, women over 40). If the section stays thin on fits, add
  story-shaped `search_library` words (the Story Research Agent's list) to the
  robot.

## Story Research Agent follow-ups (2026-11-12)

- **Kept hooks into `hook_library`** (changed 2026-11-13: `machine_hooks` is
  being retired). 100 hooks are on the review page
  (https://claude.ai/artifact/7gTeEiEEA7dyKWfRbRtHZo), all passing the hard
  limits since 2026-11-13. Once the review is done, the kept ones (with any
  rewording) go in as `approved` with `source` `review_2026_11_12`.
- **`machine_hooks` lanes need a new hook source.** All six workflows that used
  it were switched off on 2026-11-13 with Garreth's sign-off (see
  CHANGELOG): Embarrassed Angle Hook Writer (gJoDyLHc7NB3mLfM), BA Older
  Woman Hook Generator (YrVGDxC6G1F2urSl), 2-slide BA Scriptwriter
  (zeMbOTbgRqcowz3g), Machine Hooks Tag Labeler (DNnvnZGhf4L63QfF), Pillar A
  Promoter (RkSgeE8lw41rZk6z), GLP-1 Hooks Promoter (yjhz2j3IerPZvwqz). The
  table is kept as an archive. If the Embarrassed Angle or BA lanes are wanted
  again, point their writers at approved rows in `hook_library` and switch them
  back on.
- **No writer reads `hook_library` yet.** The agent fills it with `pending`
  hooks; a review step and the writers' side are still to build.
- **Handler is wired in (2026-11-13) but has not yet kept a story.** Starter
  plan, 100 calls a day; the agent uses at most 30 a run. First live run kept
  0 of 17 (all staged app ads); the filter was tightened afterwards. Check
  Monday's run: `story_bank` rows with `found_by` like `handler:%`. If Handler
  still brings nothing usable, cut it to a few words or drop it. Garreth has 22
  candidates queued and 28 finished story records in `~/story-research/` on
  his own Mac (not on Czedrick's Mac, Handler's library, Drive or claude.ai);
  loading them needs the file.
- **The weekly Hook Rules → `writer_resources` sync was not found**
  (2026-11-13): not in n8n, claude.ai routines, this Mac or the repos. The
  table's own comment says "Synced weekly from the Claude Docs". Asked Garreth.
  The doc's "Real stories from women over 40" research section is not copied
  into any `writer_resources` row, so writers never see it.
- **TikTok videos are judged by caption only.** Photo carousels now have their
  slides read; videos still rely on their comments. ScrapeCreators can return a
  transcript (`/v1/tiktok/video/transcript`) if videos turn out to matter.
- **`slide_images` links expire** about two weeks after they are found. The
  slide text is saved, so this only matters if someone wants the pictures.
- **Divorce Recovery and Comparison writers** still build from lists typed
  into their Code nodes. Decided 2026-11-12 not to connect them yet; the team
  will point them at `story_bank` once the agent is approved.
- **The judge does not catch young posters** when the age is only implied (a
  story whose mother is 54 was kept at 9/10). Unknown age is allowed on purpose;
  a tighter rule would drop good material. Watch it in review.
- **`story_bank` has no screen.** Kept stories sit at status `new`; nothing yet
  moves them to `approved` or `used`.

## Settled — no action

**The review's "registry identity inconsistency" caution.**

`content_type_registry`'s primary key is `content_type` **alone** — checked live
2026-09-10, re-confirmed 2026-09-11. Patching by it is correct, and
cross-character collisions cannot happen. Only the code comments describing
`(content_type, character)` as the identity were wrong; those were corrected on
2026-09-11, along with the `divorce_story` / `divorce_stories` story that was
cited as evidence for them and was never evidence of anything — they are two
different content types.

**Do not "fix" the joins on the strength of those comments.**

## Also from the review, parked in V2

[Fill the content-intelligence tables](#fill-the-content-intelligence-tables--the-carousel-generators-backend)
— the seven knowledge tables exist and are all empty against 3,468 collected
sources. Deferred with the carousel generator that will consume them.

---

# Phone farm — dashboard tickets

**Decided 2026-09-16 (Garreth); ticketed 2026-09-17 at his request.** Accounts
are being restricted and banned on Geelark cloud phones, so the fleet moves to
real iPhones that Yurie warms up and posts from, with warmup scripted later
from a MacBook Air beside the phones. Posting stays human. Czedrick owns every
ticket here. Plan of record: `docs/REAL-PHONE-MASTERPLAN.md`; what is borrowed
from iOS Farm and Kevs-IOS-Agents: `docs/PHONE-FARM-TOOLING.md`; the sheet
Yurie and Czedrick tick: `~/Documents/Geelark Exit Plan.xlsx` (outside the repo).

**Two facts before touching anything.** Geelark is only the hands in this
codebase: the Posting Agent (`lioNzkWRocyDvZS5`) is the one workflow that sends
a post to a phone, the warmup workflows (`QDUtABHSG4FMTrQX`, `3AsUAUOwUgXa60cy`)
are the only ones that warm one, and `geelark_tasks` is the only proof today
that either happened. The Smart Scheduler, the age ramp, the content gates, the
caption matching into `tt_post_performance` and Inventory never touch it. And
the whole migration hangs on one new column, `accounts.delivery_mode`, so
accounts still on Geelark keep working untouched and move one at a time. All 32
accounts are already `posting_paused` (2026-09-14).

**Status key.** *Ready now* = nothing in the way, start today. *Blocked by
PF-xx* = needs that ticket merged first. *Blocked by hardware* = needs the
phones or the Air in Yurie's hands. Order within the list is build order.

**Cross-references audited 2026-09-22.** Ten tickets landed in four days and
the "blocked by" and "waits on" lines did not keep up: two were actively
wrong and eight described a world that had moved on. Every one has been
checked against the code and the database and corrected in place, with the
old wording struck through rather than deleted so the history still reads.
Anything a row now claims about a table, a column or a count was looked at on
2026-09-22, not inferred. **Worth repeating whenever a run of tickets lands
together** — a wrong "blocked by" costs somebody a morning.

| # | Ticket | Phase | Status |
|---|---|---|---|
| PF-01 | `accounts.delivery_mode` switch | Immediate | Built and on `main` 2026-09-18; first live write still to come |
| PF-02 | `devices` table + Devices page | Immediate | Built and on `main` 2026-09-18; first live write still to come |
| PF-08 | Facebook as a platform | Immediate | Built and on `main` 2026-09-18; first live write still to come. **The handle joins were fixed 2026-09-23** (they now match on handle and platform) |
| PF-03 | Move to phone button | Immediate | **Built 2026-09-23, column applied live the same day.** The Settings move saves the fleet, the phone and the date of the move in one write, and the move back to Cloud takes the account off its phone. Never run on a real account: no phone is registered |
| PF-04 | `warmup_sessions` + log form + health-dot union | Immediate | **Done 2026-09-22**, applied live; parity proven on the 52 existing accounts and a logged warmup proven to reach the health view. No real phone has used it yet |
| PF-05 | `post_deliveries` table | Immediate | **Done 2026-09-22**, applied to the live database and proven end to end with a test row; no real post through it yet |
| PF-06 | Posting Agent fork (n8n) | Immediate | **Done 2026-09-22**, published and live. Proven on a real run: a manual account got a queued row and no Geelark task, and a second run added no duplicate |
| PF-07 | Posting To-Do page | Immediate | **Done 2026-09-22.** The list reads real deliveries and warmups, ticks write back, and all six saving states are built — the failed save proven by a real failure. ~~Shows warmups only until PF-06 hands posts out.~~ **PF-06 landed the same day**; a seeded delivery was seen on the list as "1 post and 2 warmups" (2026-09-22) |
| PF-11 | Post-ban branch for manual accounts | Intermediate | **Built 2026-09-23** in the app, applied live and proven with a practice phone (since deleted). A real-phone account never reaches the robot. The n8n robot's own form was guarded and published the same day: it refuses real-phone accounts and deletes only on an exact name match |
| PF-09 | Health detector + Incidents read both delivery sources | Intermediate | **Built 2026-09-22**, applied live, awaiting a real hand-posted row. Existing numbers proven unchanged |
| PF-12 | Day's work + stale-post alert (the bell, not email) | Intermediate | **Done 2026-09-22.** Built as two recomputed bell items after Garreth replaced the email with a notification. Proven on test rows across every wording; no real phone or post has used it |
| PF-10 | Comparison view | ~~Intermediate~~ | **Dropped 2026-09-23 (Garreth):** not needed |
| PF-13 | Warmup script: the dashboard side (write path, Running, what an Automated account shows) | Long term | **Built 2026-09-28, all three parts**: the script's six web addresses, Running/Stopped on the To-do list, and what an Automated account shows (Garreth's answers the same day). Table applied live, proven with practice rows. Live the same day (PR #32), checked on the production address; next is the script's B10 |
| PF-23 | Warmup script: the build (on the Air, its own repository) | Long term | **Partly ready now** — tasks B0–B11 need no phone (2026-09-25); M1 onward needs WebDriverAgent on a phone. Split from PF-13 on 2026-09-25 (Garreth). Needs PF-13's write path by its step M6 |
| PF-14 | Live view page on the Air, linked from the dashboard | Long term | **Live on phone 1 since 2026-10-02**: running on the Air, tapped from Czedrick's Mac, dashboard buttons on in production. Warmup-only by decision (Czedrick, 2026-10-02). Closes at the robot's first warmup on the Air (runner M3) and phone 2. Tracked in `docs/LIVE-VIEW-TRACKER.md` |
| PF-15 | Batch flips by character | Long term | **Built 2026-09-23.** The batch dialog saves, all or nothing, through one database function with the single move's rules. Proven live on practice rows only; never run on a real account |
| PF-16 | Retire Geelark: workflows, app code, keys | Long term | **Narrowed 2026-09-28 (Garreth): Cloud stays, empty.** Nothing is removed from the app or n8n. What is left is the key rotation, blocked by the n8n credential move |
| PF-17 | Analytics per fleet | Intermediate | Built and on `main` 2026-09-18; parity confirmed by query. ~~Bug found 2026-09-23, not fixed: Physical + "All time" never returns while Physical has no posts~~ **Fixed 2026-09-28**: with no posts in range, "All time" now starts its chart from today, so it answers at once with an empty chart. Every other range proven unchanged (migration `analytics_rollup_all_time_empty`) |
| PF-18 | Inventory per fleet (no content labels: Cloud stops posting, so the unassigned pool is Physical's) | Intermediate | Built and on `main` 2026-09-18; **numbers unproven until accounts are unpaused** |
| PF-19 | Calendar and Content types per fleet | Intermediate | **Built 2026-09-22** as four new `_fleet` functions beside the untouched originals; no Physical data to show yet |
| PF-20 | Incidents and the bell per fleet | Intermediate | **Done 2026-09-22.** Incidents had followed the switch since 2026-09-18; the bell half was settled by Garreth — it shows BOTH fleets and names which on every item. Proven in the running app, dark and light, desktop and phone, against a temporary phone/account/post that was deleted afterwards. No real phone or post has used it |
| PF-21 | Add accounts from the app, with their Profile name | Intermediate | **Built 2026-09-22.** Add account on the Physical Accounts page: Profile name, handle, character, platform, fleet, phone, created-on, and whether it starts paused. A taken Profile name is refused by name, "profile 019" saves as "Profile 19", and the suggested number counts on from the highest rather than filling a gap. Proven live with one account created and deleted. Still to see: the phone dropdown with a real phone in it, and the screen in Safari |
| PF-22 | Account ids too large for the app to hold exactly | Immediate | **Built 2026-09-23.** Account ids are carried as text on the Physical side (`src/lib/data/account-id.ts`). Proven live with a practice account whose id was as long as the real ones; not yet seen with one of the five real accounts on a phone |
| PF-24 | Facebook analytics | Intermediate | **Done 2026-10-07 (Garreth; PRs #49 and #50 merged and deployed).** A daily robot on TikTok's rhythm reads every live Facebook account through ScrapeCreators into `fb_post_performance`; health, Analytics, Content types, the account page and the n8n reports read it, at parity with TikTok and Instagram. Two first runs still to see: the robot's first scheduled run (2026-10-08) and the weekly report with Facebook (2026-10-09). AI post scoring moved to PF-25 |
| PF-25 | AI post scoring is broken for every platform | Intermediate | **Not started (added 2026-10-07).** The outside scoring service's Gemini key is rejected and videos have not been scorable for weeks; Facebook scoring waits on the fix |
| PF-26 | Screenshot QA of manual posting | Long term | **Dashboard side built 2026-10-21; the Air's recorder is next.** Record every manual posting session on the Air with invisible WebDriverAgent screenshots, copy them nightly to a private bucket, delete them from the Air once the copy is confirmed, and read a random pick with Claude for anomalies on a reviewer-only Sessions page. Three phases in the entry below. Findings and options in `docs/PHONE-SCREEN-QA.md` |

## PF-01 · `accounts.delivery_mode` — Ready now

`geelark` or `manual`, default `geelark`. Shown as a pill on the Accounts table,
editable on the account page, audit-logged like the pause toggle.
*Done when:* an account can be flipped from the app and the row in
`dashboard_audit_log` says who and when.

*2026-09-18:* built, column live (default `geelark`). ~~The switch does
nothing to posting until PF-06 makes the Posting Agent read it.~~ **PF-06
landed 2026-09-22, so the switch now decides where a post goes**: a `manual`
account gets a `post_deliveries` row and no Geelark task.

*Re-checked 2026-09-22:* the flip still has not been run on a real account —
`dashboard_audit_log` holds zero `delivery_mode_change` rows — so the audit row
has never been seen. It is also HELD at the moment: P10 made a move require a
phone, and no phone is registered (see PF-03, whose save was built
2026-09-23).

*Redesigned the same day (Garreth):* no pill on the Accounts table or the
account page, so the Geelark screens stay as they were. Instead the app has
two fleets. **Cloud | Physical** at the top right, per person (a cookie, set by
`/api/fleet`, read by `getFleet()`), chooses which fleet's accounts the screens
show; Cloud is the default and is the app as it always was. **Settings →
Account management** is where an account is moved between the two, and that
move is what writes `delivery_mode` (`geelark` = Cloud, `manual` = Physical).
The switch is a view only and never affects the scheduler or posting. Pages
that exist only for real phones (Devices, later PF-04 and PF-07) are in the
menu in Physical only. Rules live in `src/lib/fleet.ts`. PF-03's "Move to
phone" button should follow this: it belongs on the Physical side, not on the
Cloud account page.

## PF-02 · `devices` table + Devices page — Ready now

One row per physical phone: name, model, iOS version, proxy, timezone,
whoer.net proof screenshot, `is_active`, notes. `accounts.device_id` nullable
FK. **No limit on accounts per phone** — the app enforced three until 2026-09-22, when Garreth removed it: three is today's arrangement, not a rule, and a phone will carry more later. `ACCOUNTS_PER_PHONE` survives as the number the batch move fills a phone to before starting the next.
`geelark_profile` stays as-is for the old fleet.
*Done when:* Yurie can register a phone with its proof screenshot and see
which accounts it holds.

*2026-09-18:* built, table and private `device-proofs` bucket live. No phone
registered yet. Accounts are attached by `accounts.id`. Only the count of three
is enforced, not the masterplan's character mix (one character's IG + FB plus
another character's TikTok); add that rule here if it should be a hard stop.

## PF-08 · Facebook as a platform — Ready now

`accounts.platform` and `content_type_registry` know only `tiktok` and
`instagram`; each phone carries one character's Instagram + Facebook, so
Facebook rows need to exist and show on the Accounts table, the Posting To-Do
page (PF-07) and the warmup log (PF-04). Performance ingest for Facebook is a
separate, later question and not part of this ticket.
*Done when:* a Facebook account row can be created, filtered and moved to a
phone like any other.

*2026-09-18:* built in the app; no database change was needed (`platform` is
free text, and `content_type_registry` has no platform column). There is no
"add account" screen for any platform, so a Facebook row is still created by
hand in Supabase like every other account; it takes the next `Profile N` label
because the app names accounts by that label. No Facebook row exists yet.

**Before the first Facebook account is created** (found 2026-09-18; the handle
joins were fixed 2026-09-23, see below):

- **Create it paused.** `v_scheduler_account_config` has no platform filter
  (judged from a pattern search, not a full read), so an active, unpaused
  Facebook row would most likely be planned like any other and the Posting
  Agent would look for a Geelark phone named after its label. ~~Keep
  `posting_paused = true` until PF-05 to PF-07 exist.~~ **All three exist as of
  2026-09-22**, so a Facebook account on Physical would now get a
  `post_deliveries` row rather than be sent to Geelark. Keep it paused anyway:
  every account is paused for the Geelark exit. How the n8n workflows (Smart
  Scheduler, Posting Agent, warmups, digest) treat a Facebook row still has not
  been checked. *Re-checked 2026-09-22: zero Facebook accounts exist, so none
  of this has been seen.*
- **Handles are matched without the platform in two places.**
  `v_account_view_health` joins views on the handle alone, and
  `analytics_rollup` joins `accounts` on the handle alone in three places. A
  Facebook row sharing a handle with the same character's Instagram would
  borrow that account's medians and could double-count fleet views. No handle
  sits on two rows today (checked live). Either fix the joins to include the
  platform, or keep Facebook handles distinct.
- `v_dashboard_last5_views`, `v_analytics_summary`, `v_analytics_weekly`,
  `v_filler_task_analytics` and `content_type_stats` hard-code the two
  platforms. They will simply never see Facebook, which is right until
  Facebook performance ingest is decided.

## PF-03 · Move to phone — Built 2026-09-23

Pick a device, set `delivery_mode = manual`, record `moved_to_device_at`, write
an audit row. Does **not** unpause. That date is what the comparison view
(PF-10) splits on.

**Not the account page.** The ticket said "button on the account page", which
predates Garreth's 2026-09-18 decision that the account page and the Accounts
table carry no sign of the fleet. P10 put it in Settings → Account management,
where the fleet flip already lives.

**What P10 already built:** the dialog, the phone picker with its refusals, and
the rules in `src/lib/data/move-rules.ts`. **What is left:** the route. Today
`/api/accounts/delivery-mode` sets the fleet and ignores the `deviceId` the
dialog sends, so a press would half-move an account. A constant named
`MOVE_WRITE_READY` in `delivery-mode-control.tsx` holds the save shut until
that is fixed — flip it in the same change, and `moved_to_device_at` needs
adding to `accounts` (it does not exist yet).

*Done when:* one click does all four and the account shows its phone.

*Built 2026-09-23.* `/api/accounts/delivery-mode` now takes the phone and
refuses a move onto Physical without one, or onto a phone that is switched
off. The fleet, `device_id` and `moved_to_device_at` are one update, guarded
on the fleet the account is leaving, so two people moving the same account at
once cannot both win. The move back to Cloud clears `device_id` (the dialog
already said "It comes off [phone]", which was not true until now) and keeps
`moved_to_device_at`. `MOVE_WRITE_READY` is removed rather than flipped. The
audit row records the old and new fleet and phone.

**Column applied 2026-09-23** (`20260923200000_accounts_moved_to_device_at.sql`),
after a delay: the database was down from about 2:01 to 2:45 am ET that day
(every log source silent, then a cold start; cause not established — see the
Supabase memory chart for that window). Empty on all 64 accounts, as it
should be.

**Left to do:** move one real account onto a real phone, and see the audit
row and the date land.

~~**Noticed, not changed:** an account moved back to Cloud keeps any queued
`post_deliveries` rows it had on Physical. Every account is paused, so none
exist today.~~ **Fixed 2026-09-23 (Garreth's decision).** The move back to
Cloud is now one database call, `move_account_to_cloud`: it flips the fleet,
closes the account's queued deliveries as skipped ("Account moved to Cloud"),
sends only the content behind them back to the pool by the ban's rule, and
writes the audit row with the count, all or nothing. Content planned for later
days stays with the account, which keeps posting on Cloud. Proven on practice
rows (deleted afterwards); not yet on a real account.

**Found while fixing it, not changed:** a Posting Agent run that reads the
account list just before a move and hands out a post just after could still
leave one queued row on a Cloud account (a window of seconds, at 10:00 ET
only). And the move dialog does not yet say how many posts will go back; the
route already returns the number.

**Found 2026-09-23: Geelark warmups already booked still run after a move.**
The Geelark warmup robot (`QDUtABHSG4FMTrQX`) and the health check
(`CXVxRMOUkLluRdBc`) now read Cloud accounts only (see CHANGELOG 2026-09-23).
But the warmup robot books up to 7 days ahead in Geelark, and a move does not
cancel those tasks. **Decided by Garreth the same day: not built.** Clearing
them is a manual step when moving an account, step 3 of
`docs/REAL-PHONE-SETUP.md`.

## PF-04 · `warmup_sessions` + log form — Done 2026-09-22

Columns: `device_id`, `account_id`, `started_at`, `minutes`, `mode`
(`manual` | `script`), `note`. A quick log form on the device page and on the
account page. Point `v_account_warmup_health` at the union of Geelark
type-42/90 tasks and these rows so the green/yellow/red dot means the same
thing for both fleets.
*Done when:* a logged session turns a moved account's dot green.

*Garreth, 2026-09-18:* **a Manual / Automated warmup switch per account.**
Warmup starts manual and moves to the script later, account by account. Add
`accounts.warmup_mode` (`manual` | `script`, default `manual`). Manual: the
account's warmups appear on the to-do list (PF-07) and are logged with the
form. Automated: the script logs its own sessions (PF-13) and nothing is added
to the to-do list. The risk to design for: once an account is Automated nobody
is asked to warm it, so a script that stops is silent unless the screens make
it loud (design ticket P4). The form itself is design ticket P3; do not build
it before that is approved.
*2026-09-19:* **two warmup sessions a day per account.** A manual session is
done when the minutes logged reach its target; an automated one when the
script has finished its run. So `warmup_sessions` needs the session it counts
toward (first or second of the day) and, for the script, a finished-at time.
A manual session is about 15 to 20 minutes (Garreth, 2026-09-19), so 15 is
the done line; the automated session waits on the new warmup script, which is
not decided. To-do items carry over for 3 days, for now.

*2026-09-22: built and applied live* (`20260922161739_warmup_sessions`). The
table holds `session_no` (which of the day's two) and `finished_at` (the
script's, always NULL by hand), and it deliberately has **no unique index over
(account, day, session)**: several rows adding up to one session is the
ordinary case, not a duplicate, because the log form lets somebody record ten
minutes now and eight more later. Minutes are summed per (account, New York
day, session) and 15 is the done line, in the view and in
`src/lib/data/warmup-sessions.ts` both — move one and you must move the other.
`accounts.warmup_mode` defaults to `manual`, so no backfill.

`v_account_warmup_health` is a UNION rather than a rewrite: it stays keyed on
`geelark_profile`, which is what `v_account_health_v3`, `notifications.ts` and
`accounts.ts` all join on, and the manual rows come in through
`accounts.geelark_profile`. Its 52 existing rows were proven **identical** to
the old definition after the change. **Type 90 was NOT folded in** despite this
ticket's wording: that is the phone booting, not the account being warmed, and
conflating them is a bug this codebase already fixed.

On screen: the Manual / Automated switch now saves (`POST
/api/accounts/warmup-mode`, which takes a list so the phone-wide press is one
request and cannot half-land), a **Log warmup** form sits on the phone's page
and the account's (`POST /api/warmups`), and the phone's warmup history reads
real rows. The `?demo=1` farm deliberately does not save, because its invented
accounts reuse real profile names.

*Done when — met:* a warmup logged through the screen turned the dot for an
account with no Geelark warmup behind it at all, proven live with a throwaway
phone that was removed afterwards. **Not proven with real work:** no phone is
registered and no account is on Physical.

## PF-05 · `post_deliveries` — Done 2026-09-22

One row per post handed to a person: content row (source table + id, same
shape `content_type_registry` uses), `account_id`, `device_id`, `status`
(`queued` | `posted` | `failed` | `skipped`), `post_url`, `note`, `done_by`,
`done_at`. This becomes the "actually posted" signal that
`geelark_tasks.status = 3` is today.
*Done when:* the table exists with RLS matching the other app-written tables
and a row can be inserted and flipped from the app.

*2026-09-22:* built and applied live (`20260922054249_post_deliveries`, plus `20260922054723_post_deliveries_account_index` the same day, after Supabase's performance linter flagged the account foreign key as uncovered). The
table holds `content_type` as well as `source_table` + `source_id`, because
`divorce_story_content` is registered twice and the id pair alone cannot say
which lane an item belongs to. `device_id` is kept on the row rather than read
back through `accounts.device_id`, so history stays true after an account moves
phones. Two rules are enforced by the database: one hand-out per content row
per account (so an n8n retry in PF-06 cannot duplicate an item or un-finish a
done one), and a row is finished exactly when it carries a `done_at`. RLS on
with no policies and `anon`/`authenticated` revoked by name — `relacl` reads
identically to `devices`, and the anon key was refused 401 on both select and
insert. `src/lib/data/post-deliveries.ts` is the read/write module; reads are
deliberately uncached, because a cached to-do list would show a just-ticked
item as still outstanding. Proven live end to end with a test row, since
deleted. **Not proven with real data**: no phone is registered, no account is
on Physical, and the fleet is paused, so `device_id` was only exercised as NULL
and against a phone that does not exist.

## PF-06 · Posting Agent fork — Done 2026-09-22

In `[Unified] Posting Agent` (`lioNzkWRocyDvZS5`): for
`delivery_mode = manual`, write a `queued` delivery row and leave the content
row `Ready`; do not call Geelark. Geelark accounts follow the existing path
unchanged. Save, compare `versionId` vs `activeVersionId`, **publish** — an
unpublished draft is the classic miss.
**A dumped post takes its content with it (Garreth, 2026-09-22).** When a
delivery is marked `failed`, the content row behind it is dumped too, not
released back to the pool to be offered another day. So Failed is the end of
both: the delivery row settles at `failed`, and the content row is closed out
rather than returned to `Ready`. Whichever column PF-06 sets to hand the post
out is the one it must set back on the way down; write it in this ticket once
the workflow is open, because the content tables differ per type and
`content_type_registry` is the only list of them.

*Done when:* a manual-mode test account gets a queued row and no Geelark task,
on a real 10:00 ET run, **and a delivery marked failed leaves its content row
closed rather than Ready.**

*2026-09-22: built, published and proven live.* Five edits to
`[Unified] Posting Agent` (`lioNzkWRocyDvZS5`), all additive:

1. **Read accounts** now selects `id`, `delivery_mode` and `device_id` as well.
2. **Stage Rows** tags each post with the account behind it and sends a
   `delivery_mode = manual` one down a new path. That branch sits **before
   every Geelark check on purpose**: a manual account needs no cloud phone, no
   music lookup and no scheduleAt, and a future account with no Geelark phone
   would otherwise be dropped there as "not in Geelark" and never reach
   anybody's list (Garreth confirmed 2026-09-22 that future accounts may have
   no Geelark phone).
3. **Posted by a person?** — the fork, before anything is uploaded.
4. **Hand Post To Person** — inserts the `queued` row with
   `resolution=ignore-duplicates`, so an n8n retry cannot put the same post on
   the list twice or drag a finished one back.
5. The content row is left `Ready`. Nothing has been posted yet.

**The hand-out node does NOT use `neverError`**, unlike the rest of this
workflow. That convention reports a rejected insert as success, and here that
would mean a post silently never reaching anybody — the "silent zero" failure
this project has been bitten by before. It retries three times and lets the
loop continue instead.

**Which column closes a post, the question this ticket was left holding:** it
is the content row's `posting_status`, the same one the robot sets. The APP
sets it now (`closeContentRow` in `post-deliveries.ts`): Posted on a tick,
**Failed on a dump — the content is burned with the post** (Garreth,
2026-09-22) — and back to Ready on an undo. Without it a handed-out post sat
at `Ready` for ever and Inventory kept counting it as unused content.

*Done when — met:* a real manual run gave a manual-mode account a queued row
and **no Geelark task**, with the content row untouched at `Ready`; a second
run added no duplicate; the post appeared on the To-do list with its caption
and video; marking it posted set the content row to `Posted`, and marking it
failed set it to `Failed` and took it out of the due list for good. The
throwaway phone, account and content row were all removed afterwards.
**Not proven with real work:** no real phone or account is on Physical yet, and
the 10:00 run does nothing at all while every account is paused.

## PF-07 · Posting To-Do page — Done 2026-09-22

Built for a phone screen. Per account: today's queued items with a video
download button, a caption copy button, **Posted** (asks for the post link) and
**Failed** (asks why). Posted flips `posting_status` and stores the link, which
also closes the long-open gap that post URLs were never captured (ticket #227).
*Done when:* Yurie can complete a delivery from the iPhone's browser.

*Garreth, 2026-09-18:* **designed before it is built.** No design existed for
the daily manual work, so it now has design tickets:
`docs/PHONE-FARM-DESIGN-TICKETS.md`, P1 to P6. His decisions, which change this
ticket:

- The list is **grouped by device, then by account** inside each device, not
  per account as written above.
- It is **shared, not per person**: everyone sees the same items and the same
  status. The app still names nobody on screen; who did it stays in the audit
  log.
- It holds **warmups as well as posts**, for accounts whose warmup is Manual
  (see PF-04).
- It also appears on the **Physical dashboard, upper right**, above Devices and
  Inventory; **Automation leaves the Physical dashboard** (design ticket P1).
- It gets its own **To-do item in the Physical menu**.

- *2026-09-19:* an unfinished item **carries over to tomorrow**; **paused
  accounts are hidden** (*narrowed 2026-09-23, Garreth:* a paused account with
  Manual warmup still gets its two warmups, because an account that has just
  moved onto a phone stays paused for 3 to 5 days while it is warmed back up by
  hand; its posts stay hidden; `workFor` in `todo.ts`); and **Posted does not require the link**. The link
  can be added later, and the item shows whether it is fully done or posted
  and waiting for its link. For PF-05 that means `post_url` stays empty on a
  posted row and "waiting for link" is read from that, rather than being a
  fifth status.

Do not build this until the designs in P1 to P3 are approved. Since 2026-09-19
the P tickets are **design and build** tickets (Garreth): each one is designed,
approved, then built, and this PF ticket is the detail of its build half. They grew to 13
(P1 to P13) on 2026-09-19, with a table mapping every PF ticket that shows
something on screen to the design ticket that covers it.

*2026-09-22:* **P1, P2 and P3 are approved and their screens are in the app**,
on placeholder data. So the screen half of this ticket is largely done; what
is left is the data behind it and the six states below.

**What P3 handed over.** Its forms were approved on the strength of using
them, but every state around a save that can FAIL was left here, because
nothing can fail against placeholder data and drawing those states first would
have invented behaviour this build may contradict. Each one is a decision as
well as a piece of work:

1. **Saving.** Between pressing Save and the row being stored. Decide whether
   the sheet holds with a spinner or closes at once and the item shows as
   pending.
2. **Saved.** How the person knows it took. Today the sheet simply vanishes.
3. **Could not save, and nothing was changed.** The one that matters: if a
   save fails silently, a post is believed logged when it is not and comes
   back tomorrow as carried over. The sheet stays open, says so, and offers
   Try again — and Try again must not double-save if the first attempt
   actually landed.
4. **A link that is clearly not a link** — a pasted caption, or an empty
   clipboard. Refuse, warn, or accept: remember the link is optional, so
   refusing is strong for a field that may be left blank.
5. **An item someone else finished while your sheet was open.** Two people on
   one list is the ordinary case. Either the sheet notices and says so, or
   your Save quietly overwrites theirs.
6. **Paste did nothing.** The one-tap Paste asks the browser for the
   clipboard and Safari can refuse. It fails silently today; it should say
   why, since the fallback is typing a long URL by hand on a phone.

**Settled 2026-09-22 (Garreth): "failed posts should be dumped."** Failed is
the END of a post. The button marks the delivery row `failed` and that is
all: the post is never handed out again, never re-queued, and does **not**
carry over to tomorrow, so decision 5's three-day carry-over does not apply
to it. This also means PF-05's one-row-per-post rule never binds — nothing
ever needs a second row for the same post. `isItemFinished` was changed to
treat `failed` as terminal the same day, or a dumped post would have come
back on the list for three days running.

*Still to decide, smaller:* whether the CONTENT row behind a dumped post goes
back to the pool to be offered another day, or is burned with the delivery.
PF-06 writes that row, so it belongs with PF-06.

*Done when:* Yurie can complete a delivery from the iPhone's browser, **and
each of the six states above behaves as decided** — with the failed save
proven by a real failure, not just written.

*2026-09-22: built.* `src/lib/data/todo.ts` is the live answer that
`todo-placeholder.ts` used to give: posts from `post_deliveries` joined to
`unified_posts` for the caption, the media and the hour they were meant to go
out; warmups DERIVED from `warmup_sessions` rather than stored, so nothing has
to be created at midnight and a day nobody opened still reads correctly.
`GET /api/todo?day=N` is how the page steps days and re-reads after a tick;
`POST /api/deliveries/:id` is the tick itself.

**A post belongs to the day it was HANDED OUT**, not the day the content row
was once planned for — reading it from `unified_posts.posting_date` hid a post
from the very list it had just been given to, because content written months
ago still carries its old date. A FINISHED post instead belongs to the day it
was finished, so one carried over from Monday and ticked on Wednesday stays on
Wednesday's list rather than vanishing the instant it is ticked.

**The six states**, and what was decided for each: the sheet HOLDS while
saving rather than closing hopefully (1); the re-read item struck through with
its time IS the confirmation (2); a failed save keeps the sheet open with what
was typed and offers Try again, which the server answers "already there" if
the first attempt landed, so it cannot write twice (3); a link that is not a
link WARNS rather than refuses, because the link is optional (4); a row that
moved on since the sheet opened refuses the write and says what somebody else
did, via an `expect` field the sheet sends (5); Paste says why it did nothing,
and an empty clipboard reads differently from a refused one (6).

*Done when — met:* proven end to end against the real database with a
throwaway phone and two throwaway accounts, all since removed, **including the
failed save proven by a real failure** (the row deleted out from under an open
sheet). **Not proven with real work:** no phone is registered and no account is
on Physical, so nothing real has ever been handed out. ~~PF-06 does not exist
yet, so nothing hands a post out — the list shows warmups only until it
does.~~ **PF-06 landed later the same day (2026-09-22)**, and a seeded
delivery was seen on the list as "1 post and 2 warmups", so the posts half is
no longer theoretical.

## PF-11 · Post-ban branch for manual accounts — Built 2026-09-23, n8n form guard published the same day

`[Ops] Post-Ban System` (`WmichajTDXL0pT1z`) deletes a Geelark phone; for
`delivery_mode = manual` skip that and surface a checklist instead: sign out
on the device, release queued content, retire proxy and number. Same audit
trail.
*Done when:* dry-run on a manual account shows the checklist and touches no
Geelark endpoint.

*2026-09-23: built in the app rather than as a branch in the robot.* P8 decided
there is no dry run for a real phone, because there is no robot to ask; the
dialog's own preview is the report. So a manual account never reaches the
robot at all:

- `/api/accounts/phone-retire` (GET preview, POST retire) calls
  `retire_phone_account`, one database function that marks the account
  retired, runs the robot's own `release_profile_content`, closes the
  account's queued `post_deliveries` as `skipped`, and writes the steps to the
  new `ban_cleanup_steps` table. `profile_content_pending` is its read-only
  mirror for the dialog's count.
- `/api/accounts/post-ban` refuses `delivery_mode = manual` before calling n8n,
  dry run included.
- The Accounts table picks the dialog by the account's `delivery_mode`, not by
  which fleet is on screen.
- Ticks go through `/api/ban-steps/:id`; the to-do list reads the steps in
  `getTodoBoard`.

**Still open — the robot's own form.** It can be filled in by hand with a
real-phone account's name, and nothing in n8n refuses it. Worse, `Process
External` falls back to `items[0]` when Geelark's name search has no exact
match, so a name that is not a Geelark phone can delete whichever cloud phone
the search returns first. The fix is a check of `delivery_mode` before
`Geelark Lookup`, and deleting only on an exact name match. It is a live
workflow change (save, then publish), so it waits on Garreth.

*2026-09-23: built, tested, and published the same day (Garreth).* `Process External`
now refuses a `delivery_mode = manual` account before anything is written, dry
run included, and stops if it cannot check. It matches a Geelark phone only by
its exact name, and a new `Has Geelark phone?` step skips Stop and Delete when
there is no exact match (Layer 4 still runs). Tested on the draft with Geelark
and Layer 4 pinned: loose search results touched nothing, a practice
real-phone account in Live mode was refused with its row unchanged, and both
branches of the new step went the right way. The practice row was deleted.
Live version `06febcab`; the previous one (`c5fe83e0`) is in n8n's history.
Not yet met a real ban.

**The ban's release rule now has a third copy (2026-09-23).**
`move_account_to_cloud` repeats `release_profile_content`'s rule for single
rows, beside `profile_content_pending`. If `release_profile_content` changes,
all three change.

**Found 2026-09-23, not changed: `release_profile_content` can be run with the
public key.** Its `proacl` grants EXECUTE to `anon`, `authenticated` and
public, so anyone holding the public key could send any profile's content back
to the pool. It is the Post-Ban robot's function; find its callers (Supabase
edge logs) before revoking, since the public key has live daily callers.

**Found 2026-09-23: 9 real accounts have ids too large for the app to hold
exactly.** Now ticketed as PF-22.

## PF-09 · Health detector + Incidents read both sources — Built 2026-09-22, awaiting a real hand-posted row

The delivery-failure guard in `v_account_health_v3` and the failed-deliveries
source in `src/lib/data/incidents.ts` read `geelark_tasks` only; add
`post_deliveries` beside it so a manual account is judged by the same rules and
never looks silent. Same "quieter than it is" failure mode as the poller blind
spot.
*Done when:* a manual account with two failed deliveries in 7 days shows the
same delivery-failure reason a Geelark account would.

## PF-12 · Day's work + stale-post alert — Done 2026-09-22

Was: n8n emails the day's queued deliveries per device each morning, plus an
alert when a delivery sits `queued` past 24 h. A human queue strands more
easily than a robot.

**No email (Garreth, 2026-09-22): the bell instead.** Asked who the morning
email should go to, he answered "there should be no email, and instead just a
notification in the dashboard app." So no n8n workflow was built and nothing
is stored — both halves are recomputed bell items in `notifications.ts`,
beside the warmup-failure alert, because each is a CONDITION rather than an
event and clears itself when the work is done.

His decisions, all 2026-09-22:
- **One reminder for the whole day**, not one per phone, and clicking it opens
  the to-do list.
- **Dismissible, and back tomorrow.** The read-key carries the New York date.
- **The stuck post is its own item, in red**, not folded into the reminder.
- **Posts and warmups counted together** as one number, matching the page.
- **Physical only**, both items — the fleet switch hides them in Cloud.
  ~~Note this contradicts PF-20's proposal that the bell shows both fleets and
  names which; PF-20 should settle the two together.~~ **Settled the other way
  the same day (Garreth, 2026-09-22): "bell shows both fleets and names which."**
  Both items are still only ever ABOUT Physical, but they are now shown to
  everyone and carry a Physical label. See PF-20.

Two things the build decided, both written up in the code:
- **Automated warmups are left out of the count** (P4/PF-13): nobody can tick
  them, so counting them asks for work that cannot be done.
- **A post past the three-day carry-over still alerts**, and the wording says
  it is no longer on the list. That post is invisible everywhere else in the
  app, so it is the case the alert exists for.

Also needed, and outside the ticket: the bell's unread dot is red on a
critical item. It had never coloured by severity, so "in red" was not
achievable without it.

*Done when — met:* both items seen in the running app against seeded phones,
accounts, deliveries and warmup sessions; every branch of the wording
exercised with real rows, including a stranded post; dismissal proven to
persist; both proven to vanish when the work is marked done; and proven absent
in Cloud. All fixtures deleted afterwards — `devices` and `post_deliveries` are
back to empty. **Not proven with real work:** no phone, account or post
exists, and the day-rollover has not been watched happen.

## PF-10 · Comparison view — Dropped 2026-09-23

**Dropped by Garreth, 2026-09-23:** there is no need to compare how an
account did on Geelark with how it does on a real phone. Nothing was built.
`accounts.moved_to_device_at` stays: the move already writes it, and it costs
nothing. The original ticket is kept below for the record.

Each moved account before and after `moved_to_device_at`: views per post,
share under 10 views, warmup dot, restrictions and bans; plus the Geelark
cohort of the same character. This is what the week-6 review reads.
*Done when:* Garreth and Yurie can read one moved account's before/after on
one screen.

## PF-13 · Warmup script: the dashboard side — Built and live 2026-09-28; waiting on the Air

*Split 2026-09-25 (Garreth):* this ticket is **only the dashboard's part** —
everything the app and the database need so the script can report in, and so
an Automated account reads correctly. Building the script itself is **PF-23**.
None of this waits on the script: every item can be built and proven with
practice rows, as PF-04 and PF-07 were.

The work, in build order:

1. **The write path.** A way for the Air to add `warmup_sessions` rows with
   `mode = 'script'`: a service-role key kept on the Air, or a small secured
   endpoint on the dashboard (the guide recommends the endpoint).
2. **The Running status** (Garreth, 2026-09-25). A session is only written
   when it ends, so a script that dies halfway looked the same as one that
   never started. The script says when a session starts and checks in once a
   minute; the dashboard shows **Running** while check-ins are fresh, and a
   stopped script when they go quiet with no finished row. Recommended
   storage: a small table of its own (one row per run, `last_seen_at`), not
   `warmup_sessions`, whose minutes are summed to decide when a session is
   done and which cannot take a zero-minute row. Not built.
3. **What an Automated account shows**, the stopped-script threshold, and the
   mid-day flip back to Manual — the three items P4 handed over, below.

**Parts 1 and 2 built 2026-09-28** (branch `garrethdev/pf-13-warmup-dashboard`).
The contract for the script's builder is `docs/WARMUP-RUNNER-API.md`.

- **The write path is the endpoint** (Garreth's choice, 2026-09-27, recorded in
  the runner repo). Six addresses under `/api/warmup-runner/`, opened by a
  token (`WARMUP_RUNNER_TOKEN`) instead of a sign-in. Two reads (eligible
  accounts, a day's sessions), because the tables are locked to the master key,
  and four writes (start, check in, close, finished session). The request's
  account and phone are checked against the five eligibility rules. A
  retried request never counts twice.
- **Running lives in `warmup_runs`**, one row per run, as recommended. The To-do
  list and the dashboard card show **Running** while the last check-in is
  under 3 minutes old, and **Stopped** in red once it is older with the run
  never closed. The page re-reads itself every 30 seconds while a scripted
  warmup is open today.
- **Decided while building, open to change:** the 3 minutes (two missed
  check-ins); a finished session is accepted from an account flipped to Manual
  mid-run, if a run was started for it, so the minutes it ran are kept.
- **Token set in Vercel 2026-09-28** (`WARMUP_RUNNER_TOKEN`, Production and
  Preview, marked sensitive). Live since PR #32 the same day, checked on the
  production address. The same value is in the Keychain on Garreth's Mac,
  under "WARMUP_RUNNER_TOKEN (pm-dashboard)", to give to the Air. Still to
  do: put it on the Air.

**Part 3 decided by Garreth and built, 2026-09-28:**

- **3 days with no finished warmup is a problem.** Counted in New York days
  from the last session that reached 15 minutes, by anyone; an account never
  warmed counts from the day it moved onto its phone. Shown as a red "No
  warmup in N days" on the account's page and on its line on the phone's page.
- **Switched back to Manual mid-day: the rest of the day is Manual.** The
  warmups lose the robot and go on the To-do list for a person, and any minutes
  the script already did still count. This is how the list already worked (it
  follows the account's current setting, and minutes add up); a test now holds
  it there.
- **A paused Automated account stays off the To-do list**, as it is today. So
  it is also absent from the phone page's "Today" block, which reads the same
  list. Its own page still shows it.
- **What an Automated account shows.** On its own page, its two warmups are
  listed in place of the Log warmup card: rows nobody can press, each with the
  robot and one word (Done with the time and minutes, Running, Stopped, or Not
  yet). On the phone's page it keeps its one line (Garreth, 2026-09-22: no
  detailed list there): the warmup pill carries the robot, cannot be pressed,
  and says Stopped, Running, Warmup done or Warmup N of 2. The Accounts page is
  unchanged: nobody's daily warmups are listed there, and its Warmup column
  already counts the script's sessions (kept uncoloured, Garreth 2026-09-07).


*Heading corrected 2026-09-22: it read "Blocked by PF-04", which the summary
table above already contradicted. PF-04 landed 2026-09-22 and `warmup_sessions`
accepts `mode = 'script'` today.*

The script lives on the Air, outside this repo. It needs a way to insert
`warmup_sessions` rows with `mode = 'script'`: a service-role key kept on the
Air, or a small authenticated endpoint.

**What P4 handed over (Garreth, 2026-09-22).** ~~Nothing else in the app
changes.~~ Design ticket P4 drew the Manual / Automated switch and everything
around it, but **what an Automated account SHOWS** could not be drawn: it
depends on what a scripted session actually is, and no decision on the new
warmup script exists. Garreth deferred it here rather than leave P4 open on
it. What has to be designed and built alongside the write path:

- **Today's two sessions for an Automated account**, in the place a Manual one
  shows its log form: each done once the script has finished its run, with
  when it finished and how long it ran. On the Accounts page, the device page
  (P5) and the account's own page.
- **Automated, but nothing logged for longer than expected.** The failure that
  matters, because an Automated account is off everyone's to-do list, so a
  dead script is silent unless the design makes it loud. Decide how long
  "longer than expected" is. NOTE: **P2 already solved most of this** — an
  automated warmup appears on the to-do list with the robot badge and a box
  nobody can tick, so a stopped script shows as an item that never completes.
  Whatever is designed here must agree with that rather than duplicate it.
- **An account flipped back from Automated to Manual mid-day** — what happens
  to the session the script had already started, and whether the day's warmup
  is asked for again.

*Done when:* a row inserted from the Air shows on the dashboard within a
minute, **and an Automated account reads correctly on the screens above —
Running while a session is under way, and a script that has stopped, proven
by stopping one.** Until PF-23 exists, "from the Air" and "stopping one" can
be a practice row written by hand and a check-in left to go quiet.

## PF-23 · Warmup script: the build — Partly ready now; the phone steps are blocked by hardware

*Split from PF-13 on 2026-09-25 (Garreth).* The program on the MacBook Air
that warms real-phone accounts by itself. **It is not built in this repo**: it
lives in its own repository on the Air and talks to the dashboard only through
PF-13. Czedrick builds it.

**The plan** is `Warmup Script Build Guide.md` (for the builder) and `Warmup
Script Plan (Simple).md` (plain English), in the folder above this repo and not
in git. In short: open the app, switch to the right account and prove it by
reading the username, scroll like a person for 15 to 20 minutes twice a day,
ask Claude whether some videos are on topic, like or follow only now and then,
and report the session to the dashboard. It never posts, comments or messages.

**Decided by Garreth, 2026-09-25:**

- **Model for the on-topic check: Claude Haiku 4.5.** Estimated ~$76 a month
  for the fleet at the guide's starting sample rate, against ~$380 on Opus 5.
- **It reports Running** while a session is under way (the dashboard half is
  PF-13).
- **Search phrases:** his list of 22, in the guide's section 10.

**Build order** (the guide's section 12; each step ends with something that
can be shown):

- M1 — Touch one phone from the Air, and from Czedrick's own Mac over Tailscale.
- M2 — Read the screen: tell the feed from an advert or a dialog.
- M3 — Scroll like a person for ten minutes, no likes, no Claude, no database.
- M4 — The Claude check, agreeing with a human on fifty saved screenshots.
- M5 — Likes, follows and saves, within the per-session caps.
- M6 — Report to the dashboard: Running, then the finished session. **Needs
  PF-13's write path and Running status.**
- M7 — Every stop condition, each one set off on purpose.
- M8 — The daily planner, unattended for three days.
- M9 — One real account on the script for two weeks.

Everything up to M9 runs on a throwaway TikTok account, never one of the moved
accounts. Instagram and Facebook start only after M9 passes.

**Can be done now, before the phones** (Garreth, 2026-09-25: build what does
not need a phone, so phone day is testing). Full detail and a "done when" for
each is in the guide's section 12a. They run against a pretend phone:

- [ ] B0 — Anthropic key for the script; agree how it writes to the dashboard
- [ ] B1 — The script's own repository, config with the search phrases, a dry-run switch
- [ ] B2 — The pretend phone, so whole sessions can run on a laptop
- [ ] B3 — Read iOS Farm and note what is borrowed
- [ ] B4 — The behaviour numbers (watch times, swipes, like/follow/save odds, caps)
- [ ] B5 — A lasting persona per account
- [ ] B6 — Session shapes, never the same twice running
- [ ] B7 — The daily planner, proven by the 30-day dry run
- [ ] B8 — The Claude check on Haiku 4.5, against ~50 saved TikTok screenshots from any iPhone
- [ ] B9 — Every stop rule, fired on the pretend phone
- [ ] B10 — Reporting Running and the finished session (needs PF-13 first)
- [ ] B11 — A first draft of the TikTok part, expected to change on phone day

**Waits for a phone:** M1, M2 on real screens, M3 watched by a human, M5 and M7
on real screens, M8's three unattended days, M9. PF-13 (the dashboard side)
also needs no phone and can be built alongside.

**The phone steps are blocked by:** the Air on the desk with Xcode and the
company's Apple developer login (Yurie), Developer Mode on the phones,
Tailscale, and WebDriverAgent installed on at least one phone. M1 is the
moment they become possible.

**Not recorded: which account a phone was left on** (Garreth, 2026-09-25).
Yurie always checks she is on the right account before posting, so neither
the script nor the dashboard keeps track of it.

*Done when:* M9 passes — one real account warmed by the script for two weeks
with no restriction message and views holding.

## PF-14 · Live view page — Live on phone 1, closes at the first real warmup

**2026-10-02:** live on phone 1. The live view runs on the Air at
`https://yuries-macbook-air-1.tail85d8ff.ts.net` (Tailscale only), Czedrick's
tap from his own Mac landed, and `LIVE_VIEW_URL` is set on Vercel production,
so the Live view button and the Devices card link work (Czedrick checked the
button). **Decided the same day (Czedrick):** it only has to work while a
warmup is running; between warmups a phone shows Offline, and taps are refused
during warmups, so in practice it is for watching. **Left:** the robot has to
open the phone's connections when a warmup starts (runner TASKS.md, M3), and
that first real warmup is the proof; phone 2 needs its agent and a line in
the Air's phone list. Step by step: `docs/LIVE-VIEW-TRACKER.md`.

**2026-10-01:** the page, its server and pretend phones built in the
warmup-runner repository (`live-view/`), and the dashboard's links here.
Approved by Czedrick in Safari. Both open questions decided by Garreth and
Czedrick (taps refused while the robot runs; the Air at 100.85.112.50).

Garreth, 2026-09-17: required, not optional. WebDriverAgent serves each phone's
screen as an MJPEG stream on its own port. A small page served from the Air
tiles every connected phone's live screen and passes tap/swipe back. Reachable
over Tailscale only (the Air sits on home Wi-Fi), so the dashboard links to it
rather than embedding it. Reference: iOS Farm's live-view panel
(github.com/Git-Agni/prod-FARM-IOS-Core, Apache-2.0); borrow the stream
handling, not the app. Blocked until the Air has Xcode signed in and the agent
installed on at least one phone.
*Done when:* Czedrick sees both phones live from his own Mac and can tap one.
Since 2026-10-02 that reads: each phone shows live during a real warmup, taps
are refused, and it goes Offline when the warmup ends.

## PF-15 · Batch flips — Built 2026-09-23

Multi-select Move to phone by character, for when phones arrive in batches.
Not needed for the pilot.

**P10 built the screen**: Select mode on Account management, and a dialog that
plans which phone each account goes on, fills one phone before starting the
next so a character stays together, lets every row be changed, and shows the
accounts it has no room for rather than dropping them. "By character" is the
existing search plus Select all — no character control was added. **What is
left** is one write that moves several accounts at once, which wants PF-03's
single write first so the two cannot disagree.

*Built 2026-09-23.* Holding Move posts the moving rows (not the "Not moving"
ones) to `/api/accounts/delivery-mode/batch`, which calls the database
function `move_accounts_onto_devices`. It checks every account and phone
under lock first, then writes them all in one transaction, so either every
account moves or none does; a refusal names the account and the dialog
outlines that row. Same rules as PF-03: Cloud accounts only, never a retired
one, never onto a missing or switched-off phone; the same columns
(`delivery_mode`, `device_id`, `moved_to_device_at`, the status-note line);
`posting_paused` untouched. One `delivery_mode_change` audit row per account,
written inside the transaction (the single move writes its row afterwards),
with `batch: true` in the new value. No cap per phone. The single move's
route is unchanged. Demo mode still only closes the dialog.

Migrations `move_accounts_onto_devices` and `_fix` (the first failed on its
first practice run — see the migrations README; nothing was written).

*Proven live 2026-09-23 on practice rows only* (two phones, four accounts,
all deleted afterwards and confirmed gone): four moved in one press; with one
moved behind the open dialog's back, the batch was refused naming it and the
other three stayed on Cloud with no new audit rows.

**Left to do:** the first real batch, the day phones arrive.

## PF-16 · Retire Geelark — Narrowed 2026-09-28: Cloud stays, only the keys remain

**Garreth, 2026-09-28:** keep Cloud's infrastructure as it is, with no phones
and no active accounts, rather than removing it. So the removal below is
**cancelled**: the Cloud side of the app (the switch, its menu, the Geelark
wallet, every Cloud page) stays and simply shows its empty states, and the
Geelark workflows in n8n stay published and find nothing to do each run. It
also closes the after-Cloud half of design ticket P11: there is no "app without
Cloud" to design.

**Still worth doing, and needs no phones:** move the plain-text Supabase keys
in the Posting Agent, Smart Scheduler and Virlo bridge into n8n credentials,
then rotate them. **Progress 2026-09-28 (keys NOT rotated, Garreth: "do not
change the keys for now"):** the Posting Agent already used the "Supabase
Service Role" credential everywhere. The Virlo bridge's only pasted keys were
in a switched-off old step, now deleted and published. **The Smart Scheduler
still has its key pasted in**, inside a Code step, and n8n does not let Code
steps use stored credentials; moving it means rebuilding how that step reads
and writes the database. Not started.

**The sweep, 2026-09-28** (read-only, all 439 workflows; nothing changed).
**73 of the 158 active workflows have keys pasted in them.** 61 of those hold
a full-access key to the dashboard's database. In 23 it sits only in request
steps, which can be switched to the stored "Supabase Service Role" credential
one by one. In 35 it sits only in Code steps, which need reworking, the Smart
Scheduler's problem. 3 have both. 12 active workflows also carry pasted
Anthropic or Google API keys. Old versions in n8n's history keep every key
ever pasted, so the real fix is still rotating the keys, once they are all
out of the workflows. Garreth said not to change keys for now. **Worth watching** once the last Geelark phone is gone: a
workflow that alerts on an empty Geelark reply (Wallet Guard, the Posting
Agent's "no phones" case) may start raising false alarms. That has not been
checked; nothing is empty yet.

**Found 2026-09-28: n8n is out of runs.** Since about 10 pm ET on 2026-09-25,
n8n Cloud has refused every scheduled run ("Execution limit reached"), so no
workflow has done any work for two days. The Virlo bridge was the biggest
single user (every 5 minutes, 288 of 1,088 runs on 2026-09-25); it now runs
once a day (2026-09-28, see CHANGELOG). The every-15-minute group still adds up
to about 24,000 runs a month: Content Analysis Pipeline ~216 a day, PM Carousel
Shared Analysis and Search ~192, Content Swipe File 96, Carousel Quality Gate
96. Quality Gate and the Content Analysis "videos" trigger were failing on
every run before the cutoff, and a failed run still counts. Getting runs back
is a plan decision for Garreth.

~~In order: unpublish Warmup Scheduler, GPS drift, the Geelark branch of the
Posting Agent, Task Detail Poller, Wallet Guard (unpublish, do not delete; keep
`geelark_tasks` read-only for forensics). Then remove from the app:
`src/lib/data/geelark.ts` phone list, `wallet.ts`, `geelark-writes.ts`,
`/api/proxies/replace`, the Geelark probe in `/api/health`, the phones card on
the homepage. Then rotate the Geelark key and the inline Supabase keys. The
key rotation is also blocked by the plaintext keys in the Posting Agent, Smart
Scheduler and Virlo bridge — move those to n8n credentials first (see the n8n
credentials note in memory).
*Done when:* no live workflow or app route calls Geelark and the old key is
dead.~~ *Done when (narrowed):* the inline keys are in n8n credentials and
rotated.

## PF-17 to PF-20 · Each fleet gets its own numbers

Garreth, 2026-09-18: Cloud and Physical should have separate data, not just
separate account lists. Inventory, analytics and the rest should count only
the accounts inside the fleet being looked at. Today only the account lists
follow the switch (Accounts, the homepage Accounts card, per-account posting
limits); everything below still counts both fleets together. Each of these is
worked out inside the database, so each needs a database change, and the rule
for all of them is the one used for the Inventory window toggle: **add a new
function or a new optional parameter, never alter what exists**, because n8n
and the digest email read the existing ones, then prove the two fleets add up
to the old total before switching the screen over.

**PF-17 · Analytics per fleet — Ready now.** `analytics_rollup(p_days,
p_platform)` joins `accounts`; add an optional `p_fleet` (default all, so
nothing else changes) and pass the viewer's fleet from `src/lib/data/analytics.ts`.
`analytics_top_content` and the Top posts card do not join `accounts` at all
and need the join added. Fix the handle-only joins noted under PF-08 in the
same pass. This is also most of what PF-10 (the before/after comparison) needs.
*Done when:* Cloud plus Physical equals the old fleet total for the same
window, checked by query.

**PF-18 · Inventory per fleet — simplified 2026-09-18, no content labels.**
Earlier the same day Garreth chose to earmark content per fleet, and a plan was
written to put a `fleet` label on all 17 content tables and teach the Smart
Scheduler to keep one pool per fleet. He then clarified the fact that makes all
of that unnecessary: **Cloud accounts will not post any more.** Posting resumes
on Physical only. So there is never a moment when two fleets draw on the same
pool, and nothing needs labelling:

- **A post that has been given to an account belongs to that account's fleet.**
  Every content table already records the account (`geelark_profile` /
  `geelark_profiles`), and the account says Cloud or Physical.
- **Content not yet given to anyone is Physical's supply**, because Physical is
  the only fleet that will ever take from it. Cloud's Inventory is history
  only: no demand, nothing to produce.
- **Physical starts with no posts** and stays that way until the phone farm
  starts running (Garreth: that is what he wants).
- **The Smart Scheduler is not changed.** It already plans only unpaused
  accounts, and every Cloud account is paused. What keeps Cloud from posting
  is that pause, so it must stay on: unpausing a Cloud account would have the
  scheduler plan it and the Posting Agent send it to Geelark. Worth a hard
  stop later (the scheduler's config view refusing Cloud accounts outright),
  listed under PF-16 rather than done now.
- **Emails stay fleet-wide and are not touched.** Garreth: they are retired
  once everything has moved into the dashboard.

What is left to build is the screen side only: sibling calculations of
`inventory_rollup` and `v_scheduler_production_order` whose demand counts one
fleet's accounts (additive; never alter `inventory_check` or the existing
ones, the emails still read them), and the Inventory page following the
Cloud | Physical switch. *Done when:* Physical's Inventory shows the unassigned
pool against Physical accounts' demand only, Cloud's shows no demand, and the
two add up to the old fleet-wide numbers.

**One rule for PF-17 to PF-20 (Garreth, 2026-09-18): an account's data follows
the account.** Whatever fleet an account is in today, all of its posts, views
and history count for that fleet, including everything from before it moved.
Move Profile 31 to Physical and its whole history shows under Physical; move it
back and it all goes back. There is no move-date split. (A split by move date
was offered so Geelark-era posts would not sit in Physical's numbers; Garreth
chose the simpler rule. The before/after comparison in PF-10 still has its own
date to split on.) In practice: every per-fleet number is "the same number,
limited to the accounts currently in that fleet".

**PF-19 · Calendar and Content types per fleet — Built 2026-09-22, no Physical data to show yet.**
`calendar_month_rollup`, `calendar_month_days` and `calendar_day_detail` join
`accounts` and can take an optional fleet. They read delivery from
~~`geelark_tasks`, so Physical will look empty until PF-05 gives manual posts a
delivery record; do this after PF-05, with PF-09.~~ **both sources since
2026-09-22** — PF-05 and PF-09 landed together. Physical still looks empty, but
for a different reason now: no hand-made post exists, not because the calendar
cannot see one. `content_type_stats` does not
join `accounts` and needs the join added.

**PF-20 · Incidents and the bell per fleet — Done 2026-09-22.** Both are
assembled in the app (`src/lib/data/incidents.ts`, `notifications.ts`), so this
was an app change with no database work. The open question — a ban on a
Physical account is news even to someone sitting in Cloud — was put to Garreth
and he took the suggested split: **the Incidents page follows the switch, the
bell shows both fleets and names which on each item.**

- **The Incidents half was already built** on 2026-09-18, as `limitIncidents`
  in `src/lib/data/fleet-accounts.ts`, and is used by all three places that
  show incidents (the dashboard card, the page, and the range endpoint). An
  incident about an account follows that account; anything about the machinery
  stays with Cloud.
- **The bell half is what this ticket built.** `getNotifications` no longer
  takes a fleet at all, and every item carries the fleet it is about, or none
  when it is about no single account. PF-12's two to-do items are always
  `physical` and are now shown to everyone.
- **A warmup cohort is split per fleet**, so each line can name one. A cohort
  can genuinely straddle the two: only Geelark warmups can fail, but an account
  that moved keeps its failures, and an account's history follows the account.
  Read state is keyed per account, so the split does not resurface a dismissed
  alert.
- **Two things the build had to add.** Opening a notification about the other
  fleet switches the fleet first, because `/todo` redirects to the dashboard
  unless the switch is on Physical — without it the decision would have created
  a dead row. And `FleetSwitch` now follows its prop, because it read the fleet
  once at mount and so could sit on "Cloud" while showing the Physical To-do
  page.

*Done when — met:* both fleets seen showing the same four items with the right
labels, against a seeded phone, account and stuck post plus one real account
moved to Physical and back; the cohort split seen with one account on each
side; the cross-fleet click seen switching the fleet and landing on `/todo`;
checked in dark and light mode and at phone width. All fixtures deleted and
the database checked back to empty afterwards. **Not proven with real work:**
no real phone, account or hand-made post exists. Checked in Chrome, not Safari.

**Found here, not fixed here — the stale-post alert blames the wrong thing for
a paused account.** `todo.ts` drops paused accounts from the board, and every
account is paused today for the Geelark exit, so a queued post for one is never
"on the list". The overdue alert reads that absence as the three-day carry-over
having expired and says so, when the real reason is the pause. It is PF-12's
wording, it only misleads while a queued post belongs to a paused account, and
it was left alone rather than widened into this ticket.

## PF-22 · Account ids too large for the app to hold exactly — Built 2026-09-23

*Found 2026-09-23 by worker C while proving the paused-warmups change; added as
a ticket by Garreth the same day.*

`accounts.id` is a `bigint`, and nine accounts have 17-digit ids, most likely
copied from Geelark, whose phone ids are that size. JavaScript can only hold
whole numbers exactly up to 9,007,199,254,740,991 (2^53 − 1); anything larger
is silently rounded, so 26716659041349202 can come back as 26716659041349200,
an account that does not exist.

| Profile | Handle | Active |
|---|---|---|
| Profile 8 | hey.imani.vaughn | yes |
| Profile 9 | trina_triumphs | yes |
| Profile 20 | layla_rising_2 | yes |
| Profile 64 | nikki_wilsonxoxo | yes |
| Profile 65 | charlotte459336 | yes |
| Profiles 11, 13, 15, 27 | — | retired |

**Why it matters.** The phone-farm code works by `accounts.id`: the To-do
reader, the warmup item ids (`parseWarmupItemId` turns them into ordinary
numbers), the warmup log, the moves. If one of the five moves onto a phone, a
warmup logged from the list could be written against a rounded id and fail or
land nowhere. Worker C's practice account hit exactly this until it was given
a small id. **Today it is harmless:** all five are Cloud accounts, which the
robots address by Profile name. Not checked: whether any Cloud screen that
uses the id already stumbles on these nine.

**The fix:** carry account ids through the app as text, never as numbers:
read them as strings from Supabase (PostgREST can return a `bigint` column as
text with a `::text` cast in the select), keep them as strings in item ids and
routes, and compare them as strings. Renumbering the accounts is the other
option and is not recommended: other tables point at these ids.

*Done when:* a practice account with an id above 2^53, on a practice phone,
shows its warmups on the To-do list, a warmup logged from the list lands on
that exact id, and a move onto and off the phone writes the right row. Must
land before any of the five active accounts above moves onto a phone.

*Built 2026-09-23 — done-when met on practice rows.* `src/lib/data/account-id.ts`
holds the rule: ids are read with `id:id::text` / `account_id:account_id::text`,
kept as strings, and `parseAccountId` refuses a JSON number above 2^53 rather
than trust a rounded one. The moves, retire and ban-step ticks already worked
by Profile name or their own small ids. No Cloud screen reads `accounts.id`.
Proven live with account `26716659041349299` on a practice phone (both deleted,
checked by query). **Not checked:** whether any n8n Code node reads
`accounts.id` as a number; today the robots address accounts by Profile name.

**Not tickets, but on the sheet:** Tailscale + Screen Sharing on the Air,
installing Xcode and the developer Apple ID (Yurie), installing WebDriverAgent
on the phones (Czedrick, remote), stopping a moved account's Geelark warmups on
move day, unpausing after the re-warm, and ~~the warmup scripts themselves~~
(a ticket since 2026-09-25: **PF-23**).

**Supersedes:** the V3 line "All GeeLark device provisioning and warmup should
stay in n8n regardless" (2026-09-09), and partly the V2 "Set up new accounts
from inside the dashboard" entry, since a real-phone account has no Geelark
profile to create.

---

## PF-24 · Facebook analytics — Done 2026-10-07

*Added 2026-10-01 (Garreth).* Each phone now carries a persona's Instagram
and the same persona's Facebook, and the Facebook account posts the same
videos as the Instagram one (CHANGELOG 2026-10-01). But nothing collects a
Facebook account's views, likes or comments. TikTok numbers come from a
public data service looked up by handle; Instagram numbers come from Meta's
own API after each account is connected once. Facebook has neither.

What is already in place: Facebook is a platform on every account screen
(PF-08), and the Analytics page has a Facebook tab that has been empty since
2026-09-19. The app keeps every Facebook account out of the views and
health numbers on purpose (`hasAnalytics` in `src/lib/platform.ts`), so a
Facebook account reads as "no data" rather than as dead.

**The question to answer first: can these profiles be read at all?** Meta's
API gives post statistics for Facebook Pages, and possibly for personal
profiles switched to professional mode; it gives nothing for an ordinary
personal profile, which is what the accounts are today (the first one,
hey.imani.vaughn's twin, is `profile.php?id=61588896089516`). Options, none
checked yet:

1. Switch each Facebook profile to professional mode and read it through
   Meta's API, the way Instagram is connected. Needs checking whether the
   API covers professional-mode profiles and what the app review asks for.
2. A public data service looked up by profile, the way TikTok works (check
   whether ScrapeCreators or similar covers Facebook profiles' posts).
3. Have Yurie type the numbers in by hand from the post. Last resort.

*Checked 2026-10-07 — option 2 works, option 1 looks closed:*

- **Option 2 (ScrapeCreators) — tested live on hey.imani.vaughn's twin.**
  The personal profile can be read as it is, with no switch and no login.
  `/v1/facebook/profile/reels` listed its one reel (posted 2026-10-06) with
  **13 views**, the date posted and the reel link; `/v1/facebook/post` on
  that link gave the same 13 views plus likes (by reaction type) and shares.
  Comments came back blank on that call and as 0 from the posts list.
  `/v1/facebook/profile/posts` gives likes and comments but **no views**,
  so views have to come from the reels list. One credit per call, the same
  key the TikTok side already uses. The reel link has the form
  `facebook.com/reel/<number>`. The link Yurie pastes on Posted is a share
  link (`facebook.com/share/r/<code>`); followed, it lands on
  `story.php?story_fbid=<post id>`, the same post id the reels list gives,
  so the match is exact (checked the same day on her first post).
- **Option 1 (Meta's API after professional mode) — not tested, and the
  evidence is against it.** Meta's documentation covers post statistics for
  Pages only and says nothing about professional-mode profiles. A developer
  on Meta's own forum reports that a profile's posts come back *empty* once
  it is switched to professional mode, and the scheduling tools (Hootsuite,
  Buffer and the like) do not support professional-mode profiles. It would
  also need Meta's app review. Not worth pursuing while option 2 works.

**Decided 2026-10-07 (Garreth):** build option 2, and Facebook counts toward
the health checks.

*Built 2026-10-07* — see CHANGELOG. What is still open:

- **Merged and deployed 2026-10-07 (PR #49).** The schedule (`vercel.json`, daily 13:45 UTC: 9:45 am
  New York in summer, 8:45 am in winter, after TikTok's 8:30 either way,
  since Vercel's schedule has no time zone; full read Sun/Mon/Wed/Fri, light
  read Tue/Thu/Sat, as TikTok's two workflows do) only runs from the live
  site. The database side is already live.
- **Freshness alarm: done 2026-10-07** after the deploy. A "Facebook
  analytics" feed (48 hours, like TikTok) in `analytics_freshness_check()`,
  so the daily [Health] Analytics Freshness Alarm notices if the robot stops.
- **First scheduled run** is 2026-10-08 13:45 UTC (a light day). Not yet
  seen; the live route answers "unauthorized" to a wrong token, as it
  should.
- **Credits.** About 2–4 ScrapeCreators credits per Facebook account on a
  full day, 2 on a light day
  (reels list for views, posts list for likes and comments), plus one per new
  top-post cover. 1,803 credits were left on 2026-10-07. Watch it as more
  Facebook twins are added.
- **Likes on older reels freeze.** Only the newest ~6 posts get likes and
  comments refreshed each day; views are refreshed for 30 days.
- **Wired into n8n 2026-10-07:** winner-pattern analysis (Facebook winners
  = TikTok's rule, >= 2,000 views, top 15) and the weekly report (Facebook
  section, no AI brief). Daily view snapshots include Facebook. The health
  email needed nothing. Neither n8n change has run yet.
- **Post judging** (the AI score and "why it won") does not cover Facebook,
  so Facebook winners carry no explanation in the playbook. **Not wired on
  purpose: judging is broken for Instagram and TikTok too (checked
  2026-10-07).** Both robots send their weekly best and worst posts to an
  outside scoring service, `analysis-engine-gamma.vercel.app` (its code is
  not in this repo). On 2026-10-07 it failed with "API key not valid": its
  Google Gemini key is rejected, so nothing was scored, while n8n still
  showed the runs as successful. Before that (2026-09-21 and 09-25) only
  carousels were scored; every TikTok video failed with "video download
  failed: 403", and Instagram videos come back "no judgeable media". The
  `post_analysis` table the winner analysis reads has never had a row. To
  fix first: a new Gemini key in that service's Vercel settings, then the
  video download. Facebook judging (a `route-and-judge-facebook` endpoint
  in that service) comes after.
- **Parity done 2026-10-07 (Garreth: "full parity"):** Content types page,
  the accounts list's last-5 median, the account header's picture and
  followers, and the weekly report's AI brief (from `v_fb_latest_outliers`)
  all read Facebook. Left alone because nothing in the app or n8n reads
  them: the fleet-less `analytics_rollup` / `analytics_top_content`,
  `v_analytics_summary`, `v_analytics_weekly`, `v_account_leaderboard`.

*Done when:* a Facebook account's recent posts show their views on the
Analytics page's Facebook tab, read by a robot, and the Facebook post is
matched to the video it came from (the link Yurie pastes on Posted is the
key, as it is for the others).

**Closed 2026-10-07 (Garreth).** Met, and taken on to full parity with
TikTok and Instagram (PRs #49 and #50). Two first runs are still to be
seen, and a fault in either is a fix to this work, not a new ticket: the
robot's first scheduled run (Thursday 2026-10-08, a light day; check that
`fb_post_performance.ingested_at` moved and Imani Vaughn's reel has a fresh
view count), and the weekly report on Friday 2026-10-09 (check that its
Facebook section and Facebook AI brief arrived). AI post scoring is PF-25.

---

## DA-01 to DA-09 · Deep content analytics — Opened 2026-10-09, DA-01 built the same day

Czedrick's plan (2026-10-09) for the numbers underneath views and likes: skip
rate, reach, follows per post, watch time, retention curves, traffic sources.
The tickets live in `docs/DEEP-ANALYTICS-TICKETS.md`; this entry only points
there. **DA-01, Instagram's free deeper numbers, is built and live (2026-10-09). DA-02, the account-page tiles, is built and awaiting Czedrick's check.** TikTok
Business accounts and paid dashboards such as Metricool are ruled out, and
the reasons are in that file.

## PF-25 · AI post scoring is broken for every platform — Not started

*Added 2026-10-07, split out of PF-24 (Garreth).* Each week the TikTok and
Instagram robots send every account's best and worst posts to an outside
scoring service, `analysis-engine-gamma.vercel.app`, which gives each a
score and a "why it won / lost" verdict. Those feed the weekly report's AI
brief and the winner analysis's playbook. The service's code is not in this
repo, and where it lives is not yet known.

What was found on 2026-10-07:

- **Nothing is scored at all.** That morning both robots got "API key not
  valid" back: the service's Google Gemini key is rejected. n8n still showed
  the runs as successful, because the service answers normally with a
  "failed" count inside.
- **Videos had not been scorable for weeks before that.** On 2026-09-21 and
  09-25 only carousels were scored; every TikTok video failed with "video
  download failed: 403", and Instagram videos come back "no judgeable
  media". The phone accounts post mostly videos.
- **The deeper Instagram analysis has never run.** The `post_analysis`
  table the winner analysis reads for "why it won" has never had a row.

In order:

1. Find where the service's code lives and who can deploy it.
2. Put a working Gemini key in its Vercel settings; prove a carousel scores.
3. Fix the video download for TikTok and Instagram; prove a video scores.
4. Add Facebook (a `route-and-judge-facebook` endpoint, and a scoring step
   in the Facebook robot or n8n), as PF-24's follow-on.
5. Make a failed score visible: today a run that scores nothing still reads
   as a success.

*Done when:* that week's best and worst posts on all three platforms,
videos included, come back with a score and a verdict, and a run that
scores nothing raises an alarm.

## PF-26 · Screenshot QA of manual posting — Dashboard side built

*Added 2026-10-20 (Garreth).* The goal is to check that Yurie does the manual
warmup and posting steps correctly, in a way that stays truthful. She already
knows sessions may be recorded for QA; what she must not know is **when** a
given session is checked, so she cannot perform only for the camera. Full
reasoning and the options below are written up in `docs/PHONE-SCREEN-QA.md`.

**The approach.** Save **screenshots, not video**, and read them with Claude
against the written step list. WebDriverAgent (already on the phones) takes
screenshots from inside Apple's UI-testing tools, so they show nothing on the
screen, do not change the status bar, and do not raise the "screen is being
captured" flag TikTok and Instagram can read. QuickTime (showroom-clock status
bar) and the phone's built-in recorder (red pill) were both ruled out as
visible. A small program on the Air asks the agent for one picture every few
seconds while she works and keeps the frames where the screen changed.

**The agent model (decided 2026-10-20, Garreth).** This is **not** the 24/7
"phone keeper" turned down on 2026-10-02 (`docs/LIVE-VIEW-TRACKER.md`). The
agent and the screenshot recorder **start on their own when the Air is powered
on and run while it is open**, then stop when Yurie closes it — so they cover
her whole manual session, not only robot warmups, and the phones are never live
when no one is at them. Before this is switched on: set Auto-Lock to Never on
every farm phone (a running agent keeps the phone awake; a phone that stops
locking is a tell).

**The dependency (decided 2026-10-20, Garreth).** Keep Yurie's Air as it is
now: she opens it whenever she does a warmup or posting session. The recorder
runs on the Air and the phones plug into it by cable, so the capture only
happens while the Air is open; Tailscale is only for remote viewing and the
nightly copy. Because she opens the Air, she controls whether a session is
captured, so this is covert but not tamper-proof. The dedicated-hub option (a
machine that is not hers, phones in a fixed spot — the only truly tamper-proof
option) was considered and set aside; the cross-check below is what makes the
chosen setup hold.

**The plug-in rule needs a cross-check.** Telling Yurie to always connect the
phone to the Air is good as a standing rule, but plugging in is her hand, not a
lock. Close the gap by treating a session with no screenshots behind it as a
red flag: a post in `unified_posts` / on the platform with no matching frames
means she did not plug in; for warmups (which do not post), compare the phone's
Screen Time minutes and TikTok's activity log against the minutes she logs in
the dashboard.

*2026-10-23 (Czedrick): the Sessions page no longer shows the "Posts with no
recording" list; only recorded sessions. The check stays in the code, unused.
Later the same day: each session now carries a kind (posting, manual warmup,
other), set by Claude's read and overrulable by a reviewer, after the first
real recordings turned out to be Yurie's manual warmups, not posting.*

**Reviewing.** Pick sessions at random (not after a bad week, which teaches her
when to perform), match them to the logged minutes, and let Claude report which
steps happened, which were skipped, and where she deviated; a human opens the
frames only at the flagged moments.

**Where it lives.** The always-on agent, the recorder and the nightly copy go
in Czedrick's warmup-runner repository, kept separate from the runner as the
live view is. Each new phone needs the agent installed first
(`docs/PHONE-AGENT-SETUP.md`). The dashboard needs nothing; there is no
reviewer-only view today, so keep recordings off it at the start. **Open for
Czedrick:** whether the recorder reads the agent's picture stream directly or
asks the live view for frames.

*Done when:* an invisible run of screenshots from a real manual session on a
phone is saved off the Air and Claude returns a step-by-step verdict against
the written process, with a session that left no screenshots visibly flagged.

*2026-10-21 (Garreth), the plan settled.* Corrections first: all three farm
phones already have WebDriverAgent, and Auto-Lock is already set to Never on
all of them, so neither is open work. Decisions:

- **Posting only.** Once every account is on Automated warmups nothing is
  warmed by hand, so the only manual process left to check is posting. The
  robot warmups are not touched. The recorder cannot tell what she is doing on
  a plugged-in phone, so it captures her whole session and the dashboard keeps
  the frames that fall in a post's time window (matched to `unified_posts`).
- **Record every session, review at random.** Not picked days and not a fixed
  interval. Every day looks the same on the Air, so a found folder tells her
  nothing, and the random part lives at review time. Storage is not a concern:
  a 20-minute session is roughly 300 changed-screen frames, about 15 MB.
- **Nightly copy, then delete.** The Air uploads each finished session to a
  private Supabase Storage bucket through a new dashboard address under the
  warmup-runner prefix, with the token it already holds, and deletes the frames
  from the Air only after the upload is confirmed. A failed copy never loses a
  session; Yurie's storage stays near empty.
- **Plug-in log every day.** The Air also logs when each phone was plugged in
  and unplugged. A post with no plug-in note behind it means she did not
  connect; frames missing with a plug-in note means the recorder failed.
- **Reviewer-only Sessions page.** A second setting, `REVIEWER_EMAILS` (Garreth
  and Czedrick, set in the Production row on Vercel), checked next to the
  allowlist in `src/lib/auth.ts`. The page sits in the Physical fleet, its menu
  entry renders only for reviewers, and the page and its routes answer
  not-found to anyone else. Frames open only through short-lived signed links;
  nothing is reachable with the public key.

**Phase 1 — Yurie.** Standing recording notice in writing (done 2026-10-21);
the plug-in-every-time rule for posting. (A "no frames means not done" rule
was considered and dropped, Garreth 2026-10-21: the cross-check on the
Sessions page is enough.)

**Phase 2 — Air and transfer.** Agent and recorder auto-start when the Air
powers on; recorder keeps one frame per screen change, one folder per phone
per session; plug-in log; nightly upload to the private bucket; delete on the
Air after confirmation; reviewer-only Sessions page listing each session by
phone, date and matched post. Open for Czedrick: whether the recorder reads the
agent directly or asks the live view for frames.

**Phase 3 — Analysis.** No written step list (Garreth, 2026-10-21): the check
is for anomalies, not for a fixed sequence. Claude reads a picked session's
frames, describes what happened, and calls out anything that looks off (wrong
account, wrong or missing caption, an app she should not be in, long idle
gaps, a post that never went through); a verdict per session with the flagged
frames; the no-frames cross-check against `unified_posts` and the plug-in log;
first real session end to end.

*2026-10-21, later the same day: everything that needs neither the Air nor
Yurie is built* (branch `garrethdev/dashboard-phone-session-recording`, see
the changelog). The `phone_sessions` and `phone_plug_events` tables and the
private `phone-sessions` bucket are live; operations 8 to 11 of
`docs/WARMUP-RUNNER-API.md` are what the recorder on the Air calls (announce,
upload links, confirm, plug-in log); `REVIEWER_EMAILS` gates a Sessions page
in the Physical fleet with the "Posts with no recording" cross-check, a
random pick, and a session page with every frame and Claude's read
(`/api/sessions/[id]/review`, through OpenRouter, up to forty frames spread
across the session). `?demo=` draws both pages with invented sessions.

*Two more decisions, Garreth 2026-10-21:* the recorder asks the phone's agent
for its own pictures and does not go through the live view, which stays a
viewer only (it runs only while someone has the page open, and a recorder
must not depend on that). And the recorder reaches the Air the way the
warmup robot does: Czedrick sends Yurie an update file and a short
instructions doc, she applies it, nobody needs remote access to the Air.
The one-time part of that doc is the auto-start, so the recorder comes up
with the Air from then on.

**Next (decided 2026-10-21, to start the next day): Claude builds the
recorder,** in the warmup-runner code, reusing the live view's connection to
the phone's agent. In order: (1) find the warmup-runner source that matches
what is on the Air today (the Air's copy went over by Taildrop; the
dashboard docs name `garrethdev/warmup-runner`); (2) the recorder: poll the
agent for a picture every few seconds while a phone is plugged in, keep the
frames where the screen changed, one folder per phone per session, and the
plug-in log; (3) the nightly upload through operations 8 to 11, deleting a
session only after `stored: true`; (4) the auto-start file so it comes up
with the Air; (5) a dry run from Czedrick's Mac with no phone that proves
announce, upload and confirm against the live dashboard; (6) the update file
and the instructions doc for Yurie, with the one-time auto-start step. The
first real run is on the Air (Screen Sharing, or Yurie following the doc).
**Waiting on Yurie:** the plug-in rule, and applying that update.
`REVIEWER_EMAILS` is set in Vercel (Production row, 2026-10-21: Garreth's
two addresses and Czedrick's two). **Before the page is used for real:** run
one real session end to end, which is also the first time Claude's read
meets real frames.

# V1 — open work

## Claude's read-only connection (MCP): what is left (listed 2026-12-03)

Phase 1 (17 read-only tools at `/api/mcp`) was merged 2026-11-26. The plan
with all phases: https://claude.ai/artifact/VE88TW8UTsoFdYU4ePQKtk. How to
connect: `src/server/mcp/README.md`. Garreth asked Czedrick to finish these
(2026-12-03).

1. **Phase 1: live since 2026-12-03** for Czedrick (token in Vercel, Claude
   Code connected; see the changelog). Still to do: tokens for Garreth and
   anyone else who wants it, and a first real question from a Claude chat.
2. **Phase 2: the table path. Live since 2026-12-03** (PR #133; migration
   `supabase/migrations/20261203090626_mcp_read.sql`, see the changelog).
   Still to do: after adding a table, run `select * from mcp.sync_grants();`
   or the new table stays unreadable (`select * from mcp_exposure_check();`
   lists any that were missed). Not built from the plan: the small call-log
   table (it would make the connection write); Vercel's log line per call
   stays the record.
3. **Phase 3: sign-in for the Claude apps** (web, desktop, phone). The
   database gap is closed for it (2026-12-03, migration
   `20261203095310_authenticated_no_data`); the sign-in itself is built
   (see the changelog). Still to do: a first real sign-in from claude.ai and
   the phone. The wider gap is unchanged: the anon key still holds the same
   write rights on the 191 tables without row security ("Who can reach the
   database" above). Two leftovers from the PR #134 review:
   - The 27 functions that skip the usual checks (outlier_ingest,
     cleora_notify_n8n, set_api_docs_state, ...) now have their own grant to
     anon instead of reaching it through "everyone". Same reach as before, but
     the anon-key clean-up must revoke them from anon by name; revoking from
     "everyone" no longer closes them.
   - Getting back to the Allow page after the email sign-in relies on a cookie
     in the same browser. If the email link opens in another browser (common on
     the phone, where Claude signs in inside its own window), the person lands
     on the dashboard's home and has to press Connect again. Connecting once
     from claude.ai on the computer should be enough, since connectors carry
     over to the phone app. Fix if it bites: carry the return address in the
     email link itself.
4. **Later, out of scope for now:** tools that change things. They would be
   their own group with their own approval; the read tools stay as they are.

## Story/Highlight follow-ups (2026-12-04)

- **The next batch.** 28 items cover about one week at 30 a week. Load each
  new batch with `node --env-file=.env.local scripts/story-highlights/import-manifest.mjs --batch <date>`.
- **TikTok stories?** Left out for now (open question in the handover doc).
- **Bell and calendar.** Stories show on the To-do and each phone's page only:
  the bell and the calendar do not count them. Nobody has asked for that yet.

## Character 6: put the new types' weekly limit back to 7 (around 2026-12-05)

**Set 2026-11-26 (Garreth).** Women's Complaints, Story Wall and Kitchen Quote
were limited to 1 per account per week so Divorce Recovery stays first during
their new-type week. Their first weeks end around Dec 2 (Story Wall, Kitchen
Quote) and Dec 5 (Women's Complaints). After that, put
`cadence_ceiling_per_week` back to 7 for all three. Left at 1, the two
2-a-day accounts can never get more than 1 of each a week.

## Smart Scheduler backup media check: three Character 6 lanes left out (skipped 2026-11-26)

**Decided by Garreth, 2026-11-26: skip for now.** The scheduler's `MEDIA`
list in n8n (`Jaf78Yt9XAuj9PNJ`, node "Plan Day + Apply") has no entry for
`kitchen_quote_video`, `story_wall_video` or `womens_complaints`. Nothing is
broken: each lane's ready switch already refuses a row without its video or
all 8 slides. The entry only matters if a file is removed *after* a row was
released; that row would be booked and then silently never post. To add it
(by hand in the n8n editor, the node holds a key): append
`kitchen_quote_video:'video_url', story_wall_video:'video_url', womens_complaints:'slide_8_url'`
to `MEDIA`, bump to 1.4.2, save, then publish.

## Move accounts off Geelark onto real iPhones

**Ticketed separately — see [Phone farm — dashboard tickets](#phone-farm--dashboard-tickets)
above.** Decided 2026-09-16 (Garreth); tickets PF-01 to PF-16 carry the
scope, the blockers and the done-whens. Plan of record:
`docs/REAL-PHONE-MASTERPLAN.md`; tooling decisions: `docs/PHONE-FARM-TOOLING.md`;
task sheet for Yurie and Czedrick: `~/Documents/Geelark Exit Plan.xlsx`.

## Carousel writers: hook first, then the story, then peptides, using the comments (added 2026-11-16)

**Asked for by Garreth on 2026-11-16:** "the writer should get the hook
first, then write the entire story out of it, then integrate the peptide",
and the writers should use the comments under the real story they are based
on ([Story Research Agent reactions](CHANGELOG.md), `story_bank.reaction_*`
and `story_reactions`).

**What the writers do now** (checked 2026-11-16 in n8n). None of them works
in that order, and none of them reads comments or takes a `story_bank` story
as input:

- **Comparison Carousel** (`rUSLiVHflfg0hJLg`): plans the whole deck first
  (including how she got peptides), then writes the hook from the plan, then
  slides 2 to 8 with peptides on slide 5. Its source is pasted Reddit lines
  per topic, not a story.
- **Divorce Recovery** (`MLp2no3qGDAcDuLD`): writes the story brief and the
  story first, then the hook, then cuts it into slides.
- **Jealousy** (`LNryf7UU2kxhfNvC`, switched off): writes the whole deck,
  hook included, in one call, then reviews it and retries the hook.

**Tried once by hand** (story 1855, Comparison writer's own steps and
models, copies in the session; nothing saved). Order: hook from the story and
its comments → plan and slides from that hook with slide 5 left empty → a
separate peptide step writes slide 5 → the writer's own editor and checks. It
passed every check after one repair: the peptide step wrote "weeks" and
"months", which the number rule forbids. One run only: it shows the order
works, not that it is better.

**To do, per writer:** accept a `story_bank` id (story, best line and
reactions) instead of pasted lines; hook step first with the reactions; the
story planned from the fixed hook; peptides as their own last step under the
same rules; then the existing checks.

## Comparison writer: the hook judge can run out of room and is skipped (found 2026-11-16)

In the by-hand test above, the Comparison writer's hook judge
(`deepseek/deepseek-v4-pro`, 6,000-token limit) stopped mid-answer
(`finish_reason: length`) and returned nothing. The writer then takes the
first hook on the list without any score, and the deck does not say the hook
was never judged. Seen once in three judge calls. Not yet checked against
the live runs' history. Likely fix: raise the limit or switch reasoning off
for the judge, and mark the deck for review when the judge returns nothing.

## Posts handed out days ahead (added 2026-10-27)

Since 2026-10-27 the Smart Scheduler plans three days at a time and the
Posting Agent hands Yurie all three at once. Two gaps that come with it:

- A post handed out days ahead stays queued if its account is moved to Cloud
  or retired before its day. Before, that could only happen to a post handed
  out the same morning.
- The reverse of the "never both" rule is not covered: when an Instagram
  account is paused after its copies for the next days were already handed
  to its Facebook twin, the next planning run gives the Facebook account its
  own posts on those days as well, so it can get both for up to two days. The
  planner does not see copies, because they are hand-outs, not content rows
  planned for that account.

## Inventory does not count accounts that start posting soon (added 2026-10-19)

Found while sizing Divorce Recovery's first two weeks. Inventory takes demand
from the accounts that can post **today**. An account still in its first 8
days counts as zero, even when it starts in two days, and an account at 1 a
day stays at 1 though it will reach 2 at day 23. On 2026-10-19 that left out
Profiles 84 and 86 (Character 6, both start Oct 23): the page reads 18
Divorce Recovery for the week where the scheduler will need 24.

The fix is to give each account its daily limit for each day of the window
as it ages, the way the new-account what-if already does, instead of
today's limit for the whole window. It touches every new account, not just
new content types, so it was kept out of the 10-19 change. **Done when:** an
account under 9 days old adds demand from its day 9 inside the window, and a
14-day Character 6 reading on 2026-10-19 would have counted 84 and 86 from
Oct 23.

## Try one-tap posting on a real iPhone (added 2026-10-01)

Tapping a post's picture on the To-do list copies the caption and opens the
share menu with the video (CHANGELOG 2026-10-01). It has only been checked in
headless Chrome. **Done when:** on a farm iPhone, in Safari, one tap copies the
caption and a second at most opens the share menu, and TikTok, Instagram and
Facebook each open a new post with the video in it. If an app is missing from
the menu, write down which.

## Filler videos point at a storage folder that no longer exists (found 2026-10-01)

Every filler post's `media_url` reads `…/object/public/viral-filler/…`, and the
project has no `viral-filler` folder. Older filler posts already went out,
so this matters only if filler is handed to a phone: its video cannot be
downloaded from the To-do list. Three more lanes (Dismissed Grandma, Gym ASMR,
Mito Hooks) store time-limited links, which also fail once they expire. Not
looked into further; find where filler renders live now before Physical
accounts post filler.

## Verify Character 5's first scheduled run

**Un-paused 2026-09-10 at ~07:31 ET — an hour after that day's 06:30 run had
already fired, so nothing was placed on the 10th.** The first run that sees the
character is **06:30 ET on 2026-09-11**. Until it has been checked once, the
whole Character 5 wiring is unverified in the only way that counts.

**Expect four placements: one `cleora` each on Profiles 64, 65, 70 and 72.**

Four is the number to hold onto. It would have been two before 2026-09-10 —
Profiles 70 and 72 are 10 days old, and the 9–15 day ramp tier grants one slot a
day but zero GLP, because that slot is meant for filler and Character 5 has no
filler lane. The ramp now lets GLP take the slot where there is no filler, so
they post from day one instead of waiting until 2026-09-16. **If only 64 and 65
are placed, that change did not take.**

```sql
-- 1. the placements themselves
select geelark_profile, content_type, content_id, posting_time, posting_status
from unified_posts
where posting_date::date = (now() at time zone 'America/New_York')::date
  and geelark_profile in ('Profile 64','Profile 65','Profile 70','Profile 72');

-- 2. must be EMPTY. A 'Character 5 / filler / pool empty' row means something
--    is still reading the fleet filler quota instead of the character's 0.
select * from scheduler_shortfalls
where date = (now() at time zone 'America/New_York')::date and "character" = 'Character 5';

-- 3. resolved caps. max_posts_per_day must be 1 for all four -- 2 would mean
--    the age ramp is raising the cap above the character's own again.
select geelark_profile, age_days, health, max_posts_per_day,
       max_glp_per_day, max_filler_per_day, throttle_reason
from v_scheduler_account_config where "character" = 'Character 5';
```

Also worth a look on the first run, since neither has been seen live yet: the
posts should land inside 11:00–22:15 ET, and `geelark_tasks` should show them
succeeding rather than failing at upload — Profiles 70, 71 and 72 all failed
their first post attempt on 2026-09-09 with the same network upload error, which
is what surfaced the Last Post bug in the first place.

**Done when:** four posts placed, no shortfall row, caps reading 1/day, and at
least one post confirmed delivered rather than merely scheduled.

## Migrate the cache layer off `unstable_cache`

**Found 2026-09-07 in a backend review, then spiked the same day.** Next 16's
docs are explicit that "`unstable_cache` is replaced by the `use cache`
directive". Nothing is broken — it still ships and works in 16.3.3 — but the
whole of `src/lib/data/cache.ts` is built on it.

**Spiked on `perf/cache-components` and backed out. Read this before starting
again; the shape of the job is not what it looks like.**

**One extra thing to carry across, added 2026-09-11:** `cache.test.ts` reads the
source of `src/lib/data/` and checks that every cache family a fetcher asks for
is one the Refresh button knows how to clear. Whatever replaces `DATA_TAGS` has
to keep an equivalent check — the fault it catches (Refresh silently doing
nothing for a panel) has no error message and no type that can express it.

`use cache` does nothing without `cacheComponents: true`, and that flag turns on
instant-navigation validation across every route. The spike enabled it and
worked through the failures in order:

1. **`/login`** blocked on `await searchParams` at the top of the page. Fixed
   properly — the card and logo prerender, only the branch reading the query
   string suspends. **Kept.**
2. **`/accounts/[profile]`** blocked on `params`. Streaming it behind a skeleton
   built and looked right, but **reverted**: `notFound()` then runs inside a
   Suspense boundary, after the shell has streamed and the status is already
   committed, so a missing profile served the not-found UI with **HTTP 200
   instead of 404**. Anything converting a route whose data can 404 has to solve
   that first — the status has to be decided before the shell is sent.
3. **Every dashboard route** blocked on the shell: `usePathname()` in both
   `sidebar.tsx` and `topbar.tsx`, plus the session read in the `(dashboard)`
   layout. Next's own auth guide says to set `export const instant = false` on
   the layout and convert one route at a time, which cleared all ten at once.
4. **`/automation` still failed**, and this is the wall. From the migration
   guide: "Calls like `new Date()`, `Date.now()`, `Math.random()`... during
   prerender throw a build error **that `instant = false` does not clear**, so a
   route that uses them won't build until you address it, opt-out or not."

**There are 23 such calls across 12 modules** in `src/lib` — automation,
calendar, incidents, accounts, proxies, pulse, notifications, top-posts,
account-detail, account-analytics, writes and cache itself. Every one needs
`await connection()` inside a `<Suspense>` boundary, or to move into a client
component. That is not a long tail, it is the job, and it cannot be deferred
behind the escape hatch the way the auth and pathname blockers can.

This dashboard is time-relative by nature — overdue, days left, freshness, "ET
today" — so those clock reads are not incidental and cannot simply be deleted.

**If you pick this up:** budget for the whole data layer, not the cache helper.
Use Next's adoption skill
(`npx skills add vercel/next.js --skill next-cache-components-adoption`) in
incremental mode. Steps 1-3 above are already solved and documented here, so
start at the clock reads and decide route by route which need request-time
freshness and which can be cached.

**Two things that will not map cleanly even after that:**

1. **`bypass`.** Ours reads live for unsettled days and falls back to the last
   good payload, because stale-while-revalidate served the pre-scheduler state
   for hours and read as "the scheduler never fired" (2026-09-06). Whatever
   replaces it must keep that behaviour and keep marking the payload `stale` so
   the UI still says so on screen.
2. **`lastGood`.** A module-level Map, per instance, lost on cold start —
   deliberately, and documented as covering an outage that starts mid-session
   rather than a cold one. `use cache` defaults to in-memory storage with the
   same lifetime, so check whether `use cache: remote` or a cache handler makes
   this redundant before porting it across.

Also note `cachedFetcher`'s own shape does not survive: `use cache` derives its
key from arguments, so a higher-order function taking `fn` as a parameter cannot
be cached. Each of the ~20 fetchers becomes its own `'use cache'` function, and
the shared `fetchedAt` / `stale` / `bypass` machinery needs rebuilding around
that.

**There is no deadline pressure.** The docs are explicit that existing `fetch`
and `unstable_cache` caching keeps working as a separate layer once the flag is
on, so nothing breaks on the day it is enabled and nothing breaks while it is
not.
---

## Concurrent reads make the app say "Supabase unreachable"

**Seen twice on 2026-09-08, from two unrelated directions, and by Garreth
"a couple of times" since.** Same root cause. The app used to blame the wrong
thing; as of 2026-09-11 the message is honest, but the slowdown causing it is
still here.

**What happened.** Garreth saved the fleet cadence at 07:04:49 UTC. Saving
expires every cached figure on purpose so the new numbers show at once, so the
dashboard rebuilt all of its panels simultaneously:

```
07:03   65 requests   avg   318ms     normal
07:04  173 requests   avg   936ms     the save
07:05  177 requests   avg 3,513ms     every panel refetching at once
07:07                 avg   ~1s       recovered
```

**Nothing failed.** Zero 5xx across the whole window — every request eventually
returned 200. But `sbRest` gives up after 10s (`src/lib/data/supabase.ts:11`
and `:32`; writes use 8s in `writes.ts:24`), and eight reads crossed that line:

| path | slowest |
|---|---|
| `viral_filler_content` | **28.2s** |
| `v_scheduler_pool` | 18.7s |
| `v_scheduler_account_config` | 17.0s |
| `filler_library` | 15.0s |
| `scheduler_overrides` | 13.5s |
| `content_type_registry` | 12.9s |
| `post_thumbnails` | 12.7s |

Those panels showed **"Supabase unreachable"** while the database was still
working and answered seconds later. It was reachable and it was slow — the copy
asserts a cause it has not established, and sent Garreth looking for an outage
that never happened.

**Same shape as the TikTok ingest.** That entry describes ~30 upserts firing
together and each taking 30-60s. This is ~180 reads firing together and taking
3-28s. Neither is really an ingest problem or a dashboard problem: this database
degrades sharply under concurrency, and both features happen to create bursts.
Two entries, one cause.

**Three levers, cheapest first:**

1. ~~**Fix the message.**~~ **Done 2026-09-11.** A timeout is not
   unreachability, and the copy no longer says it is: it now says the far end
   took too long and is probably still running, names the usual cause (several
   panels reloading at once) and points at Refresh. A far
   end that genuinely answered with an error quotes the status code instead.
   The timeout itself is unchanged at 10s — it was not raised to hide the
   problem, and raising it would only move the symptom. **This makes the screen
   honest; the slowdown below is untouched, so levers 2 and 3 still stand.**
2. **Stagger the post-save refetch.** Expiring every tag at once is what creates
   the burst. Expiring only what the write actually changed, or refetching
   panels in sequence, removes the spike without touching the database.
3. **PostgREST's connection pool** — already named in the ingest entry as the
   next lever there. If it is the shared constraint, one change fixes both.

**Worth measuring before choosing.** `viral_filler_content` and `filler_library`
were the two worst, which is suspicious while a filler cull is in progress — it
may be table-specific (a missing index, a row-count spike) rather than purely
concurrency. Check those two on their own before assuming the pool is the answer.

---

## The mobile web version needs fixing

**Raised by Garreth 2026-09-08. Picked up 2026-09-09** — he asked for this
to be the next session's work, so it jumps the queue ahead of the other V1
items. No specific screen named — the survey below
was taken from the code, not from a phone, so treat it as where to look first
rather than the whole list. Someone should open the deployed app on a real
handset and add what actually hurts.

**The shell is the main problem, and nothing else can be judged until it is
fixed.** `src/app/(dashboard)/layout.tsx` is `flex min-h-screen` with the
sidebar as a permanent flex child, and `sidebar.tsx` has **no breakpoint
handling at all** — it is `w-60` expanded, `w-16` collapsed, and always
present. On a 375px phone the expanded sidebar takes 64% of the width and the
collapsed one still takes 17%. There is no drawer, no off-canvas, nothing
hidden below a breakpoint. The collapse toggle is a desktop preference stored
in `localStorage`, not a mobile answer.

**The breakpoint spread says the same thing.** Across `src/`:

```
sm:  17    md:  2    lg:  5    xl:  49    2xl: 5
```

`xl:` outnumbers `md:` and `lg:` together by seven to one. Layouts were drawn
wide and collapse to a single column; the 640-1024px range in the middle has
had almost no attention, and that is most phones in landscape and every small
tablet.

**One outright bug.** `content-type-cards.tsx` is the only table in
`src/components` with no `overflow-x-auto` wrapper — every other one has it.
It will push the page sideways on a narrow screen instead of scrolling inside
its own card. Cheap fix, worth doing regardless of the wider work.

**Known wide content that will need a decision, not just a wrapper:**

| where | width | today |
|---|---|---|
| `demand-supply-card.tsx` | `min-w-[880px]` table | scrolls in a wrapper |
| `content-calendar.tsx` | `min-w-[46rem]` (736px) grid | scrolls in a wrapper |
| `accounts-table.tsx` | ~14 columns | scrolls in a wrapper |
| `analytics-charts.tsx` | account table, 11 columns | scrolls in a wrapper |

These are handled in the sense that they scroll rather than break the page, but
a 880px table on a 375px screen is a poor experience even when it scrolls. The
real question is which columns matter on a phone — a design decision, and one
this entry cannot make.

**Suggested order:** the missing overflow wrapper first, since it is a bug and
costs minutes. Then the shell — the sidebar needs to become a drawer or hide
below `md:`, because every other judgement about mobile is distorted while it
is eating the width. Only then is it worth going screen by screen.

---

## Three pages still have no loading state, blocked on the 404

**Found 2026-09-08 while adding loading states to the rest of the nav.**
Garreth's report was that page changes feel slow on the deployed app and that
opening an individual account is slow too. Eight routes were fixed; these three
were not, and the reason is a real defect rather than an oversight.

**Missing:** `/accounts`, the dashboard home `/`, and `/accounts/[profile]`.

**Why.** A `loading.tsx` covers every nested route that has no loading.tsx of
its own, and `/accounts/[profile]` calls `notFound()`. With a boundary above it
the shell streams and the status is committed before the page decides the
profile is missing. Measured both ways against a running dev server rather than
reasoned about:

```
no loading.tsx                /accounts/9999 -> 404   correct
(dashboard)/loading.tsx       /accounts/9999 -> 200   wrong
accounts/loading.tsx          /accounts/9999 -> 200   wrong
both reverted                 /accounts/9999 -> 404   correct
```

Either file alone is enough to break it. `npm run build` passes in every one of
those states, so **only checking the status code catches this** — it is
invisible to the build, to tsc and to eslint.

This is the same wall the cache-components spike hit (see that entry, step 2).
Two entries now block on one defect.

**The fix is on the profile page, not on the skeletons.** That route has to
settle whether the profile exists before its shell is sent — resolve the lookup
above the boundary, or give the segment a route handler that can 404 early.
Once a missing profile still returns 404 with a boundary above it, all three
pages can have a loading.tsx and the cache-components migration loses its
step-2 blocker at the same time.

**Do not skip the check when picking this up.** `curl -o /dev/null -w "%{http_code}"`
against a real profile and a made-up one, with the dev server running and
`AUTH_BYPASS=true`. Production redirects to login before the page renders, so
the live site cannot answer this.

**Worth knowing about the rest of the work:** the eight routes that did get a
loading state are at `src/app/(dashboard)/*/loading.tsx`, sharing
`TableSkeleton` (40px row pitch, matching `py-2.5` on `text-sm`) and, for
analytics, `AnalyticsSkeleton`, which the view also uses during a range switch.
Anything added for these three pages should reuse both rather than start again.

---

## Light mode does not hold up

**Raised by Garreth 2026-09-08: "as of now it doesn't look good."** No specific
screen named yet — treat the survey below as a starting point, not the scope.

The tokens themselves are complete. `globals.css` defines a full light palette
(`--bg #eef0f2`, card, sunken, raised, border, text) and the theme toggle
already works. So this is not missing plumbing; it is that the design language
was drawn for dark and light was derived from it.

**What light mode switches off, all at once:**

```
--glow-a / --glow-b      transparent
--glow-blur              0px
--glow-rail(-bottom)     none
--glass-blur             none
--overlay-blur           none
--glass-highlight        0 0 #0000
--dot-opacity            0
```

Every one of those is deliberate — glow and glass on a light ground read as
smudge, not depth. But together they are the whole visual identity, so the
light theme is not the dark theme lit differently, it is flat grey cards with
no texture, no depth cue and no rim. That is the likeliest reason it reads as
unfinished. Light needs its own device doing the job glow does in dark —
shadow, a hairline, tighter borders — rather than the dark one turned off.

**One outright bug — DONE 2026-09-12 (`178a12b`).** Four hardcoded whites used
to survive the swap and were near-invisible on `#eef0f2`: the `CartesianGrid`
and the `Tooltip` cursor, in both `analytics-charts.tsx` and
`account-analytics-view.tsx`. They now read `--chart-grid` and `--chart-cursor`,
whose dark values are byte-identical to what shipped and whose light values are
their own. Those were the last hardcoded colours in `src/components`.

Checked on `docs/design-system.html`, which carries the same token block under
the parity test — **not** in the running app in light mode, because headless
light-mode capture of the app does not complete. Still worth thirty seconds at
`/analytics` with the toggle flipped.

**The analytics charts need a light-mode design pass — not just visible lines.**
**Raised by Garreth 2026-09-12.** Tokens made the grid and cursor *present*; they
did not make the charts look *designed* on a pale ground, and that is the actual
ask. The chart language was drawn for dark and every device it leans on is
either switched off or weaker in light:

- **The gradient area fill under each line** was tuned to fade into a dark card.
  On `#eef0f2` a fade to transparent has much less to fade into, so the fill
  either barely registers or muddies the ground.
- **No glow, no rim, no dot grid.** In dark, those separate the plot from the
  card. In light the plot sits directly on flat grey with nothing framing it.
- **The two series colours are the platform and must stay legible as such** —
  cyan is always TikTok, blue always Instagram. The accent's light value
  (`#0e7490`) has had far less scrutiny than the dark one, and the pair has to
  stay distinguishable from each other *and* from the new grid on a pale ground.
- **Axis labels, tooltip surface and the empty/one-point states** were all read
  against a dark card and none has been looked at in light.

Chart rules live in §6 of `docs/DESIGN-TOKENS.md` and the Chart section of
`docs/design-system.html`; whatever is decided here updates `globals.css` first,
then both of those, or the parity test fails.

**The accent differs between themes:** `#22d3ee` dark, `#0e7490` light. That is
correct — the dark cyan would glare on a light ground — but it means "the cyan
accent is locked" only pins the dark value, and the light one has had far less
scrutiny.

**Suggested order:** the four chart colours are done. Next is the chart design
pass above — it is the one piece with a named owner and a clear surface, and
`/analytics` in light mode is the place to start looking. Then ask Garreth which
other screens look worst and what "good" means here, because replacing glow with
a light-mode equivalent is a design decision and this entry cannot make it for
him.

---

## TikTok ingest — storm fixed, run still fails

> **UPDATE 2026-09-11 — root cause found, headroom fix applied, structural fix
> still open.** "The thread underneath" below was right, and it is now measured.
> The failing node is the upsert, and it is a **Postgres `statement_timeout`**,
> not a gateway flake: 10-row chunks took 10–19s each and 17 crossed the 30s
> `service_role` ceiling between 12:16 and 12:18 UTC on 09-11, logging
> `canceling statement due to statement timeout`. PostgREST drops the connection
> and n8n renders it as *"connection was aborted, perhaps the server is
> offline"*, which is why three separate investigations blamed the network. The
> node's `onError: stopWorkflow` then ended the run, so the judging and report
> half never executed — the unjudged outliers were a symptom, not a cause.
>
> **The missing piece this entry never had:** `ON CONFLICT` does **not** spare
> the trigger. Postgres fires a BEFORE INSERT trigger for every row, including
> the ones that resolve to UPDATE, so refreshing 250 existing rows costs exactly
> as much as inserting 250 new ones. That is why per-write cost never improved.
>
> **Applied:** chunk 10 → 5 in both the engine and the new gap-day workflow
> (~5–9s per statement), plus the one missing prefix index
> (`cleora_content.caption`; 29/29 covered now, though at 44 rows it was never
> the cause). Both published and verified.
>
> **Still open, and this is the real fix:** stop doing caption attribution inside
> a per-row BEFORE INSERT trigger. `match_content_id` loops ~29 registered
> caption columns per row and retries all of them on a 60-char prefix when the
> first pass misses. Halving the chunk buys headroom; it does not reduce that
> cost, and the cost grows with every content type added to the registry. Move it
> to a batched post-insert pass, or skip it when the row already exists.
>
> **Also unexplained:** the gap-day workflow runs the identical upsert at the
> same chunk size and averaged 0.6s per chunk against the engine's 10–19s. Worth
> knowing before assuming the engine is fixed.

**Checked 2026-09-08 against the 2026-09-07 12:30 UTC run (execution `147426`).**
Four of the five checks pass. The item stays open because the run still
errors, for a different and much smaller reason than before.

| check | before (09-06) | after (09-07) | verdict |
|---|---|---|---|
| gateway timeouts | `504` x65, avg 160s | **zero** | pass |
| total requests | 99 for ~35 chunks | **31** — one try each | pass |
| spread | 35 in one second | peak 4/sec over ~12s | pass |
| dashboard during window | 65 gateway failures | 2 errors project-wide | pass |
| run succeeds | error, 10-18 min | **error, 4 min** | fail |

**Where it failed.** Not at a read node, which is what this entry predicted.
The last database call of the run is a single **`520`** on the upsert itself
at 12:32:58 (2.0s), and the execution stops at 12:33:59. One request, no
storm behind it. Reconstructed from `edge_logs` rather than n8n's own error
text: `get_workflow_execution` with `includeData: true` expires the MCP
session every time while metadata-only works, so the node's message was
never readable. Worth another attempt from a fresh session.

**The thread underneath.** Batching stopped the upserts fighting each other,
but each one is still slow — 59s, 51.7s, 41.4s, 35.9s in that run, against
this entry's own "well under 5s" target, averaging 12-21s. A request held
open for a minute is a request exposed to exactly the transient gateway
error that ended this run. So the batching fix treated the symptom and the
per-write cost is untouched.

**Next.** Wednesday **2026-09-09, 08:30 ET / 12:30 UTC** is the next
scheduled run, and that is the same day the mobile work is planned — check
this before starting, it costs one query and the log window is only 24h.
The run is the free test: succeed and this was a flake and
the item closes; fail at the upsert again and it is a pattern. Two levers if
so — PostgREST's pool size, already named below, and the per-row
`match_content_id` trigger that makes each write expensive in the first
place (~46 ms/row, see `tt-upsert-trigger-timeout` in project memory).

**Rows did land:** 44 written, latest ingest 12:36:11 that morning, 2,248
total. Note that 12:36 is after the execution stopped at 12:33:59 — either
another workflow writes this table or a retry landed late. Unexplained, low
stakes, worth a glance if someone is in here anyway.

<details>
<summary>Original plan and the five checks, kept for the next run</summary>

**When:** Monday 2026-09-07, after 08:30 ET (20:30 Manila the same day) — the next scheduled run of
`[TikTok Analytics] Engine — ScrapeCreators` (`84bcYyXfCgtLB7y4`, cron
`0 30 8 * * 0,1,3,5` = Sun/Mon/Wed/Fri 08:30 ET). Waiting for real new data
rather than firing a manual run, which would re-ingest everything and trigger
the AI judging leg for nothing.

**What changed (2026-09-06, published).** On the `Upsert tt_post_performance`
node only:

| | before | after |
|---|---|---|
| `options.batching.batch.batchSize` | 50 (n8n default) | 1 |
| `options.batching.batch.batchInterval` | — | 200 ms |
| `options.timeout` | 300 s (instance default) | 60 s |

The upserts were already batched at 10 rows per request; that was never the
problem and `CHUNK = 10` in the Normalize node is still correct — it is sized
for the per-row `match_content_id` trigger (~46 ms/row). The problem was that
all ~35 chunks left in the same second and queued against PostgREST's shared
pool.

**Correction (2026-09-07).** An earlier version of this note said the node's
HTTP timeout defaulted to 10 s and that n8n abandoned and retried each slow
insert. Wrong: execution data shows this instance sends `timeout: 300000` when
a node sets none, so nothing was abandoned client-side. The ~99 requests for
~35 chunks came from the gateway answering **504 after ~150 s**, which the node
treats as a failure and retries (`retryOnFail`, `maxTries: 3`). Lowering the
timeout to 60 s is still right — it fails fast instead of holding a connection
for five minutes — but it was not the original fault.

**What to check after the run:**

1. **No gateway timeouts.** Expect zero `504`s where there were 65:
   ```sql
   -- Supabase logs, source = 'edge_logs'
   select log_attributes['response.status_code'] as status, count() as n,
          round(avg(toFloat64OrNull(log_attributes['response.origin_time'])), 0) as avg_ms
   from logs
   where source = 'edge_logs'
     and log_attributes['request.path'] = '/rest/v1/tt_post_performance'
   group by status;
   ```
   Baseline on 2026-09-06: `504` x65 avg 160 s, `200` x20 avg 80 s, `201` x14 avg 73 s.
   Target: only `200`/`201`, avg well under 5 s.

2. **Requests are spread, not simultaneous.** Group by second — on 2026-09-06,
   35 requests shared one timestamp. They should now be ~200 ms apart.

3. **The execution succeeds.** It has failed 4 of its last 15 runs. Check
   `search_workflow_executions` for `84bcYyXfCgtLB7y4`; the run should also
   finish in well under the 10-18 minutes it has been taking.

4. **No rows were lost.** `select count(*) from tt_post_performance` should
   climb by roughly the number of posts scraped, and
   `select max(ingested_at) from tt_post_performance` should be that morning.

5. **The dashboard stayed responsive during the window** — the real point of
   the fix. Nothing in the app should log `502 operation aborted due to
   timeout` around 08:30-08:40 ET.

If it regresses, the next lever is PostgREST's pool size rather than the
workflow. See `tt-ingest-concurrency-storm` and `tt-upsert-trigger-timeout` in
the assistant's project memory.

</details>

---

## Also open

- ~~**Service-role JWTs are hardcoded**~~ **Moved to the saved credential
  2026-09-21**, all six steps, published and read back; first real run
  2026-09-23 08:30 ET. See the touched-workflows table under "Close the anon-key
  hole". Original note: they were hardcoded into six HTTP nodes in
  `84bcYyXfCgtLB7y4` (`Upsert tt_post_performance`, `Read TT Outliers`,
  `Read TikTok Accounts`, `Read Final Scores`, `Query This Week Stats`,
  `Query All Time Stats`). n8n flags them as `HARDCODED_CREDENTIALS`. They
  should move to a stored credential. Not touched — it is a credential
  rotation, not a code change.

- ~~That ingest fails ~1 run in 4.~~ **Diagnosed 2026-09-07 — same root cause,
  no separate fix needed.** All four failures are Supabase going unreachable at
  a READ node immediately after the upsert storm, never at the upsert itself:

  | run | failing node | error |
  |---|---|---|
  | Aug 16 | `Read TT Outliers` | Cloudflare **502** `origin_bad_gateway` ("origin is overloaded"), then 300 s timeout |
  | Aug 24 | `Query This Week Stats` | Cloudflare **521** `origin_down` ("connection refused") |
  | Aug 31 | `Read TT Outliers` | **300 s timeout** (`ECONNABORTED`) |
  | Sep 6 | `Upsert tt_post_performance` | 65 x **504** at the gateway |

  Aug 31 is the clearest: the upsert node ran for **595 s** and its own output
  carries a 300 s timeout error, and the very next Supabase read then died. The
  storm did not just slow the upsert — it starved whatever queried Supabase
  next. So the batching fix should close all four; if a run still fails at a
  read node after 2026-09-07, that is a genuinely separate fault.

- **Two content lanes are collapsing.** `jealousy_quotes` (Char 3, score 17,
  67% suppressed, pool empty, 7 slots missed three days running) and
  `conspiracy_kitchen` (Char 4, score 15, 39% suppressed, pool empty, 4/wk —
  the character's largest allocation). Scheduler shortfalls ran 4 -> 7 -> 11 ->
  14 over four days. Both surface with a red Retire button on /content-types.
  This is a content decision, not a code one.

- ~~Today's calendar has no outage fallback.~~ **Done 2026-09-06** — the last
  successful payload per live key is kept and served when a live read fails,
  with its real timestamp and a notice saying what is missing. Still per server
  instance and lost on restart, so a cold-start outage is not covered.

---

## Close the anon-key hole on the database

**The 2026-09-09 review's only genuine security finding, measured live
2026-09-11. Promoted to V1 by Garreth 2026-09-11 — it sits last in this list by
position, not by priority.**

Unlike the rest of V1 this is not a broken screen or an unverified fix: nothing
about it is visible in the product, and leaving it open degrades nothing a user
would notice. It is here because it is the only open item whose downside is
someone else's action rather than a defect of our own.

**Standing instruction, Garreth 2026-09-11: do not revoke anything for now.**
Everything below is written to be picked up later, in order. Nothing in it has
been applied.

### The findings

Measured against the live database (`qlcmgxgwpzmiebzxflai`), not inferred from
the review document:

| | count |
|---|---|
| Tables in `public` | 180 |
| **RLS off _and_ `anon` holds SELECT/INSERT/UPDATE/DELETE** | **155** |
| RLS on with **zero** policies — effectively locked, service role only | 16 |
| RLS on with policies — never reviewed | 9 |
| Functions in `public` executable by `anon` | 172 of 175 |

`anon` and `authenticated` each hold `SELECT, INSERT, UPDATE, DELETE, TRUNCATE,
REFERENCES, TRIGGER` on 231 objects. The two are identical, so signing in
changes nothing.

**Proven, not assumed:** a `GET /rest/v1/content_type_registry` sent over the
open internet carrying only the anon key returned `200` with live rows. Read,
write and delete on the operational data are available to anyone holding that
key.

**The 16 RLS-on/zero-policy tables are the correct shape.** RLS with no policy
denies every role except the service role, which bypasses it. That is the target
state for the other 155 — the fix is not "write 155 policies", it is "grant
nothing and turn RLS on".

### "It is an internal app" — what that does and does not cover

**Established by Garreth 2026-09-11.** The dashboard is for the team only. That
is real and it lowers the odds, but it is worth being precise about what it
protects, because the honest answer is "the app, and nothing else":

- **The app being internal does not make the database internal.** PostgREST sits
  on the public internet at `<project>.supabase.co/rest/v1/...` regardless of
  who the dashboard is for. The `200` recorded above was fetched from outside
  the network.
- ~~**Public signup is enabled.**~~ **Closed 2026-09-21 — Garreth turned signup
  off in the Supabase dashboard.** Confirmed live the same day:
  `GET /auth/v1/settings` returns `disable_signup: true`, and both
  `POST /auth/v1/otp` and `POST /auth/v1/signup` with a never-seen email return
  `422 signup_disabled`. Until then (checked 2026-09-11) anyone holding the anon
  key could create an account and confirm it from their own inbox;
  `ALLOWED_EMAILS` stopped them at the dashboard's front door but not from
  getting a valid `authenticated` JWT.

  **New teammates now need an invite** (Supabase → Authentication → Users →
  Invite user) as well as an `ALLOWED_EMAILS` entry, because the login page's
  magic link no longer creates the account on first use.

**It escalated nothing on its own**, because `anon` already holds everything
`authenticated` does — same precondition, same access. It mattered for the
*fix*. The revoke below still names both roles: signup is a dashboard toggle
that can be switched back on, so `authenticated` should not be left holding
grants on the strength of it. See the warning in step 2.

### What is *not* wrong, and why the urgency is lower than the numbers suggest

Both verified 2026-09-11. Re-check both before acting, because if either stops
being true the tier changes:

- **The anon key never reaches the browser.** No `NEXT_PUBLIC_` anything in
  `src/` or in either env file; `.env.example` carries a comment saying to keep
  it that way.
- **The grants are not load-bearing for the dashboard.** `SUPABASE_ANON_KEY`
  appears in exactly three places — `proxy.ts`, `lib/supabase/server.ts`, and
  the health probe — and all three are auth-only (`auth.getUser()`, session
  cookie refresh). Every data read and write goes through the service role in
  `lib/supabase/admin.ts`.

So the exposure is a key that has not leaked, rather than an open door on the
public site. That is worth being honest about in both directions: it is why this
sat outside V1 until it was promoted, and it is also not a control. A Supabase anon key
is designed to be publishable, it is one static JWT for the whole project, it
cannot be rotated per-consumer, and this project is shared.

### The work, in order

**1. Establish the blast radius — this gates everything else.**

Six n8n credentials point at Supabase: `Supabase Service Role`, `Supabase`,
`Supabase Peptide Miracles`, `Supabase Peptide Miracles Production`, `Supabase
Research Agent`, `Supabase JobOps`. n8n never returns credential secrets, so
**which key each one holds is unknown** and the names are not evidence. If any
one of them carries the anon key, revoking breaks workflows silently across a
340-workflow instance.

Read the `role` claim out of each credential in the n8n UI, or apply the revoke
to a Supabase branch and run the workflows against it. Write down what each
credential holds — that list is worth having on its own.

**Stored credentials: answered 2026-09-21. None of the six holds this project's
anon key.** n8n hides saved keys, so each credential was tested by behaviour
instead, read-only, from two throwaway manual workflows (both archived
afterwards: `M9OhNKUiG9q3DGNQ`, `1Tq2zf74OUtgsKb5`). Test one asked each
credential to read one `id` from `tt_post_performance`, a table that is already
RLS-on with zero policies: the service role gets a row, anon gets an empty list
(control run with the publishable key: `200 []`), a key from elsewhere gets
`401`. Test two repeated the read through each credential's *own* saved host, to
tell "another project" from "dead key".

| n8n credential | id | Result | What it is |
|---|---|---|---|
| `Supabase Service Role` | `BpJOuYVDTTtsYa5o` | `200`, one row | **Service role for this project.** The revoke does not affect it. |
| `Supabase Peptide Miracles` | `lfPSs5V5GYgG4Fzq` | `401` here; on its own host "could not find the table" | Working key for a **different** Supabase project |
| `Supabase Research Agent` | `OkYON0TCcLlsoWAl` | same | Working key for a different project |
| `Supabase JobOps` | `vzoMzdYzgLwnHfgu` | same | Working key for a different project |
| `Supabase` | `CtUhnvCRF0e5dBds` | `401 Unregistered API key`, here *and* on its own host | **Dead key.** Anything using it is already failing. |
| `Supabase Peptide Miracles Production` | `EopK9rDuglrCdkiF` | same | **Dead key**, despite the name |

So the names really were not evidence: the one called "Production" is dead, and
the one called "Peptide Miracles" points somewhere else (the organisation has
seven other Supabase projects, "Peptide Miracles Website" among them). Which
project each of the three foreign credentials belongs to was not established
and does not matter for this revoke.

**The anon key IS in live use — the revoke would break things today. Found
2026-09-21.** The stored credentials came back clean only because every public
-key caller has the key *pasted into the node*. Found by asking the database
rather than the workflows: Supabase's own request logs record the role of the
key on every call (`edge_logs`, `request.sb.jwt.apikey.payload.role = 'anon'`,
or an `sb_publishable_` key prefix). Seven days of logs were read, 09-14 to
09-21, then each n8n line was traced to its node. Every pasted legacy key
decodes to `role: anon` for this project; every new-style one is this project's
publishable key. Read-only throughout; nothing was changed.

*n8n workflows that had to move to the service role before any revoke* (all
active; "pasted" means typed into the `apikey` and `Authorization` headers).
This is the list as found; **the table after it records what was moved. As of
2026-09-21 all eleven are off the public key:**

| Workflow | id | Tables it touches with the public key |
|---|---|---|
| `[BA Journey Carousel] Posting Agent` | `23y8KrcquzL5ap7d` | `ba_journey_carousel` read + status write |
| ~~`[Health] Analytics Freshness Alarm`~~ | `KGBE446F9K51ugtd` | **Moved 2026-09-21** to the `Supabase Service Role` credential and published. It was `rpc/analytics_freshness_check`, which is dashboard monitoring. The pattern for the other ten: `authentication: predefinedCredentialType`, `nodeCredentialType: supabaseApi`, delete the pasted `apikey` and `Authorization` headers, then **publish**. |
| `[Cleora] Director` | `ILloovicJh9HTH5v` | `cleora_content` read + write, `cleora_clips`, `cleora_hooks` |
| `[Cleora] Writing Agent` | `XExs9ffnqdh0Un4i` | `cleora_content` read + write |
| `[Cleora] Story Auto-Vetter` | `SOfcSkp6EYpSqgRW` | `cleora_story_candidates` read + write |
| `[Cleora ASMR] Scriptwriter` | `edVxJGF5UVCCrwy4` | `cleora_story_candidates` read, `cleora_asmr` insert |
| `[Cleora] Story Research → Findings Queue` | `GrTdGsVVKMHjQvQ0` | `cleora_content`, `cleora_taste_signal`, `cleora_story_candidates` insert |
| `[Cleora] Instagram Scout — @holisticentral` | `VQLX9l05S6flpzI7` | `cleora_story_candidates` insert (weekly, Thursday) |
| `Podcast Clips - Ingest` | `x2mzHWtFtBVDOCZn` | `podcast_clips` insert |
| `[Embarrassed Angle] Hook Writer` | `gJoDyLHc7NB3mLfM` | `embarrassed_angle_content`, `embarrassed_angle_sources`, `machine_hooks` |
| `[Embarrassed Angle] Scriptwriter` | `LaRZgyxm1G3I6tFr` | same tables (form-triggered) |

**All eleven were moved on 2026-09-21** (Garreth's instruction), same
recipe each time, none of them run by hand. **If one of these misbehaves, start
here:** in n8n open the workflow → version history → restore the "old" version
below. Every change is named "Supabase steps use saved Service Role credential".

| Workflow | id | Steps changed | Old version → new version | First real run |
|---|---|---|---|---|
| `[Health] Analytics Freshness Alarm` | `KGBE446F9K51ugtd` | 1 | `94164bb6…` → `436f2af8…` | daily 10:00 ET |
| `[Cleora] Director` | `ILloovicJh9HTH5v` | 4 | `0694c4a0…` → `99cf8aba…` | hourly |
| `[Cleora] Writing Agent` | `XExs9ffnqdh0Un4i` | 2 | `06425b05…` → `86e2d8fd…` | hourly |
| `[Cleora] Story Auto-Vetter` | `SOfcSkp6EYpSqgRW` | 2 | `c7d2abd2…` → `9854d5ee…` | hourly |
| `[Cleora] Story Research → Findings Queue` | `GrTdGsVVKMHjQvQ0` | 3 | `46860567…` → `c4dab1f4…` | Monday 08:00 Manila |
| `[Cleora] Instagram Scout — @holisticentral` | `VQLX9l05S6flpzI7` | 1 | `aa392116…` → `8257146d…` | Thursday 09:00 |
| `Podcast Clips - Ingest` | `x2mzHWtFtBVDOCZn` | 1 | `1f0637e8…` → `c971677e…` | daily 08:00 Manila |
| `[BA Journey Carousel] Posting Agent` | `23y8KrcquzL5ap7d` | 2 | `bcbfaa2e…` → `a398158e…` | daily 10:00 ET |
| `[Embarrassed Angle] Hook Writer` | `gJoDyLHc7NB3mLfM` | 4 | `77c7d5ed…` → `230677dc…` | Monday 10:00 Manila |
| `[Embarrassed Angle] Scriptwriter` | `LaRZgyxm1G3I6tFr` | 3, plus one fix | `954e55c3…` → `4aea394e…` | on form submit |
| `[Cleora ASMR] Scriptwriter` | `edVxJGF5UVCCrwy4` | 2 | `ba5b43ad…` → `fcc37807…` | every 2 hours |
| `[TikTok Analytics] Engine — ScrapeCreators` *(service key, not public — see below)* | `84bcYyXfCgtLB7y4` | 6 | `0bbcaec3…` → `4be7b805…` | Sun/Mon/Wed/Fri 08:30 ET, next 09-23 |
| `[Unified] Posting Agent` *(service key, not public — see below)* | `lioNzkWRocyDvZS5` | 6 | `cf2cc559…` → `e7ff03a2…` | daily 10:00 ET |

*Second pass the same day — the leftovers from the sweep:*

| Workflow | id | Steps changed (key it held) | Old version → new version | Runs |
|---|---|---|---|---|
| `[Health] View-Collapse Detector` | `2Goujvw8qSvVzIfo` | 2 (one anon, one service) | `260d2703…` → `4c55a2ab…` | Tue + Fri 08:00 ET |
| `[BA Older Woman] Hook Generator` | `YrVGDxC6G1F2urSl` | 1 (anon) | `b285afcc…` → `b2ec310a…` | form / webhook |
| `[2-slide BA] Scriptwriter` | `zeMbOTbgRqcowz3g` | 3 (anon) | `c650ab81…` → `ea40e73b…` | form / webhook |
| `Peptide Miracles — Pillar A Promoter` | `RkSgeE8lw41rZk6z` | 1 (service) | `1d50a97d…` → `5ae26e8f…` | every 4 hours + weekly |
| `[Content Audit] Pre-Publish Gate` | `uCCwmE2Hs4Cutrke` | 3 (service) | `891bf7ab…` → `9b5be7c6…` | called by the Daily Scheduler |

The View-Collapse Detector was the source of the `run_account_health_check`
public-key calls (Tue/Fri 12:00 UTC). That function is `security definer` and
does not look at who is calling, so running it as the service role changes
nothing about what it does (checked 2026-09-21).

**The last two rows of the first table are a different job done with the same recipe** (the "pasted
service-role JWTs" item under "Also open", and the Posting Agent part of PF-16).
Their pasted key was already this project's service-role key, confirmed per
step before editing, so their access did not change at all; only where the key
is kept changed. On the TikTok upsert the deliberate `batchSize 1`, 200 ms
interval, 60 s timeout and retry settings were read back unchanged. While the
fleet is paused the Posting Agent's 10:00 run will exercise its three read
steps but probably not its three write steps.

**Still holding a pasted service key, because it sits in a Code step** where n8n
cannot use a saved credential: `[Unified] Smart Scheduler` (`Jaf78Yt9XAuj9PNJ`),
`[Virlo] References → Story Finder Bridge` (`O8RNjCtOR77d8WvA`, keys for two
projects), `[Embarrassed Angle] Hook Writer`, `[Embarrassed Angle] Find + Vet
(Weekly)`, `Machine Hooks - Tag Labeler (Opus)` (`DNnvnZGhf4L63QfF`), `Peptide
Miracles — Pillar A Promoter` (two Code steps, one holding a key for the other
project `bckghrtcdapqeyunqrdk`) and `[Universal] Caption Maker`
(`ql9ttZVBSt5PPLzU`). **The Caption Maker is the one to do first:** it lets the
caller pass in a different database address, so whoever can trigger it can have
our service key sent to a server of their choosing. One **Anthropic API key**
is also pasted into three of these Code steps (Tag Labeler, Pillar A Promoter,
Caption Maker); it wants a saved credential and replacing. Each needs the database call rebuilt as an ordinary HTTP step. That
is a change to how the workflow works, not a key swap; do them one at a time
with a real test.

**Moving a key does not un-leak it.** n8n's version history keeps every old
version of these workflows with the pasted key still in it, and the keys have
been returned in full to tooling sessions more than once (again on 2026-09-21,
into a local session transcript). The moves make rotation *possible* in one
place; only the rotation in PF-16 actually retires the old keys.

What "changed" means in every row: the pasted `apikey` and `Authorization`
headers were removed and the step now signs in with the `Supabase Service Role`
credential. URLs, bodies, schedules and every other header were kept, the
`Prefer` headers in particular, since they decide whether a write merges,
ignores duplicates or fails. Each workflow was checked for someone else's
unpublished edits first (none had any), published, and read back: live version
equals edited version, and no anon or publishable key is left in any of them.

- **The one fix:** `Fetch Reference Hooks` in the Embarrassed Angle Scriptwriter
  had the Supabase credential type chosen but no credential attached, so it was
  already failing. The Service Role credential was attached.
- **Watch for silent failure.** The inserts in Story Research, Instagram Scout
  and Podcast Clips are set to carry on when they error, so a bad sign-in would
  not show as a failed run. After each first run, check that rows landed, or
  that the request log shows `service_role` and `2xx` on that table.
- **Cosmetic leftover:** steps whose header list became empty still carry an
  empty list beside "send headers: off". n8n warns about it on save and ignores
  it at run time.

**`[Cleora ASMR] Scriptwriter` needed one extra step.** n8n first refused it:
"credential is not usable in this workflow's project", because the workflow
lives in a different n8n project from the credential. Garreth shared the
`Supabase Service Role` credential with that project the same day and the move
then went through (row above). Expect the same refusal for any other workflow
outside Garreth's personal project.

Every line in the most recent 24 hours of logs was matched to a node, with the
counts adding up exactly. The earlier-in-the-week `run_account_health_check`
calls and the unopened `machine_hooks` workflows were traced in a second pass
(table above).

**Still not traced: the `conspiracy_kitchen` public-key calls** (1 on 09-16, 11
on 09-19, from n8n). No workflow name or description mentions the table. Not yet
opened, any of which could be it: `[Content Quality] KB Check`
(`8Jzxa6KpJTCRkpba`), `[Unified] Inventory Monitor` (`Q5VXmY5RFMXX2uBZ`),
`[Unified] Scheduling & Posting Audit` (`leToUZ6OGY06MtWk`), `[Universal]
Carousel Quality Gate` (`97mqgxro4CVdwBcF`), `[Carousel] Unified Renderer`
(`rIJH0BHZ5plaOjSy`), `[Conspiracy] Story Finder` (`U1EvzfSXVinkDwoK`). The
cheap way to find it is the log gate itself: once everything else is moved,
whatever still shows up as an anon call is the answer, with its timestamp.

**Public key still pasted inside Code steps** (not swappable, same rebuild job
as the service-key ones below): `Build Items` in the BA Older Woman Hook
Generator and `Select Picks` in the 2-slide BA Scriptwriter, both reading
`batch_briefs`. **These two would break at the revoke.**

**Already broken, found in passing:** the BA Older Woman Hook Generator's two
Supabase steps (`Fetch Emotion Seeds`, `Fetch Gold`) use the n8n credential
`Supabase` (`CtUhnvCRF0e5dBds`), which the probe above showed is a dead key.
Point them at `Supabase Service Role`. Not changed, because it is a repair
rather than a key move and nobody asked for it.

*Callers outside n8n, from the same logs* — these were not in anyone's picture:

- **Python scripts and curl** on `celebrity_verdict` (725 calls on 09-17/18),
  `carousel_render_runs`, `celebrity_peptide_posts`, `content_type_registry`,
  `filler_library`. Almost certainly the Celebrity Peptide renderer and the
  batch skills around it.
- **A desktop web browser** on `carousel_copy`,
  `before_after_evidence_carousel`, `batch_briefs`, `research_findings`. Almost
  certainly the carousel review boards. **This corrects a statement further up:**
  "the anon key never reaches the browser" is true of the dashboard and false of
  these pages, which carry the key in their source. A page cannot hold the
  service key, so these need a different answer (a small server route, or a
  narrow RLS policy for exactly what the board reads and writes), not a key
  swap.

*Side findings, same sweep:* a full `sb_secret_` service key is typed into Code
nodes in `[Embarrassed Angle] Hook Writer` and `[Embarrassed Angle] Find + Vet
(Weekly)` (`CY9wDqG6yVNEgs8b`), alongside plain-text ScrapeCreators, OpenRouter
and Rendi keys. Add them to the credential move in "Also open" / PF-16. And two
nodes fire far more often than intended because they are not set to run once:
`Read BA Journey Carousel` (76 reads per run, one per music row) and `Fetch
Taste Signal` (44 per run). Harmless, but not deliberate.

**What is left of step 1:** trace the three untraced n8n calls and the five
unopened `machine_hooks` workflows; name the scripts and pages behind the
non-n8n callers; and the generic credentials below. Re-run the log query after
the moves — **the revoke is safe when seven consecutive days of logs show no
anon or publishable call to `/rest/`**, which is a better gate than any
inventory.

- **Three unnamed generic credentials**: `Header Auth account`
  (`kIdk71QmJQlBTPgp`), `Header Auth account 2` (`u1ARoIREsKilTeHr`) and
  `Header Auth account 3` (`4lzj98XNm6AwmxF4`). A header credential can carry a
  Supabase key just as well as anything else. Deliberately **not** probed the
  same way: if one holds some other service's secret, the probe would send that
  secret to Supabase. Open each in n8n and read the header *name* (the name is
  visible, the value is not): `apikey` or `Authorization` aimed at
  `supabase.co` means it needs the row test; anything else rules it out.

**2. Revoke, naming both roles.**

**Do not revoke `anon` alone.** The instinct is that `authenticated` is "our
team" and can keep its grants — that is wrong here. Signup was open until
2026-09-21 (see above) and is one dashboard toggle away from being open again,
and then `authenticated` means anyone on the internet who bothered to register.
Revoking `anon` while keeping `authenticated` looks like a fix, closes nothing,
and is harder to spot the second time.

The 2026-09-10 `atomic_settings_writes` lesson applies exactly: `revoke … from
public` does **not** remove a grant Supabase made to `anon` and `authenticated`
by name, and a named grant survives a revoke from PUBLIC. That mistake shipped
once already.

```sql
-- per table, for the 155
revoke all on table public.<name> from anon, authenticated;
alter table public.<name> enable row level security;  -- no policy = deny all

-- and the default for anything created later
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
```

**3. Do the same pass on the 172 anon-executable functions.** A locked table is
still reachable through a `security definer` function that reads it. Step 2 on
its own is a half-fix.

**4. Review the 9 RLS-on-with-policies tables.** A permissive policy
(`using (true)`) is the same hole wearing a policy.

**Reviewed 2026-09-21, read-only (`pg_policies`). Seven of the nine are exactly
that; two are real.**

| Table(s) | Policy | Verdict |
|---|---|---|
| `cooking_ctas`, `cooking_openers`, `cooking_scripts`, `cooking_stories`, `covered_eye_validation`, `mito_facts`, `mito_hooks` | one policy each, `FOR ALL TO anon USING (true) WITH CHECK (true)` | **No protection.** RLS is on, and the only rule says anon may do anything. Treat these seven exactly like the 155: revoke and drop the policy. Small content tables (the largest is about 100 rows). |
| `api_docs_state` | `SELECT` for anon/authenticated, only the row `id = 'spec'` | **Real and narrow.** Anon can read one row and cannot write (writes go through `set_api_docs_state`, which belongs in the function pass, step 3). |
| `orchestrator_runs` | four policies `TO public`: insert only as `queued`; read all; update only along `done/failed → dumped` and `queued/review → producing/dumped` | **Real, a deliberate small state machine** for a page that queues and reviews runs with the public key. No delete policy, so deletes are blocked even though the grant exists. Its one soft spot: anyone with the key can read every run and queue new ones. Keep it if that page stays on the public key; it is the model for what the review boards would need. |

So the count for the revoke is really **162 open tables (155 + 7)**, 16 locked
correctly, and 2 with genuine rules. `mito_hooks` had one n8n read in the last
24 hours, so at least one workflow uses these.

**5. Read the ACL back and re-run the request.** Do not trust the migration's
exit code — read `proacl`/`role_table_grants` back and confirm `anon` and
`authenticated` are gone. Reading the ACL back is what caught the 09-10 mistake.

**Done when:** every n8n credential's key is known and written down, the revoke
is applied, the ACL read-back shows both roles gone, and the same anon `GET`
that returned `200` on 2026-09-11 returns `401`.


# V2 — deferred features

Each of these is deliberately parked, not unfinished. Every one records why it
was deferred and what is already confirmed, so it can start from evidence rather
than from a fresh investigation.

## PM app: research the best-reviewed tracker apps to copy from (added 2026-12-03)

**Asked for by Czedrick, 2026-12-03. Parked on purpose: the MCP work comes
first.** The PM app is a
separate product from this dashboard: a peptide tracker that helps people log
their peptide use and keep track of their peptide products. Before designing
it, find the best apps that work the way ours will, to learn from.

- **Any kind of tracker counts**, not only peptide apps: medication and
  supplement trackers, injection or dose logs, habit, fitness and cycle
  trackers. What matters is that they work like our plan (log a dose, see
  your history, keep a list of products on hand).
- **Only apps rated 4 to 5 stars.** Leave out anything around 3 stars, even
  if it is popular. Check the rating on both the App Store and Google Play,
  and note how many reviews it rests on.
- **What to bring back for each app:** name and link, rating and review
  count, what it tracks, how logging works, what the screens look like, what
  reviewers praise and complain about, and the price.
- Nothing has been searched yet.

## The robot updates itself (true one-click update)

**Deferred by Garreth on 2026-11-27.** Start only after the Robot updates page
(Settings → Robot updates, branch `RPA-Patch-Feature`) has carried at least one
real update to the Air. That page's list of versions is what this would read.

**Why.** Today every robot update needs Yurie to download a file, stop the
robot, double-click "Update the robot" and start it again, and updates get
missed: on 2026-11-27 the Air was still on the 26 November version
(`0339216`) after the 27 November one (`eedde13`) had been sent. The Robot
updates page cuts that to one download plus the same double-click and nags
her until the Air reports the new version. This would remove her part
altogether.

**What it needs. Nearly all of it is robot code (`garrethdev/warmup-runner`),
done in a session in that project:**
1. A token-gated dashboard route the robot asks for the newest *released*
   version, with a short-lived download link and the file's checksum. Small,
   in this repo.
2. The robot asks when Yurie starts it and between its working hours, and
   only when no warmup is running.
3. It downloads, checks the checksum, and installs with the same rules as
   `air/Update the robot.command` (keeps `.env`, `config/fleet.json`,
   `state/`, `logs/`; `npm ci` only when the lock file changed).
4. It restarts itself on the new version. This is the hard part: a program
   cannot cleanly replace itself while running, so it needs a small outer
   program around "Start the robot" that restarts it.
5. Safety: only versions Garreth or Czedrick marked released; if the new
   version will not start, it goes back to the old one, so a bad update
   cannot stop every phone while nobody is at the Air.

The first self-updating version still has to be installed the manual way
once. Test on the pretend phone before the Air.

## Retire the Instagram Graph API once the analytics robot works

**Deferred by Garreth on 2026-10-26.** Start only after the DA-06 robot reads
all three apps reliably for several Fridays. As of 2026-11-20 it does not:
its one full run (2026-11-05) read Facebook 12 of 12 and TikTok 10 of 12 but
stored no Instagram posts, Instagram was read on its own on 2026-11-11 (12
posts), and there have been no readings since.

**Why.** Garreth asked whether the Meta API ties our Instagram accounts
together. It does: every connected account is a Tester on one developer app
that only our accounts use, and the daily pull comes from one n8n server. So
the app's user list is a list of the farm. Whether Meta uses that link to ban
accounts is not known. The robot reads each account's numbers on its own phone,
which is what a real owner does, so it adds no such link. The robot's Instagram
readings already matched the API exactly (readings 1–5, 2026-10-23).
Facebook (ScrapeCreators, public pages, no login) does not have this problem.

**What has to change first.**
1. The robot matches each reading to a post by looking in the API's own table
   (`recentPosts` in `src/server/screen-readings.ts` reads `post_performance`).
   Point it at our posting records instead, after checking those are complete
   for every Instagram account.
2. Everything that reads `post_performance` moves to the robot's readings or
   accepts weekly numbers. In this repo: `lib/platform.ts`,
   `lib/data/supabase.ts`, `lib/data/top-posts.ts`,
   `lib/data/account-analytics.ts`. Outside it, not yet checked: the n8n
   Analysis Engine (which fills the table), the health detector and the digest
   emails. The health detector needs most thought, because it judges
   suppression from day-to-day view changes.
3. Accept the loss. Instagram numbers go from daily to weekly, so a dud or a
   ban shows up later in a post's first days.

**Order.** Run the robot and the API side by side for about four Fridays and
compare; do steps 1 and 2; turn off the API pull; then remove the accounts as
Testers on the app. That last step is what breaks the link Meta can see.

## Tap-to-post: download the next video before it is tapped

**Deferred by Garreth on 2026-10-02**, after Czedrick's iPhone test of
tap-to-post on the demo To-do. Slides were fast; the video was slow to be
ready. Nothing is broken.

**Why it is slow.** The app does no processing. A tap downloads the file from
our Supabase storage, and storage serves it slowly and unevenly: the same 5 MB
sample took 3, 8.5, 9.8 and 31 seconds on a line that pulls 10 MB from
elsewhere in 1.6. The files are served with `cache-control: no-cache`, so no
nearby copy is kept. Downloading in six pieces at once was tried and was
slower (63 seconds). Real posts are 6 to 75 MB. A slow download also costs a
second tap, because an iPhone only opens the share menu straight after a tap.

**The idea.** When the To-do list opens, start downloading the next one or two
posts due, one at a time, and the next as each is finished. The tap then finds
the video already on the phone and the share menu opens at once.

**What to watch.** The files are held inside the open page, so downloading
the whole day at once could run Safari out of memory on an iPhone and reload
the page, losing everything. It also spends mobile data on posts that are not
tapped. Keep it to the next one or two. It does not make storage faster; a tap
in the first seconds still waits. The code is `usePostMedia` in
`src/components/dashboard/post-media.tsx`, and the demo list
(`/todo?todo=work`) carries real sample media to test it on.

## Trends feed and search — what v1 deliberately leaves out

**Deferred by Garreth on 2026-09-17**, deciding the second round of the Trends
screen (design ticket D10, reopened in place). The feed and the search are
being designed and their dev tickets written now; these five pieces were looked
at the same day and consciously left for later. Nothing here is broken.

**A real trending signal.** The Feed's first chip says **"Trending in the
library"** and means exactly that: the best-scoring carousels we hold, then the
most-viewed, and no sense of *this week*. That is not a shortcut, it is the only
honest thing the data supports — `published_at` is empty on every carousel in
`references_unified` (checked live 2026-09-17), so there is no date to measure
rising against. When posting dates start arriving, add a recency term to the
ranking and the label can stop hedging. Until then the screen must not say
"Trending this week".

**Videos in the feed.** The feed shows carousels only, the same call D10 made
for digests on 2026-09-16, and the format filter in the feed's ranking function
is what enforces it. The reason is that nothing has read the videos yet — 235
`video_enrich` jobs were still queued on 2026-09-17. Revisit when video analysis
lands and there is something to show beyond a thumbnail.

**Team-shared favourites.** Save is personal: your saves, by the email you
signed in with. The `reference_favourites` table is shaped for the other case
anyway — it keeps who saved each one — so showing the whole team's saves later
is a change of filter, not a rebuild.

**Reranked search.** The library search (`search_carousel_library`) merges a
word search and a meaning search and can then re-score the winners with a
second model. v1 runs **without** that last step, because the handover's own
tests measured **13 to 33 seconds** with it on. A person will not wait that long
for a search box. Turn it back on only behind something that sets expectations —
a "better results, slower" switch, or a background pass — and measure again.

**A taxonomy endpoint.** The topic and hook-family pills on a card come straight
from `reference_analysis`, and the type chips under the tabs are the carousel
types. There is no endpoint that lists the possible values, so the screen cannot
offer a tidy list of topics to filter by. Worth building when the filters grow
past chips.

**Also settled that day, so nobody re-opens it:** the Studio hand-off is called
**Use as reference** everywhere (it used to be "Recreate this"), and the search
runs **server-side** in the app's own route handler, never from the browser, so
the database keys stay out of the page.

## Trends round three — what was drawn or considered, and left out

**From D10's third round (approved by Garreth 2026-09-19).** Each of these was
looked at against the live database on 2026-09-18 or 2026-09-19 and left for
later. Nothing here is broken.

**A Visual style filter.** Drawn, then dropped: `reference_analysis.visual_style`
has 614 different values across 835 carousels, nearly one each, so no list can
hold it. The "How it looks" search type reads the same field in words. It comes
back if the analysis ever picks a look from a fixed list, the way it already
does for topics.

**A "Standout posts only" filter.** Drawn, then dropped:
`account_relative_outlier` is true on 4 carousels, because the scoring has run
on 309 of 1,252. It comes back when the scoring covers the library.

**Filters on the plain feed.** The filters narrow a search only. Narrowing the
feed means giving `carousel_feed_unseen` a topic, a hook and a views floor
(dev tickets, open question 8).

**"Analyse in full" for thinly analysed carousels.** 309 carousels were read by
the newer analysis run, which records only the hook, the story and the call to
action; their Analysis tab has three rows. Transcribe and analyse is offered
only where there is no reading at all, so these stay thin. Offering it costs
model spend per press (open question 7).

**The strength scores.** Hook, payoff and call-to-action strength exist for the
same 309 carousels only, so the Analysis tab does not show them.

**Picking several topics at once.** `search_carousel_library` takes one topic.
Several would be a small change to a function this repo does not own.

**The handover's feedback endpoint and query log.** Votes go to our own
`reference_votes`, which keeps the search text when there is one. If the
handover's service is ever hosted, the two could be reconciled; until then its
`carousel_search_queries` log gets nothing from this app.

**Tidying the search index's topic tags.** About 200 stray free-text tags from
the visual scout share the `topics` array with the fixed nine. The dropdown is
a fixed list, so none of it shows (open question 9).

## The generator has no idea what a carousel is about

**Deferred by Garreth on 2026-09-16**, during D8's review, to be picked up when
the Carousel Generator's own build starts. Nothing is broken; the generator is
not built yet. This is the shape it has to be built in.

### What is missing

The generator can reach two shelves today: the **pictures** (D8's image
libraries, 127 to 1,200-odd images a library, each tagged by AI) and the
**examples** (`carousel_search_documents`, 23,572 posts from around the
internet that teach it what a good hook sounds like).

There is no third shelf: **the subjects**. The actual material a content type
writes about. Without it, "generate 20 carousels" has a house style and a
pile of photographs but nothing to be about.

Every scriptwriter that runs today already starts from that shelf. Confirmed in
n8n on 2026-09-16:

| Workflow | Reads | Writes |
|---|---|---|
| `[Cleora ASMR] Scriptwriter` | `cleora_story_candidates` (319) | `cleora_asmr` |
| `Divorce Scriptwriter` | `hook_stories` (101) | `divorce_story_content` |
| `[Embarrassed Angle] Scriptwriter` | `embarrassed_angle_sources` (72) + `machine_hooks` (2,831) | `embarrassed_angle_content` |
| `Covered Eye — Scriptwriter` | `covered_eye_carousel` rows with `slide_2` empty | the same rows, slides 2 to 6 |
| `[Celeb Verdict] Text Hook Writer` | `celebrity_verdict` (105) | `text_hook`, `before_line`, `after_line` on the same row |
| `Celebrity Script Personalizer` | `celebrity_verdict` | `char_script` |

### What generalises, and what does not

Six source tables were read side by side on 2026-09-16. **Five things every one
of them has**, whatever the content type: one row per subject; a title you can
read in a list; where it came from (`source_url`, `origin`, `primary_doc`,
`curation_source`); a go/no-go state (`vet_status`, `status`, `usable_seed`,
`locked`, `record_status`); and a measure of how good it is (`excitement`,
`excitement_score`, `quality`, `tier`, `verdict_confidence`). Those five carry
the list screen, the filters and "give me the next 20 that are ready".

**The researched fields themselves share nothing at all, and should not.**
Cleora's stories carry `the_thing`, `the_fear`, `mechanism`, `burial`; Cooking
carries `story_body` and `seam_line`; Embarrassed Angle carries
`embarrassment_type` and `physical_intensity`; Celebrity carries
`peptide_named` and `went_badly`. So the app must never name one of those
columns in its own code. It shows whatever columns a table has, and the type
declares which column is the title, the status and the score — exactly the way
`content_type_registry` already tells the Posting Agent and the Smart Scheduler
which column holds the date, the time, the profile and the id for all 25 types.

**Two things that are easy to get wrong:**

- **A type can draw on more than one source, and a source can be shared.**
  Embarrassed Angle reads its own clips *and* the shared hook pool; Cooking
  joins its stories to hand-written openers. One-source-per-type is too narrow.
- **`celebrity_verdict` is the outlier, not the model.** 137 columns holding
  research, written copy, rendered slide URLs and posting status in one row.
  Every other type keeps research and finished content in separate tables. It
  is the type that proves the shelf is needed; it is not the shape to copy.

### Where it belongs: the Studio's AI conversation (Garreth, 2026-09-16)

Not a screen of its own. **Creating a content type through the Studio's
conversation is the step that should create its data set**, because that is the
only moment when what the type is about is being decided. The AI should:
research the subject matter, propose and create the type's data-set table, and
from that hand over the instructions for building the template — so the
template's text layers and the columns they quote are designed together rather
than one being retrofitted to the other.

This extends D6 and D11, which today create the lane table and the template but
nothing to write from.

### Four pieces, when it starts

1. The registry says where a type's material lives, alongside the
   `source_table` it already records.
2. A type's page (D7) gains a tab listing that material and its state.
3. Generate (D2) asks *which rows*, not only *how many*. A type with no data
   set keeps today's form.
4. A Studio text layer can be filled **from the row**, so a printed year is the
   researched year rather than one the AI invented.

**Do not build the fact-level editing as the standard.** Correcting a single
researched value before the writer quotes it matters for Celebrity Peptide,
where copy quotes research word for word (`before_year: 2022` becomes "2022.
Struggling before any of this started."). Cleora's writer paraphrases a whole
story; there is nothing equivalent to correct. The general behaviour is
reviewing a row and marking it good or not, which every one of those tables
already has a column for.

### Left behind in the designs — one job, and it is part of this work

A facts panel on an image set was designed on 2026-09-16 and **rejected by
Garreth the same day**: facts are columns on a data-set row, not a property of
a folder of pictures. The panel was taken back off the canvas at once.

**The documents were corrected on 2026-09-16** — `CAROUSEL-TEMPLATE-MODEL.md`
§7.3 and its layer table, `CAROUSEL-GENERATOR-FLOWS.md` F7 and F8, and D6's,
D8's and D11's ticket entries. §7.3 now carries the reasoning, and every one of
them points here.

**What is still wrong is the artwork, and it is deliberately still wrong.** On
the **(D6 pt. 2 Studio)** canvas
(https://claude.ai/artifact/DdWFJ1M8acjehQbj36Wtr5) the approved D11 boards
show a text layer whose source reads **Set** with a **Fact** under it, and the
AI offering to add "Name", "Before year" and "After year" to Red Carpet Sets.
The same wording is in `d6-studio.build.mjs`, which is the Studio the
Prototype runs, so the click-through shows it too.

Those boards were not patched, because the honest replacement — what a text
layer bound to a row actually looks like, and what the AI proposes when the
data set has no column for a value a template needs — *is this backlog item*.
**Re-draw them as part of this work, in one pass.** Patching the word "Set" to
"Row" beforehand would only move the fiction.

## Music postability — show when a song will silently stop a post

**Deferred 2026-09-12 (Garreth): "Remove the music postability for now."**
Nothing was built. Nothing is broken. It is parked because the failure it guards
against is not currently happening — see the evidence below, which is the whole
point of writing this down rather than re-investigating later.

**What it would be.** Two computed states per song in `music_library`, surfaced
on any content row carrying a `music_id` and as "N rows blocked by music" in
inventory:

- postable on Instagram — `is_active` and `same_style_url` is set
- postable on TikTok — `is_active` and `tiktok_ref_video_id` is set

**Why it was on the list.** The Unified Poster attaches sound by reading a row's
`music_id`, looking the song up, and taking the Instagram reel URL or the TikTok
video id. If the song is switched off, or the reference for that platform is
missing, **the row is skipped and nothing is logged anywhere**. The row stays in
the pool and never posts. Silence is the entire problem — there is no error to
find.

**What is already confirmed (live, 2026-09-12), so nobody has to re-derive it:**

- **Nothing in the dashboard touches music at all.** Zero mentions across `src/`.
  This is a build from scratch, not an extension.
- **Seven content tables carry a `music_id`**: `cleora_asmr`,
  `conspiracy_kitchen`, `dating_profile_ba`, `divorce_story_content`,
  `celebrity_verdict`, `char3_before_after`, `char3_influencer_lying`. So it is a
  fleet-wide feature, not a Character 5 one.
- **Thirteen live lanes have `needs_music = true` but only seven tables have the
  column**, so the rest must pick music another way. That gap is unexplained and
  is the first thing to establish if this is picked up.
- **11 of the 76 active songs have neither an Instagram nor a TikTok reference.**
  Any row mapped to one of those is a silent skip waiting to happen.
- **But there is no live failure right now.** The lane that looks worst,
  `dating_profile_ba`, has 13 of 25 rows on reference-less songs — and all 13
  have already posted. Its two unposted rows are both on songs that do have
  references. Checked row by row.
- **Cleora ASMR, the lane that prompted this, is clean**: all 50 rows have a
  `music_id`, every song is active, and both platform references are present.
  `v_scheduler_pool` additionally requires `music_id IS NOT NULL` for that lane,
  so a row with no song never even reaches the pool.

**What would make this urgent.** A new batch mapped to songs whose references
were never sourced, or someone switching a song off in `music_library` while rows
still point at it. Either shows up as content that sits in the pool and never
posts, with nothing on any screen explaining why.

**Source.** `HANDOVER-character-5-cleora-cadence.md` §5.4 called this "the single
most useful build for lane 2". That was written before the reference sourcing was
finished; it has since been done, which is why the urgency dropped.

## Fill the content-intelligence tables — the carousel generator's backend

**Update 2026-09-14: the generator now has a plan, and most of these tables
are no longer empty.** Read `docs/CAROUSEL-GENERATOR-PLAN.md` first. The
carousel-search worker ran between 09-10 and 09-12: `reference_analysis` holds
1,073 rows, `reference_beats` 5,591, `search_chunks` 6,795, and
`carousel_search_documents` 21,893. Only the three generator tables
(`carousel_briefs`, `carousel_drafts`, `carousel_draft_slides`) are still at
zero, and the plan uses them as the generation record. The row counts and the
"no worker writes to them" line below are a 09-10 snapshot and are stale; the
four schema cautions still hold.

**Update 2026-09-17 (checked live, project `qlcmgxgwpzmiebzxflai`): the tables
below are not empty, and the zeros are kept only so the starting point is still
readable.** `references_unified` holds 4,293 rows, of which 1,246 are carousels
by 1,005 different creators; `reference_analysis` 1,511; `reference_beats`
8,287; `angle_blueprints` 480; `carousel_search_documents` 25,113. The workers
are still running — the last indexing job finished at 12:16 UTC that day and 235
video jobs were queued. Only `carousel_briefs`, `carousel_drafts` and
`carousel_draft_slides` are still at zero, which is right: they are the
generator's own record and the generator is not built. **Searching those
examples works today** — the function `search_carousel_library` merges a word
search and a meaning search and returns ranked posts — but **nothing in the app
calls it yet, and there is no screen for it**: that screen is the Trends feed
and search, designed 2026-09-17 (D10, round two) and written up as dev tickets
the same day. There is also **no feed ranking function, no favourites table and
no creator search** yet, and the hosted search API the original handover
described was never deployed, so the app calls the function itself, server-side.
The search schema lives outside this repo's `supabase/migrations`, so anything
new goes in here as a tracked migration.

**Deferred 2026-09-10 (Garreth): this lands with the carousel generator app,
which is a V2 build in its own right and will be integrated into this
dashboard.** Nothing here is blocked and nothing is broken. It is parked because
the thing that consumes it does not exist yet.

**The state, checked live on 2026-09-10 rather than assumed.** All seven tables
exist in `qlcmgxgwpzmiebzxflai` with the correct `bigint` source keys, and every
one of them holds **zero rows**:

| Table | Rows |
|---|---|
| `references_unified` (existing catalog) | **3,468** |
| `reference_analysis` | 0 |
| `reference_beats` | 0 |
| `angle_blueprints` | 0 |
| `carousel_briefs` | 0 |
| `carousel_drafts` | 0 |
| `carousel_draft_slides` | 0 |
| `search_chunks` | 0 |

So there are 3,468 collected sources and no analysis of any of them. The schema
landed; the pipeline was never built. **Creating the tables did not enqueue
anything** — the migration is DDL with no seed and no backfill, and no worker
writes to them today.

**Read `supabase/migrations/20260909123000_content_intelligence_engine.sql`
first.** It is the reconstructed-from-live copy of that schema and carries the
constraints in full. Four things in it will bite whoever builds the worker:

- **`search_chunks` has two different uniqueness rules,** enforced by two
  partial indexes: `(source_reference_id, kind)` when `beat_id IS NULL`, and
  `(source_reference_id, beat_id, kind)` when it is not. One generic PostgREST
  upsert will not serve both — pick the conflict target per scope.
- **There is no chunk position field.** Multiple transcript segments for one
  source cannot all be source-level `kind = 'transcript'`. Decide the grouping
  before writing the first chunk, not after.
- **`updated_at` defaults to `now()` and never updates itself.** No trigger
  exists. Either the worker maintains it or a migration adds a trigger — until
  then it is a creation timestamp wearing the wrong name, and cannot be used to
  measure processing freshness.
- **`analysis_version` is a label, not a history.** `source_reference_id` is
  unique on `reference_analysis`, so a re-analysis overwrites; it does not keep
  the previous one.

**Tested, output seen and human-approved are three separate facts, and the
schema only half-covers them** — `reference_analysis` has approval but no
internal-test or output-seen field; `angle_blueprints` has
`internal_test_status` but no approval record. Watching a creator's video is not
an internal production test. Decide those fields or a provenance table before
building any reporting on top, and default both to "No" until there is
evidence. Do not count JSON-can-hold-it as covered.

**RLS is on for all seven with zero policies** — service-role workers only,
confirmed live. An empty result from an ordinary client key is not evidence the
table is empty. Do not disable RLS or put a service key in browser code.

**Also worth knowing:** the two source pointers on `carousel_draft_slides` are
individually constrained but nothing enforces that the beat belongs to that
source, and `selected_reference_ids` is a plain `bigint[]` with no FK — neither
existence nor cleanup is enforced. The worker validates these or a later
migration does.

**Done when:** a source can be traced end to end — reference to analysis to
beats to chunks, and a brief to drafts to slides — with real creator
provenance, and a failed video retrieval stays visible as a failed work item
instead of vanishing from the corpus.

## Renew proxies and phone numbers without leaving the dashboard

**Deferred 2026-09-07 (Garreth).** V1 ships with links out to each provider's
own panel. Nothing here is blocked: the endpoints are confirmed and the UI is
small. It waits because it writes to a billing API, not because anything about
it is unclear.

**Why a link cannot do the job.** proxy-cheap's panel takes a
`?modal=<ns>.<action>` parameter — `?modal=account.billing.topUp` on the root,
`?modal=proxies.period.extend` on `/proxies/{id}` — and it cannot be opened from
outside. Proven by test: reloading such a URL restores the modal, but pasting the
identical URL into a fresh tab does not. The only difference is per-tab
`sessionStorage`, so the panel writes modal state into the URL for show and
restores it from storage the reload preserved. TextVerified is the contrast that
proves the fault is theirs and not ours — its `?open=true` opens the card form
from an external link through the same anchor markup. So today the Extend and
Top up buttons land on the right page and the modal is one more click. Do not
spend another round trying to deep-link proxy-cheap.

**What to build instead — drive the renewal toggle directly.**

| Provider | Endpoint | Body |
|---|---|---|
| proxy-cheap | `POST /proxies/{id}/auto-extend/enable` | none |
| proxy-cheap | `POST /proxies/{id}/auto-extend/disable` | none |
| TextVerified | `POST /api/pub/v2/reservations/rental/renewable/{id}` | `{ includeForRenewal: true }` |

Both are confirmed, not guessed. The `disable` halves already run in production
inside `[Ops] Post-Ban System` (`WmichajTDXL0pT1z`, "Process External" node);
`enable` exists on the same route (302 unauthenticated where a fake path 404s);
the TextVerified call is in their published swagger at
`https://www.textverified.com/swagger/v2/swagger.json`.

Flipping that toggle is the actual fix for most of what the Extend button flags:
a proxy expiring in five days with auto-extend off renews itself once it is on,
and the same for a rental excluded from its next cycle. No immediate charge and
fully reversible.

**Two limits to state in the UI.** It renews at cycle end rather than extending
now, and it cannot help an already-expired proxy — that needs a paid
reactivation proxy-cheap's API does not expose. Those rows keep the link.

**Shape.** A write route beside `/api/accounts/pause`, a confirmation naming the
proxy or number, and an optimistic toggle on the Auto-renew column already in
`proxies-table.tsx`. Destinations and the row-level rules live in
`src/lib/provider-links.ts`.

**Related:** an immediate paid renewal is a separate, larger job. TextVerified
supports it (`/reservations/rentals/extensions`, `/billing-cycles/{id}/renew`,
`/reservations/rental/{id}/reactivate` with a `GET` cost quote first);
proxy-cheap has no paid extend endpoint at all — `/proxies/{id}/extend` 404s.

---

## Set up new accounts from inside the dashboard

*2026-09-16: partly absorbed by "Move to phone" in the V1 Geelark-exit entry —
a real-phone account has no Geelark profile to create, so the provisioning chain
below only applies while accounts are still created on Geelark.*

**Deferred at plan time, 2026-08-28 (Garreth)** — recorded in
`PM_DASHBOARD_V1_PLAN.md` §12, the v2 parking lot, under the heading "recorded
per Garreth's instruction — do not build". Moved here 2026-09-09 so the
deferred list is in one place; §12 is still the original record.

Today, provisioning an account means driving n8n by hand. The point of this
entry is to front that from the app.

**The dashboard does not re-implement provisioning.** Same delegation pattern as
the post-ban button (plan §9.4): the chain already exists and already works.

| stage | workflow | what it does |
|---|---|---|
| intake | `[Ops] Provision Intake` (`R83SqVUQLs59y3If`) | single or bulk-CSV kickoff into `provision_queue` |
| orchestration | `[Ops] Provision Orchestrator` (`3ydBlv6JhPgG5NT8`) | one row at a time; calls Create Geelark Profile / Factory Reset / Account Setup / Play-Store-region sub-workflows |
| writeback | `[Ops] Write Back TikTok Account` (`GhBGyWnbJ67qEWv0`) | post-signup writeback |

**Dashboard scope.** An intake form (character, platform, count, signup path),
queue submission, and a **progress board over `provision_queue` +
`orchestrator_runs`** showing each account's stage.

**How it is reached — specified by Garreth, 2026-09-12.** An **Add new account**
button on the Accounts table, opening a **separate page** rather than a modal.
That page holds two things:

- **the setup history** — every account that has been through provisioning, in
  order, with the stage it reached;
- **what is provisioned but not finished** — the accounts whose phone exists
  but whose data has not been written back.

The second list is the reason the page exists. Someone setting up an account
has to be able to see, without asking anyone, that an earlier account is still
unfinished and therefore is not in the dashboard at all. Today that fact lives
nowhere: not on a screen, not in an alert, not in a report.

A page, not a modal, because this is a list people come back to and link to —
and because the unfinished list should be visible when nobody is adding an
account at all.

**Keep it wordless.** Per the house rule on new screens, the page carries no
instruction text. The states have to be self-evident from what each row says —
if a row needs a paragraph explaining what "provisioned, not written back"
means, the row is named wrong.

**The part that is easy to get wrong.** Two stages the SOP requires are
*manual*: the Google login on the google path, and creating the TikTok account
itself. The board has to surface those as "waiting on human" states with a clear
hand-back. It must not present them as automated — a progress bar that appears
to be running while it is actually waiting on a person is worse than no board.

**The half that actually breaks — finishing the account, not starting it.**
Added 2026-09-12 after Profile 73, and this is now the strongest argument for
the whole entry. Provisioning works. What has no owner is the step *after* the
human creates the TikTok account: writing the handle, the character and the
creation date back onto the `accounts` row and switching it active.

Nothing enforces that, nothing chases it, and nothing shows it is outstanding.
A half-finished account is not a visible "in progress" state — it is simply
absent. `is_active` defaults to false, which is the same flag that hides
retired accounts, so the row falls behind the **Show retired** toggle and off
the Accounts page altogether. The warmup scheduler queries `is_active=eq.true`,
so it never sees it either. The account exists on TikTok, the phone exists in
GeeLark, and the system behaves as though neither does.

Measured on 2026-09-12 — three rows were stuck, in **two different states**,
and the page has to tell them apart:

| profile | created | state | how long |
| --- | --- | --- | --- |
| Profile 73 | 2026-08-30 | **account created, never written back** — live on TikTok, nobody recorded the handle | 12 days |
| Profile 67 | 2026-08-20 | **phone ready, no account created yet** (Garreth, 2026-09-12) | 23 days |
| Profile 68 | 2026-08-20 | **phone ready, no account created yet** (Garreth, 2026-09-12) | 23 days |

The two states need different things and must not be shown as one "incomplete"
bucket. Profiles 67 and 68 are waiting on someone to *make* an account — the
next action is on a person, outside the app. Profile 73 was waiting on someone
to *record* one — the next action is a form in the app, and the account was
quietly doing nothing on TikTok the whole time.

Profile 73 also shows the second-order cost: twelve days with no warmup, because
the warmup scheduler only reads active accounts. By the time it was switched on
it was eleven days old by the calendar and completely cold — old enough for the
age ramp to let it post immediately, with no history behind it.

**So the progress board is not a nice-to-have on top of the intake form — it is
the point.** An account should be visible from the moment its row is created,
showing which stage it is in and what is waiting on a person, and the "finish
setup" step should be a form in the app that writes the handle, character and
creation date in one go. Profiles 67 and 68 should have been on that page for
23 days saying *phone ready, no account created* — instead they are invisible,
and the only record that they exist at all is a line in the GLP sheet.

**Already accounted for in v1.** The accounts detail page's data layer was
designed knowing provisioning states will eventually sit alongside live
accounts. Nothing was built for it, but the shape should not fight this.

---

# V3 — architecture

Structural work on how the automations are built. Nothing here changes a screen,
and none of it blocks a release.

**Context, established 2026-09-09.** Garreth asked whether the n8n automations
should be replaced by scripts. The answer was **no wholesale migration, extract
selectively** — the entries below are that shortlist. Two findings shaped it and
are worth keeping:

1. **The dashboard is not coupled to n8n.** It reads Supabase; n8n writes
   Supabase. The only direct contact is the post-ban webhook and the live
   provider APIs the app calls itself. So automations can be replaced **one at a
   time** and the dashboard will not notice. No cutover is needed, ever.
2. **Migrating would not fix the current bugs.** The TikTok ingest failure and
   the "Supabase unreachable" entry in V1 are both database-side — the per-row
   `match_content_id` trigger (~46 ms/row) and PostgREST's pool under burst. A
   script firing the same writes hits the same wall. Do not start any of this
   expecting those to close.

**Scale, measured against the live instance on 2026-09-09:** 340 workflows
total, 103 active among the 200 most recently updated. The instance is shared
with unrelated projects (Hamming, YC GTM Hunter, Healtsy, Cleora, Virlo,
LinkedIn), so the Peptide Miracles share is roughly 40-60 live workflows — still
far too many to rewrite, which is the whole reason this list is a shortlist.

**What should stay in n8n regardless.** ~~All GeeLark device provisioning and
warmup.~~ *Superseded 2026-09-16 — see "Move accounts off Geelark onto real
iPhones" in V1; Geelark is being retired.* All GeeLark device provisioning and
warmup, for as long as Geelark is in use. Long-running, heavy external-API glue, and genuinely human-in-the-loop
(the Google login and the TikTok signup itself). Maximum effort, minimum gain.

## Extract the Smart Scheduler's logic into version-controlled code

**The highest-value item on this list.** The context doc says it plainly: the
Smart Scheduler's *entire* logic lives in one Code node, "Plan Day + Apply", in
`[Unified] Smart Scheduler` (`Jaf78Yt9XAuj9PNJ`) — to the point that the doc
tells you to read that node rather than its own description.

That is the brain of the business sitting in an unversioned text box. No diff,
no review, no tests, and no way to tell what changed when a scheduling rule
starts behaving differently.

**Shape.** Move the logic into a real repo with tests and have n8n call it over
HTTP. n8n keeps doing what it is good at — cron, retries, credentials, execution
history. Nothing around the node has to change, which is what makes this safe.

## Rewrite the TikTok ingest as a script — the pilot

`[TikTok Analytics] Engine — ScrapeCreators` (`84bcYyXfCgtLB7y4`). The right
first candidate, for reasons that have nothing to do with it being broken:

- **Pure data pipeline** — fetch, normalize, upsert. No devices, no humans.
- **Isolated.** Nothing else depends on how it runs, only on the rows it lands.
- **It already needs work** (see its V1 entry), and its remaining fixes —
  batching, backoff, chunk sizing — are things you express far better in code
  than in node parameters.

Treat the result as evidence for whether the rest of this list is worth doing,
not as a commitment to migrate anything else. **Read the V1 entry first** — the
per-write cost is a database problem and a rewrite does not solve it.

## Put the critical workflows under version control

**Most of what "move to scripts" was really asking for.** The wanted thing is
version control, review and testability — not a different runtime. Exporting the
critical workflows' JSON to git, and lifting their Code nodes into tested
modules that n8n calls, delivers that without a rewrite and without giving up
the scheduler, the retries or the credential store.

Worth doing before either entry above, since it makes both reviewable.

**Related, already tracked:** the six hardcoded service-role JWTs in
`84bcYyXfCgtLB7y4` are in V1 under "Also open". Worth doing regardless of which
direction any of this goes.

## The calendar still says Link needed the moment a hand post is ticked

Since 2026-10-30 the robots attach the link to Yurie's posts
(`autolink_hand_posts`), and the To-do list waits two working days before it
asks for one. The calendar's day panel still reads `calendar_day_detail_fleet`,
which calls any posted hand-out without a link "Link needed" straight away, so
for about a day after a tick the calendar and the To-do list disagree.
Deferred on purpose: the calendar functions are precomputed reads proven by
parity checks, and the gap is cosmetic. When it is done, use the same rule as
`statusOf()` in `src/lib/data/todo.ts`: two working days from `done_at`.

## Testing follow-ups (2026-10-31)

- **Put the missing tables in `migrations/`.** `content_pipeline_jobs`,
  `outlier_watch`, `outlier_config`, `v_outlier_scores` and the other `outlier_*`
  functions exist only in the live database. Until they are written down, the
  database tests cannot run anywhere but live, and not in CI.
- **Run `supabase/tests/` in CI** against a Postgres service once the above is done.
- **Tests for the Higgsfield callback and `recordings/[id]/complete`.**
- **A fake PostgREST for route tests** (step 1 of the test plan), so routes that
  read and write can be tested end to end, not only their door.
- **Scheduled live check** of the deployed app (`/api/health`, feed returns
  cards, newest analysis under 24 hours). The in-app bell alert covers the
  pipeline only while somebody has the dashboard open.
- **Video analysis jobs still fail** on expired TikTok video links
  (`video_analyze`, gemini-2.5-pro). Left out of the new failure alert for that
  reason; remove the exclusion when fixed.
- **Reader counts caption-derived pseudo-slides as slides** (post 7567 has 1 image,
  shows 9 slides).
