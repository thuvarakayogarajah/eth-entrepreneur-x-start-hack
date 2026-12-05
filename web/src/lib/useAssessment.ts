import { useEffect, useState } from 'react'

import { assess, type AssessResponse } from '@/lib/rules'

/**
 * Asks the rules engine (WebAssembly, in this browser) whenever the request changes. Results update live; an older answer never
 * overwrites a newer one. `request` is the JSON of the request, or null when there is nothing to assess.
 */
export function useAssessment(request: string | null) {
  const [state, setState] = useState<{ request: string | null; data: AssessResponse | null; error: boolean }>({
    request: null,
    data: null,
    error: false,
  })

  useEffect(() => {
    if (!request) return
    const controller = new AbortController()
    assess(JSON.parse(request), controller.signal)
      .then(data => setState({ request, data, error: false }))
      .catch(e => {
        if (!controller.signal.aborted) setState({ request, data: null, error: true })
        void e
      })
    return () => controller.abort()
  }, [request])

  // While a new answer is on its way, keep showing the last one (it arrives in milliseconds); no request, no data.
  return request ? { ...state, loading: state.request !== request } : { request, data: null, error: false, loading: false }
}
