/**
 * Touch on the larger card (024): pinch to zoom, drag a zoomed card, swipe an unzoomed one down
 * to close, tap to close. The card moves by direct style changes, since a finger moves faster than
 * a page should re-render.
 */

const MAX_ZOOM = 3
/** A finger that moved less than this tapped. */
const TAP_SLOP_PX = 10
const SWIPE_TO_CLOSE_PX = 90

interface Placement {
  zoom: number
  x: number
  y: number
}

interface Fingers {
  x: number
  y: number
  /** Between two fingers; 0 for one. */
  spread: number
}

const atRest: Placement = { zoom: 1, x: 0, y: 0 }

/** Starts listening on the viewer. Returns the way to stop. */
export function listenForCardGestures(
  viewer: HTMLElement,
  card: HTMLElement,
  close: () => void,
): () => void {
  let placed = atRest
  let start = { fingers: { x: 0, y: 0, spread: 0 }, placed }
  let hasMoved = false
  let hasPinched = false
  /** How far an unzoomed card has been pulled down. */
  let pulled = 0

  function place(next: Placement) {
    placed = withinReach(next, card, viewer)
    show(placed)
  }

  function show({ zoom, x, y }: Placement) {
    card.style.transform =
      zoom === 1 && x === 0 && y === 0 ? '' : `translate(${x}px, ${y}px) scale(${zoom})`
  }

  function begin(event: TouchEvent) {
    start = { fingers: fingersOf(event), placed }
  }

  function onStart(event: TouchEvent) {
    if (event.touches.length === 1) {
      hasMoved = false
      hasPinched = false
    } else {
      hasMoved = true
      hasPinched = true
      // A second finger turns a pull into a pinch, so letting go must not close it.
      pulled = 0
    }
    begin(event)
  }

  function onMove(event: TouchEvent) {
    // Otherwise the browser still tracks the drag as a scroll, and ignores the tap after a flick.
    if (event.cancelable) event.preventDefault()

    const now = fingersOf(event)
    const moveX = now.x - start.fingers.x
    const moveY = now.y - start.fingers.y
    if (Math.hypot(moveX, moveY) > TAP_SLOP_PX) hasMoved = true
    if (!hasMoved) return

    if (!hasPinched && start.placed.zoom === 1) {
      pulled = Math.max(0, moveY)
      show({ zoom: 1, x: 0, y: pulled })
      return
    }

    const zoom =
      start.fingers.spread === 0
        ? start.placed.zoom
        : clamp((start.placed.zoom * now.spread) / start.fingers.spread, 1, MAX_ZOOM)
    // Whatever was between the fingers stays between them.
    const growth = zoom / start.placed.zoom
    const fromX = start.fingers.x - centreX(card)
    const fromY = start.fingers.y - centreY(card)
    place({
      zoom,
      x: fromX + moveX - (fromX - start.placed.x) * growth,
      y: fromY + moveY - (fromY - start.placed.y) * growth,
    })
  }

  function onEnd(event: TouchEvent) {
    // The tap is read here, so the click that would follow it is not wanted.
    if (event.cancelable) event.preventDefault()

    if (event.touches.length > 0) {
      begin(event)
      return
    }
    const isSwipedAway = pulled > SWIPE_TO_CLOSE_PX
    pulled = 0
    if (isSwipedAway || !hasMoved) close()
    else place(placed)
  }

  function onCancel() {
    pulled = 0
    hasMoved = true
    place(placed)
  }

  const onResize = () => place(placed)

  // Not React's handlers: those can't refuse a scroll.
  viewer.addEventListener('touchstart', onStart, { passive: true })
  viewer.addEventListener('touchmove', onMove, { passive: false })
  viewer.addEventListener('touchend', onEnd, { passive: false })
  viewer.addEventListener('touchcancel', onCancel)
  window.addEventListener('resize', onResize)
  return () => {
    viewer.removeEventListener('touchstart', onStart)
    viewer.removeEventListener('touchmove', onMove)
    viewer.removeEventListener('touchend', onEnd)
    viewer.removeEventListener('touchcancel', onCancel)
    window.removeEventListener('resize', onResize)
  }
}

function fingersOf({ touches }: TouchEvent): Fingers {
  const [first, second] = touches
  if (second === undefined) return { x: first.clientX, y: first.clientY, spread: 0 }
  return {
    x: (first.clientX + second.clientX) / 2,
    y: (first.clientY + second.clientY) / 2,
    spread: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY),
  }
}

/** Keeps a zoomed card covering the screen in each direction it is larger than it. */
function withinReach({ zoom, x, y }: Placement, card: HTMLElement, viewer: HTMLElement): Placement {
  return {
    zoom,
    x: along(x, (card.offsetWidth * zoom) / 2, centreX(card), viewer.clientWidth),
    y: along(y, (card.offsetHeight * zoom) / 2, centreY(card), viewer.clientHeight),
  }
}

function along(offset: number, halfCard: number, centre: number, screen: number): number {
  if (halfCard * 2 <= screen) return 0
  return clamp(offset, screen - halfCard - centre, halfCard - centre)
}

const centreX = (card: HTMLElement) => card.offsetLeft + card.offsetWidth / 2
const centreY = (card: HTMLElement) => card.offsetTop + card.offsetHeight / 2
const clamp = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value))
