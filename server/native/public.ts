import { apiSites } from './public/api'
import { htmlSites } from './public/html'
import { spanishSites } from './public/spanish'
import type { Adapter } from './types'

export const publicSites: Adapter[] = [...apiSites, ...htmlSites, ...spanishSites]
