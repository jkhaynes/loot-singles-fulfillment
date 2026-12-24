import { useIsPhone } from '../../components/useIsPhone'
import { fulfillmentTypeNames } from './ordersApi'
import type { FulfillmentType } from './ordersApi'
import type { OrderTypeTab } from './orderFilters'
import { ordersOfType } from './orderFilters'

const tabs: { value: OrderTypeTab; name: string; phoneName?: string }[] = [
  { value: 'all', name: 'All' },
  { value: 'inStorePickup', name: fulfillmentTypeNames.inStorePickup, phoneName: 'Pickup' },
  { value: 'shipping', name: fulfillmentTypeNames.shipping },
]

interface OrderTypeTabsProps {
  /** Every order the tabs count, whichever tab is open. */
  orders: { fulfillmentType: FulfillmentType }[]
  value: OrderTypeTab
  onChange: (tab: OrderTypeTab) => void
}

/** All, In-store pickup and Shipping, each with how many orders it holds. */
export function OrderTypeTabs({ orders, value, onChange }: OrderTypeTabsProps) {
  const isPhone = useIsPhone()
  return (
    <div className="tabs" role="tablist" aria-label="Order type">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          className="tab"
          role="tab"
          aria-selected={tab.value === value}
          onClick={() => onChange(tab.value)}
        >
          {(isPhone && tab.phoneName) || tab.name}{' '}
          <span className="count">{ordersOfType(orders, tab.value).length}</span>
        </button>
      ))}
    </div>
  )
}
