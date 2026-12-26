import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const shared = {
  className: 'icon',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

export function ShoppingBagIcon(props: IconProps) {
  return (
    <svg {...shared} {...props}>
      <path d="M6 8h12l-1 12H7L6 8Z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </svg>
  )
}

export function MagnifierPlusIcon(props: IconProps) {
  return (
    <svg {...shared} {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m16.5 16.5 4 4M11 8v6M8 11h6" />
    </svg>
  )
}

export function ClockIcon(props: IconProps) {
  return (
    <svg {...shared} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 3" />
    </svg>
  )
}

export function AlertTriangleIcon(props: IconProps) {
  return (
    <svg {...shared} {...props}>
      <path d="M12 3 2 20h20L12 3Z" />
      <path d="M12 10v4" />
      <path d="M12 17h.01" />
    </svg>
  )
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...shared} {...props}>
      <path d="m5 12 5 5 9-10" />
    </svg>
  )
}

export function CheckCircleIcon(props: IconProps) {
  return (
    <svg {...shared} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  )
}

export function HomeIcon(props: IconProps) {
  return (
    <svg {...shared} {...props}>
      <path d="m3 11 9-8 9 8" />
      <path d="M5 9.5V20h14V9.5" />
      <path d="M10 20v-6h4v6" />
    </svg>
  )
}

export function ListIcon(props: IconProps) {
  return (
    <svg {...shared} {...props}>
      <path d="M9 6h12M9 12h12M9 18h12" />
      <path d="M4 6h.01M4 12h.01M4 18h.01" />
    </svg>
  )
}

export function ImportIcon(props: IconProps) {
  return (
    <svg {...shared} {...props}>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M4 20h16" />
    </svg>
  )
}

export function MoreIcon(props: IconProps) {
  return (
    <svg {...shared} {...props}>
      <path d="M5 12h.01M12 12h.01M19 12h.01" />
    </svg>
  )
}

export function StoreIcon(props: IconProps) {
  return (
    <svg {...shared} {...props}>
      <path d="M4 10v10h16V10" />
      <path d="M3 10 5 4h14l2 6H3Z" />
      <path d="M10 20v-6h4v6" />
    </svg>
  )
}

export function TruckIcon(props: IconProps) {
  return (
    <svg {...shared} {...props}>
      <path d="M2 6h12v11H2z" />
      <path d="M14 10h4l4 4v3h-8" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="18" cy="18" r="2" />
    </svg>
  )
}
