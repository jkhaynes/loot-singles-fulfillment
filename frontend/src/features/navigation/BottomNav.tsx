import type { Ref } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { HomeIcon, ImportIcon, ListIcon, MoreIcon } from '../../components/icons'

/** Pages reached through More. */
const UNDER_MORE = ['/more', '/packing', '/admin']

interface BottomNavProps {
  /** Receives the element a page's main button goes in. */
  actionSlotRef: Ref<HTMLDivElement>
}

export function BottomNav({ actionSlotRef }: BottomNavProps) {
  const { pathname } = useLocation()
  const isUnderMore = UNDER_MORE.some((path) => pathname.startsWith(path))

  return (
    <div className="bottom">
      <div ref={actionSlotRef} className="bottom__action" />
      <nav className="bottom-nav" aria-label="Main">
        <NavLink to="/" end className="bottom-nav__item">
          <HomeIcon />
          Home
        </NavLink>
        <NavLink to="/orders" end className="bottom-nav__item">
          <ListIcon />
          Orders
        </NavLink>
        <NavLink to="/import" className="bottom-nav__item">
          <ImportIcon />
          Import
        </NavLink>
        <Link
          to="/more"
          className="bottom-nav__item"
          aria-current={isUnderMore ? 'page' : undefined}
        >
          <MoreIcon />
          More
        </Link>
      </nav>
    </div>
  )
}
