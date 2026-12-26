import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import type { AuthenticatedEmployee } from '../auth/authApi'
import { firstNameOf } from '../auth/firstName'
import { HomeIcon, ImportIcon, ListIcon, ShoppingBagIcon } from '../../components/icons'
import { useWorkCounts } from './workCounts'

function TopBarLink({
  to,
  icon,
  count,
  countOf,
  children,
}: {
  to: string
  icon: ReactNode
  count?: number | null
  countOf?: string
  children: string
}) {
  return (
    <NavLink to={to} end={to === '/'} className="topbar__link">
      {icon}
      <span>{children}</span>
      {count ? (
        <>
          {' '}
          <span className="count" title={countOf}>
            {count}
          </span>
        </>
      ) : null}
    </NavLink>
  )
}

export function TopBar({ employee }: { employee: AuthenticatedEmployee }) {
  const { readyToPick, waitingToBePacked } = useWorkCounts()

  return (
    <header className="topbar">
      <strong className="topbar__brand">Loot Singles</strong>
      <nav className="topbar__links" aria-label="Main">
        <TopBarLink to="/" icon={<HomeIcon />}>
          Home
        </TopBarLink>
        <TopBarLink to="/orders" icon={<ListIcon />} count={readyToPick} countOf="Ready to pick">
          Orders
        </TopBarLink>
        <TopBarLink to="/import" icon={<ImportIcon />}>
          Import
        </TopBarLink>
        <TopBarLink
          to="/packing"
          icon={<ShoppingBagIcon />}
          count={waitingToBePacked}
          countOf="Waiting to be packed"
        >
          Packing
        </TopBarLink>
      </nav>
      <NameMenu employee={employee} />
    </header>
  )
}

function NameMenu({ employee }: { employee: AuthenticatedEmployee }) {
  const navigate = useNavigate()
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return

    function handlePointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false)
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  return (
    <div className="menu" ref={containerRef}>
      <button
        type="button"
        className="btn btn--quiet"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        {firstNameOf(employee)} <span aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
      </button>
      {isOpen && (
        <div className="menu__popover">
          {employee.role === 'ManagerAdmin' && (
            <Link to="/admin" className="menu__item" onClick={() => setIsOpen(false)}>
              Manage Employees
            </Link>
          )}
          <button
            type="button"
            className="menu__item"
            onClick={() => {
              setIsOpen(false)
              navigate('/log-out')
            }}
          >
            Log out
          </button>
        </div>
      )}
    </div>
  )
}
