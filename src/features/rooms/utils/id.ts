import { nanoid } from 'nanoid'

// Short, URL-friendly board codes (e.g. "f7x2q9kd") -- long enough to
// make accidental collisions between separate boards effectively
// impossible, short enough to read aloud or type in by hand.
export function generateBoardId(): string {
  return nanoid(8)
}

// Accepts either a bare board code or a full board URL someone pasted
// (e.g. from the "Share" button) and returns just the code, so the join
// input on the home page doesn't care which one the user has.
export function extractBoardId(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const match = trimmed.match(/\/board\/([^/?#]+)/)
  if (match) return match[1]

  // Not a URL -- treat the whole thing as a raw code, stripping anything
  // that couldn't be part of one (nanoid's default alphabet).
  const code = trimmed.replace(/[^A-Za-z0-9_-]/g, '')
  return code || null
}
