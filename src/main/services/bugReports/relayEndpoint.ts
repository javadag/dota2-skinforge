export const REQUEST_TIMEOUT_MS = 20_000

export function baseEndpoint(endpoint: string): string {
  return endpoint.replace(/\/+$/, '')
}
