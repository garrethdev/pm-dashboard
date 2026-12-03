# PM Dashboard MCP

Lets Claude read the dashboard's data directly. Claude Code connects to
`https://pm-dashboard-ashen.vercel.app/api/mcp` and asks questions through 23
tools. 18 run the same code as their page, so Claude and the screens give the
same numbers; 5 more read any table directly.

It only reads. Nothing it offers can change anything.

## Connect

1. Make a token:

   ```bash
   node scripts/mcp-token.mjs you@example.com
   ```

   It prints your token, a line for Vercel, and a Claude Code command. It saves
   and sends nothing.

2. Add the printed line to **`MCP_TOKENS`** in Vercel (Production) and
   redeploy. Your email must also be in `ALLOWED_EMAILS`.

3. Run the printed `claude mcp add …` command. In Claude Code, `/mcp` should
   show `pm-dashboard` as connected.

To switch a token off, delete its entry from `MCP_TOKENS` and redeploy.

### From the Claude apps (web, desktop, phone)

Phase 3, 2026-12-03. No token: you sign in with your dashboard email.

1. claude.ai → Settings → Connectors → **Add custom connector**. URL
   `https://pm-dashboard-ashen.vercel.app/api/mcp`. Under Advanced settings,
   the OAuth Client ID and Client Secret of the "Claude" app in Supabase
   (Authentication → OAuth Apps; the secret is in Czedrick's Passwords app).
2. **Connect** opens the dashboard's `/oauth/consent` page. Sign in if asked,
   then **Allow**. Do this from claude.ai on a computer; the connector then
   shows up in the phone app too. Open the email link in the same browser, or
   the page cannot bring you back (BACKLOG.md).

How it works: a 401 from `/api/mcp` points to
`/.well-known/oauth-protected-resource/api/mcp`, which names Supabase Auth as
the sign-in server. Supabase sends you to `/oauth/consent` (set as the
Authorization Path under Authentication → OAuth Server), then gives Claude a
Supabase login pass. `/api/mcp` takes it only if Supabase confirms it, it was
issued to `MCP_OAUTH_CLIENT_ID` (Vercel), and the email is in
`ALLOWED_EMAILS`. Dynamic client registration stays off in Supabase.

The pass would also work on the database directly, so the signed-in role
holds no rights there (migration `20261203095310_authenticated_no_data`).
`select * from public.authenticated_exposure_check();` must stay empty. A
new SECURITY DEFINER function is runnable by everyone until you
`revoke execute … from public` and grant it to `anon, service_role`;
`src/lib/migrations-definer-lock.test.ts` fails any later migration that
forgets.

To switch it off: remove `MCP_OAUTH_CLIENT_ID` in Vercel and redeploy.

## Tools

| Tool | What you can ask |
|---|---|
| `pm_overview` | What needs attention today, pipeline and n8n health, the bell |
| `pm_accounts` | Every account with health, tier, median views, errors, last post |
| `pm_account` | One account: detail, posts, analytics, deep analysis, forensics, warmup reports |
| `pm_calendar` | A month or a day of the schedule, the last scheduler run, cadence, limits |
| `pm_inventory` | Ready stock per content type, demand against supply |
| `pm_content_types` | Every lane and how it performs, each character |
| `pm_analytics` | Views over a range, top content, top posts, audience readings |
| `pm_reports` | Issues, observations and the incident history |
| `pm_automation` | The daily n8n workflows and their last runs |
| `pm_todo` | Each phone's list for a day, open and posted deliveries, days off |
| `pm_devices` | The phones and their accounts, proxies and numbers |
| `pm_warmups` | Warmup overview, runs and sessions by day, one report's diary |
| `pm_sessions` | Recorded posting sessions and reviews (reviewers only) |
| `pm_carousels` | Carousel types, batches, decks, templates, image libraries |
| `pm_comments` | Custom comment sets from the Comment Generator, and one batch's comments |
| `pm_trends` | The Trends feed, saved and seen, one carousel's study, knowledge |
| `pm_stories` | The story bank, comments, lane fit, uses, hook library, writer rules |
| `pm_resources` | The source-of-truth docs, Creators to follow |

Tools read the **physical** fleet unless Claude asks for `cloud`.

### Table tools (phase 2)

For anything no page answers. They read raw rows, not the dashboard's
computed figures.

| Tool | What you can ask |
|---|---|
| `pm_catalog` | Which tables and views exist, roughly how many rows, what is held back |
| `pm_describe` | One table's columns and types, which ones are readable, three sample rows |
| `pm_rows` | Rows from one table with filters, a sort and paging (200 a page, exact total) |
| `pm_sql` | One read-only SELECT, for counts, joins and grouping (8 seconds, 1,000 rows a page) |
| `pm_export` | A CSV or JSON Lines download link for a table or a query (10 minutes) |

They all go through one database function, `mcp_read`, which runs the query
as `mcp_readonly`: a role that holds SELECT only, was never granted a column
named like a secret, and cannot see the login tables or backup copies. The
function also switches the transaction to read-only, so even a function that
writes behind the scenes is refused.

**After adding a table to the database,** the role cannot read it until
someone runs, in the SQL editor:

```sql
select * from mcp.sync_grants();      -- grants every table not held back
select * from public.mcp_exposure_check();  -- should return no rows
```

To hold a table back, add it to `mcp.held_back` first, then sync.

## What a reply looks like

```json
{
  "data": [ ... ],
  "meta": {
    "tool": "pm_accounts", "fleet": "physical",
    "fetchedAt": "2026-11-26T15:04:05Z", "stale": false,
    "total": 31, "returned": 31, "nextCursor": null,
    "truncated": false
  }
}
```

- `total` is how many rows exist. `nextCursor` gets the next page.
- `fetchedAt` is when the data was read. The dashboard caches for 60 seconds.
- `cut` appears when a list was shortened to fit one reply. Nothing is shortened
  without saying so.

## Safety

- **Read-only.** Every tool is marked read-only. `fence.test.ts` fails if this
  folder imports anything that writes or reads a secret. Two display caches
  (post thumbnails, profile cards) refresh as they do when the page is opened.
- **Private data.** Passwords, tokens and keys are dropped from every reply.
  Links to private files are not passed on. Emails, phone numbers and proxy
  addresses are masked.
- **Shut by default.** With `MCP_TOKENS` and `MCP_OAUTH_CLIENT_ID` both empty
  the address answers "not set up". The dev sign-in bypass does not open it.
- **Gentle on the database.** At most 3 questions at once, 60 a minute per
  person. One log line per call in Vercel's logs. Nothing is written to the
  database. Exports run one at a time and read 5,000 rows a page.

## Files

| File | What it does |
|---|---|
| `src/app/api/mcp/route.ts` | The address Claude calls |
| `src/app/api/mcp/export/route.ts` | The file behind a `pm_export` link |
| `src/lib/data/mcp-read.ts` | The table tools' one door into the database |
| `sql.ts` | Query checks, filters and export-link signing |
| `auth.ts` | Checks the token or sign-in pass, and the email |
| `oauth.ts` | The Claude apps' sign-in (phase 3) |
| `src/app/oauth/consent/page.tsx` | The Allow / Deny page |
| `src/app/.well-known/oauth-protected-resource/` | Tells the apps where to sign in |
| `server.ts` | Registers the tools as read-only |
| `gate.ts` | The 3-at-once line, the call limit, the log line |
| `shape.ts` | Removes secrets, masks, pages and sizes every reply |
| `tools/` | One file per tool |
| `*.test.ts` | The import fence, page coverage, the reply rules, the door |
| `scripts/mcp-token.mjs` | Makes a token |
| `supabase/migrations/20261203090626_mcp_read.sql` | The read-only role and `mcp_read` |
| `scripts/mcp-read-dryrun.sql` | Tries that migration and undoes it |
| `supabase/migrations/20261203095310_authenticated_no_data.sql` | Takes the signed-in role's database rights away |
| `scripts/authenticated-lockdown-dryrun.sql`, `-undo.sql` | Tries it; puts it back |

A new dashboard page needs a tool, or a reason in `coverage.test.ts`, or that
test fails.

## Coming later

- **Writing back,** as its own group of tools with its own approval.

The plan: https://claude.ai/artifact/VE88TW8UTsoFdYU4ePQKtk
