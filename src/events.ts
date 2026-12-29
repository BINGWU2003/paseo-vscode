export function createEvents() {
  const listeners = new Set<() => void>()
  return {
    emit() {
      for (const listener of [...listeners]) listener()
    },
    wait<T>(check: () => T | undefined, timeout = 10000) {
      return new Promise<T | undefined>((resolve) => {
        const timer = setTimeout(() => finish(), timeout)
        function finish(value?: T) {
          listeners.delete(run)
          clearTimeout(timer)
          resolve(value)
        }
        function run() {
          const value = check()
          if (value !== undefined)
            finish(value)
        }
        listeners.add(run)
        run()
      })
    },
  }
}
export type Events = ReturnType<typeof createEvents>
