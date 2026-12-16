import { z } from 'zod'

export const exitAlias = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/)
export const tunnelAlias = exitAlias.refine((name) => name !== 'direct')
const routes = z.record(z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/), z.array(tunnelAlias))

export function parseTrackerRoutes(input: unknown) {
  try {
    return routes.parse(typeof input === 'string' ? JSON.parse(input) : input)
  } catch {
    throw Error('Invalid TRACKER_ROUTES')
  }
}
