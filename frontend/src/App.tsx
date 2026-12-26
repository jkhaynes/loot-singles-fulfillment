import { Route, Routes } from 'react-router-dom'
import { LoginPage } from './features/auth/LoginPage'
import { useAuth } from './features/auth/AuthContext'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { ImportPage } from './features/import/ImportPage'
import { OrderDetailPage } from './features/orders/OrderDetailPage'
import { OrdersPage } from './features/orders/OrdersPage'
import { PackingDeskPage } from './features/packing/PackingDeskPage'
import { AdminPage } from './features/admin/AdminPage'
import { AppShell } from './features/navigation/AppShell'
import { MorePage } from './features/navigation/MorePage'
import { LogOutPage } from './features/auth/LogOutPage'
import { RequireManagerAdmin } from './features/admin/RequireManagerAdmin'

function App() {
  const { employee, isLoading, login } = useAuth()

  if (isLoading) {
    return null
  }

  if (!employee) {
    return <LoginPage onLoginSuccess={login} />
  }

  return (
    <Routes>
      <Route element={<AppShell employee={employee} />}>
        <Route path="/" element={<DashboardPage employee={employee} />} />
        <Route path="/import" element={<ImportPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/packing" element={<PackingDeskPage />} />
        <Route path="/packing/:orderId" element={<PackingDeskPage />} />
        <Route path="/more" element={<MorePage employee={employee} />} />
        <Route
          path="/admin"
          element={
            <RequireManagerAdmin>
              <AdminPage />
            </RequireManagerAdmin>
          }
        />
      </Route>
      <Route path="/orders/:orderId" element={<OrderDetailPage />} />
      <Route path="/log-out" element={<LogOutPage />} />
    </Routes>
  )
}

export default App
