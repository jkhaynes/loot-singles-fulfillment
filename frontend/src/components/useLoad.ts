import { useCallback, useEffect, useState } from 'react'

/**
 * What a page shows when it opens, loaded once and again on `reload`. `load` must be the same
 * function on every render.
 */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [hasError, setHasError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false

    load()
      .then((result) => {
        if (!cancelled) setData(result)
      })
      .catch(() => {
        if (!cancelled) setHasError(true)
      })

    return () => {
      cancelled = true
    }
  }, [load, attempt])

  const reload = useCallback(() => {
    setHasError(false)
    setAttempt((count) => count + 1)
  }, [])

  return { data, setData, hasError, reload }
}
