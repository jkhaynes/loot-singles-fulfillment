import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * What a page shows when it opens, loaded once and again on `reload`, which finishes when the page
 * has the new data. `load` must be the same function on every render.
 */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [hasError, setHasError] = useState(false)
  const latest = useRef<Promise<T> | null>(null)

  const run = useCallback(() => {
    // Only the newest load counts: an older one that finishes late is dropped.
    const loading = load()
    latest.current = loading
    return loading.then(
      (result) => {
        if (latest.current === loading) setData(result)
      },
      () => {
        if (latest.current === loading) setHasError(true)
      },
    )
  }, [load])

  useEffect(() => {
    void run()
  }, [run])

  const reload = useCallback(() => {
    setHasError(false)
    return run()
  }, [run])

  return { data, setData, hasError, reload }
}
