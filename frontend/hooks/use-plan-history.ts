import * as React from "react"

interface HistoryState<T> {
  past: T[]
  present: T
  future: T[]
  lastKey: string | null
  lastAt: number
}

const MAX_HISTORY = 50
const COALESCE_MS = 650

export function usePlanHistory<T>(initial: T) {
  const [state, setState] = React.useState<HistoryState<T>>(() => ({
    past: [],
    present: initial,
    future: [],
    lastKey: null,
    lastAt: 0,
  }))

  // Mirror kept strictly inside callbacks (never touched during render) so undo/redo
  // deterministically return the restored value under React 19 concurrent batching.
  const stateRef = React.useRef<HistoryState<T>>({
    past: [],
    present: initial,
    future: [],
    lastKey: null,
    lastAt: 0,
  })

  const reset = React.useCallback((nextInitial: T) => {
    const next: HistoryState<T> = {
      past: [],
      present: nextInitial,
      future: [],
      lastKey: null,
      lastAt: 0,
    }
    stateRef.current = next
    setState(next)
  }, [])

  const push = React.useCallback((nextValue: T, opts?: { coalesceKey?: string; record?: boolean }) => {
    const record = opts?.record ?? true
    const key = opts?.coalesceKey ?? null
    const now = Date.now()
    const prev = stateRef.current

    if (Object.is(prev.present, nextValue)) return

    let next: HistoryState<T>
    if (!record) {
      next = { ...prev, present: nextValue }
    } else {
      const shouldCoalesce =
        key !== null && prev.lastKey === key && now - prev.lastAt < COALESCE_MS && prev.past.length > 0

      if (shouldCoalesce) {
        next = {
          ...prev,
          present: nextValue,
          future: [],
          lastAt: now,
        }
      } else {
        const nextPast =
          prev.past.length >= MAX_HISTORY
            ? [...prev.past.slice(prev.past.length - MAX_HISTORY + 1), prev.present]
            : [...prev.past, prev.present]

        next = {
          past: nextPast,
          present: nextValue,
          future: [],
          lastKey: key,
          lastAt: now,
        }
      }
    }

    stateRef.current = next
    setState(next)
  }, [])

  const undo = React.useCallback((): T | null => {
    const prev = stateRef.current
    if (prev.past.length === 0) return null
    const previous = prev.past[prev.past.length - 1]
    const next: HistoryState<T> = {
      past: prev.past.slice(0, -1),
      present: previous,
      future: [prev.present, ...prev.future.slice(0, MAX_HISTORY - 1)],
      lastKey: null,
      lastAt: 0,
    }
    stateRef.current = next
    setState(next)
    return previous
  }, [])

  const redo = React.useCallback((): T | null => {
    const prev = stateRef.current
    if (prev.future.length === 0) return null
    const restored = prev.future[0]
    const next: HistoryState<T> = {
      past: [...prev.past.slice(-(MAX_HISTORY - 1)), prev.present],
      present: restored,
      future: prev.future.slice(1),
      lastKey: null,
      lastAt: 0,
    }
    stateRef.current = next
    setState(next)
    return restored
  }, [])

  return {
    present: state.present,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    undoCount: state.past.length,
    redoCount: state.future.length,
    push,
    undo,
    redo,
    reset,
  }
}
