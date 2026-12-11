import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import LoadRetry from '../components/LoadRetry.jsx'
import { IconBack } from '../components/Icons.jsx'
import PairingBoard from '../components/PairingBoard.jsx'
import WishCard from '../components/WishCard.jsx'
import { myAssignment } from '../lib/exchange.js'
import { fromDbItem } from '../lib/gifts.js'
import { canPutBack } from '../lib/purchases.js'
import { managedDrawLines } from '../lib/managed.js'
import { notInDrawing } from '../lib/profiles.js'
import { useBell } from '../lib/store.jsx'
import { supabase } from '../lib/supabase.js'
import { rpcData, useRemoteLoad } from '../lib/useRemoteLoad.js'

export default function Assignment() {
  const { state, claimGift } = useBell()
  const demo = !supabase || state.backend !== 'live'
  const [naming, setNaming] = useState(null)
  const [name, setName] = useState(state.session?.name || 'Andrew')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [family, setFamily] = useState([])

  // A null answer is fine here (not in the drawing yet), so only errors and timeouts fail.
  const { status: loadStatus, data: remote, error: loadError, retry, setData: setRemote } = useRemoteLoad(
    () => rpcData(supabase, 'get_my_assignment'),
    { enabled: !demo },
  )

  useEffect(() => {
    if (demo) return undefined
    let cancelled = false
    // Who the people you manage (say your husband or kids) drew. Older databases
    // without this function just show nothing extra.
    supabase
      .rpc('get_managed_assignments')
      .then(({ data, error: rpcError }) => {
        if (cancelled || rpcError || !Array.isArray(data)) return
        setFamily(managedDrawLines(data))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [demo])

  const demoRow = myAssignment(state.exchange, 'andrew')
  const receiverName = remote?.receiver?.name || demoRow?.receiver?.name
  const items = remote?.receiver?.list?.items
    ? remote.receiver.list.items.map(fromDbItem)
    : demoRow
      ? (state.giftLists.find((list) => list.kidKey === demoRow.receiver.listKey)?.items || [])
      : []
  const status = remote?.status || state.exchange.eventStatus
  const slug = remote?.receiver?.list?.share_slug || state.giftLists.find((list) => list.kidKey === demoRow?.receiver?.listKey)?.shareSlug

  async function confirm(item) {
    setBusy(true)
    setError('')
    try {
      if (!demo && supabase) {
        const { error: rpcError } = await supabase.rpc('mark_gift_purchased', {
          p_slug: slug,
          p_item_id: item.id,
          p_name: name.trim() || null,
        })
        if (rpcError) throw rpcError
        const { data } = await supabase.rpc('get_my_assignment')
        if (data) setRemote(data)
      } else if (slug) {
        claimGift({ slug, itemId: item.id, name })
      }
      setNaming(null)
    } catch (err) {
      setError(err.message || 'Could not mark that gift')
    } finally {
      setBusy(false)
    }
  }

  const admin = state.memberRole === 'owner'
  const outOfDrawing = !demo && loadStatus === 'ready' && notInDrawing(state.giftAccess) && !receiverName

  async function putBack(item) {
    setBusy(true)
    setError('')
    try {
      const { error: rpcError } = await supabase.rpc('release_gift_purchase', { p_item_id: item.id })
      if (rpcError) throw rpcError
      const { data } = await supabase.rpc('get_my_assignment')
      if (data) setRemote(data)
    } catch (err) {
      setError(err.message || 'Could not put that gift back')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <Link to="/gifts" className="back-link"><IconBack /> Gift lists</Link>
      <div className="kicker">Secret Santa</div>
      <h1>Your person</h1>
      {!demo && loadStatus === 'error' && !remote && <LoadRetry message={loadError} onRetry={retry} />}
      {!demo && loadStatus === 'loading' && !remote && <p className="dim">Finding your person…</p>}
      {outOfDrawing && (
        <>
          <p className="lede">
            You’re not in this year’s Secret Santa, so there’s nobody to buy for here. You can still keep your own wish list
            and shop from anyone’s list.
          </p>
          <div className="stack-links">
            <Link className="btn big primary" to="/gifts/family">Everyone’s lists</Link>
          </div>
        </>
      )}
      {!receiverName && !outOfDrawing && (demo || loadStatus === 'ready') && (
        <p className="lede">
          {status === 'locked' || status === 'draft'
            ? 'Your name is not in this drawing.'
            : 'When the drawing is made, the person you are buying for shows up here. The full pairing list is also below.'}
        </p>
      )}
      {receiverName && (
        <>
          <p className="lede">You are buying for</p>
          <p className="assignment-name">{receiverName}</p>
          <p className="dim">Mark a gift once you have it, so nobody else buys the same one. {receiverName} cannot see these marks.</p>
          {error && <p className="form-error">{error}</p>}
          <div className="wish-grid">
            {items.map((item) => (
              <WishCard
                key={item.id}
                item={item}
                conceal={false}
                busy={busy}
                naming={naming === item.id}
                name={name}
                onName={setName}
                onStart={() => setNaming(item.id)}
                onCancel={() => setNaming(null)}
                onConfirm={() => confirm(item)}
                onRelease={!demo && canPutBack(item, { admin }) ? () => putBack(item) : null}
              />
            ))}
          </div>
          {items.length === 0 && <p className="lede">{receiverName} has not added ideas yet.</p>}
        </>
      )}
      <div style={{ marginTop: 28 }}>
        <PairingBoard />
      </div>
      {family.length > 0 && (
        <section className="managed-draw" aria-labelledby="family-draw" style={{ marginTop: 28 }}>
          <h2 className="section-label" id="family-draw">Your family’s people</h2>
          <p className="dim" style={{ marginTop: 0 }}>
            Who the family members you added are buying for. Only you and Andrew, who runs the drawing, can see these.
          </p>
          <div className="gift-index">
            {family.map((line) => (
              <div key={line.key} className="card pad">
                <p style={{ margin: 0 }}><strong>{line.text}</strong></p>
                {line.slug && (
                  <p className="dim" style={{ margin: '6px 0 0' }}>
                    <Link to={`/g/${line.slug}`}>Open {line.receiver}’s list</Link> to mark a gift as bought.
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
