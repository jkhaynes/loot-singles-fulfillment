import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useBlocker } from 'react-router-dom'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import {
  emptySnapshot,
  getImportSettings,
  importPackingSlip,
  importSources,
  updateOrdersFromTcgplayer,
} from './importApi'
import type { ImportSettings, ImportSnapshot, ImportSource } from './importApi'
import { LoadError, Loading } from '../../components/LoadState'
import { PageHeader } from '../../components/PageHeader'
import { useLoad } from '../../components/useLoad'
import { ImportOutcome } from './ImportOutcome'
import { ImportSettingsSection } from './ImportSettingsSection'
import { fulfillmentTypeNames, fulfillmentTypes } from '../orders/ordersApi'
import type { FulfillmentType } from '../orders/ordersApi'
import { useWorkCounts } from '../navigation/workCounts'
import './ImportPage.css'

export function ImportPage() {
  const { data: settings, setData: setSettings, hasError, reload } = useLoad(getImportSettings)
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
          ? updateOrdersFromTcgplayer(controller.signal)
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

  function saveChoice(saved: ImportSettings) {
    setSettings(saved)
    // The last result was for the old choice.
    if (!running) setSnapshot(null)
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
  // Pressing Update orders again is the API retry, so only a PDF import offers a Retry button.
  const retry =
    source === 'pdf' && (snapshot?.status === 'failed' || snapshot?.status === 'interrupted')
  // These server messages already point to packing-slip upload, so the banner doesn't repeat it.
  const failureMessageMentionsPackingSlip =
    snapshot?.attemptFailureCode === 'tcgplayerNotConfigured' ||
    snapshot?.attemptFailureCode === 'tcgplayerUnavailable' ||
    snapshot?.attemptFailureCode === 'tcgplayerAccessRefused'

  const sourceName = importSources[source].name

  // Cancel takes the place of the button that started the run.
  function renderStart(from: ImportSource, className: string, start: ReactNode) {
    if (!running || from !== source) return start
    return (
      <button type="button" className={className} onClick={() => setCancelConfirmationOpen(true)}>
        Cancel {sourceName.toLowerCase()}
      </button>
    )
  }

  function renderProgress() {
    if (snapshot && snapshot.ordersDetected > 0) {
      const { ordersProcessed, ordersDetected } = snapshot
      return (
        <>
          <p>
            <strong>{ordersProcessed}</strong> of <strong>{ordersDetected}</strong> orders checked
          </p>
          <div className="progress">
            <div
              className="progress__fill"
              style={{ width: `${(ordersProcessed / ordersDetected) * 100}%` }}
            />
          </div>
        </>
      )
    }
    if (!running) return null
    return (
      <p className="import-waiting secondary">
        <span className="spinner" />
        {source === 'tcgplayer' ? 'Asking TCGplayer for orders…' : 'Reading the packing slip…'}
      </p>
    )
  }

  // Progress, results and banners for the latest run. They render under the control that started
  // it: the API results under Update orders, the PDF results in the packing-slip section.
  function renderStatus(placement: ImportSource) {
    if (placement !== source) return null
    return (
      <>
        {error && (
          <div role="alert" className="alert alert--danger">
            <p>{error}</p>
          </div>
        )}
        {(running || snapshot) && (
          <div className="stack" aria-live="polite">
            {renderProgress()}
            {snapshot && renderResult(snapshot)}
          </div>
        )}
      </>
    )
  }

  function renderResult(snapshot: ImportSnapshot) {
    return (
      <>
        {snapshot.attemptFailureCode === 'summaryMismatch' && (
          <div role="alert" className="alert alert--warning">
            <p>Summary mismatch: {snapshot.attemptFailureMessage}</p>
          </div>
        )}
        {snapshot.attemptFailureCode === 'unreadablePdf' && (
          <div role="alert" className="alert alert--danger">
            <p>This PDF could not be read as a packing slip. {snapshot.attemptFailureMessage}</p>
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
        {snapshot.status === 'failed' && !attemptFailed && (
          <div role="alert" className="alert alert--danger">
            <p>
              {sourceName} failed. {snapshot.operationFailureMessage} Completed orders remain
              imported.
            </p>
          </div>
        )}
        {snapshot.status === 'interrupted' && (
          <div role="alert" className="alert alert--warning">
            <p>
              Connection lost. These results are incomplete and potentially stale; some orders may
              already have imported.
            </p>
          </div>
        )}
        {!running && <ImportOutcome snapshot={snapshot} source={source} />}
        {retry && (
          <button type="button" className="btn" onClick={() => void run(source)}>
            Retry import
          </button>
        )}
      </>
    )
  }

  function renderPanel(current: ImportSettings) {
    return (
      <section className="card card--panel import-panel">
        <ImportSettingsSection settings={current} onSaved={saveChoice} />
        <div className="stack">
          {renderStart(
            'tcgplayer',
            'btn btn--block',
            <button
              type="button"
              className="btn btn--primary btn--large btn--block"
              disabled={running}
              onClick={() => void run('tcgplayer')}
            >
              {importSources.tcgplayer.start}
            </button>,
          )}
          <p className="secondary small">
            Brings in new orders, and takes off the ones finished or cancelled on TCGplayer.
          </p>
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
            {renderStart(
              'pdf',
              'btn',
              <button className="btn" disabled={!file || !fulfillmentType || running}>
                {importSources.pdf.start}
              </button>,
            )}
          </form>
          {renderStatus('pdf')}
        </section>
      </section>
    )
  }

  return (
    <main className="page">
      <PageHeader title="Import" />
      {hasError && <LoadError what="the import settings" onRetry={reload} />}
      {!hasError && !settings && <Loading what="the import settings" />}
      {settings && renderPanel(settings)}
      {cancelConfirmationOpen && (
        <ConfirmationDialog
          title={`Stop this ${sourceName.toLowerCase()}?`}
          keepLabel={source === 'tcgplayer' ? 'Keep updating' : 'Keep importing'}
          confirmLabel={`Stop ${sourceName.toLowerCase()}`}
          onKeep={() => setCancelConfirmationOpen(false)}
          onConfirm={confirmCancel}
        >
          <p>Changes made so far stay. The rest of the new orders will not come in.</p>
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
          <p>Orders that already came in stay. The rest will not be imported.</p>
        </ConfirmationDialog>
      )}
    </main>
  )
}
