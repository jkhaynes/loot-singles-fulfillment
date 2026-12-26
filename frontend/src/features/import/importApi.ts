import type { CloseReason, FulfillmentType } from '../orders/ordersApi'

export type ImportStatus = 'inProgress' | 'completed' | 'failed' | 'interrupted' | 'cancelled'
// Per-order codes the UI knows by name. PDF imports carry further codes, so any string is allowed.
export type ImportFailureCode =
  'duplicateOrder' | 'incompleteOrder' | 'tcgplayerResponseInvalid' | (string & {})
export type ImportAttemptFailureCode =
  | 'summaryMismatch'
  | 'unreadablePdf'
  | 'tcgplayerNotConfigured'
  | 'tcgplayerUnavailable'
  | 'tcgplayerAccessRefused'
  | 'tcgplayerResponseInvalid'
export interface ImportOrderResult {
  sourceOrderIdentifier: string | null
  outcome: 'succeeded' | 'rejected'
  failureCode: ImportFailureCode | null
  failureMessage: string | null
  resultingOrderId: number | null
  /** Null for an order that didn't come in. */
  fulfillmentType: FulfillmentType | null
}
// An order that is already here is a normal outcome, so it is counted and never called a failure.
export const isAlreadyImported = (result: ImportOrderResult) =>
  result.failureCode === 'duplicateOrder'

/** An order that was already here, and that an update took off the lists. */
export interface ClosedOrder {
  orderId: number
  tcgplayerOrderId: string
  reason: CloseReason
  /** The type it had here, so where its cards were put. */
  fulfillmentType: FulfillmentType
  wasPicked: boolean
  /** It needed attention, so its sleeve went to the review area. */
  needsAttention: boolean
  /** Who is still picking it. It stays listed until they release it. */
  claimedByEmployeeId: number | null
  claimedByEmployeeName: string | null
}

export interface ImportSnapshot {
  status: ImportStatus
  ordersDetected: number
  ordersProcessed: number
  succeededCount: number
  failedCount: number
  attemptFailureCode: ImportAttemptFailureCode | null
  attemptFailureMessage: string | null
  operationFailureMessage: string | null
  results: ImportOrderResult[]
  closed: ClosedOrder[]
  /** Closed orders that came back because they are open on TCGplayer again. */
  reopenedCount: number
}

export const emptySnapshot: ImportSnapshot = {
  status: 'inProgress',
  ordersDetected: 0,
  ordersProcessed: 0,
  succeededCount: 0,
  failedCount: 0,
  attemptFailureCode: null,
  attemptFailureMessage: null,
  operationFailureMessage: null,
  results: [],
  closed: [],
  reopenedCount: 0,
}

export type ImportSource = 'tcgplayer' | 'pdf'

/** What the page calls a run from each source, and the button that starts it. */
export const importSources: Record<ImportSource, { name: string; start: string }> = {
  tcgplayer: { name: 'Update', start: 'Update orders' },
  pdf: { name: 'Import', start: 'Import orders' },
}

/** Which TCGplayer orders the store imports, by their status there. */
export interface ImportSettings {
  readyToShip: boolean
  processing: boolean
  received: boolean
}

export async function getImportSettings(): Promise<ImportSettings> {
  const response = await fetch('/api/imports/settings', { credentials: 'include' })
  if (!response.ok) throw new Error(`Failed to load the import settings: ${response.status}`)
  return (await response.json()) as ImportSettings
}

export async function saveImportSettings(settings: ImportSettings): Promise<void> {
  const response = await fetch('/api/imports/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(settings),
  })
  if (!response.ok) throw new Error(`Failed to save the import settings: ${response.status}`)
}

const errors: Record<number, string> = {
  400: 'Choose one PDF file and say which kind of orders it holds.',
  401: 'Your session expired. Please log in again.',
  413: 'The PDF must be 25 MB or smaller.',
  415: 'The selected file must be a PDF.',
  500: 'The server could not start the import. Please retry.',
}
const tcgplayerErrors: Record<number, string> = {
  401: errors[401],
  500: errors[500],
}
export async function* importPackingSlip(
  file: File,
  fulfillmentType: FulfillmentType,
  signal?: AbortSignal,
): AsyncGenerator<ImportSnapshot> {
  const form = new FormData()
  form.append('file', file)
  form.append('fulfillmentType', fulfillmentType)
  yield* readImportStream(
    fetch('/api/imports', { method: 'POST', body: form, credentials: 'include', signal }),
    errors,
    signal,
  )
}
export async function* updateOrdersFromTcgplayer(
  signal?: AbortSignal,
): AsyncGenerator<ImportSnapshot> {
  yield* readImportStream(
    fetch('/api/imports/tcgplayer', { method: 'POST', credentials: 'include', signal }),
    tcgplayerErrors,
    signal,
  )
}
async function* readImportStream(
  request: Promise<Response>,
  statusMessages: Record<number, string>,
  signal?: AbortSignal,
): AsyncGenerator<ImportSnapshot> {
  const response = await request
  if (!response.ok)
    throw new Error(
      statusMessages[response.status] ?? `The import request failed (status ${response.status}).`,
    )
  if (!response.body) throw new Error('The server returned no import stream.')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  let last: ImportSnapshot | null = null
  try {
    while (true) {
      const { value, done } = await reader.read()
      buffer += value ?? ''
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      if (done && buffer.trim()) lines.push(buffer)
      for (const line of lines) {
        if (!line.trim()) continue
        last = JSON.parse(line) as ImportSnapshot
        yield last
        if (last.status === 'completed' || last.status === 'failed') return
      }
      if (done) break
    }
  } catch (caught) {
    if (signal?.aborted) throw caught
    /* an incomplete stream is represented as Interrupted below */
  }
  yield { ...(last ?? emptySnapshot), status: 'interrupted' }
}
