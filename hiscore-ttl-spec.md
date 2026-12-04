# Hi-score retention: a 7-day rolling window

Implemented in `scoretable.ts`, `types/score.ts` and `scoretable.test.ts`.

Approach: record the write time in each member as `at`, drop expired members on
read, and prune them on write. Roughly thirty lines in `scoretable.ts`, one
optional field on `ScoreData`, and tests. No API shape, key name or response
change.

Why not a TTL on the key: Redis expiration is per key, and one game type's whole
leaderboard is a single sorted set. A key TTL can only drop all scores or none,
so it cannot express a rolling window. Details below.

## Goal

A hi-score stops being listed, liked or replayed 7 days after it was submitted.
The leaderboard becomes a rolling window of recent scores and storage stays
bounded to the retained count.

## External contract (must not change)

| Surface | Contract |
| --- | --- |
| `POST /api/hiscore?ruletype=<type>&id=<player>` | form post, 302 to `/leaderboard.html` |
| `GET /api/rank?ruletype=<type>` | JSON array of `{name, likes, id, score}` |
| `GET /api/rank?ruletype=all` | JSON object keyed by rule type, same rows |
| `GET /api/summary` | `{hiscores, topPlayers, recentMatches}`, same row shape |
| `GET /api/rank/<id>?ruletype=<type>` | 302 to the replay URL, or 400 for an unknown id |
| `PUT /api/rank/<id>?ruletype=<type>` | 200, like counted, body ignored |

Row order (highest first), row count (up to the retained count) and field names
stay as they are. The visible change is that older rows disappear — and, since
rows written before the deploy have no write time, the boards start empty and
refill as people play.

One detail worth stating because expiry makes it reachable more often: today an
unknown id makes `ScoreTable.get` dereference `undefined` and throw, which
`api/rank/[id].ts` catches and turns into `400 Invalid ruletype` with a CORS
body. The unused `notFound` constant on `ScoreTable` is not wired into that
route (only `shortener.ts` uses its own copy). An expired id behaves exactly
like an unknown one: `400`, same body. Changing that to a redirect to
`notfound.html` is a separate decision and out of scope here.

## Storage today

From `src/services/scoretable.ts` and `src/pages/api/hiscore.ts`:

- One sorted set per rule type, key `hiscore<ruletype>`, exactly one key per type.
- Each member is the JSON `ScoreData` `{name, score, data, likes, id}`. `data` is
  the posted form body, which the replay redirect hands back to the game.
- The sorted-set score is `rawScore + (Date.now() - Date("2024")) / Date("2024")`,
  a sub-unit tiebreaker (about 0.054 today) so equal scores keep submission
  order. It is not a timestamp: a higher raw score always outranks it, so no
  usable write time can be recovered from it.
- `add` writes the member, then `trim` removes all but the top 10 (60 for sagu)
  by rank.
- Reads are one `zrange 0..retainCount-1`, reversed. `topTenMulti` pipelines the
  same read per rule type.
- Nothing has a TTL. `likes` live inside the member, so they already have the
  score's lifetime — there is no separate counter to clean up.

## Why a key TTL does not work

`EXPIRE hiscore<ruletype>` is all-or-nothing for the whole board:

- Set once: every score on the board vanishes at the same deadline, including
  ones submitted a minute earlier, then the board refills.
- Refreshed on every write: a busy game type never expires, so old scores last
  forever — the current problem — while a quiet one loses everything.

Sorted sets have no per-member expiry, so the time has to live in the member (or
in the key name, which is the rejected alternative at the end).

## The design

### The record

```
before: { name, score, data, likes, id }
after:  { name, score, data, likes, id, at }
```

`at` is the server time of the write in epoch milliseconds. It is set in
`ScoreTable.add` from the injected clock, never taken from the request, so a
client cannot extend its own window by posting a timestamp. It stays optional on
`ScoreData` (`at?: number`) because rows written before the deploy do not have
it, and those rows are expired (see Legacy rows).

### Constants and clock

- `RETENTION_MS = 7 * 24 * 60 * 60 * 1000`, one named constant.
- A second constructor argument, `now = () => Date.now()`, so tests move time
  without fake timers and every existing `new ScoreTable(kv)` call site keeps
  working unchanged.

### One predicate, used everywhere

A private helper decides liveness for a member:

- `isLive(row)` is true when `row.at` is a finite number and
  `row.at >= this.now() - RETENTION_MS`; a row with no `at` is expired.

`>=` rather than `>` keeps the window exactly 7 days wide and makes the boundary
test deterministic: a row written at `t` is listed until `t + RETENTION_MS`.

Every path that can expose or act on a score goes through this predicate, so
there is only one definition of "expired" to keep consistent.

### `add`

Order is: build the record with `at: this.now()`, `zadd`, **prune expired**,
`trim`. The order is load-bearing.

`trim` drops the lowest-ranked members above the retained count. If an expired
high score is still in the set, it occupies a slot, so a fresh low score added
to a full board would be the one trimmed away — the prune-then-trim order means
expired rows are removed first and the fresh score keeps its place. Pruning
after `trim` would lose the entry that had just been accepted.

Admission stays as simple as it is today: there is no check before the write.
The member is written, expired rows are dropped, and `trim` removes everything
outside the top N. So the rule is exactly "in the top N it stays, otherwise it is
gone", and "old `at` gets trimmed" is the prune. A pre-check against the lowest
stored score would save one write but cost a read and a second code path for a
rule `trim` already enforces.

`add` still returns whatever `trim` returns, as today, so no caller changes.

### Pruning

`pruneExpired(ruletype)` reads every member with one `zrange 0..-1`, keeps those
that fail `isLive`, and removes them with a single `zrem`. The set only ever
holds the retained count (10, or 60 for sagu), so this full read is bounded and
cheap; it is not a scan of history.

The `zrem` call is skipped when the expired list is empty, because `zrem` with
no members is an error rather than a no-op.

Pruning is best-effort and idempotent. It is not required for correctness of the
output — the read filter already hides expired rows — it exists so expired
entries stop consuming slots and so storage shrinks as games are played.

### Reads

- `topTen`: same `zrange` window, same `reverse`, then `filter(isLive)` before
  the existing map. Filtering preserves order, so ranking is untouched.
- `topTenMulti`: the same filter inside the existing per-rule-type loop, so
  `all` and `summary` cannot drift from the single-type route.
- `getById`: adds `at` to the object it already reconstructs field by field
  (needed so `like` can round-trip it), then filters with `isLive` before
  `.find(id)`.
- `get`: inherits the filter, so an expired id throws exactly as an unknown id
  does today and the route answers `400` — no new branch.
- `like`: unchanged except that `getById` now returns `at`. The existing
  `zrem`-then-`zadd` of the same object carries `at` through, so a like neither
  resets the window nor extends it. A like on an expired id finds nothing and
  returns 0, which the route already answers with `200`.

### Why the read filter cannot hide a live row

The filter runs after slicing ranks `0..retainCount-1`. That would be wrong if
the set could hold more members than the window. It cannot: `trim` is the only
writer of the retained count and it runs on every `add`, so the set is at most
10 (or 60) members and one `zrange` returns all of them. Expired rows therefore
cost visibility only by being filtered out, never by pushing a live row past the
slice.

### Legacy rows

Rows written before the deploy have no `at`, and the rule is that they are
expired: `isLive` requires a finite `at` inside the window. So every board is
empty at the moment of the deploy and refills as people play.

That is one less constant and no fallback, and it needs no backfill and no
migration script. The cost is a visible reset of the boards at deploy, which is
the honest reading of a change that starts a new retention window.

The old rows are still in the set until something prunes them. The first `add`
for a rule type prunes them, since they fail `isLive`, so they occupy a slot
only until that game type sees its next submission; the prune-then-trim order
means they can never push a fresh row out.

### What does not change

- Keys: `hiscore<ruletype>`, unchanged. No new keys, no migration, no deletion
  of anything.
- Retained counts (10, sagu 60), one constant used by both `trim` and the
  reads, and the tiebreaker added to the sorted-set score.
- `mockkv.ts`: it already adapts `zrange`, `zrem` and `zremrangebyrank`; no new
  commands are used, so the test adapter does not grow.
- Routes, status codes, response shapes, cache headers, CORS.
- The `data` blob and therefore every replay link for a live score.
- `at` never reaches a client: `topTen` and `topTenMulti` map just
  `{name, likes, id, score}`, and `get` reads only `data`.

### Cost

Reads cost the same number of round trips (one, or one pipeline) and filter in
memory. A submission costs one extra read and one extra write, once per finished
game. No cron, no background job, no TTL to refresh, no extra key.

## Edge cases

- **Boundary**: a row written at `t` is live through `t + RETENTION_MS` and
  expired one millisecond later. `cutoff` is computed per call rather than
  stored, so clock skew between edge instances only shifts the boundary by the
  skew, never permanently.
- **Re-submitting the same game after expiry**: `api/hiscore` dedupes a posted
  `state` against `topTen`, and `topTen` now hides expired rows, so the same
  state can be added again once its old row has aged out. That is the intended
  reading of "rolling window": the score is no longer on the board, so posting
  it again is a new entry. A legacy row without `at` is hidden the same way, so
  its state can be posted again and the stale row is pruned on that write.
- **Re-submitting a live game**: unchanged. The state is still found and nothing
  is added.
- **Expired row above a fresh one**: covered by prune-then-trim in `add`.
- **Like does not refresh**: a like re-adds the same object with the same `at`,
  so a score cannot be kept alive indefinitely by liking it.
- **Concurrent writes**: prune is idempotent and removing an already-removed
  member is a no-op. Two submissions racing can still trim each other, exactly
  as they can today; expiry does not widen that window.
- **Replay data goes with the row**: a hi-score's replay blob is the member's
  `data` field, not a separate object, so `zrem` and `zremrangebyrank` delete it
  together with the name, likes and id. A bookmarked `/api/rank/<id>` link stops
  resolving once its score expires (`400`, as for an unknown id) and that
  replay is gone with no copy to restore it from. The shortener store
  (`urlkey<n>`) is a different key space that this change never touches, so
  short links minted through `/api/shorten` keep working indefinitely.
- **Quiet game type**: its rows stay in the key until someone writes to it, but
  they are hidden once expired. Storage is already bounded by the retained
  count, so nothing grows. Physically deleting the key is optional and not
  needed for the contract.
- **Sagu**: 60 retained rows, same predicate, no special case.
- **Time zone**: `at` is epoch milliseconds, so there is no local-time or DST
  question, unlike a date-bucketed design.

## Verify

- Add a score, assert it is listed; move the clock to `+RETENTION_MS`, assert
  it is still listed; one millisecond later assert `topTen` and `topTenMulti`
  omit it, `getById` returns undefined, `like` returns 0, and `get` throws.
- A row with no `at` is not listed, `getById` returns undefined, and the next
  `add` for that rule type prunes it.
- An expired high score in a full set does not displace a fresh low score
  (prune before trim).
- `like` on a live score keeps it live and keeps its `at`.
- `topTen` and `topTenMulti` agree row-for-row for the same rule type.
- `api.hiscore`, `api.rank.*` and `api.summary` keep their assertions on status
  codes and response shape; the only likely test edits are a clock stub and any
  fixture that needs an `at`.
- `yarn test` and `yarn lint`.

## Rollout

1. One commit: `at?: number` on `ScoreData`, the service changes, the tests.
2. The deploy empties every existing board; they refill as games finish.
   Rows without `at` are pruned by the next submission for their rule type,
   or stay hidden and inert if that game type is never played again.
3. Nothing to run against KV: no backfill, no key rename, no TTL to set.
4. Nothing to remove afterwards: there is no legacy constant.

## Decisions

| Decision | Choice |
| --- | --- |
| Mechanism | Write time in the member, filtered on read, pruned on write |
| Field | `at?: number`, epoch ms, server clock only |
| Window | `RETENTION_MS`, 7 days, one constant |
| Boundary | Live while `at >= now - RETENTION_MS` |
| Keys | Unchanged, `hiscore<ruletype>` |
| Retention count | Unchanged (10, sagu 60), one value for both `trim` and reads |
| Expired row on read | Simply absent from the list |
| Expired or unknown id, `GET /api/rank/<id>` | `400 Invalid ruletype`, as today |
| Expired or unknown id, `PUT` like | `200`, count unchanged, as today |
| Legacy rows without `at` | Expired: no finite `at` means not live |
| New field visible to clients | No, mapped out on read |
| Cache headers | Unchanged; expiry appears within the existing 60–120s |
| Replay blob after expiry | Deleted with the member, no copy kept |
| Boards at deploy | Empty, refilled as people play |
| Migration | None |
| Sweep / cron | None |
| File churn | `scoretable.ts`, `types/score.ts`, scoretable and hiscore tests |

## Accepted consequence

`trim` keeps exactly the retained count, so rows outside the top 10 were dropped
when they arrived, not aged out. Once scores start expiring, a quiet game type
therefore shows fewer than 10 rows until people play again: the board is the
survivors of the current window, not a back-filled top 10. That is the intended
result of keeping the admission rule identical to today's — in the top N or
gone — and it means no reservoir, no separate storage cap and no extra
constants. Storage stays bounded by the retained count.

## Not chosen

- **Key TTL, fixed or sliding**: cannot drop individual scores; see above.
- **Prune only on write, no read filter**: the smallest diff, but a game type
  nobody plays keeps serving week-old scores forever because nothing triggers
  the prune.
- **Scheduled sweep** (cron calling `zrem`): works, but adds a schedule, an auth
  surface and a job to monitor for something the read filter gives for free.
  Still the escape hatch if stale rows must be physically gone, not merely
  hidden.
- **Daily bucket keys with `expire`**: KV deletes the data itself, at the cost of
  merging 7 keys per read, scores in `withScores` (which `mockkv.ts` currently
  discards), cross-bucket tie ordering, a day-granular (6–7 day) window, and
  handling the existing single key.
- **Day encoded in the sorted-set score**: the score stops meaning the score,
  reads become range queries, and the tiebreaker behaviour changes.
