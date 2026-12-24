import type { AuthenticatedEmployee } from './authApi'

export const firstNameOf = (employee: AuthenticatedEmployee) => employee.displayName.split(' ')[0]
