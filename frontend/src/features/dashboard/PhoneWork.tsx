import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { countOf } from '../../components/countOf'
import { BottomAction } from '../navigation/BottomAction'
import { OrderTypeTabs } from '../orders/OrderTypeTabs'
import type { OrderTypeTab } from '../orders/orderFilters'
import { fulfillmentTypeNouns, fulfillmentTypes } from '../orders/ordersApi'
import type { FulfillmentType } from '../orders/ordersApi'
import type { DashboardData, NextOrder } from './dashboardApi'
import { NextOrderCard } from './NextOrderCard'
import { NothingReady } from './NothingReady'

interface PhoneWorkProps {
  data: DashboardData
  isManager: boolean
  tab: OrderTypeTab
  onTabChange: (tab: OrderTypeTab) => void
  startButton: (order: NextOrder) => ReactNode
}

/** A phone shows both next orders under All, or one type with its button within thumb's reach. */
export function PhoneWork({ data, isManager, tab, onTabChange, startButton }: PhoneWorkProps) {
  const { inStorePickup, shipping } = data.readyToPick
  return (
    <div className="stack">
      <OrderTypeTabs
        counts={{ inStorePickup: inStorePickup.count, shipping: shipping.count }}
        value={tab}
        onChange={onTabChange}
      />
      {tab !== 'all' ? (
        <PhoneType
          data={data}
          isManager={isManager}
          type={tab}
          onTabChange={onTabChange}
          startButton={startButton}
        />
      ) : inStorePickup.next || shipping.next ? (
        fulfillmentTypes.map((type) => {
          const { count, next } = data.readyToPick[type]
          return next ? (
            <NextOrderCard key={type} order={next} heading={`${count} ready to pick`}>
              {startButton(next)}
            </NextOrderCard>
          ) : (
            <p key={type} className="secondary small">
              No {fulfillmentTypeNouns[type].many} ready to pick
            </p>
          )
        })
      ) : (
        <div className="empty">
          <p className="empty__title">Nothing ready to pick</p>
          <Link className="btn" to="/import">
            Update orders
          </Link>
        </div>
      )}
    </div>
  )
}

function PhoneType({
  data,
  isManager,
  type,
  onTabChange,
  startButton,
}: Omit<PhoneWorkProps, 'tab'> & { type: FulfillmentType }) {
  const { count, next } = data.readyToPick[type]
  const noun = fulfillmentTypeNouns[type]
  if (!next) {
    const other = type === 'shipping' ? 'inStorePickup' : 'shipping'
    const otherCount = data.readyToPick[other].count
    return (
      <NothingReady data={data} type={type} isManager={isManager}>
        {otherCount > 0 && (
          <button type="button" className="btn" onClick={() => onTabChange(other)}>
            See {countOf(otherCount, fulfillmentTypeNouns[other].one)}
          </button>
        )}
      </NothingReady>
    )
  }

  return (
    <>
      <NextOrderCard order={next} heading="Next up" showSets />
      <p className="secondary small">
        {count > 1
          ? `${countOf(count - 1, `more ${noun.one}`)} after this one`
          : `This is the last ${noun.one}`}
      </p>
      <BottomAction>{startButton(next)}</BottomAction>
    </>
  )
}
