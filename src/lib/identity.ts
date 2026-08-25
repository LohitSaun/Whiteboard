import { nanoid } from 'nanoid'

const STORAGE_KEY = 'whiteboard:identity'

export interface Identity {
  id: string
  name: string
  color: string
}

const ADJECTIVES = ['Swift', 'Clever', 'Bright', 'Calm', 'Bold', 'Quiet', 'Sunny', 'Brave']
const ANIMALS = ['Fox', 'Otter', 'Falcon', 'Panda', 'Lynx', 'Heron', 'Wolf', 'Sparrow']
const COLORS = [
  '#f97316',
  '#ef4444',
  '#3b82f6',
  '#10b981',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#eab308',
]

function randomFrom<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)]
}

function createIdentity(): Identity {
  return {
    id: nanoid(10),
    name: `${randomFrom(ADJECTIVES)} ${randomFrom(ANIMALS)}`,
    color: randomFrom(COLORS),
  }
}

let cached: Identity | null = null

// A stable anonymous identity per browser, persisted in localStorage.
// There's no auth wall in v1 (guest access by design), but strokes,
// shapes, presence and cursors all need *some* stable id to attribute
// actions to and to key React lists / realtime payloads by -- this is
// that id. It survives refresh but not clearing site data or a
// different browser/device.
//
// Cached in module scope so every call returns the *same object
// reference* for the life of the page, not just equal-by-value data --
// callers pass this into hook dependency arrays (useCursors), and a
// fresh object each call would recreate callbacks/effects on every
// render for no reason.
export function getIdentity(): Identity {
  if (cached) return cached

  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw) {
    try {
      cached = JSON.parse(raw) as Identity
      return cached
    } catch {
      // fall through and regenerate a fresh one below
    }
  }
  cached = createIdentity()
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cached))
  return cached
}
