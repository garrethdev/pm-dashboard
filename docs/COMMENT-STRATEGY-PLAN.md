# Comment Strategy: plan and tickets

## Overview

Today the Comment Generator is a tool we drive by hand: pick posts, generate comments, press Buy. This feature turns it into a plan that runs on the posts most likely to go viral. Every Instagram post gets a first-hour check. The AI picks the ones doing well above the account's usual, Yurie can add or remove, and only those get comments. On a day when no post passes, nothing gets comments. The writer makes the comments to a strategy, including one planted story, and once Yurie approves the set on her To-do, the order goes to SocialFlared. The planted story then goes back into the story bank and becomes the next post: a video that replies to that comment.

All of it lives on one overview page, **Comment Strategy**. The Comment Generator page stays as the by-hand tool inside it.

## The flow

```mermaid
flowchart TD
    A[1. Post goes live<br/>Yurie marks it posted, pastes the link] --> B[2. First-hour check<br/>60 min after posting]
    B --> C{3. Viral pick<br/>well above the account's usual?}
    C -- "no" --> Z[No comments]
    C -- "yes, AI or Yurie" --> D[4. Writer makes the set<br/>Stories · Agree · Push back<br/>+ 1 planted story + our reply to it]
    D --> E[5. Yurie approves on the To-do,<br/>then the order goes to SocialFlared]
    E --> F[6. Yurie replies<br/>a To-do task with the post,<br/>the comment and the reply]
    E --> G[7. Planted story back to the story bank<br/>a new story for the next content run,<br/>marked Comment reply]
    G --> H[8. Comment reply post<br/>a video, on the To-do with a<br/>Comment reply pill]
    F --> R[9. Results<br/>a day and a week later]
    H --> R
    R --> L[10. Learn and adjust<br/>Phase 2]
    H -. "a new post, so it starts again" .-> A
```

1. **Post goes live.** Yurie marks it posted on the To-do, as she does now. If she doesn't paste the link, the check finds the post by itself.
2. **First-hour check.** 60 minutes after posting, the app reads the post's views, likes, comments and shares by itself. Instagram only.
3. **Viral pick.** The AI picks the posts doing well above that account's usual first hour, with a one-line reason. Yurie can add or remove one. If no post passes, nothing gets comments that day. Up to 30 picks a week, Sunday to Saturday (the target, changed from the card on top of the page), at most 10 on one day; when it is full, a stronger post takes the place of the weakest one nobody has approved yet. The picks and the posts of the last 7 days already far above the account's usual show together near the top of the page as **Top picks**; Yurie adds a winning one from there.
4. **Writer makes the set.** 10 comments by default (the number is a setting on the page): Stories, Agree and Push back, one of them a planted story: a related story from the story bank, told as a comment. It also writes the reply Yurie will post on it.
5. **Order right away** once Yurie approves it. The set goes on her To-do with every comment to read, and she taps Approve or Don't buy (or the same on the Comment Strategy page). Then it is bought on SocialFlared, premium comments, within the weekly budget of $120. A set not approved within a day of posting (or of being added by hand) is never bought. The Comment Generator works the same way: approve first, then Buy.
6. **Yurie replies.** Once the planted story comment is live, a task appears on her To-do with the post, the comment to find and the reply to paste. She posts it from our account, to start a conversation under it.
7. **Back to the story bank.** The planted story is saved in the story bank as a new story, marked "Comment reply" and linked to the post and the comment. The next content run picks it up like any other story.
8. **Comment reply post.** The content generator makes a video from it. It lands on the To-do with a "Comment reply" pill, the post and the comment it answers. Yurie posts it with the app's own "reply with video" on the planted comment, so the comment shows on screen.
9. **Results.** A day and a week after each picked post: real vs bought comments, and views against that account's usual. Shown on the Comment Strategy page. Each Comment reply post is a new post, so it starts again at step 1 and can be picked too.
10. **Learn and adjust** (Phase 2). Once there are 2 to 3 weeks of results: the pick bar is tuned, the writer favours the comment kinds and planted stories that got real replies, and repeated questions in real comments become next week's content brief.

### The comment set

| Kind | What it does | Example |
|---|---|---|
| Stories | Share a similar experience, taken from the source story's real comments first | "My MIL did the exact same thing at Thanksgiving…" |
| Agree | Back her up, react to a moment, short emoji reactions | "the way she just walked out 👏" |
| Push back | Calm disagreement or a question that invites replies | "ok but did you ever tell her how you felt?" |
| Planted story (1 per set) | A related story from the story bank, told as a comment. It becomes the next post. | "Same thing happened with my sister-in-law last Easter. She waited until everyone sat down…" |
| Yurie's reply (1 per set) | A text reply from our account on the planted story | "wait what did she say after?? 😳" |

## Getting first-hour numbers

The app checks each post by itself at that post's own 60-minute mark. There is no button for Yurie:

- The pick only works if every post is read at the same age. A press reads a post from 20 minutes ago and one from 4 hours ago together, and neither number can be compared with the bar.
- It would depend on someone remembering to press it, every day.

**If a check fails:** the app tries again a few minutes later, and the page shows the post as missed, with why. That happens when the account isn't connected or Instagram doesn't answer.

**Cost.** Instagram numbers come from Instagram's own connection, so they cost no credits.

## Tickets

Five groups, built in this order (Garreth, 2026-12-21): **Viral Post Picker, then Auto Comment Buying, then Planted Comment Replies, then Comment Results, then Strategy Tuning.** Each is named after the feature it adds. The Comment Strategy page grows a section with each group.

### Phase 1: pick by the first hour, seed, and plant the next post

Matches Yurie's Weeks 1 to 3: a seeded comment early, a counter-view, and replying to comments with content.

#### 1. Viral Post Picker

Also reads every checked post again a day and a week later, picked or not: the test weeks need those numbers to set the bar.

- [x] **CS-02 First-hour check.** The app reads each Instagram post at its own 60-minute mark through the Meta connection (free). No button: a failed check retries by itself and shows as missed. Confirm Instagram has numbers that early. Before it starts, connect the 6 phone-farm Instagram accounts that aren't connected yet (setup, not code). *Built 2026-12-21: the dashboard looks at Instagram every 10 minutes and reads each post at its 60-minute mark.*
- [x] **CS-03 Viral pick.** Compare each post with that account's usual first hour. The AI picks the ones well above it, with a one-line reason; Yurie adds or removes. Zero-pick days are normal. At most 2 picks a day. Runs 1 to 2 weeks with buying off to set the bar. *Built 2026-12-21: for the test weeks a fixed rule picks (twice the account's usual first hour, at least 100 views) and gives the reason; the AI and a learned bar come with CS-12. Changed 2026-12-29: up to 30 picks a week instead of 2 a day (Garreth wants 20 to 30 posts a week with bought comments), the strongest first, and winning posts can be added from Top picks.*
- [x] **CS-04 Find the post at the check.** Mostly built: Yurie can paste the link when she marks a post posted, and since 10-30 the app links her posts by caption, but only when the daily analytics read reaches them, hours later. What's left: when the 60-minute check finds no link, it looks up the account's newest posts through the Meta connection and matches by caption, the same rule as today's auto-link. It takes the posting time from Instagram, not from when Yurie ticked it. If nothing matches, the post shows as missed. *Built 2026-12-21: every post is found on Instagram directly, then matched to its To-do item by link or caption.*

#### 2. Auto Comment Buying

- [x] **CS-05 Writer: strategies and the planted story.** Stories, Agree and Push back kinds (mapping today's real, conversation and challenge). One planted story per set, from a related, unused story in the story bank, retold in her words. The reply Yurie will post on it. Rules: no product claims or purchases, US wording, no hashtags, the copy voice. *Built 2026-12-21: 10 comments a post by default, the planted story included; Comments per post on the page changes it (3 to 30). Stories, Agree and Push back use today's kinds (real, conversation, challenge).*
- [x] **CS-06 Order right away.** When a post is picked, write the set and order at once. Premium comments, a weekly budget cap of $56 (about 2 sets of 10 a day), wallet balance check, an off switch, and no double-charging on a failed call. *Built 2026-12-21: a set is bought only once Yurie approves it on her To-do (Garreth, 2026-12-21: "so we are not blindly buying") and while the post is under a day old. Buying turns itself on when the test week ends (2026-12-28); the Auto-buy switch keeps it off. Changed 2026-12-29: the budget is $120 a week, a set the writer fails on is tried again up to 3 times, and the Comment Generator's Buy needs an approval too.*
- [x] **CS-07 Delivery check on a schedule.** The check exists; make sure it runs for every ordered post, marks which of ours landed, counts the real ones, and saves where the planted story comment is. *Built 2026-12-21: the existing check (n8n, every 2 hours) reads these sets too and notes when the planted story is up. Instagram's own API does not show us the comments under our posts, so it stays on ScrapeCreators credits.*

#### 3. Planted Comment Replies

- [x] **CS-08 Yurie's reply on the To-do.** Once the planted story comment is live, a task with the post, the comment to find and the reply to paste. *Built 2026-12-21: a "Reply to a comment" task with the comment to find, the reply to copy and a button to open the post.*
- [x] **CS-09 Planted story back to the story bank.** Save it as a new story marked "Comment reply", linked to the post and the comment, for the next content run. Mark the original story as used. Release it to the content generator only once the comment is confirmed live. *Built 2026-12-21: once the delivery check sees the planted comment, it is saved to the story bank as a new story, the one its reply video (CS-10) is made from, and the original story is marked used.*
- [x] **CS-10 Comment reply posts.** The content generator makes the next post from it, soon, while the first post is still fresh. A "Comment reply" pill on the To-do, with the post and the comment it answers. It is a video, posted with the app's own "reply with video" on the planted comment, so the comment shows on screen. *Decided 2026-12-21 (Garreth): the reply is made in the same lane as the post the comment is under, so a comment on a Story Wall video gets a Story Wall video. Carousel lanes are posted on Instagram as Reels too (every Instagram post in the last 30 days was a Reel), so every lane's reply can be posted with reply with video. The text reply stays fast; the video only has to be up within 4 days of the comment going live, the way creators answer comments. Built 2026-12-21: each live planted comment goes on a list with its account, post, lane and a 4-day deadline, shown on the Comment Strategy page. The story writers take a waiting reply first; Story Wall makes it by hand from the story number on the list. The made video is given to the account, which keeps it off the scheduler, and shows on Yurie's To-do as "Reply with a video". Lanes not made from the story bank cannot link a video to its reply yet (BACKLOG.md).*

#### 4. Comment Results

- [x] **CS-01 Comment Strategy page.** New overview page: today's first-hour checks (pass, not, or missed, and why), Picked, Ordered (delivery status), Comment reply posts, and Results: each picked post's real vs bought comments and views a day and a week later. The Comment Generator stays reachable from it. *Built 2026-12-21: the page shows the first-hour checks and the picked posts: bought comments and how many landed, real comments, views at the first hour, a day and a week later, her reply, and the week's spend. It has an Auto-buy switch (called Stop buying / Start buying until 2026-12-29) and a Comments per post setting. The Comment replies list came with CS-10.*
- [x] **CS-11 Real vs bought in analytics.** Split the comment count on each post into real and bought. *Built 2026-12-21: All Posts (table, phone list and CSV) and each account's post list show how many of a post's comments were bought; the rest are real. The per-account totals on the Analytics page are not split.*
- [x] **CS-17 Results of the comments we place.** Asked for 2026-12-22. *Built 2026-12-22: the delivery check covers Facebook and records replies as well as likes; the page shows the week's top comments by likes, and posts with our comments against the same content type without.*

### Phase 2

#### 5. Strategy Tuning

Built only after Phase 1 has 2 to 3 weeks of results to read. Follows Yurie's Week 4.

- [ ] **CS-12 A better bar.** Learn the pick bar from our own results; add a 30-minute or 2-hour reading if it predicts better.
- [ ] **CS-13 Replies to real comments.** Comment reply posts made from real viewer comments and questions, not only planted ones. No dosing or medical advice.
- [ ] **CS-14 Comment themes.** Every week, group the real comments on our posts into repeated questions and phrases. That becomes the brief for next week's content.
- [ ] **CS-15 Strategy results.** Which kinds of comments and which planted stories got real replies, by lane. Clear answers go into the content knowledge base after Garreth approves.
- [ ] **CS-16 Outbound engagement tasks.** Yurie's idea of leaving real comments on other accounts around posting time, as a To-do task.

**Experiment sheet:** a row "Comment Strategy: comments on first-hour picks" goes into Account Experiments the day the first-hour check goes live (Garreth, 2026-12-21). Each weekly reading comes from the weekly summary in the database (`v_comment_strategy_weekly`). Added 2026-12-21, the day it went live.

## Things to know before building

**The last test of bought comments showed no effect.** On 11-26 we bought 24 comments across 3 videos. None of the three got a single real comment, and their views stalled the same way the control posts did. Our best video (258k views) had no bought comments. That does not mean comments can't work. It means we measure from day one, or we spend money without knowing if it helps.

**Compare like with like.** Posts that pass the first hour will do better anyway. If we compare them with posts that failed it, the comments get the credit for what the post did on its own. Every post that passes gets comments, so the comparison is the test weeks: posts that passed before buying started. That is weaker than holding posts back, because other things change between weeks (lanes, accounts, the season), so read it with care. It needs no screen of its own: it is read at the weekly experiment check-in, with Comment Strategy as a row in the Account Experiments tab.

**"Push back", not "Hate".** Yurie's doc says rage bait works worse with a 40 to 60 audience than calm discussion and lived stories. Polite disagreement starts threads; insults read as bots and can get a post reported. At most 2 in 10.

**The FTC rule on fake reviews.** Bought comments and planted stories are life stories and opinions, never a product result ("I took X and lost 20 lbs") and never a purchase.

**Planted stories come from real people's posts.** Retell each in her own words, with no names or usernames. Mark the original story as used, so it isn't also made into a normal post.

**A bought comment can disappear.** SocialFlared accounts get removed, and their comments go with them. Check the planted comment is still up before the Comment reply post goes out. If it's gone, the story goes back to the normal pool.

**How the post shows the comment.** With the app's own "reply with video". Yurie posts it by hand from the planted comment. Settled 2026-12-21 (Garreth): the reply is made in the same lane as the post the comment is under. Carousel lanes are posted on Instagram as Reels, so this works for every lane.

**Timing.** Ordered at about 1 hour, the comments land about 2h40m after posting on Instagram, because of SocialFlared's delivery time.

**Spending without a click is new.** On 12-01 Garreth agreed to buy through the API with no approval step, but each order is still a button press. An order that goes out by itself needs the weekly budget cap and an off switch.

**Health questions.** Yurie's examples include real questions like "can you do 8 doses with one pen?". A Comment reply post must not give dosing or medical advice. It shares her experience and points to a doctor.

## What already exists

| Piece | State today |
|---|---|
| Comment Generator page | Live. Pick posts, generate 5 to 30 comments, regenerate, Buy on SocialFlared with the cost shown. |
| Comment writer (n8n) | Live. Uses real comments from the post's source story first, then writes the rest. Each comment is labelled copied, reworded or written. |
| Comment kinds | Already in the data: real, conversation, challenge (pushes back), her_reply (our account's reply). |
| SocialFlared ordering | Live through the API for Instagram, TikTok and Facebook. |
| Instagram numbers | Updated daily since 12-17 through the Meta connection, no credits. 10 of the 16 Instagram accounts on the phone farm are connected. |
| Story bank | Filled by the Story Research Agent; the carousel lanes take their stories from it. |
| Comments per post in analytics | Already shown on All Posts, the account post list and the analytics table. Real vs bought added 2026-12-21 (CS-11). |
| Delivery check | Exists in the database; 2 sets are marked delivered. Not yet checked whether it runs on a schedule. |
| Use so far | 12 sets drafted, 3 ordered (12-07 to 12-09), 2 delivered, 6 controls. |

## Decisions (Czedrick, 2026-12-18)

1. **Page name:** Comment Strategy.
2. **Bar and daily limit:** run the first-hour check for 1 to 2 weeks with buying off, set the bar from those numbers, then at most 2 picks a day. *Changed 2026-12-29: 20 to 30 posts a week (Garreth), at most 10 on one day.*
3. **No posts held back:** every post that passes gets comments. The test weeks are the comparison.
4. **Budget:** premium comments, capped at $56 a week. *Changed 2026-12-29: $120, which pays for 30 sets of 10.*
5. **Comment reply posts:** the app's own "reply with video".
6. **Pill name:** Comment reply.
7. **Platforms:** Instagram only. TikTok is not planned for now.
8. **"Push back", not "Hate".**

For CS-10 (Garreth, 2026-12-21): the reply is made in the same lane as the post the comment is under. Carousel lanes are posted on Instagram as Reels too (every Instagram post in the last 30 days was a Reel), so every lane's reply can be posted with reply with video. The video reply is due within 4 days of the comment going live; her text reply stays fast. It is posted from the same account and kept off the normal scheduler.
