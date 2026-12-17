export function searchCache<T>() {
  const results = new Map<string, { until: number; value: Promise<T> }>()
  const failures = new Map<string, { until: number; count: number; error: unknown }>()
  return async (source: string, query: string, load: () => Promise<T>) => {
    const now = Date.now()
    for (const [key, entry] of results) if (entry.until <= now) results.delete(key)
    for (const [key, entry] of failures) if (entry.until <= now) failures.delete(key)
    const key = JSON.stringify([source, query])
    const cached = results.get(key)
    if (cached) return cached.value
    const failure = failures.get(source)
    if (failure && failure.count >= 2) throw failure.error
    const entry = { until: now + 120_000, value: load() }
    if (results.size >= 128) results.delete(results.keys().next().value!)
    results.set(key, entry)
    try {
      const value = await entry.value
      entry.until = Date.now() + 15_000
      failures.delete(source)
      return value
    } catch (error) {
      if (results.get(key) === entry) results.delete(key)
      const count = (failures.get(source)?.count ?? 0) + 1
      if (failures.size >= 128) failures.delete(failures.keys().next().value!)
      failures.set(source, { until: Date.now() + 30_000, count, error })
      throw error
    }
  }
}
