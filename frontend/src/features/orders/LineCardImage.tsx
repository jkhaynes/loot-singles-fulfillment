import { useState } from 'react'
import type { ReactNode } from 'react'
import { cardImageSources } from './cardImage'

interface LineCardImageProps {
  imageUrl: string
  alt: string
  className: string
  sizes: string
  /** What to show when no source loads: the surface's existing no-image state. */
  placeholder: ReactNode
  /** Marks the image as one that opens larger, where a phone gives no other sign of it. */
  hasMark?: boolean
  /** Opens the card larger, starting from the rendition shown here (024). */
  onOpen: (shownSrc: string) => void
}

/**
 * A line's card image, with the larger TCGplayer renditions first (R31). A browser does not fall
 * back from a failed srcset candidate on its own, so a failure retries the stored URL alone, and
 * a second failure shows the no-image state rather than a broken-image icon.
 */
export function LineCardImage({
  imageUrl,
  alt,
  className,
  sizes,
  placeholder,
  hasMark = false,
  onOpen,
}: LineCardImageProps) {
  // Failures are counted per URL, so moving to another card starts again from the top.
  const [failed, setFailed] = useState({ url: imageUrl, count: 0 })
  const failures = failed.url === imageUrl ? failed.count : 0

  const sources = cardImageSources(imageUrl)
  const attempts = sources.srcSet === undefined ? [sources] : [sources, { src: imageUrl }]
  const attempt = attempts[failures]
  if (attempt === undefined) {
    return placeholder
  }

  return (
    <button
      type="button"
      className={`zoomable ${className}`}
      aria-label={`See ${alt} larger`}
      // Whichever candidate the browser picked is the one it already has.
      onClick={(event) =>
        onOpen(event.currentTarget.querySelector('img')?.currentSrc || attempt.src)
      }
    >
      <img
        // A new element per attempt, so the browser drops the failed srcset entirely.
        key={failures}
        {...attempt}
        sizes={sizes}
        alt={alt}
        onError={() => setFailed({ url: imageUrl, count: failures + 1 })}
      />
      {hasMark && (
        <span className="zoomable__mark" aria-hidden="true">
          <svg className="icon" viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="7" />
            <path d="m16.5 16.5 4 4M11 8v6M8 11h6" />
          </svg>
        </span>
      )}
    </button>
  )
}
