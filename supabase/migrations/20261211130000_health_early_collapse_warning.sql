-- Earlier collapse warning; each platform judged on its own posts
-- (Garreth, 2026-12-11).
--
-- Why: a backtest of every post since 2026-07-01 found the detector slow on
-- the accounts that matter and noisy on the ones that do not.
--   * The main "collapsing" check needs 4 posts at least two days old inside a
--     week. TikTok accounts now post about 3 times a week, so it never ran on
--     them; only the 3-zeros and "nothing over 100 in the last 8" shortcuts
--     could flag a TikTok account. Of 15 past TikTok collapses, the 3-zeros
--     rule caught 3, about 6 posts in.
--   * "Last 3 posts all at 10 views or fewer" caught 10 of 15 at the 3rd bad
--     post. TikTok's own "held back from For You" flag (is_nff_or_nr in the
--     saved app payload) on 2 of the last 3 posts caught them about 1.5 posts
--     in; 94% of held-back posts end at 10 views or fewer.
--   * The fixed "nothing over 100" line ignores what the account normally
--     gets. "Best of the last 5 under half its usual" was right 70% of the
--     time on TikTok against 56% for the fixed line.
--   * "Watch" was mostly noise: 10 of 23 posting accounts, many only because
--     fewer than 4 posts fell in the week, or because an Instagram account sat
--     below "similar accounts" whose medians one viral post can swing.
--
-- What changes in v_account_health_v3:
--   1. TikTok early warning: last 3 posts (each at least 12 hours old) all at
--      10 views or fewer, or TikTok held back 2 of the last 3 posts ->
--      collapsing. Only lifts healthy / watch / too few posts.
--   2. The "no post over 100 in the last 8" rule is replaced, TikTok only, by
--      "best of the last 5 posts (2+ days old) under half the median of the 12
--      before them" (that baseline needs 6+ posts and a median of 30+).
--      Instagram and Facebook had too few past cases to back it; they keep the
--      rest of the rules.
--   3. Too few posts in the week: instead of "watch", the account is judged
--      on its last 6 posts that are 2+ days old (within 21 days). 3 of 6 under
--      10 views -> collapsing (established accounts; younger ones -> watch),
--      2 of 6 or median under half its 28-day median -> watch, otherwise
--      healthy. Fewer than 4 such posts -> the new grey "too few posts".
--   4. Instagram and Facebook are judged on their own posts only: a "watch"
--      or "collapsing" that rested on "below similar accounts" stands only if
--      the account is also down against itself. Facebook does NOT copy its
--      Instagram twin (Garreth: the two get banned independently).
--
-- The automatic pause (src/server/auto-holds.ts) stays strict on purpose: 3
-- zeros, or TikTok held back all 3 of the last 3 posts (75% right).
--
-- Unchanged: the output columns, so the app, the scheduler config view and
-- the review view need nothing. scheduler_health_policy has no row for
-- "too few posts", so such an account is not capped (the join is a LEFT JOIN).
--
-- How: same pattern as 20261123125828_health_zero_streak_collapsing.sql. The
-- cached copy is rebuilt from the definition the database holds, each edit
-- checked to land the expected number of times, then swapped in.

do $$
declare
  d text;
  p text;
  n int;
  tt_ok constant text := '(ARRAY[''watch''::text, ''healthy''::text])';
  tt_new constant text := '(ARRAY[''watch''::text, ''healthy''::text, ''too few posts''::text])';
  own5 constant text :=
    'scored.platform = ''tiktok''::text AND scored.own5_n >= 5 AND scored.own_base_n >= 6 AND scored.own_base_med >= 30::double precision AND scored.own5_best::double precision < (0.5::double precision * scored.own_base_med)';
  -- {anchor, replacement, times the anchor must occur}
  edits text[][] := array[
    -- 1-3. the held-back flag rides along with every post (TikTok only)
    array['''tiktok''::text AS pf',
          '''tiktok''::text AS pf,' || E'\n' ||
          '            COALESCE((tt_post_performance.raw_payload ->> ''is_nff_or_nr''::text) = ''true''::text, false) AS held',
          '1'],
    array['''instagram''::text AS text', '''instagram''::text AS text,' || E'\n' || '            false AS held', '1'],
    array['''facebook''::text AS text', '''facebook''::text AS text,' || E'\n' || '            false AS held', '1'],
    -- 4. ranking: newest-first among all posts (as before), among posts read
    --    12h+ after going up, and among posts 2+ days old
    array['            p.views,' || E'\n' ||
          '            row_number() OVER (PARTITION BY a.geelark_profile ORDER BY p.posted_at DESC) AS rn',
          '            p.views,' || E'\n' ||
          '            p.held,' || E'\n' ||
          '            p.posted_at <= (now() - ''12:00:00''::interval) AS read12,' || E'\n' ||
          '            p.posted_at <= (now() - ''48:00:00''::interval) AS mat48,' || E'\n' ||
          '            p.posted_at <= (now() - ''48:00:00''::interval) AND p.posted_at >= (now() - ''21 days''::interval) AS mat21,' || E'\n' ||
          '            row_number() OVER (PARTITION BY a.geelark_profile ORDER BY p.posted_at DESC) AS rn,' || E'\n' ||
          '            row_number() OVER (PARTITION BY a.geelark_profile, (p.posted_at <= (now() - ''12:00:00''::interval)) ORDER BY p.posted_at DESC) AS rn12,' || E'\n' ||
          '            row_number() OVER (PARTITION BY a.geelark_profile, (p.posted_at <= (now() - ''48:00:00''::interval)) ORDER BY p.posted_at DESC) AS rn48',
          '1'],
    -- 5. the per-account summary the new rules read
    array['        ), base AS (',
          '        ), early AS (' || E'\n' ||
          '         SELECT ranked.geelark_profile,' || E'\n' ||
          '            count(*) FILTER (WHERE ranked.read12 AND ranked.rn12 <= 3)::integer AS low_n3,' || E'\n' ||
          '            count(*) FILTER (WHERE ranked.read12 AND ranked.rn12 <= 3 AND ranked.views <= 10)::integer AS low_3,' || E'\n' ||
          '            count(*) FILTER (WHERE ranked.rn <= 3 AND ranked.held)::integer AS held_3,' || E'\n' ||
          '            count(*) FILTER (WHERE ranked.mat21 AND ranked.rn48 <= 6)::integer AS last6_n,' || E'\n' ||
          '            count(*) FILTER (WHERE ranked.mat21 AND ranked.rn48 <= 6 AND ranked.views <= 10)::integer AS last6_low,' || E'\n' ||
          '            percentile_cont(0.5::double precision) WITHIN GROUP (ORDER BY (ranked.views::double precision)) FILTER (WHERE ranked.mat21 AND ranked.rn48 <= 6) AS last6_med,' || E'\n' ||
          '            count(*) FILTER (WHERE ranked.mat48 AND ranked.rn48 <= 5)::integer AS own5_n,' || E'\n' ||
          '            max(ranked.views) FILTER (WHERE ranked.mat48 AND ranked.rn48 <= 5) AS own5_best,' || E'\n' ||
          '            count(*) FILTER (WHERE ranked.mat48 AND ranked.rn48 >= 6 AND ranked.rn48 <= 17)::integer AS own_base_n,' || E'\n' ||
          '            percentile_cont(0.5::double precision) WITHIN GROUP (ORDER BY (ranked.views::double precision)) FILTER (WHERE ranked.mat48 AND ranked.rn48 >= 6 AND ranked.rn48 <= 17) AS own_base_med' || E'\n' ||
          '           FROM ranked' || E'\n' ||
          '          GROUP BY ranked.geelark_profile' || E'\n' ||
          '        ), base AS (',
          '1'],
    -- 6-7. joined into base
    array['COALESCE(r.recent_zero_3, 0) AS recent_zero_3,',
          'COALESCE(r.recent_zero_3, 0) AS recent_zero_3,' || E'\n' ||
          '            COALESCE(x.low_n3, 0) AS low_n3,' || E'\n' ||
          '            COALESCE(x.low_3, 0) AS low_3,' || E'\n' ||
          '            COALESCE(x.held_3, 0) AS held_3,' || E'\n' ||
          '            COALESCE(x.last6_n, 0) AS last6_n,' || E'\n' ||
          '            COALESCE(x.last6_low, 0) AS last6_low,' || E'\n' ||
          '            x.last6_med,' || E'\n' ||
          '            COALESCE(x.own5_n, 0) AS own5_n,' || E'\n' ||
          '            x.own5_best,' || E'\n' ||
          '            COALESCE(x.own_base_n, 0) AS own_base_n,' || E'\n' ||
          '            x.own_base_med,',
          '1'],
    array['LEFT JOIN recent r ON r.geelark_profile = v.geelark_profile',
          'LEFT JOIN recent r ON r.geelark_profile = v.geelark_profile' || E'\n' ||
          '             LEFT JOIN early x ON x.geelark_profile = v.geelark_profile',
          '1'],
    -- 8. carried through scored
    array['base.recent_zero_3,',
          'base.recent_zero_3,' || E'\n' ||
          '            base.low_n3,' || E'\n' || '            base.low_3,' || E'\n' ||
          '            base.held_3,' || E'\n' || '            base.last6_n,' || E'\n' ||
          '            base.last6_low,' || E'\n' || '            base.last6_med,' || E'\n' ||
          '            base.own5_n,' || E'\n' || '            base.own5_best,' || E'\n' ||
          '            base.own_base_n,' || E'\n' || '            base.own_base_med,',
          '1'],
    -- 9. the old verdict becomes base_health_raw; a re-judging step
    --    (too few posts in the week; Instagram/Facebook on their own posts)
    --    produces base_health, and finalised reads it under the old name
    array['END AS base_health' || E'\n' || '           FROM base' || E'\n' || '        ), finalised AS (',
          'END AS base_health_raw' || E'\n' || '           FROM base' || E'\n' ||
          '        ), rejudged AS (' || E'\n' ||
          '         SELECT scored.*,' || E'\n' ||
          '                CASE' || E'\n' ||
          '                    WHEN scored.base_health_raw = ''watch''::text AND COALESCE(scored.mat_posts_7d, 0::bigint) < 4 THEN' || E'\n' ||
          '                    CASE' || E'\n' ||
          '                        WHEN scored.last6_n < 4 THEN ''too few posts''::text' || E'\n' ||
          '                        WHEN scored.last6_low::numeric >= (0.40 * scored.last6_n::numeric) AND scored.age_band = ''established''::text THEN ''collapsing''::text' || E'\n' ||
          '                        WHEN scored.last6_low::numeric >= (0.25 * scored.last6_n::numeric) THEN ''watch''::text' || E'\n' ||
          '                        WHEN scored.median_28d > 0::double precision AND COALESCE(scored.last6_med, 0::double precision) < (0.5::double precision * scored.median_28d) THEN ''watch''::text' || E'\n' ||
          '                        ELSE ''healthy''::text' || E'\n' ||
          '                    END' || E'\n' ||
          '                    WHEN scored.platform <> ''tiktok''::text AND (scored.base_health_raw = ANY (ARRAY[''watch''::text, ''collapsing''::text])) AND (scored.view_health = ANY (ARRAY[''watch''::text, ''muted''::text, ''ramping''::text])) AND scored.mat_posts_7d >= 4 THEN' || E'\n' ||
          '                    CASE' || E'\n' ||
          '                        WHEN COALESCE(scored.suppressed_share_7d, 0::numeric) >= 0.40 OR (scored.median_28d > 0::double precision AND COALESCE(scored.median_7d, 0::double precision) < (0.25::double precision * scored.median_28d)) THEN scored.base_health_raw' || E'\n' ||
          '                        WHEN COALESCE(scored.suppressed_share_7d, 0::numeric) >= 0.25 OR (scored.median_28d > 0::double precision AND COALESCE(scored.median_7d, 0::double precision) < (0.5::double precision * scored.median_28d)) THEN ''watch''::text' || E'\n' ||
          '                        ELSE ''healthy''::text' || E'\n' ||
          '                    END' || E'\n' ||
          '                    ELSE scored.base_health_raw' || E'\n' ||
          '                END AS base_health' || E'\n' ||
          '           FROM scored' || E'\n' ||
          '        ), finalised AS (',
          '1'],
    array['           FROM scored' || E'\n' || '        )' || E'\n' || ' SELECT',
          '           FROM rejudged scored' || E'\n' || '        )' || E'\n' || ' SELECT',
          '1'],
    -- 11. carried through finalised
    array['scored.recent_zero_3,',
          'scored.recent_zero_3,' || E'\n' ||
          '            scored.low_n3,' || E'\n' || '            scored.low_3,' || E'\n' ||
          '            scored.held_3,' || E'\n' || '            scored.last6_n,' || E'\n' ||
          '            scored.last6_low,' || E'\n' || '            scored.last6_med,' || E'\n' ||
          '            scored.own5_best,' || E'\n' || '            scored.own_base_med,',
          '1'],
    -- 12. the shortcut rules also lift "too few posts"
    array[tt_ok, tt_new, '4'],
    -- 13. "no post over 100 in the last 8" -> TikTok, best of last 5 under half its usual
    array['scored.recent_n >= 5 AND scored.recent_best <= 100', own5, '2'],
    -- 14. the early-warning flags, beside zero_streak
    array['AS zero_streak,',
          'AS zero_streak,' || E'\n' ||
          '            scored.platform = ''tiktok''::text AND scored.held_3 >= 2 AND (scored.base_health = ANY ' || tt_new || ') AS early_held,' || E'\n' ||
          '            scored.platform = ''tiktok''::text AND scored.low_n3 = 3 AND scored.low_3 = 3 AND (scored.base_health = ANY ' || tt_new || ') AS early_low,',
          '1'],
    -- 15. the verdict: right after the 3-zeros rule
    array['WHEN scored.recent_zero_3 >= 3 AND (scored.base_health = ANY ' || tt_new || ') THEN ''collapsing''::text',
          'WHEN scored.recent_zero_3 >= 3 AND (scored.base_health = ANY ' || tt_new || ') THEN ''collapsing''::text' || E'\n' ||
          '                    WHEN scored.platform = ''tiktok''::text AND (scored.held_3 >= 2 OR (scored.low_n3 = 3 AND scored.low_3 = 3)) AND (scored.base_health = ANY ' || tt_new || ') THEN ''collapsing''::text',
          '1'],
    -- 16-17. the reasons shown on the pill
    array['WHEN escalated THEN (''no post cleared 100 views in the last ''::text || recent_n) || '' posts''::text',
          'WHEN early_held THEN (''TikTok held back ''::text || held_3) || '' of the last 3 posts''::text' || E'\n' ||
          '            WHEN early_low THEN ''last 3 posts under 10 views''::text' || E'\n' ||
          '            WHEN escalated THEN ((''best of the last 5 posts got ''::text || own5_best) || '' views, under half its usual ''::text) || round(own_base_med::numeric)',
          '1'],
    array['WHEN COALESCE(suppressed_share_7d, 0::numeric) >= 0.40 THEN (round',
          'WHEN COALESCE(mat_posts_7d, 0::bigint) < 4 AND last6_n >= 4 AND last6_low::numeric >= (0.25 * last6_n::numeric) THEN (((last6_low || '' of the last ''::text) || last6_n) || '' posts under 10 views''::text)' || E'\n' ||
          '            WHEN COALESCE(mat_posts_7d, 0::bigint) < 4 AND last6_n >= 4 AND median_28d > 0::double precision AND COALESCE(last6_med, 0::double precision) < (0.5::double precision * median_28d) THEN ((''median of the last ''::text || last6_n) || '' posts down ''::text) || round((1::double precision - COALESCE(last6_med, 0::double precision) / median_28d) * 100::double precision) || ''% against its 28-day baseline''::text' || E'\n' ||
          '            WHEN COALESCE(suppressed_share_7d, 0::numeric) >= 0.40 THEN (round',
          '1'],
    -- 18. own-baseline reason from half, not a quarter, so an Instagram/Facebook
    --     "watch" names its own drop rather than "flagged by the classifier"
    array['WHEN median_28d > 0::double precision AND COALESCE(median_7d, 0::double precision) < (0.25::double precision * median_28d) THEN (''median views down ''',
          'WHEN median_28d > 0::double precision AND COALESCE(median_7d, 0::double precision) < (0.5::double precision * median_28d) THEN (''median views down ''',
          '1']
  ];
  i int;
begin
  d := rtrim(pg_get_viewdef('cache.v_account_health_v3'::regclass, true), E'; \n');

  if position('early_held' in d) > 0 then
    raise exception 'cache.v_account_health_v3 already has the early-warning rules';
  end if;

  for i in 1 .. array_length(edits, 1) loop
    n := (length(d) - length(replace(d, edits[i][1], ''))) / length(edits[i][1]);
    if n <> edits[i][3]::int then
      raise exception 'edit % expected its anchor % times, found %: %', i, edits[i][3], n, edits[i][1];
    end if;
    d := replace(d, edits[i][1], edits[i][2]);
  end loop;

  execute 'create materialized view cache.v_account_health_v3_new as ' || d;
  execute 'create unique index v_account_health_v3_key_new on cache.v_account_health_v3_new (id)';
  execute 'revoke all on cache.v_account_health_v3_new from anon, authenticated';
  execute 'grant select on cache.v_account_health_v3_new to service_role';

  p := rtrim(pg_get_viewdef('public.v_account_health_v3'::regclass, true), E'; \n');
  if position('FROM cache.v_account_health_v3' in p) = 0 then
    raise exception 'public.v_account_health_v3 no longer reads cache.v_account_health_v3';
  end if;
  -- the stored definition already carries its own alias
  -- ("FROM cache.v_account_health_v3 v_account_health_v3"), so swap only the name
  p := replace(p, 'FROM cache.v_account_health_v3', 'FROM cache.v_account_health_v3_new');
  execute 'create or replace view public.v_account_health_v3 as ' || p;

  execute 'drop materialized view cache.v_account_health_v3';
  execute 'alter materialized view cache.v_account_health_v3_new rename to v_account_health_v3';
  execute 'alter index cache.v_account_health_v3_key_new rename to v_account_health_v3_key';
end
$$;
