# Collab Whiteboard

A real-time collaborative whiteboard built as a portfolio project: multiple people draw on the same canvas and see each other's strokes appear live, with no auth wall and no page reloads needed to stay in sync.

**Status:** All 7 core features are built and verified end-to-end — shared drawing, multiplayer cursors, shape tools, a live presence indicator, persistence, local undo/redo, and a room create/join/share flow. See [Roadmap](#roadmap) for the checklist and [Known limitations](#known-limitations) for what's deliberately out of scope.

## Tech stack

- **Frontend:** React + TypeScript + Vite
- **Styling:** Tailwind CSS v4
- **Canvas:** HTML5 Canvas API + [perfect-freehand](https://github.com/steveruizok/perfect-freehand) for pressure-tapered ink strokes
- **Real-time sync:** [Supabase](https://supabase.com) — Postgres for persisted board state (Realtime Postgres Changes for live sync), Broadcast for ephemeral cursor positions, Presence for the online/offline member list
- **Routing:** react-router-dom (URL is the room/board id)
- **Deployment target:** Vercel (frontend) + Supabase (backend/db)

## Architecture

```
src/
  lib/
    supabase.ts       # single shared Supabase client
    identity.ts        # stable anonymous per-browser identity (id/name/color)
  features/
    canvas/             # feature 1: drawing
      types.ts
      hooks/
        useStrokes.ts    # load + live-sync + persist strokes for a board
        useCanvasSize.ts # devicePixelRatio-aware canvas sizing
      components/
        Whiteboard.tsx   # feature container: toolbar + canvas + status
        CanvasBoard.tsx  # <canvas>, pointer handling, render loop
        Toolbar.tsx
        ConnectionBadge.tsx
      utils/
        drawing.ts       # perfect-freehand -> canvas fill
    presence/            # feature 2 + feature 4: cursors and who's online
      hooks/
        useCursors.ts       # broadcast + receive live cursor positions
        usePresenceList.ts  # Supabase Presence: who's currently viewing
      components/
        CursorOverlay.tsx
        PresenceStack.tsx   # header avatar stack
    shapes/              # feature 3: rectangle/circle/line/sticky notes
      types.ts
      constants.ts       # default sizes, sticky note color
      hooks/
        useShapes.ts     # load + live-sync + persist shapes (last-write-wins)
      components/
        ShapeLayer.tsx   # SVG layer hosting every shape
        ShapeNode.tsx    # one shape: render + drag + text edit
    history/             # feature 6: local undo/redo
      hooks/
        useUndoRedo.ts   # generic command-pattern undo/redo stack
      components/
        UndoRedoButtons.tsx
    rooms/               # feature 7: board creation, joining, sharing
      hooks/useEnsureBoard.ts
      utils/id.ts         # board id generation + parsing a pasted link/code
      components/
        ShareButton.tsx
  pages/
    HomePage.tsx         # "/" -- create a board or join one by code/link
    BoardPage.tsx         # "/board/:boardId"
supabase/
  schema.sql              # run this in the Supabase SQL editor (fresh setup)
  migrations/
    0001_delete_policies.sql  # run this too if you set up before feature 6
```

Code is organized by feature, not by file type — everything a feature needs (its types, hooks, components, utils) lives together under `features/<name>`, so a feature can mostly be understood and modified without jumping across unrelated folders.

## Why Supabase Realtime

The brief called for Broadcast for cursors and Postgres for persisted state, and that split turned out to fit the two feature shapes well:

- **Strokes/shapes are state that must survive a refresh.** They live in Postgres tables (`boards`, `strokes`, `shapes`), and clients subscribe to **Postgres Changes** (`supabase.channel(...).on('postgres_changes', ...)`) to hear about new rows in real time. This gives persistence and live sync from the *same* write — insert a row once, everyone (including a client that reconnects later) eventually sees it.
- **Cursor positions are the opposite: high-frequency and disposable.** Nobody needs a cursor's position from 3 seconds ago, and writing 10-20 rows/sec/user to Postgres just to broadcast ephemeral coordinates would be wasteful and would blow through the free tier fast. That's what Supabase **Broadcast** is for — a pure pub/sub message on a channel, no database write at all (`useCursors.ts`).
- **"Who's online" is neither of those** — it's not data that needs to persist (nobody's presence history matters after they leave), but it also isn't a simple stream of messages the way cursor coordinates are; it's *membership*, with a join and a leave. That's exactly what Supabase **Presence** is for (`usePresenceList.ts`): the realtime server itself tracks each channel's membership and fires sync/leave events automatically when a socket disconnects, so there's no heartbeat or timeout logic to write by hand the way the cursor layer needs.

Supabase was chosen over rolling a custom WebSocket server because it collapses "database," "real-time transport," and "auth" into one hosted service with a generous free tier — appropriate for a portfolio project where the interesting engineering is in the sync logic, not in operating infrastructure.

## How sync works

### Optimistic updates + reconciliation

Drawing a stroke updates local state immediately (`mergeStrokes` runs synchronously before the network call), so the ink appears with zero latency. The insert is then sent to Supabase in the background:

- **On success**, nothing visually changes — the eventual realtime echo of our own insert (or a later resync) just overwrites the stroke with itself, since `mergeStrokes` dedupes by id.
- **On failure**, the stroke is removed from local state (`useStrokes.ts`, `addStroke`) — the optimistic update is rolled back rather than leaving a stroke on screen that doesn't exist anywhere else.

### Conflict resolution: why strokes don't need any

Strokes are **append-only** — drawing creates a new row; nothing ever edits or deletes one. That sidesteps the classic "two users editing the same object" race entirely for this feature: two people drawing at the same instant just produces two independent rows, no merge required.

That tradeoff doesn't hold for shapes/sticky notes (feature 3, `useShapes.ts`), which ARE mutated in place — dragging a rectangle or editing a note's text updates an *existing* row, and two people can act on the same shape at once. Shapes use plain **last-write-wins** instead: every write stamps `updated_at`/`updated_by`, and every client just renders whatever a `postgres_changes` INSERT-or-UPDATE event delivers, overwriting its local copy unconditionally. If two drags race, one silently overwrites the other with no merge and no trace of the loser's intermediate position. That's a deliberate simplification, not an oversight — a real merge strategy (e.g. locking a shape while dragged, or CRDT-style position merging) is out of scope for a portfolio project, and is called out in [Known limitations](#known-limitations).

### Reconnect recovery

Supabase's realtime client automatically reconnects its websocket and rejoins subscribed channels after a drop. The subscription callback in `useStrokes.ts` fires `'SUBSCRIBED'` both on the **initial** subscribe and on every **automatic rejoin** after a reconnect — and a full `resync()` (re-fetch all strokes for the board) runs every time that happens, not just once:

```ts
.subscribe((subStatus) => {
  if (subStatus === 'SUBSCRIBED') {
    setStatus('connected')
    resync() // re-fetch on first subscribe AND every reconnect
  }
  // ...
})
```

This means any strokes inserted by other clients *while this client was offline* get picked up by the resync's `SELECT`, with no separate "gap detection" logic needed — reconnect recovery falls out of reusing the same code path as the initial load. The `ConnectionBadge` in the header reflects live/connecting/reconnecting status so the user isn't left guessing.

### High-fidelity, low-overhead drawing input

`pointermove` can fire 100+ times/second — far more than React or the canvas need to re-render. Raw points are buffered in a ref and flushed into state once per animation frame (`CanvasBoard.tsx`), capping re-renders at display refresh rate. To avoid losing precision from that batching, each flush uses [`getCoalescedEvents()`](https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/getCoalescedEvents) to pull every raw OS-level sample the browser batched since the last event, not just the latest one — so fast strokes still render with sharp corners instead of visibly-interpolated segments.

### Cursor throttling and cleanup

Cursors take the opposite approach from strokes on purpose: a plain time-based throttle (`useCursors.ts`, `SEND_INTERVAL_MS`) that *drops* intermediate positions rather than batching and preserving every one. Strokes need every point to draw an accurate path; cursors only need to *look* smooth, and the eye can't tell the difference between 25 real positions/sec and 100 — so dropping the extra 75% of events is free performance with no visible cost. The receiving side leans on the same idea: each cursor's `<div>` gets a short CSS `transition-transform`, so the browser interpolates between the throttled positions instead of the UI visibly "stepping."

A cursor needs to disappear when its owner leaves, not just stop moving. Two mechanisms cover that:

1. **Explicit leave events**, broadcast on `pointerleave` (mouse exits the canvas) and on unmount (navigating away/closing the tab) — the common cases, and instant.
2. **A stale-cursor sweep** (`STALE_TIMEOUT_MS`, checked every few seconds) for the cases that skip a clean unmount entirely — a crashed tab or a laptop put to sleep mid-hover. Belt-and-suspenders: the explicit event handles the 99% case immediately, the sweep guarantees the other 1% doesn't leave a ghost cursor on screen forever.

Cursor channels (`board-cursors:<id>`) are separate from the stroke channel (`board-strokes:<id>`) for clarity of concern — Broadcast vs. Postgres Changes are different mechanisms doing different jobs — but Supabase's realtime client multiplexes every channel a client subscribes to over one shared websocket, so this doesn't cost a second connection.

### Shapes: DOM overlay, not canvas pixels

Strokes render as pixels on the drawing `<canvas>` because they never need to be individually selected or moved again once drawn. Shapes are the opposite -- every rectangle, circle, line, and sticky note needs to stay independently draggable and (for notes) editable, which pixels on a canvas fundamentally can't offer: there's no such thing as "the DOM node for this pixel region." So shapes render as real SVG elements (`ShapeLayer.tsx`, one `<svg>` overlay sitting on top of the canvas) -- `<rect>`, `<ellipse>`, `<line>`, and a `<foreignObject>` wrapping a plain HTML `<textarea>` for notes -- each with its own hit-testing and event handlers, which is what makes drag-to-move and double-click-to-edit possible at all.

Getting shapes and the canvas to cooperate for hit-testing needed one deliberate CSS trick: the `<svg>` root has `pointer-events: none`, so a click on empty space falls straight through to the canvas underneath (letting the active tool handle it), while each individual shape element explicitly sets `pointer-events: all`, which locally overrides the parent and makes just that shape clickable. That's also why there's no dedicated "select" tool -- clicking a shape always grabs it (its element intercepts the click before the canvas ever sees it), and clicking anywhere else always does whatever the active tool does.

Shape creation is deliberately click-to-place at a fixed default size rather than click-drag-to-size (see `features/shapes/constants.ts`) -- one gesture instead of two, and resizing after placement is out of scope for v1. Lines are the one exception, drawn start-to-end via drag, since a fixed-length line dropped at a point isn't useful. Position updates are optimistic-locally-only during a drag: moving a shape re-renders instantly for the person dragging it, but the Postgres `UPDATE` (and so what other clients see) only fires once, on drag-end -- unlike cursors, a shape's position doesn't broadcast live mid-drag. That's a real, intentional scope cut (see [Known limitations](#known-limitations)), not an oversight.

### Two real bugs this surfaced (and why they're worth knowing about)

Both were caught by testing the actual gesture end-to-end, not just reading the code:

1. **A focus race on freshly-created sticky notes.** Placing a note was meant to immediately focus its textarea (via the `autoFocus` prop) so it's typeable right away. In practice, the note's creation was itself triggered by a `mousedown` -- and focusing an element synchronously *during* mousedown handling gets silently reverted the instant the matching `mouseup` finishes: the browser reasserts focus toward the original press target once the full native click gesture completes, because focus changed mid-gesture. The fix (`ShapeNode.tsx`) was to stop relying on `autoFocus` and instead call `.focus()` from a `useEffect` deferred with `setTimeout(..., 0)`, so it runs on a fresh task *after* the click has fully finished dispatching, not in the middle of it. This is a documented, general browser/React gotcha, not specific to this codebase -- worth recognizing on sight.
2. **Clicking away while editing simultaneously created a new shape.** With a shape tool still selected, the first click meant to just dismiss an open note's edit box would *also* land on the canvas and place a brand new shape, because both were listening to the same click. Fixed with a capture-phase handler on the board's wrapper (`Whiteboard.tsx`, `handlePointerDownCapture`) that, while a note is being edited, intercepts the first outside click, blurs the note (committing its text), and stops the event from reaching the canvas or any shape underneath -- so exiting an edit and performing a new action are cleanly two separate clicks, not one click doing both by accident.

### Presence: membership, not messages

Cursor positions (Broadcast) and strokes/shapes (Postgres Changes) both boil down to "a stream of events arrives, do something with each one." Presence (`usePresenceList.ts`) is a different shape of problem -- knowing the *current set* of people viewing a board, which needs a join AND a leave, and needs to stay correct even when a leave is never explicitly announced (a crashed tab can't send a goodbye message). Supabase's Presence feature handles this at the realtime-server level: each client calls `channel.track(metadata)` once subscribed, the server maintains the authoritative membership list for that channel, and every client's `'sync'` event fires with the full current list whenever it changes -- including automatically removing an entry the instant that client's websocket disconnects, with no timeout window to wait out (contrast with cursors' explicit-leave-plus-safety-sweep in `useCursors.ts`, which needs that fallback specifically because Broadcast has no concept of "this sender is gone").

One consequence worth knowing: presence (like the rest of this app's identity) is keyed by the anonymous per-browser id from `lib/identity.ts`, not per-tab. Two tabs open to the same board in the same browser share one identity and appear as a single presence entry -- correct given there's no auth, but worth being explicit about rather than letting someone discover it as a surprise.

### Local undo/redo: a command stack, and why undo needed a new RLS policy

`useUndoRedo.ts` is a small, generic command-pattern stack: every undoable action pushes `{ undo, redo }` closures, `undo()` pops one and calls `.undo()` (moving it to the redo stack), `redo()` does the mirror image. `Whiteboard.tsx` wires four action types into it -- draw a stroke, place a shape, drag a shape, edit a note's text -- each knowing how to reverse and re-apply itself:

```ts
addStroke(stroke)
pushCommand({
  undo: () => deleteStroke(stroke.id),
  redo: () => addStroke(stroke),
})
```

Undoing a shape *move* or *text edit* needed one extra piece the create/delete cases didn't: the value being overwritten. `handleShapeDragEnd` and `handleCommitText` read the shape's current `x`/`y` or `textContent` out of `useShapes`' state *before* calling `updateShape`, so the undo closure has something concrete to restore to (see [Conflict resolution](#conflict-resolution-why-strokes-dont-need-any) -- restoring old values doesn't sidestep last-write-wins, it just becomes another regular write like any other).

Deleting a stroke to undo it needed a schema change: the original RLS policies only allowed `select`/`insert` on strokes and `select`/`insert`/`update` on shapes -- there was no way to remove a row at all. `supabase/schema.sql` (and `supabase/migrations/0001_delete_policies.sql` for a project set up before this feature existed) adds `delete` policies for both tables, open to the `anon` role like everything else here.

**Local stack, global effect** is the important nuance: the *stack itself* -- what you can step back through with Ctrl/Cmd+Z -- only contains actions this browser tab performed, by design (see [Known limitations](#known-limitations) for why a shared/global undo history is out of scope). But undoing a stroke really does `DELETE` its row from Postgres, and every other connected client sees that deletion via the exact same `postgres_changes` DELETE subscription they'd see if anyone deleted anything else -- so the *result* of a local undo is a completely normal, globally-visible mutation, not a client-side trick. Only "what can I step back through" is private to your tab.

### Rooms: the URL already is the invite

There's no separate "generate a share link" step because there's nothing to generate -- a board's id is its route param, so `window.location.href` at any moment already *is* the correct shareable link (`ShareButton.tsx` just copies it). The home page (`HomePage.tsx`) offers two paths in: "Create a new board" mints an id with `generateBoardId()` and navigates there, or pasting a link/code into the join field runs it through `extractBoardId()` (`features/rooms/utils/id.ts`), which accepts either a bare code or a full URL someone pasted, so it doesn't matter which form ends up in the box. Boards are created implicitly the first time their URL is visited (`useEnsureBoard.ts`, an upsert keyed on the id) -- there's no "board doesn't exist" state to handle, only "board doesn't have any content yet," which is indistinguishable from a normal empty board and needs no special-casing.

## Getting started

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Create a Supabase project** at [supabase.com/dashboard](https://supabase.com/dashboard).

3. **Run the schema.** Open the project's SQL Editor and run the contents of [`supabase/schema.sql`](supabase/schema.sql). This creates the `boards`, `strokes`, and `shapes` tables, enables RLS with open (guest-access) policies (including delete, needed for undo), and turns on Realtime for the tables clients subscribe to. (If you set this project up before local undo/redo was added and are missing the delete policies, run [`supabase/migrations/0001_delete_policies.sql`](supabase/migrations/0001_delete_policies.sql) too.)

4. **Configure environment variables**

   ```bash
   cp .env.example .env
   ```

   Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from your project's Settings → API page.

5. **Run the dev server**

   ```bash
   npm run dev
   ```

   Opening `/` mints a new board id and redirects to `/board/<id>` — that URL is the shareable link.

## Deployment

### Supabase (backend)

Already done as part of setup above — there's no separate "deploy" step for the backend beyond having run `schema.sql` against your project. Realtime and RLS policies are part of that same script.

### Vercel (frontend)

1. Push this repo to GitHub.
2. Import it into [Vercel](https://vercel.com/new).
3. Framework preset: **Vite**. Build command `npm run build`, output directory `dist` (Vercel usually detects these automatically).
4. Add the environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the Vercel project settings (Project → Settings → Environment Variables) with the same values as your local `.env`.
5. Deploy. Because there's no auth wall, the deployed URL works immediately for any visitor.

## Known limitations

- **No access control.** RLS policies are wide open to the `anon` role by design (guest access, no auth wall for v1) — anyone with a board's link can read and write it, the same trust model as a "anyone with the link can edit" doc. Don't reuse this schema for anything that needs real permissions.
- **Last-write-wins for mutated objects (shapes), not strokes.** See [Conflict resolution](#conflict-resolution-why-strokes-dont-need-any) above — concurrent drags of the same shape silently clobber each other.
- **Shape positions don't broadcast live during a drag**, only once at drag-end — other clients see a shape jump to its new spot rather than glide there, unlike cursors which do update continuously mid-move. Live-broadcasting drag positions the way cursors do is a natural next step, just not built for v1.
- **Shapes aren't resizable or rotatable after placement** — only draggable (and, for sticky notes, editable). The schema has a `rotation` column reserved for later; there's no UI for resize handles yet.
- **Full-board resync on every reconnect**, not incremental. Fine at whiteboard scale (dozens to low hundreds of strokes); would need pagination or a "since last seen" cursor for boards with very large stroke counts.
- **No rate limiting** on writes beyond Supabase's own project-level limits — a malicious client could spam inserts. Out of scope for a portfolio project's guest-access model.
- **Cursor staleness uses the sender's own clock**, not a server timestamp — a cursor's `updatedAt` is `Date.now()` on the machine that sent it, and the receiver compares that against its own clock. A few seconds of clock skew between two machines is inconsequential against an 8-second staleness window, but it's worth knowing this isn't clock-synchronized.
- **Undo/redo is local-only, by design.** The stack only contains this browser tab's own actions — there's no "undo what someone else just did" and no shared/global history. A global undo stack that behaves sanely under concurrent edits from multiple people (whose undo wins? what does redo mean once histories diverge?) is a genuinely hard problem, explicitly out of scope for this project. See [Local undo/redo](#local-undoredo-a-command-stack-and-why-undo-needed-a-new-rls-policy) above for what IS globally visible: the effect of a local undo (e.g. a deleted row) syncs to everyone normally, only the stack of what-to-step-through is private.
- **Undo/redo history doesn't survive a refresh.** The stack lives in React state, not localStorage or Postgres — reloading the page (or opening the board in a new tab) starts with a clean, empty history, even though the board's actual content is of course still there.
- **Presence is per-browser, not per-tab.** Two tabs on the same board in the same browser share one anonymous identity (`lib/identity.ts`) and show up as a single avatar in the presence stack, not two — a direct consequence of there being no auth to distinguish them.
- **No unsaved-write warning on navigate-away.** Writes are fire-and-forget optimistic updates (see [Optimistic updates + reconciliation](#optimistic-updates--reconciliation)) — if you navigate away or close the tab in the brief window before a write's network round trip finishes, that action can be lost even though it appeared on screen instantly. This is a standard tradeoff of optimistic UI (most collaborative apps share it), not something this project adds a `beforeunload` guard for.
- **No "board not found" state.** Because boards are created implicitly on first visit (`useEnsureBoard.ts` upserts), there's no way to distinguish "this board code was never created" from "this board exists and is simply empty" — visiting any syntactically-valid board URL silently creates it. Fine for a guest-access whiteboard, but worth naming as a tradeoff.

## Roadmap

- [x] Feature 1 — shared canvas, real-time synced freehand drawing
- [x] Feature 2 — multiplayer cursors (Supabase Broadcast, throttled)
- [x] Feature 3 — rectangle/circle/line/sticky-note shape tools
- [x] Feature 4 — presence indicator (who's online), via Supabase Presence
- [x] Feature 5 — persistence (board state loads on refresh/new join — built into features 1 and 3's resync-on-subscribe design, verified end-to-end)
- [x] Feature 6 — local undo/redo (command-pattern stack, globally-visible effects, local-only history)
- [x] Feature 7 — room create/join/share flow (`HomePage.tsx`, `ShareButton.tsx`)

