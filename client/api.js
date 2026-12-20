export async function request(path = '', method = 'GET', data) {
  const response = await fetch('/api/incidents' + path, {
    method,
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  })
  const result = await response.json()
  if (!response.ok) {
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
