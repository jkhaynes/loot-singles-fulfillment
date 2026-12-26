import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { listenForCardGestures } from './cardGestures'
import { largestCardImage } from './cardImage'

interface CardViewerProps {
  name: string
  /** The line's image, as stored. */
  imageUrl: string
  /** The rendition the page was already showing, so the card appears at once. */
  shownSrc: string
  onClose: () => void
}

/** Long enough that a fast connection never flashes the message. */
const SLOW_AFTER_MS = 500

/** The second half of a double tap lands within this long of the first. */
const DOUBLE_TAP_MS = 400

/**
 * One card's image, as large as the window allows (024, PRD §17.3). It shows the image only and
 * records nothing; a tap anywhere closes it.
 *
 * Closing goes through the browser's history, so it must happen once: asking twice would leave
 * the order.
 */
export function CardViewer({ name, imageUrl, shownSrc, onClose }: CardViewerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cardRef = useRef<HTMLImageElement>(null)
  const isClosing = useRef(false)
  const largest = largestCardImage(imageUrl)
  const [sharper, setSharper] = useState<'loading' | 'slow' | 'loaded' | 'failed'>(
    largest === null || largest === shownSrc ? 'loaded' : 'loading',
  )

  // A native modal dialog: above everything, with the page behind it out of reach, and Esc and
  // Android's back button both arriving as "cancel".
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  useEffect(() => {
    if (sharper !== 'loading') return
    const timer = setTimeout(() => setSharper('slow'), SLOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [sharper])

  function close() {
    if (isClosing.current) return
    isClosing.current = true
    onClose()
  }

  function closeByTap() {
    ignoreTapsBriefly()
    close()
  }

  const closeByTouch = useEffectEvent(closeByTap)
  useEffect(() => {
    if (dialogRef.current === null || cardRef.current === null) return
    return listenForCardGestures(dialogRef.current, cardRef.current, () => closeByTouch())
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className="viewer"
      aria-label={name}
      onClick={closeByTap}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      // The browser may close it without asking when Esc is pressed again and again.
      onClose={() => {
        if (dialogRef.current?.open === false) close()
      }}
    >
      <img
        ref={cardRef}
        className="viewer__card"
        src={sharper === 'loaded' ? (largest ?? shownSrc) : shownSrc}
        alt={name}
        draggable={false}
        // The page behind has its own answer to an image that won't load; a broken one isn't it.
        onError={close}
      />
      {largest !== null && (sharper === 'loading' || sharper === 'slow') && (
        <img
          hidden
          src={largest}
          alt=""
          onLoad={() => setSharper('loaded')}
          onError={() => setSharper('failed')}
        />
      )}
      <p className="viewer__hint" role="status">
        {sharper === 'slow' && 'Loading a sharper image… '}
        {sharper === 'failed' && "Couldn't load a sharper image. "}
        {hasMouse() ? 'Click' : 'Tap'} anywhere to close
      </p>
    </dialog>
  )
}

function hasMouse(): boolean {
  try {
    return window.matchMedia('(hover: hover)').matches
  } catch {
    return false
  }
}

/**
 * The second half of a double tap reaches the page once the first has closed the viewer, and the
 * Picked button is right there: without this it records a card nobody meant to record.
 */
function ignoreTapsBriefly() {
  const ignore = (event: Event) => {
    event.stopImmediatePropagation()
    if (event.cancelable) event.preventDefault()
  }
  const types = ['click', 'touchstart', 'touchend']
  for (const type of types) {
    window.addEventListener(type, ignore, { capture: true, passive: false })
  }
  setTimeout(() => {
    for (const type of types) window.removeEventListener(type, ignore, { capture: true })
  }, DOUBLE_TAP_MS)
}
