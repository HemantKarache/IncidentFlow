export const roles = ['Admin', 'Engineer', 'Viewer']

export function canEditIncidents(role) {
  return role === 'Admin' || role === 'Engineer'
}
