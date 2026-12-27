import { useState } from 'react'
import { Link } from 'react-router-dom'
import { countOf } from '../../components/countOf'
import { useLoad } from '../../components/useLoad'
import { getDashboard } from '../dashboard/dashboardApi'
import { AlreadyPicking } from './AlreadyPicking'
import {
  EmployeeHasActiveClaimError,
  fulfillmentTypeNouns,
  NoOrdersAvailableError,
  otherFulfillmentType,
  pickNextOrder,
} from './ordersApi'
import type { FulfillmentType } from './ordersApi'

interface NextOrderProps {
  type: FulfillmentType
  isPrimary: boolean
  onStarted: (orderId: number) => void
}

/** The next order of the type being picked, or the other type once this one has run out. */
export function NextOrder({ type, isPrimary, onStarted }: NextOrderProps) {
  const { data, reload } = useLoad(getDashboard)
  /** Types the server said had nothing left. It knows better than the counts loaded earlier. */
  const [emptyTypes, setEmptyTypes] = useState<FulfillmentType[]>([])
  const [isStarting, setIsStarting] = useState(false)
  const [problem, setProblem] = useState<unknown>(null)

  const other = otherFulfillmentType(type)
  const readyCount = (of: FulfillmentType) =>
    emptyTypes.includes(of) ? 0 : data?.readyToPick[of].count
  /** Undefined when it couldn't be loaded; the other type is then offered without a number. */
  const otherCount = readyCount(other)
  const buttonClass = `btn btn--large btn--block${isPrimary ? ' btn--primary' : ''}`

  async function start(next: FulfillmentType) {
    setIsStarting(true)
    setProblem(null)
    try {
      onStarted((await pickNextOrder(next)).orderId)
    } catch (error) {
      if (error instanceof NoOrdersAvailableError) {
        await reload()
        setEmptyTypes((types) => [...types, next])
      } else {
        // The held order was claimed after this loaded, so its name has to be looked up.
        if (error instanceof EmployeeHasActiveClaimError) await reload()
        setProblem(error)
      }
      setIsStarting(false)
    }
  }

  const startButton = (next: FulfillmentType, name: string) => (
    <button
      type="button"
      className={buttonClass}
      disabled={isStarting}
      onClick={() => void start(next)}
    >
      {isStarting ? 'Starting…' : name}
    </button>
  )

  return (
    <>
      {problem instanceof EmployeeHasActiveClaimError ? (
        <div role="alert" className="alert alert--warning">
          <AlreadyPicking claimedOrderId={problem.claimedOrderId} heldOrder={data?.activeClaim} />
        </div>
      ) : (
        problem !== null && (
          <div role="alert" className="alert alert--danger">
            <p>Couldn't start the next order. Try again.</p>
          </div>
        )
      )}
      {readyCount(type) !== 0 ? (
        startButton(type, `Next ${fulfillmentTypeNouns[type].one}`)
      ) : (
        <>
          <div className="alert">
            <p>That was the last {fulfillmentTypeNouns[type].one}.</p>
            {otherCount !== undefined && (
              <p>
                {otherCount > 0
                  ? `${countOf(otherCount, fulfillmentTypeNouns[other].one)} ${otherCount === 1 ? 'is' : 'are'} ready to pick.`
                  : 'Nothing else is ready to pick.'}
              </p>
            )}
          </div>
          {otherCount !== 0 ? (
            startButton(other, `Pick a ${fulfillmentTypeNouns[other].one}`)
          ) : (
            <Link className={buttonClass} to="/">
              Go to Home
            </Link>
          )}
        </>
      )}
    </>
  )
}
