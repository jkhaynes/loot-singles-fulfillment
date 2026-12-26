import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CardViewer } from '../../src/features/orders/CardViewer'

const thumbnail = 'https://tcgplayer-cdn.tcgplayer.com/product/900001_75w.jpg'
const medium = 'https://tcgplayer-cdn.tcgplayer.com/product/900001_400w.jpg'
const large = 'https://tcgplayer-cdn.tcgplayer.com/product/900001_in_1000x1000.jpg'
const scryfall = 'https://cards.scryfall.io/large/front/a/b/ab12.jpg'

function renderViewer(imageUrl = thumbnail, shownSrc = medium) {
  const onClose = vi.fn()
  const view = render(
    <CardViewer name="Api Card" imageUrl={imageUrl} shownSrc={shownSrc} onClose={onClose} />,
  )
  return { onClose, ...view }
}

const card = () => screen.getByRole('img', { name: 'Api Card' })
const line = () => screen.getByRole('status')
/** The larger image while it loads, before it replaces the one on screen. */
const pending = (container: HTMLElement) =>
  container.querySelector<HTMLImageElement>(`img[src="${large}"]`)!

describe('CardViewer', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('shows the image already on the page, then the largest one once it has loaded', () => {
    const { container } = renderViewer()
    expect(card()).toHaveAttribute('src', medium)

    fireEvent.load(pending(container))

    expect(card()).toHaveAttribute('src', large)
  })

  it('says a sharper image is loading only when it is slow', () => {
    const { container } = renderViewer()
    act(() => vi.advanceTimersByTime(499))
    expect(line()).toHaveTextContent('Tap anywhere to close')
    expect(line()).not.toHaveTextContent(/sharper/)

    act(() => vi.advanceTimersByTime(1))
    expect(line()).toHaveTextContent('Loading a sharper image… Tap anywhere to close')

    fireEvent.load(pending(container))
    expect(line()).not.toHaveTextContent(/sharper/)
  })

  it('keeps the first image, and says so, when the largest one does not load', () => {
    const { container } = renderViewer()

    fireEvent.error(pending(container))
    act(() => vi.advanceTimersByTime(1000))

    expect(card()).toHaveAttribute('src', medium)
    expect(line()).toHaveTextContent("Couldn't load a sharper image. Tap anywhere to close")
  })

  it('closes rather than show a broken picture', () => {
    const { onClose } = renderViewer(scryfall, scryfall)

    fireEvent.error(card())

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['another catalog has no larger version', scryfall, scryfall],
    ['the largest one is already on the page', thumbnail, large],
  ])('loads nothing more when %s', (_, imageUrl, shownSrc) => {
    const { container } = renderViewer(imageUrl, shownSrc)
    act(() => vi.advanceTimersByTime(1000))

    expect(container.querySelectorAll('img')).toHaveLength(1)
    expect(card()).toHaveAttribute('src', shownSrc)
    expect(line()).not.toHaveTextContent(/sharper/)
  })

  it('says "Click" where there is a mouse', () => {
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query === '(hover: hover)',
    })) as typeof window.matchMedia
    try {
      renderViewer()
      expect(line()).toHaveTextContent('Click anywhere to close')
    } finally {
      window.matchMedia = original
    }
  })

  it('closes once, however many times it is told to', () => {
    const { onClose } = renderViewer()

    fireEvent.click(card())
    fireEvent.click(card())
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
