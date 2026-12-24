import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useBlocker } from 'react-router-dom'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { getNewOrdersFromTcgplayer, importPackingSlip } from './importApi'
import type { ImportSnapshot } from './importApi'
import { PageHeader } from '../../components/PageHeader'
import { fulfillmentTypeNames } from '../orders/ordersApi'
import type { FulfillmentType } from '../orders/ordersApi'
import { useWorkCounts } from '../navigation/workCounts'
import './ImportPage.css'

type ImportSource = 'tcgplayer' | 'pdf'

const fulfillmentTypes: FulfillmentType[] = ['inStorePickup', 'shipping']

export function ImportPage() {
  const [file, setFile] = useState<File | null>(null)
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType | null>(null)
  const [snapshot, setSnapshot] = useState<ImportSnapshot | null>(null)
  const [error, setError] = useState('')
  const [running, setRunning] = useState(false)
  const [source, setSource] = useState<ImportSource>('pdf')
  const [cancelConfirmationOpen, setCancelConfirmationOpen] = useState(false)
  const controllerRef = useRef<AbortController | null>(null)
  const mountedRef = useRef(true)
  const { refresh: refreshWorkCounts } = useWorkCounts()
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      running && currentLocation.pathname !== nextLocation.pathname,
  )

  useEffect(() => {
    if (!running) return

    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [running])

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      controllerRef.current?.abort()
    }
  }, [])

  async function run(next: ImportSource) {
    if (next === 'pdf' && (!file || !fulfillmentType)) return
    setError('')
    setSource(next)
    setRunning(true)
    setSnapshot(null)
    const controller = new AbortController()
    controllerRef.current = controller
    try {
      const stream =
        next === 'tcgplayer'
          ? getNewOrdersFromTcgplayer(controller.signal)
          : importPackingSlip(file as File, fulfillmentType as FulfillmentType, controller.signal)
      for await (const update of stream) setSnapshot(update)
    } catch (caught) {
      if (controller.signal.aborted) {
        if (mountedRef.current) {
          setSnapshot((current) => ({
            ...(current ?? emptySnapshot),
            status: 'cancelled',
          }))
        }
      } else {
        setError(caught instanceof Error ? caught.message : 'The import could not be started.')
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      if (mountedRef.current) {
        setRunning(false)
        refreshWorkCounts()
      }
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void run('pdf')
  }

  function confirmCancel() {
    setCancelConfirmationOpen(false)
    controllerRef.current?.abort()
  }

  function confirmNavigation() {
    controllerRef.current?.abort()
    if (blocker.state === 'blocked') blocker.proceed()
  }

  const attemptFailed = snapshot?.attemptFailureCode?.startsWith('tcgplayer') ?? false
  const noNewOrders =
    source === 'tcgplayer' &&
    snapshot?.status === 'completed' &&
    !snapshot.attemptFailureCode &&
    snapshot.results.every((result) => result.failureCode === 'duplicateOrder')
  // On an API press an already-imported order is a normal outcome (FR-011): count them in one line
  // instead of listing each. PDF imports keep one row per result.
  const isAlreadyImported = (result: ImportSnapshot['results'][number]) =>
    result.failureCode === 'duplicateOrder'
  const alreadyImportedCount =
    source === 'tcgplayer' ? (snapshot?.results.filter(isAlreadyImported).length ?? 0) : 0
  const listedResults =
    source === 'tcgplayer'
      ? (snapshot?.results.filter((result) => !isAlreadyImported(result)) ?? [])
      : (snapshot?.results ?? [])
  // Pressing Get new orders again is the API retry, so only a PDF import offers a Retry button.
  const retry =
    source === 'pdf' &&
    (snapshot?.status === 'failed' ||
      snapshot?.status === 'interrupted' ||
      snapshot?.status === 'cancelled')
  // A count of 0 of 0 says nothing when the attempt failed before finding any orders.
  const showProgress = !(snapshot?.attemptFailureCode && snapshot.ordersDetected === 0)
  // These server messages already point to packing-slip upload, so the banner doesn't repeat it.
  const failureMessageMentionsPackingSlip =
    snapshot?.attemptFailureCode === 'tcgplayerNotConfigured' ||
    snapshot?.attemptFailureCode === 'tcgplayerUnavailable' ||
    snapshot?.attemptFailureCode === 'tcgplayerAccessRefused'

  // Cancel sits with the control that started the run: under Get new orders for an API press,
  // next to the progress in the packing-slip section for a PDF import.
  function renderCancel(placement: ImportSource) {
    if (!running || placement !== source) return null
    return (
      <button
        type="button"
        className="btn btn--danger-quiet"
        onClick={() => setCancelConfirmationOpen(true)}
      >
        Cancel Import
      </button>
    )
  }

  // Progress, results and banners for the latest run. They render under the control that started
  // it: the API results under Get new orders, the PDF results in the packing-slip section.
  function renderStatus(placement: ImportSource) {
    if (placement !== source) return null
    return (
      <>
        {error && (
          <div role="alert" className="alert alert--danger">
            <p>{error}</p>
          </div>
        )}
        {snapshot && (
          <div className="stack" aria-live="polite">
            {showProgress && (
              <p className="import-progress">
                {snapshot.ordersProcessed} of {snapshot.ordersDetected} orders processed
              </p>
            )}
            {snapshot.attemptFailureCode === 'summaryMismatch' && (
              <div role="alert" className="alert alert--warning">
                <p>Summary mismatch: {snapshot.attemptFailureMessage}</p>
              </div>
            )}
            {snapshot.attemptFailureCode === 'unreadablePdf' && (
              <div role="alert" className="alert alert--danger">
                <p>
                  This PDF could not be read as a packing slip. {snapshot.attemptFailureMessage}
                </p>
              </div>
            )}
            {attemptFailed && (
              <div role="alert" className="alert alert--danger">
                {snapshot.attemptFailureCode === 'tcgplayerResponseInvalid' ? (
                  <>
                    <p>
                      TCGplayer sent a reply the app didn't understand. A manager should check the
                      TCGplayer setup.
                    </p>
                    <p className="import-alert__detail small secondary">
                      {snapshot.attemptFailureMessage}
                    </p>
                  </>
                ) : (
                  <p>{snapshot.attemptFailureMessage}</p>
                )}
                {!failureMessageMentionsPackingSlip && (
                  <p>You can still upload a packing slip below.</p>
                )}
              </div>
            )}
            {noNewOrders && (
              <div className="alert">
                <p>No new orders.</p>
              </div>
            )}
            {alreadyImportedCount > 0 && (
              <div className="alert">
                <p>{alreadyImportedCount} already imported</p>
              </div>
            )}
            {snapshot.status === 'failed' && !attemptFailed && (
              <div role="alert" className="alert alert--danger">
                <p>
                  Import failed. {snapshot.operationFailureMessage} Completed orders remain
                  imported.
                </p>
              </div>
            )}
            {snapshot.status === 'interrupted' && (
              <div role="alert" className="alert alert--warning">
                <p>
                  Connection lost. These results are incomplete and potentially stale; some orders
                  may already have imported.
                </p>
              </div>
            )}
            {snapshot.status === 'cancelled' && (
              <div role="alert" className="alert alert--warning">
                <p>
                  Import cancelled. Completed orders remain imported and remaining processing
                  stopped.{' '}
                  {source === 'tcgplayer'
                    ? 'Press Get new orders to try again.'
                    : 'You can safely retry.'}
                </p>
              </div>
            )}
            <ul className="rows import-order-list">
              {listedResults.map((result, index) => (
                <li
                  key={`${result.sourceOrderIdentifier ?? 'unknown'}-${index}`}
                  className={`row ${result.outcome === 'succeeded' ? 'row--success' : 'row--danger'}`}
                  data-outcome={result.outcome}
                >
                  <strong>{result.sourceOrderIdentifier ?? 'Unknown order'}</strong>
                  <span>
                    {result.outcome === 'succeeded'
                      ? 'Imported successfully'
                      : (result.failureMessage ?? result.failureCode ?? 'Rejected')}
                  </span>
                </li>
              ))}
            </ul>
            {retry && (
              <button type="button" className="btn" onClick={() => void run(source)}>
                Retry import
              </button>
            )}
          </div>
        )}
      </>
    )
  }

  return (
    <main className="page">
      <PageHeader title="Import" />
      <section className="card card--panel import-panel">
        <div className="stack">
          <p className="secondary">Get the store's open orders from TCGplayer.</p>
          <button
            type="button"
            className="btn btn--primary btn--large btn--block"
            disabled={running}
            onClick={() => void run('tcgplayer')}
          >
            {running && source === 'tcgplayer' ? 'Getting orders…' : 'Get new orders'}
          </button>
          {renderCancel('tcgplayer')}
          {renderStatus('tcgplayer')}
        </div>
        <section className="stack">
          <h2>TCGplayer not working?</h2>
          <p className="secondary">
            Upload one packing slip PDF, 25 MB maximum. Every order in it must be the same type.
          </p>
          <form className="import-upload" onSubmit={submit}>
            <div className="import-file-picker">
              <input
                id="packing-slip"
                className="import-file-picker__input"
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null)
                  // The last file's type says nothing about this one.
                  setFulfillmentType(null)
                }}
              />
              <label htmlFor="packing-slip" className="btn">
                Choose packing slip PDF
              </label>
              <span className="secondary small">{file?.name ?? 'No file chosen'}</span>
            </div>
            {file && (
              <fieldset className="import-types">
                <legend className="field__label">What kind of orders are in it?</legend>
                {fulfillmentTypes.map((type) => (
                  <label key={type} className="choice">
                    <input
                      type="radio"
                      name="fulfillmentType"
                      checked={fulfillmentType === type}
                      disabled={running}
                      onChange={() => setFulfillmentType(type)}
                    />
                    <span className="choice__text">
                      <span>{fulfillmentTypeNames[type]}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            <button className="btn" disabled={!file || !fulfillmentType || running}>
              {running && source === 'pdf' ? 'Importing…' : 'Import orders'}
            </button>
          </form>
          {renderCancel('pdf')}
          {renderStatus('pdf')}
        </section>
      </section>
      {cancelConfirmationOpen && (
        <ConfirmationDialog
          title="Stop this import?"
          keepLabel="Keep importing"
          confirmLabel="Stop import"
          onKeep={() => setCancelConfirmationOpen(false)}
          onConfirm={confirmCancel}
        >
          <p>Completed orders remain imported. Remaining processing will stop.</p>
        </ConfirmationDialog>
      )}
      {blocker.state === 'blocked' && (
        <ConfirmationDialog
          title="Leave and stop this import?"
          keepLabel="Stay and continue"
          confirmLabel="Leave and stop"
          onKeep={() => blocker.reset()}
          onConfirm={confirmNavigation}
        >
          <p>Completed orders remain imported. Remaining processing will stop.</p>
        </ConfirmationDialog>
      )}
    </main>
  )
}

const emptySnapshot: ImportSnapshot = {
  status: 'cancelled',
  ordersDetected: 0,
  ordersProcessed: 0,
  succeededCount: 0,
  failedCount: 0,
  attemptFailureCode: null,
  attemptFailureMessage: null,
  operationFailureMessage: null,
  results: [],
}
