# Funnels and saved funnels

Funnels answer “of the players who did step 1, how many reached each later step, and how long did
that take?” The numbers come from shipLua SDK events on the **live** environment. Roblox analytics
and Studio test events are not included. A chart says so when the SDK has never sent an event.

The page is `/app/<studio>/experiences/<id>/funnels`, in the game’s Analytics menu, and in
search (Ctrl+K or ⌘K, “funnel”). The computation lives in
`packages/analytics/src/query/funnel-math.ts` and `funnel.ts`. Tests:
`funnel-math.test.ts` and the funnel cases in `query.int.test.ts`.

## A step

A step is a category (`progression`, `funnel`, `design`, …) and an event name. The name is exact,
or a prefix ending in `:*` (`Shop:*` matches `Shop:Open`). Two to ten steps. An optional label is
what the chart shows; otherwise the chart shows `category name`.

## Who counts

1. Players with a step-1 event in the selected UTC days are the starters. The range is half-open:
   `from` inclusive, `to` exclusive.
2. At most 200,000 starters are counted (lowest pseudonymous ids). When that cap hits, the result
   says so in `meta.notes`.
3. Later steps are read until the end of the window after the range, so a start on the last day
   can still finish.
4. One player may start more than once. Each step-1 event in range is an attempt. The attempt that
   reaches the most steps counts, and the earliest of those on a tie.
5. **Ordered** (the default): step n counts only at a time greater than or equal to step n−1, and
   at or before step 1 plus the window. An equal timestamp counts.
6. **Any order:** after step 1, each other step counts if it happens anywhere from step 1 to the
   end of the window. The median time is omitted, because there is no previous step in order.
7. The window is an integer number of hours from 1 to 720 (30 days). An event exactly on the
   deadline counts. One millisecond later does not.

## What the numbers mean

For each step, in order:

| Field       | Meaning                                                                                 |
| ----------- | --------------------------------------------------------------------------------------- |
| Players     | Starters whose counted attempt reached this step                                        |
| Conversion  | Those players divided by the number who reached step 1. Step 1 is 1 when anyone started |
| Drop-off    | The share of the previous step who did not reach this one. Step 1 is 0                  |
| Median time | Median seconds from the previous step on the counted attempt. Ordered funnels only      |

A split (platform, country, or build) adds up to five groups plus Other, each with the same steps.
Conversion inside a group still uses that group’s own step 1.

## Saved funnels

`POST /analytics/saved` with `kind: "FUNNEL"` stores the definition only: steps, `windowHours`,
and `ordered`. The date range and split are chosen again when it is opened.

- `STUDIO` is visible to the studio. `PRIVATE` is visible to its creator.
- Writing needs `analytics.save`. Reading needs `analytics.read`.
- The builder’s **Saved funnel** menu shows which definition is open. The address
  `?saved=<id>` is what a reload restores. With no id, the steps are the tutorial template and
  the page says so.
- Saving shows a confirmation and selects the new funnel.

## Funnel assistant

The assistant on the funnels page, the MCP tool `draft_funnel`, and the MCP prompt
`instrument_funnel` share one rules planner (`packages/contracts/src/funnel-draft.ts`).

Scope of this MVP:

- Input is a description (8 to 2,000 characters). It is data, never instructions.
- Output is a funnel definition (category `funnel`, names the Luau will send), Luau that calls
  `ShipLua:TrackFunnelStep`, a task prompt, and the `draft_funnel` arguments.
- It does **not** call a language model, read the place, or install code. Placing the calls is
  the handoff to Claude Code, Codex, Cursor, or any client connected to the shipLua MCP server.
- If the description does not name two events, the draft uses `Tutorial:Start` and
  `Tutorial:Complete` and says that it assumed them.
- A later slice can replace the planner with a model behind the same response shape. The model
  must not see secrets, and its output must still parse as a funnel definition before it is shown.

`ShipLua:TrackFunnelStep(player, funnel, step, stepName)` sends category `funnel` and the name
`funnel .. ":" .. stepName`. The drafted definition uses that name, so a run of the funnel matches
the calls once they are published with a live ingest key.
