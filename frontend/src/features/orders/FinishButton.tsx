import { countOf } from '../../components/countOf'

interface FinishButtonProps {
  cardCount: number
  /** Waiting for the last saves, the label and the release. */
  isFinishing: boolean
  onFinish: () => void
}

/**
 * "Finish picking", not "Complete": the picking is what ends here. The order still has to be packed
 * or collected (PRD §36), so claiming it is complete overstates what just happened.
 */
export function FinishButton({ cardCount, isFinishing, onFinish }: FinishButtonProps) {
  return (
    <button
      type="button"
      className="btn btn--primary btn--large btn--block"
      disabled={isFinishing}
      onClick={onFinish}
    >
      {isFinishing ? 'Finishing…' : `Finish picking · ${countOf(cardCount, 'card')}`}
    </button>
  )
}
