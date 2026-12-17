export function searchCache<T>() {
  const results = new Map<string, { until: number; value: Promise<T> }>()
  return async (source: string, query: string, load: () => Promise<T>) => {
    const now = Date.now()
    for (const [key, entry] of results) if (entry.until <= now) results.delete(key)
    const key = JSON.stringify([source, query])
    const cached = results.get(key)
    if (cached) return cached.value
    const entry = { until: now + 120_000, value: load() }
    if (results.size >= 128) results.delete(results.keys().next().value!)
    results.set(key, entry)
    try {
      const value = await entry.value
      entry.until = Date.now() + 15_000
      return value
    } catch (error) {
      if (results.get(key) === entry) results.delete(key)
      throw error
    }
  }
}
