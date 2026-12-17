import { dataSites } from './private/data'
import { special } from './private/special'
import { tables } from './private/tables'
import type { Adapter } from './types'

export const privateSites: Adapter[] = [...tables, ...special, ...dataSites]
