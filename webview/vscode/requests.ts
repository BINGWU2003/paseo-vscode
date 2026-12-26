// One collection per reply type and page. A missing reply is a delivery failure
// or timeout. Explicit cancellation (null) must not trigger UI on a closing page.
export function createRequests<R extends { id: string }>(nextId: () => string, timeoutMs: number) {
  const pending = new Map<string, {
    timer: ReturnType<typeof setTimeout>
    accepts?: (result: R) => boolean
    finish: (result?: R | null) => void
  }>()
  return {
    request(post: (id: string) => void | PromiseLike<boolean>, accepts?: (result: R) => boolean) {
      const id = nextId()
      return new Promise<R | null | undefined>((resolve) => {
        const timer = setTimeout(() => finish(), timeoutMs)
        function finish(result?: R | null) {
          clearTimeout(timer)
          pending.delete(id)
          resolve(result)
        }
        pending.set(id, { timer, accepts, finish })
        try {
          const posted = post(id)
          if (posted) {
            void Promise.resolve(posted).then((ok) => {
              if (!ok)
                finish()
            }, () => finish())
          }
        }
        catch {
          finish()
        }
      })
    },
    pause(id: string) {
      const request = pending.get(id)
      if (request)
        clearTimeout(request.timer)
    },
    complete(result: R) {
      const request = pending.get(result.id)
      if (request && (!request.accepts || request.accepts(result)))
        request.finish(result)
    },
    cancel() {
      for (const request of pending.values())
        request.finish(null)
    },
  }
}
