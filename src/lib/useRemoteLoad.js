import { useCallback, useEffect, useRef, useState } from 'react'

export const LOAD_TIMEOUT_MS = 9000
export const LOAD_FAILED_MESSAGE = 'Couldn’t load — try again.'

/**
 * Run an RPC through supabase-js and throw on an error object (supabase-js returns
 * errors instead of throwing, which is easy to leave unhandled).
 */
export async function rpcData(supabase, name, args) {
  const { data, error } = await (args === undefined ? supabase.rpc(name) : supabase.rpc(name, args))
  if (error) throw new Error(error.message || LOAD_FAILED_MESSAGE)
  return data
}

/**
 * Load remote data so a screen can never sit on "Loading…" forever.
 *
 * - `load()` returns a promise for the data (throw to fail).
 * - After `timeoutMs` with no answer the status becomes 'error' and the screen should
 *   show a "Try again" button wired to `retry`.
 * - A late answer for the current attempt is still accepted, so a slow phone recovers
 *   on its own.
 * - When the tab becomes visible again (iOS Safari suspends tabs) and the screen is
 *   still loading or errored, it retries automatically.
 * - `emptyIsError`: a null/empty answer counts as a failure (the screen needs data).
 *
 * Returns { status: 'idle'|'loading'|'ready'|'error', data, error, retry, setData }.
 */
export function useRemoteLoad(load, { enabled = true, deps = [], timeoutMs = LOAD_TIMEOUT_MS, emptyIsError = false } = {}) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ status: enabled ? 'loading' : 'idle', data: null, error: '' })
  const loadRef = useRef(load)
  loadRef.current = load
  const statusRef = useRef(state.status)
  statusRef.current = state.status

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const setData = useCallback((next) => {
    setState((prev) => ({ status: 'ready', data: typeof next === 'function' ? next(prev.data) : next, error: '' }))
  }, [])

  useEffect(() => {
    if (!enabled) {
      setState({ status: 'idle', data: null, error: '' })
      return undefined
    }
    let current = true
    let settled = false
    setState((prev) => ({ status: 'loading', data: prev.data, error: '' }))
    const timer = setTimeout(() => {
      if (!current || settled) return
      setState((prev) => ({ status: 'error', data: prev.data, error: LOAD_FAILED_MESSAGE }))
    }, timeoutMs)
    Promise.resolve()
      .then(() => loadRef.current())
      .then(
        (data) => {
          if (!current) return
          settled = true
          clearTimeout(timer)
          const empty = data === null || data === undefined || (Array.isArray(data) && data.length === 0)
          if (emptyIsError && empty) {
            setState((prev) => ({ status: 'error', data: prev.data, error: LOAD_FAILED_MESSAGE }))
          } else {
            setState({ status: 'ready', data, error: '' })
          }
        },
        (err) => {
          if (!current) return
          settled = true
          clearTimeout(timer)
          setState((prev) => ({ status: 'error', data: prev.data, error: (err && err.message) || LOAD_FAILED_MESSAGE }))
        },
      )
    return () => {
      current = false
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, attempt, timeoutMs, emptyIsError, ...deps])

  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return undefined
    function onVisible() {
      if (document.visibilityState !== 'visible') return
      if (statusRef.current === 'loading' || statusRef.current === 'error') setAttempt((n) => n + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [enabled])

  return { status: state.status, data: state.data, error: state.error, retry, setData }
}
