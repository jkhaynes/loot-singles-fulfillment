import { pickingIssueTypes } from './ordersApi'
import type { PickingIssueType, ReportIssueRequest } from './ordersApi'
import type { OpenReport } from './reportDraft'

/**
 * Reporting a picking issue against one line. Extracted from OrderDetailPage in
 * 016-mobile-picking so the list view and the focused view share one form rather than
 * growing two that drift apart.
 */
export function ReportIssueForm({
  report,
  isSubmitting,
  isInPanel = false,
  onChange,
  onCancel,
  onSubmit,
}: {
  /** Kept by the caller, so what was typed outlives this form when a phone is turned (027). */
  report: OpenReport
  /** Nothing can be typed meanwhile: it would be lost once the report saves. */
  isSubmitting: boolean
  /** A phone's panel, whose main button is as large as in the other panels (027). */
  isInPanel?: boolean
  onChange: (report: OpenReport) => void
  onCancel: () => void
  onSubmit: (request: ReportIssueRequest) => void
}) {
  const { lineId } = report
  const change = (changed: Partial<OpenReport>) => onChange({ ...report, ...changed })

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
          issueType: report.issueType,
          requiredQuantity: toQuantity(report.requiredQuantity),
          foundQuantity: toQuantity(report.foundQuantity),
          note: report.note.trim() === '' ? null : report.note.trim(),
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
          value={report.issueType}
          disabled={isSubmitting}
          onChange={(event) => change({ issueType: event.target.value as PickingIssueType })}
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
            value={report.requiredQuantity}
            disabled={isSubmitting}
            onChange={(event) => change({ requiredQuantity: event.target.value })}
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
            value={report.foundQuantity}
            disabled={isSubmitting}
            onChange={(event) => change({ foundQuantity: event.target.value })}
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
          value={report.note}
          disabled={isSubmitting}
          onChange={(event) => change({ note: event.target.value })}
        />
      </div>
      <div className="issue-form__actions">
        <button
          type="submit"
          className={`btn btn--primary${isInPanel ? ' btn--large' : ''}`}
          disabled={isSubmitting}
        >
          Submit Issue
        </button>
        <button
          type="button"
          className={`btn${isInPanel ? ' btn--quiet' : ''}`}
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
