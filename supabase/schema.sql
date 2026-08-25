-- Collab Whiteboard schema
-- Run this in the Supabase SQL editor (https://supabase.com/dashboard/project/_/sql/new)

-- One row per board/room. The id is the human-shareable room code that
-- appears in the URL (e.g. /board/f7x2q9), generated client-side with nanoid.
create table if not exists boards (
  id text primary key,
  created_at timestamptz not null default now()
);

-- One row per freehand stroke. Strokes are append-only (drawing a stroke
-- inserts a row; there is no "edit a stroke" operation), which sidesteps
-- the conflict-resolution problem entirely for this feature -- two users
-- drawing at once just produces two independent rows. Shapes/notes
-- (added later) DO get updated in place and use a last-write-wins
-- strategy instead -- see the `shapes` table below.
create table if not exists strokes (
  id uuid primary key default gen_random_uuid(),
  board_id text not null references boards(id) on delete cascade,
  points jsonb not null, -- [[x, y, pressure], ...] in board-space coordinates
  color text not null default '#1e1e1e',
  size real not null default 4,
  created_by text not null, -- client-generated anonymous user id, for attribution/undo only
  created_at timestamptz not null default now()
);

create index if not exists strokes_board_id_idx on strokes (board_id, created_at);

-- Shapes (rectangle/circle/line/sticky note), added in a later feature.
-- Unlike strokes these ARE mutated in place (drag to move, resize, retype
-- text), so concurrent edits are possible. We resolve that with plain
-- last-write-wins: the row's `updated_at` always reflects the most recent
-- write and every client just renders whatever is currently in Postgres.
-- Tradeoff: if two users drag the same shape at the same time, one drag
-- silently overwrites the other with no merge -- acceptable for a
-- whiteboard, called out explicitly in the README.
create table if not exists shapes (
  id uuid primary key default gen_random_uuid(),
  board_id text not null references boards(id) on delete cascade,
  type text not null check (type in ('rectangle', 'circle', 'line', 'text')),
  x real not null,
  y real not null,
  width real not null default 0,
  height real not null default 0,
  rotation real not null default 0,
  color text not null default '#1e1e1e',
  text_content text,
  created_by text not null,
  updated_by text not null,
  updated_at timestamptz not null default now()
);

create index if not exists shapes_board_id_idx on shapes (board_id);

-- Guest access, no auth wall for v1: RLS is enabled but every policy is
-- wide open to the anon role. This is a deliberate v1 tradeoff (see
-- README "Known limitations") -- anyone with a board's URL/code can
-- read and write it, same as a Google Doc "anyone with the link can
-- edit" share. Do not use this schema as-is for anything that needs
-- real access control.
alter table boards enable row level security;
alter table strokes enable row level security;
alter table shapes enable row level security;

create policy "anyone can read boards" on boards for select using (true);
create policy "anyone can create boards" on boards for insert with check (true);

create policy "anyone can read strokes" on strokes for select using (true);
create policy "anyone can insert strokes" on strokes for insert with check (true);
-- Delete is needed for local undo: undoing "drew this stroke" deletes the
-- row, which is also what makes undo's effect visible to every other
-- client (see README "Local undo/redo").
create policy "anyone can delete strokes" on strokes for delete using (true);

create policy "anyone can read shapes" on shapes for select using (true);
create policy "anyone can insert shapes" on shapes for insert with check (true);
create policy "anyone can update shapes" on shapes for update using (true) with check (true);
create policy "anyone can delete shapes" on shapes for delete using (true);

-- Turn on Realtime (Postgres Changes) for the tables clients subscribe to.
-- Cursor positions do NOT go through Postgres at all -- those use a pure
-- Broadcast channel (see src/features/presence) since they're ephemeral
-- and would otherwise write 10s of rows/sec per user for no reason.
alter publication supabase_realtime add table strokes;
alter publication supabase_realtime add table shapes;
