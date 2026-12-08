import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { sortPairsByGiver } from '../lib/pairings.js'
import { useBell } from '../lib/store.jsx'
import { supabase } from '../lib/supabase.js'

/**
 * Full Secret Santa drawing for signed-in exchange members.
 * get_exchange_pairings returns giver/receiver names only, after checking the caller
 * server-side. The signed-in viewer's own match (and the receiver's list link) comes
 * from get_my_assignment, the same source as the "Your person" page.
 */
export default function PairingBoard() {
  const { state } = useBell()
  const live = Boolean(supabase) && state.backend === 'live' && Boolean(state.session)
  const [data, setData] = useState(null)
  const [mine, setMine] = useState(null)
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
    supabase.rpc('get_my_assignment').then(({ data: row, error: rpcError }) => {
      if (cancelled || rpcError) return
      setMine(row)
    })
    return () => {
      cancelled = true
    }
  }, [live])

  if (!live && !data) return null
  if (loading) {
    return (
      <section className="card pad pairing-board">
        <p className="pairing-status">Loading the pairings…</p>
      </section>
    )
  }
  if (error) {
    return (
      <section className="card pad pairing-board">
        <p className="form-error pairing-status" role="alert">{error}</p>
      </section>
    )
  }

  const pairs = sortPairsByGiver(data?.pairs)
  if (!pairs.length) return null

  const myReceiver = mine?.receiver?.name || ''
  const mySlug = mine?.receiver?.list?.share_slug || ''

  return (
    <div className="pairing-board">
      {myReceiver && (
        <section className="card pad pairing-mine" aria-labelledby="pairing-mine-title">
          <p className="pairing-mine-label" id="pairing-mine-title">You’re buying for</p>
          {mySlug ? (
            <Link className="pairing-mine-name is-link" to={`/g/${mySlug}`}>{myReceiver}</Link>
          ) : (
            <p className="pairing-mine-name">{myReceiver}</p>
          )}
          {mySlug && (
            <Link className="pairing-mine-open" to={`/g/${mySlug}`}>Open {myReceiver}’s list</Link>
          )}
        </section>
      )}

      <section className="card pad pairing-all" aria-labelledby="pairing-all-title">
        <h2 id="pairing-all-title" className="pairing-all-title">Everyone’s Secret Santa</h2>
        <p className="pairing-all-sub">Everyone in the drawing, A to Z by who is buying.</p>
        <ul className="pairing-rows">
          {pairs.map((row) => (
              <li key={`${row.giver}-${row.receiver}`} className="pairing-row">
                <span className="pairing-giver"><strong>{row.giver}</strong></span>
                <span className="pairing-verb">is buying for</span>
                <span className="pairing-receiver"><strong>{row.receiver}</strong></span>
              </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
