import { useCallback, useRef, useState } from 'react'

export interface UndoableCommand {
  undo: () => void
  redo: () => void
}

const MAX_HISTORY = 100

/**
 * A local, per-tab undo/redo stack (the command pattern: every entry
 * knows how to reverse and re-apply itself).
 *
 * Deliberately per-client, not a shared/global history: this only ever
 * undoes actions *this browser tab* performed (see README "Local
 * undo/redo -- known limitations"). A global undo stack that behaves
 * sanely when multiple people are undoing/redoing each other's concurrent
 * edits is a genuinely hard problem (whose undo wins? what does "redo"
 * even mean across two people's diverging histories?) and explicitly out
 * of scope here -- this is the "local first, say so if global is out of
 * scope" version.
 *
 * The *effect* of an undo is still globally visible, though: undoing a
 * stroke deletes its row in Postgres, which every connected client sees
 * via the same postgres_changes DELETE subscription as any other delete.
 * Only the stack of "what can I step back through" is local; the data
 * changes it makes are real, shared mutations like any other action.
 */
export function useUndoRedo() {
  const undoStack = useRef<UndoableCommand[]>([])
  const redoStack = useRef<UndoableCommand[]>([])
  // Mirrors stack lengths into state purely so components can reactively
  // enable/disable undo/redo buttons -- the stacks themselves live in
  // refs since their contents (closures capturing IDs/values) never need
  // to trigger a render on their own.
  const [counts, setCounts] = useState({ undo: 0, redo: 0 })

  const syncCounts = useCallback(() => {
    setCounts({ undo: undoStack.current.length, redo: redoStack.current.length })
  }, [])

  const push = useCallback(
    (command: UndoableCommand) => {
      undoStack.current.push(command)
      if (undoStack.current.length > MAX_HISTORY) undoStack.current.shift()
      // A fresh action invalidates whatever redo history existed --
      // standard editor behavior (draw something new after undoing, and
      // the undone-then-abandoned branch is gone, not replayable).
      redoStack.current = []
      syncCounts()
    },
    [syncCounts],
  )

  const undo = useCallback(() => {
    const command = undoStack.current.pop()
    if (!command) return
    command.undo()
    redoStack.current.push(command)
    syncCounts()
  }, [syncCounts])

  const redo = useCallback(() => {
    const command = redoStack.current.pop()
    if (!command) return
    command.redo()
    undoStack.current.push(command)
    syncCounts()
  }, [syncCounts])

  return {
    push,
    undo,
    redo,
    canUndo: counts.undo > 0,
    canRedo: counts.redo > 0,
  }
}
