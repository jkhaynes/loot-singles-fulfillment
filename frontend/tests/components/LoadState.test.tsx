import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LoadError, Loading } from '../../src/components/LoadState'

afterEach(() => vi.useRealTimers())

describe('Loading', () => {
  it('says the connection is slow once loading has taken two seconds', () => {
    vi.useFakeTimers()
    render(<Loading what="orders" />)
    expect(screen.getByText('Loading orders…')).toBeInTheDocument()

    act(() => vi.advanceTimersByTime(1999))
    expect(screen.getByText('Loading orders…')).toBeInTheDocument()

    act(() => vi.advanceTimersByTime(1))
    expect(screen.getByText('Still loading orders. The connection is slow.')).toBeInTheDocument()
  })
})

describe('LoadError', () => {
  it('names what failed and offers to try again', () => {
    const onRetry = vi.fn()
    render(<LoadError what="orders" onRetry={onRetry} />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load orders.")
    screen.getByRole('button', { name: 'Try again' }).click()
    expect(onRetry).toHaveBeenCalledOnce()
  })
})
