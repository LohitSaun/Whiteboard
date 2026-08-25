import { useState } from 'react'

// Copies the current URL -- which already IS the shareable board link,
// since board id is just the route param -- to the clipboard. No
// separate "generate a share link" step exists because none is needed.
export function ShareButton() {
  const [copied, setCopied] = useState(false)

  const handleClick = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard access can be denied (permissions, insecure context);
      // failing silently here is fine -- the URL is still visible and
      // selectable in the address bar, this is just a convenience.
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="flex items-center gap-1.5 rounded-md border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-50"
    >
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
        <path
          d="M6 10 L10 6 M7 4 L8.3 2.7 A2.5 2.5 0 0 1 11.8 6.2 L10.5 7.5 M9 12 L7.7 13.3 A2.5 2.5 0 0 1 4.2 9.8 L5.5 8.5"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </svg>
      {copied ? 'Copied!' : 'Share'}
    </button>
  )
}
