import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from './AuthContext'

/**
 * Logging out is a page to go to, so leaving in the middle of an import asks first, as leaving for
 * any other page does.
 */
export function LogOutPage() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const [hasError, setHasError] = useState(false)

  function logOut() {
    setHasError(false)
    logout()
      // Staying on this address would log out whoever logs in next.
      .then(() => navigate('/', { replace: true }))
      .catch(() => setHasError(true))
  }

  useEffect(() => {
    logOut()
    // Once, on arrival. Logging out re-renders this page with a new `logout`.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!hasError) return null

  return (
    <main className="page">
      <div className="alert alert--danger" role="alert">
        <p>Couldn't log out. You're still logged in.</p>
        <p>Check the connection, then try again.</p>
        <div className="dialog__actions">
          <button type="button" className="btn" onClick={logOut}>
            Try again
          </button>
          <Link to="/" className="btn btn--quiet">
            Go to Home
          </Link>
        </div>
      </div>
    </main>
  )
}
