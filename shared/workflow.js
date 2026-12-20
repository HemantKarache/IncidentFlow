export const services = [
  'API Gateway',
  'Payments',
  'Authentication',
  'Web App',
  'Database',
  'Notifications',
]
export const priorities = { P1: 'Critical', P2: 'High', P3: 'Medium', P4: 'Low' }
export const transitions = {
  Open: ['Investigating'],
  Investigating: ['Monitoring'],
  Monitoring: ['Resolved', 'Investigating'],
  Resolved: ['Investigating'],
}

export function actionLabel(from, to) {
  if (from === 'Resolved') return 'Reopen incident'
  if (to === 'Resolved') return 'Resolve incident'
  if (to === 'Monitoring') return 'Start monitoring'
  return from === 'Open' ? 'Start investigation' : 'Resume investigation'
}

export const ticket = id => 'INC-' + id
