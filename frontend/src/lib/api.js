export async function api(path, { token, method = 'GET', body } = {}) {
  const isFormData = body instanceof FormData
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(token && { Authorization: `Token ${token}` }),
      ...(body && !isFormData && { 'Content-Type': 'application/json' }),
    },
    body: body && (isFormData ? body : JSON.stringify(body)),
  })

  const data = await response.json().catch(() => null)
  return { response, data }
}
