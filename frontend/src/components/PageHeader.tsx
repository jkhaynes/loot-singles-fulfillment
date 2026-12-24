import type { ReactNode } from 'react'

export interface PageHeaderProps {
  title: ReactNode
  /** One line under the title, on a computer only. */
  sub?: ReactNode
  /** What sits at the right of the title. */
  children?: ReactNode
}

/** The title bar every page starts with. */
export function PageHeader({ title, sub, children }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {sub && <p className="page-header__sub desk">{sub}</p>}
      </div>
      {children}
    </header>
  )
}
