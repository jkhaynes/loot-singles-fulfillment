import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import type { AuthenticatedEmployee } from '../auth/authApi'
import { getDashboard } from '../dashboard/dashboardApi'
import { useIsPhone } from '../../components/useIsPhone'
import { BottomNav } from './BottomNav'
import { BottomActionSlotContext } from './bottomActionSlot'
import { TopBar } from './TopBar'
import { WorkCountsContext } from './workCounts'

/** The navigation around every page except an open order, which has only a way back to Home. */
export function AppShell({ employee }: { employee: AuthenticatedEmployee }) {
  const isPhone = useIsPhone()
  const { pathname } = useLocation()
  const [counts, setCounts] = useState<{ ready: number; packing: number } | null>(null)
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null)
  const [refreshes, setRefreshes] = useState(0)
  const refresh = useCallback(() => setRefreshes((count) => count + 1), [])

  useEffect(() => {
    let cancelled = false
    getDashboard()
      .then((data) => {
        if (!cancelled)
          setCounts({
            ready: data.readyToPick.inStorePickup.count + data.readyToPick.shipping.count,
            packing: data.waitingToBePacked,
          })
      })
      .catch(() => {
        // No number is better than an old one that looks current.
        if (!cancelled) setCounts(null)
      })
    return () => {
      cancelled = true
    }
  }, [pathname, refreshes])

  const workCounts = useMemo(
    () => ({
      readyToPick: counts?.ready ?? null,
      waitingToBePacked: counts?.packing ?? null,
      refresh,
    }),
    [counts, refresh],
  )

  return (
    <WorkCountsContext value={workCounts}>
      {!isPhone && <TopBar employee={employee} />}
      <BottomActionSlotContext value={actionSlot}>
        <Outlet />
      </BottomActionSlotContext>
      {isPhone && <BottomNav actionSlotRef={setActionSlot} />}
    </WorkCountsContext>
  )
}
