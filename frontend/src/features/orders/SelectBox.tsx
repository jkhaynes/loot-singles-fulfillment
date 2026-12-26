interface SelectBoxProps {
  /** What ticking it selects. */
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

/** The tick box at the start of an order row, and above them all. */
export function SelectBox({ label, checked, onChange }: SelectBoxProps) {
  return (
    <label className="order__select">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  )
}
