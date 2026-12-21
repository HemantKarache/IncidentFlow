export function request(path = '', method = 'GET', data) {
  return send('/api/incidents' + path, method, data)
}

export function getSession(method = 'GET', data) {
  return send('/api/session', method, data)
}

export function getSlaSettings() {
  return send('/api/settings/sla', 'GET')
}

export function saveSlaSettings(version, hours) {
  return send('/api/settings/sla', 'PUT', { version, hours })
}

async function send(url, method, data) {
  const response = await fetch(url, {
    method,
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  })
  const result = await response.json()
  if (!response.ok) {
    if (response.status === 401 && url !== '/api/session') {
      window.dispatchEvent(new Event('session-ended'))
    }
    const error = new Error(result.error || 'Something went wrong. Try again.')
    error.status = response.status
    throw error
  }
  return result
}

export function message(error) {
  return error.status
    ? error.message
    : 'Cannot reach the server. Check your connection and reload before retrying.'
}
