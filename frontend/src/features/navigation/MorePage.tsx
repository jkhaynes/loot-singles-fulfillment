import { Link, useNavigate } from 'react-router-dom'
import type { AuthenticatedEmployee } from '../auth/authApi'
import { HomeIcon, ListIcon, ShoppingBagIcon } from '../../components/icons'
import { PageHeader } from '../../components/PageHeader'
import { useWorkCounts } from './workCounts'
import './MorePage.css'

/** The rest of the menu on a phone. */
export function MorePage({ employee }: { employee: AuthenticatedEmployee }) {
  const navigate = useNavigate()
  const { waitingToBePacked } = useWorkCounts()

  return (
    <main className="page">
      <PageHeader title="More" />
      <div className="link-rows">
        <Link to="/packing" className="link-row">
          <ShoppingBagIcon />
          <span className="link-row__title">
            {waitingToBePacked === null ? 'Packing' : `Packing · ${waitingToBePacked} waiting`}
          </span>
        </Link>
        {employee.role === 'ManagerAdmin' && (
          <Link to="/admin" className="link-row">
            <ListIcon />
            <span className="link-row__title">Manage Employees</span>
          </Link>
        )}
        <button
          type="button"
          className="link-row more-page__button"
          onClick={() => navigate('/log-out')}
        >
          <HomeIcon />
          <span className="link-row__title">Log out</span>
        </button>
      </div>
    </main>
  )
}
