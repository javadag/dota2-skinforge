export const PNG_B64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString('base64')

export function workerRequest(body: unknown, ip = '1.1.1.1') {
  return new Request('https://relay.test/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
    body: JSON.stringify(body)
  })
}

export function githubFetch(calls: { url: string; init: RequestInit }[], status = 201) {
  return (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify({ html_url: 'https://github.com/o/r/issues/7', number: 7 }), { status })
  }) as unknown as typeof fetch
}
