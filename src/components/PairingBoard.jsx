import { useEffect, useState } from 'react'
import { formatChain, pairingChains } from '../lib/pairings.js'
import { useBell } from '../lib/store.jsx'
import { supabase } from '../lib/supabase.js'

/**
 * Full Secret Santa drawing for signed-in exchange members.
 * The RPC returns names only, and only after the caller is checked server-side.
 */
export default function PairingBoard() {
  const { state } = useBell()
  const live = Boolean(supabase) && state.backend === 'live' && Boolean(state.session)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(live)

  useEffect(() => {
    if (!live) return undefined
    let cancelled = false
    setLoading(true)
    supabase.rpc('get_exchange_pairings').then(({ data: rows, error: rpcError }) => {
      if (cancelled) return
      setLoading(false)
      if (rpcError) setError(rpcError.message || 'Could not load the pairings')
      else setData(rows)
    })
    return () => {
      cancelled = true
    }
  }, [live])

  if (!live && !data) return null
  if (loading) {
    return (
      <section className="card pad pairing-board" aria-labelledby="pairing-title">
        <h2 id="pairing-title" style={{ marginTop: 0 }}>Who’s paired with whom</h2>
        <p className="dim">Loading the pairings…</p>
      </section>
    )
  }
  if (error) {
    return (
      <section className="card pad pairing-board" aria-labelledby="pairing-title">
        <h2 id="pairing-title" style={{ marginTop: 0 }}>Who’s paired with whom</h2>
        <p className="form-error" role="alert">{error}</p>
      </section>
    )
  }

  const pairs = data?.pairs || []
  if (!pairs.length) return null
  const chains = pairingChains(pairs)

  return (
    <section className="card pad pairing-board" aria-labelledby="pairing-title">
      <div className="kicker">Christmas 2026</div>
      <h2 id="pairing-title" style={{ marginTop: 4 }}>Who’s paired with whom</h2>
      <p className="lede">
        Everyone in this year’s Secret Santa can see the full drawing. Here are the loops, then the full list.
      </p>
      <div className="pairing-chains">
        {chains.map((chain) => (
          <p key={chain.people.join('>')} className="pairing-chain">{formatChain(chain)}</p>
        ))}
      </div>
      <ul className="pair-list">
        {pairs.map((row) => (
          <li key={`${row.giver}-${row.receiver}`}>
            <strong>{row.giver}</strong> is buying for <strong>{row.receiver}</strong>
          </li>
        ))}
      </ul>
    </section>
  )
}
