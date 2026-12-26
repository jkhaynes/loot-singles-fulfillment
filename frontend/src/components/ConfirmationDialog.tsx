import { useId, useState } from 'react'
import type { ReactNode } from 'react'

interface ConfirmationDialogProps {
  title: string
  children: ReactNode
  keepLabel: string
  confirmLabel: string
  onKeep: () => void
  onConfirm: () => void
  destructive?: boolean
  confirmWord?: string
  busy?: boolean
}

export function ConfirmationDialog({
  title,
  children,
  keepLabel,
  confirmLabel,
  onKeep,
  onConfirm,
  destructive = false,
  confirmWord,
  busy = false,
}: ConfirmationDialogProps) {
  const titleId = useId()
  const wordInputId = useId()
  const [typedWord, setTypedWord] = useState('')
  const wordMissing = confirmWord !== undefined && typedWord !== confirmWord
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby={titleId} className="overlay">
      <div className="dialog">
        <h2 id={titleId}>{title}</h2>
        <div className="dialog__body">
          {children}
          {confirmWord !== undefined && (
            <div className="field">
              <label className="field__label" htmlFor={wordInputId}>
                Type {confirmWord} to confirm
              </label>
              <input
                id={wordInputId}
                className="input"
                type="text"
                value={typedWord}
                autoComplete="off"
                disabled={busy}
                onChange={(e) => setTypedWord(e.target.value)}
              />
            </div>
          )}
        </div>
        <div className="dialog__actions">
          <button type="button" className="btn" autoFocus disabled={busy} onClick={onKeep}>
            {keepLabel}
          </button>
          <button
            type="button"
            className={`btn ${destructive ? 'btn--danger' : 'btn--primary'}`}
            disabled={busy || wordMissing}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
