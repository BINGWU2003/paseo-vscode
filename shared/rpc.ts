// One collection per reply type and page. A missing reply is a delivery failure
// or timeout. Explicit cancellation (null) must not trigger UI on a closing page.
export function createRequests<R extends { id: string }>(nextId: () => string, timeoutMs: number) {
  const pending = new Map<
    string,
    {
      extended?: boolean
      timer: ReturnType<typeof setTimeout>
      accepts?: (result: R) => boolean
      finish: (result?: R | null) => void
    }
  >()
  return {
    request(post: (id: string) => void | PromiseLike<boolean>, accepts?: (result: R) => boolean) {
      const id = nextId()
      return new Promise<R | null | undefined>((resolve) => {
        const timer = setTimeout(() => finish(), timeoutMs)
        function finish(result?: R | null) {
          const current = pending.get(id)
          if (current?.finish !== finish)
            return
          clearTimeout(current.timer)
          pending.delete(id)
          resolve(result)
        }
        pending.set(id, { timer, accepts, finish })
        try {
          const posted = post(id)
          if (posted) {
            void Promise.resolve(posted).then(
              (ok) => {
                if (!ok)
                  finish()
              },
              () => finish(),
            )
          }
        }
        catch {
          finish()
        }
      })
    },
    extend(id: string, timeout = 300000) {
      const request = pending.get(id)
      if (request && !request.extended) {
        request.extended = true
        clearTimeout(request.timer)
        request.timer = setTimeout(() => request.finish(), timeout)
      }
    },
    complete(result: R) {
      const request = pending.get(result.id)
      if (request && (!request.accepts || request.accepts(result)))
        request.finish(result)
    },
    cancel() {
      for (const request of pending.values()) request.finish(null)
    },
  }
}
