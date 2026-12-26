import { useState } from 'react'
import type { OrderTypeTab } from '../orders/orderFilters'
import { orderTypeTabs } from '../orders/orderFilters'

const KEY = 'home-order-type'

function read(): OrderTypeTab {
  try {
    const saved = sessionStorage.getItem(KEY)
    return orderTypeTabs.find((tab) => tab === saved) ?? 'inStorePickup'
  } catch {
    // Storage can be blocked. Home then opens on the first type each time.
    return 'inStorePickup'
  }
}

/** The type a picker last chose on Home, kept between orders so they stay on their kind of work. */
export function useHomeTab() {
  const [tab, setTab] = useState(read)

  function choose(next: OrderTypeTab) {
    setTab(next)
    try {
      sessionStorage.setItem(KEY, next)
    } catch {
      // Not remembered, still chosen.
    }
  }

  return [tab, choose] as const
}
