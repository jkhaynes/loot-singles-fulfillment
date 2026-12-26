import { useState } from 'react'
import { pickingIssueTypes } from './ordersApi'
import type { PickingIssueDetail, PickingIssueType, ReportIssueRequest } from './ordersApi'

/**
 * Reporting a picking issue against one line. Extracted from OrderDetailPage in
 * 016-mobile-picking so the list view and the focused view share one form rather than
 * growing two that drift apart.
 */
export function ReportIssueForm({
  lineId,
  isSubmitting,
  initial,
  onCancel,
  onSubmit,
}: {
  lineId: number
  isSubmitting: boolean
  /**
   * A report to start from, so changing one is an edit rather than re-entering it (018 FR-016).
   * Without one the form starts blank, as a first report does.
   *
   * Read once, when the form opens: the fields are state from here on, so the picker keeps what
   * they typed. A caller showing a different report must therefore unmount this form and mount it
   * again — which every caller does today, by closing the form before opening another (branch
   * review BR-002).
   */
  initial?: PickingIssueDetail | null
  onCancel: () => void
  onSubmit: (request: ReportIssueRequest) => void
}) {
  const [issueType, setIssueType] = useState<PickingIssueType>(
    initial?.issueType ?? pickingIssueTypes[0].value,
  )
  const [requiredQuantity, setRequiredQuantity] = useState(
    initial?.requiredQuantity?.toString() ?? '',
  )
  const [foundQuantity, setFoundQuantity] = useState(initial?.foundQuantity?.toString() ?? '')
  const [note, setNote] = useState(initial?.note ?? '')

  function toQuantity(value: string): number | null {
    const trimmed = value.trim()
    return trimmed === '' ? null : Number(trimmed)
  }

  return (
    <form
      className="card stack issue-form"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit({
          issueType,
          requiredQuantity: toQuantity(requiredQuantity),
          foundQuantity: toQuantity(foundQuantity),
          note: note.trim() === '' ? null : note.trim(),
        })
      }}
    >
      <div className="field">
        <label className="field__label" htmlFor={`issue-type-${lineId}`}>
          Issue type
        </label>
        <select
          className="select"
          id={`issue-type-${lineId}`}
          value={issueType}
          onChange={(event) => setIssueType(event.target.value as PickingIssueType)}
        >
          {pickingIssueTypes.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </select>
      </div>
      <div className="issue-form__quantities">
        <div className="field">
          <label className="field__label" htmlFor={`required-quantity-${lineId}`}>
            Quantity required
          </label>
          <input
            className="input"
            id={`required-quantity-${lineId}`}
            type="number"
            min="0"
            inputMode="numeric"
            value={requiredQuantity}
            onChange={(event) => setRequiredQuantity(event.target.value)}
          />
        </div>
        <div className="field">
          <label className="field__label" htmlFor={`found-quantity-${lineId}`}>
            Quantity found
          </label>
          <input
            className="input"
            id={`found-quantity-${lineId}`}
            type="number"
            min="0"
            inputMode="numeric"
            value={foundQuantity}
            onChange={(event) => setFoundQuantity(event.target.value)}
          />
        </div>
      </div>
      <div className="field">
        <label className="field__label" htmlFor={`issue-note-${lineId}`}>
          Note (optional)
        </label>
        <textarea
          className="input"
          id={`issue-note-${lineId}`}
          rows={2}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <div className="issue-form__actions">
        <button type="submit" className="btn btn--primary" disabled={isSubmitting}>
          Submit Issue
        </button>
        <button type="button" className="btn" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </button>
      </div>
    </form>
  )
}
