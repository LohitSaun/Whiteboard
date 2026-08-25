-- Migration for projects that already ran the original supabase/schema.sql
-- before local undo/redo (feature 6) was added. If you're setting up a
-- fresh project, you don't need this -- schema.sql already includes it.
--
-- Run this in the Supabase SQL editor.

create policy "anyone can delete strokes" on strokes for delete using (true);
create policy "anyone can delete shapes" on shapes for delete using (true);
