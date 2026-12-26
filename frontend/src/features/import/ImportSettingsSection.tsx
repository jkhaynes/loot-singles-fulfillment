import { useCallback, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Toast } from '../../components/Toast'
import { useAuth } from '../auth/AuthContext'
import { FulfillmentTypeTag } from '../orders/FulfillmentTypeTag'
import type { FulfillmentType } from '../orders/ordersApi'
import { saveImportSettings } from './importApi'
import type { ImportSettings } from './importApi'

/** What can be imported, by type. The names are TCGplayer's own. */
const choices: {
  type: FulfillmentType
  statuses: { key: keyof ImportSettings; name: string }[]
}[] = [
  { type: 'inStorePickup', statuses: [{ key: 'received', name: 'Received' }] },
  {
    type: 'shipping',
    statuses: [
      { key: 'readyToShip', name: 'Ready To Ship' },
      { key: 'processing', name: 'Processing' },
    ],
  },
]

interface ImportSettingsSectionProps {
  settings: ImportSettings
  onSaved: (settings: ImportSettings) => void
}

/** Which TCGplayer orders the store imports. Everyone sees it; managers can change it. */
export function ImportSettingsSection({ settings, onSaved }: ImportSettingsSectionProps) {
  const { employee } = useAuth()
  const isManager = employee?.role === 'ManagerAdmin'
  const [isChanging, setIsChanging] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const hideToast = useCallback(() => setJustSaved(false), [])

  return (
    <section className="stack">
      <div className="import-settings__heading">
        <h2>What gets imported</h2>
        {isManager && (
          <button
            type="button"
            className="btn btn--small"
            aria-label="Change what gets imported"
            onClick={() => setIsChanging(true)}
          >
            Change
          </button>
        )}
      </div>
      {choices.map(({ type, statuses }) => {
        const chosen = statuses.filter(({ key }) => settings[key]).map(({ name }) => name)
        return (
          <div key={type} className="import-settings__type">
            <FulfillmentTypeTag type={type} />
            {chosen.length > 0 ? (
              <span>{chosen.join(', ')}</span>
            ) : (
              <span className="muted">Not imported</span>
            )}
          </div>
        )
      })}
      <p className="small muted">
        {isManager
          ? 'This applies to everyone in the store.'
          : 'A manager chooses this for the store.'}
      </p>
      {isChanging && (
        <ImportSettingsDialog
          settings={settings}
          onCancel={() => setIsChanging(false)}
          onSaved={(saved) => {
            setIsChanging(false)
            setJustSaved(true)
            onSaved(saved)
          }}
        />
      )}
      {justSaved && <Toast onDone={hideToast}>Saved. The next update will use this.</Toast>}
    </section>
  )
}

interface ImportSettingsDialogProps extends ImportSettingsSectionProps {
  onCancel: () => void
}

function ImportSettingsDialog({ settings, onSaved, onCancel }: ImportSettingsDialogProps) {
  const titleId = useId()
  const [draft, setDraft] = useState(settings)
  const [isSaving, setIsSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const isNothingChosen = !Object.values(draft).includes(true)

  async function save(event: FormEvent) {
    event.preventDefault()
    setIsSaving(true)
    setSaveFailed(false)
    try {
      await saveImportSettings(draft)
      onSaved(draft)
    } catch {
      setSaveFailed(true)
      setIsSaving(false)
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="overlay">
      <form className="dialog" onSubmit={(event) => void save(event)}>
        <h2 id={titleId}>What gets imported</h2>
        <div className="dialog__body">
          <p>Applies to everyone, from the next update on. Orders already here stay.</p>
          {saveFailed && (
            <div role="alert" className="alert alert--danger">
              <p>Couldn't save. Nothing changed. Try again.</p>
            </div>
          )}
          {choices.map(({ type, statuses }) => (
            <fieldset key={type} className="import-types">
              <legend>
                <FulfillmentTypeTag type={type} />
              </legend>
              {statuses.map(({ key, name }) => (
                <label key={key} className="choice">
                  <input
                    type="checkbox"
                    checked={draft[key]}
                    disabled={isSaving}
                    onChange={(event) => setDraft({ ...draft, [key]: event.target.checked })}
                  />
                  <span className="choice__text">
                    <span>{name}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
          {isNothingChosen && (
            <p className="field__error" role="alert">
              Choose at least one kind of order.
            </p>
          )}
        </div>
        <div className="dialog__actions">
          <button type="button" className="btn" autoFocus disabled={isSaving} onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn--primary" disabled={isNothingChosen || isSaving}>
            {isSaving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  )
}
