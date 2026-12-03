import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconBack } from '../components/Icons.jsx'
import PairingBoard from '../components/PairingBoard.jsx'
import { ideaCount } from '../lib/exchange.js'
import { checkManualPairs, freeReceivers, notInDrawing } from '../lib/profiles.js'
import { useBell } from '../lib/store.jsx'
import { supabase } from '../lib/supabase.js'

const MODE_KEY = 'micasa-santa-mode'
const PICKS_KEY = 'micasa-santa-offline-picks'

function peopleOf(group, participants) {
  return participants.filter((person) => person.groupId === group.id)
}

export default function SecretSanta() {
  const {
    state,
    drawSanta,
    lockSanta,
    setInDraw,
    setAvoidGroup,
    saveMeganContact,
  } = useBell()
  const demo = !supabase || state.backend !== 'live'
  const isAdmin = demo || state.memberRole === 'owner' || state.session?.demo
  const [remote, setRemote] = useState(null)
  const [contacts, setContacts] = useState(null)
  const [error, setError] = useState('')
  const [meganPhone, setMeganPhone] = useState('')
  const [meganEmail, setMeganEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [avoidChoice, setAvoidChoice] = useState(null)
  const [mode, setMode] = useState(() => (typeof localStorage !== 'undefined' && localStorage.getItem(MODE_KEY)) || 'draw')
  const [picks, setPicks] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(PICKS_KEY) || '{}') || {}
    } catch {
      return {}
    }
  })

  function chooseMode(next) {
    setMode(next)
    try { localStorage.setItem(MODE_KEY, next) } catch { /* private mode */ }
  }

  function pick(giverId, receiverId) {
    setPicks((prev) => {
      const next = { ...prev, [giverId]: receiverId }
      if (!receiverId) delete next[giverId]
      try { localStorage.setItem(PICKS_KEY, JSON.stringify(next)) } catch { /* private mode */ }
      return next
    })
  }

  async function loadLive() {
    if (demo || !isAdmin) return
    const overview = await supabase.rpc('get_exchange_overview')
    if (!overview.error) setRemote(overview.data)
    const rows = await supabase.rpc('get_participant_contacts')
    if (!rows.error) setContacts(rows.data || [])
  }

  useEffect(() => {
    loadLive().catch((err) => setError(err.message || 'Could not open Secret Santa'))
  }, [demo, isAdmin])

  if (!isAdmin) {
    return (
      <div>
        <Link to="/gifts" className="back-link"><IconBack /> Gift lists</Link>
        <div className="kicker">Christmas 2026</div>
        <h1>Secret Santa</h1>
        {notInDrawing(state.giftAccess) ? (
          <p className="lede">
            You’re not in this year’s Secret Santa, but you can still keep your own wish list and shop from anyone’s list.
          </p>
        ) : (
          <p className="lede">
            You can see the full drawing below, and open the person you are buying for.
          </p>
        )}
        <PairingBoard />
        <div className="stack-links" style={{ marginTop: 16 }}>
          {!notInDrawing(state.giftAccess) && (
            <Link className="btn primary big" to="/gifts/assignment">Your person</Link>
          )}
          <Link className="btn big" to="/gifts/family">Everyone’s lists</Link>
        </div>
      </div>
    )
  }

  const exchange = state.exchange
  const status = remote?.event?.status || exchange.eventStatus
  const avoid = avoidChoice ?? remote?.event?.avoid_same_group ?? exchange.avoidSameGroup
  const groups = remote
    ? (remote.groups || []).map((group) => ({
        id: group.id,
        label: group.label,
        people: group.people || [],
      }))
    : exchange.groups.map((group) => ({
        id: group.id,
        label: group.label,
        people: peopleOf(group, exchange.participants).map((person) => ({
          id: person.id,
          name: person.name,
          in_draw: person.inDraw,
          submitted: Boolean(person.submittedAt) || ideaCount(state.giftLists.find((list) => list.kidKey === person.listKey)) > 0,
          linked: Boolean(person.email),
          idea_count: ideaCount(state.giftLists.find((list) => list.kidKey === person.listKey)),
        })),
      }))
  const assignments = status === 'draft' ? remote?.assignments || exchange.assignments.map((row) => ({
    giver_id: row.giverId,
    giver: exchange.participants.find((person) => person.id === row.giverId)?.name,
    receiver_id: row.receiverId,
    receiver: exchange.participants.find((person) => person.id === row.receiverId)?.name,
  })) : null

  const roster = groups
    .flatMap((group) => group.people)
    .filter((person) => person.in_draw)
    .map((person) => ({ id: person.id, name: person.name }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const manual = checkManualPairs(roster, picks)

  async function saveManual() {
    setError('')
    if (!manual.complete) {
      setError(manual.problems[0] || Object.values(manual.errors)[0] || 'Finish the pairings first')
      return
    }
    if (demo) {
      setError('Offline pairings save in the live app')
      return
    }
    setBusy(true)
    const { error: rpcError } = await supabase.rpc('save_manual_secret_santa', { p_pairs: manual.pairs })
    setBusy(false)
    if (rpcError) {
      setError(rpcError.message)
      return
    }
    await loadLive()
  }

  async function draw() {
    setError('')
    if (demo) {
      drawSanta()
      setError(state.exchangeError || '')
      return
    }
    setBusy(true)
    const { error: rpcError } = await supabase.rpc('draw_secret_santa', { p_avoid: avoid })
    setBusy(false)
    if (rpcError) {
      setError(rpcError.message)
      return
    }
    await loadLive()
  }

  async function lock() {
    setError('')
    if (demo) {
      lockSanta()
      return
    }
    setBusy(true)
    const { error: rpcError } = await supabase.rpc('lock_secret_santa')
    setBusy(false)
    if (rpcError) {
      setError(rpcError.message)
      return
    }
    setRemote((prev) => (prev ? { ...prev, assignments: null, event: { ...prev.event, status: 'locked' } } : prev))
    await loadLive()
  }

  async function togglePerson(person) {
    if (status === 'locked') return
    if (demo) {
      setInDraw(person.id, !person.in_draw)
      return
    }
    await supabase.rpc('set_participant_in_draw', { p_participant: person.id, p_in_draw: !person.in_draw })
    await loadLive()
  }

  async function saveMegan(event) {
    event.preventDefault()
    if (demo) {
      saveMeganContact(meganPhone, meganEmail)
      setMeganPhone('')
      setMeganEmail('')
      return
    }
    const megan = (contacts || []).find((person) => person.name === 'Megan') || groups.flatMap((group) => group.people).find((person) => person.name === 'Megan')
    if (!megan) return
    const { error: rpcError } = await supabase.rpc('save_participant_contact', {
      p_participant: megan.id,
      p_phone: meganPhone,
      p_email: meganEmail,
      p_make_admin: true,
    })
    if (rpcError) {
      setError(rpcError.message)
      return
    }
    setMeganPhone('')
    setMeganEmail('')
    await loadLive()
  }

  const contactRows = demo
    ? exchange.participants.map((person) => ({
        id: person.id,
        name: person.name,
        phone: person.phone,
        email: person.email,
      }))
    : contacts || []

  return (
    <div>
      <Link to="/gifts" className="back-link"><IconBack /> Gift lists</Link>
      <div className="kicker">Christmas 2026</div>
      <h1>Secret Santa</h1>
      <p className="lede">
        Check that everyone who should be in the drawing has a list. Draw names, look them over, then lock.
        After names are drawn, everyone in the exchange can see who is paired with whom.
      </p>
      {(error || state.exchangeError) && <p className="form-error">{error || state.exchangeError}</p>}
      <p className="status-pill">{status === 'locked' ? 'Locked' : status === 'draft' ? 'Drawn, not locked' : 'Not drawn yet'}</p>

      {(status === 'draft' || status === 'locked') && <PairingBoard />}

      <details className="roster-details" open={mode === 'draw'}>
        <summary>Who’s in the drawing ({roster.length})</summary>
      {groups.map((group) => (
        <section key={group.id} className="card pad">
          <h2>{group.label}</h2>
          <ul className="santa-roster">
            {group.people.map((person) => (
              <li key={person.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={Boolean(person.in_draw)}
                    disabled={status === 'locked'}
                    onChange={() => togglePerson(person)}
                  />
                  <span>
                    <strong>{person.name}</strong>
                    <small>{person.submitted || person.idea_count ? 'List started' : 'No ideas yet'}</small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      ))}
      </details>

      <div className="mode-switch" role="tablist" aria-label="How names are drawn">
        <button type="button" role="tab" aria-selected={mode === 'draw'} className={mode === 'draw' ? 'is-on' : ''} onClick={() => chooseMode('draw')}>
          Draw in the app
        </button>
        <button type="button" role="tab" aria-selected={mode === 'offline'} className={mode === 'offline' ? 'is-on' : ''} onClick={() => chooseMode('offline')}>
          I drew names offline
        </button>
      </div>

      {mode === 'offline' && (
        <section className="card pad offline-santa" aria-labelledby="offline-title">
          <div className="kicker">Offline drawing</div>
          <h2 id="offline-title" style={{ marginTop: 4 }}>Enter who drew whom</h2>
          <p className="lede">Pick each person’s name from the hat. Nobody can draw themselves, and each name can only be drawn once.</p>
          <ol className="offline-pairs">
            {roster.map((person) => (
              <li key={person.id} className={manual.errors[person.id] ? 'has-error' : picks[person.id] ? 'is-set' : ''}>
                <span className="offline-giver">{person.name}</span>
                <span className="offline-arrow" aria-hidden="true">→</span>
                <label className="sr-only" htmlFor={`draws-${person.id}`}>{person.name} draws</label>
                <select
                  id={`draws-${person.id}`}
                  value={picks[person.id] || ''}
                  disabled={status === 'locked'}
                  onChange={(event) => pick(person.id, event.target.value)}
                >
                  <option value="">Choose…</option>
                  {freeReceivers(roster, picks, person.id).map((other) => (
                    <option key={other.id} value={other.id}>{other.name}</option>
                  ))}
                </select>
                {manual.errors[person.id] && <small className="form-error">{manual.errors[person.id]}</small>}
              </li>
            ))}
          </ol>
          {manual.problems.map((line) => <p key={line} className="dim">{line}</p>)}
          <p className="offline-progress">{manual.pairs.length} of {roster.length} set</p>
          <button className="btn primary big" type="button" disabled={busy || status === 'locked' || !manual.complete} onClick={saveManual}>
            {busy ? 'Saving…' : 'Save these pairings'}
          </button>
          <p className="dim">Saved pairings show below so you can check them, then lock. Each person only ever sees their own name.</p>
        </section>
      )}

      {mode === 'draw' && (
      <label className="check-line">
        <input
          type="checkbox"
          checked={Boolean(avoid)}
          disabled={status === 'locked'}
          onChange={() => {
            if (demo) setAvoidGroup(!avoid)
            else setAvoidChoice(!avoid)
          }}
        />
        <span>Don’t draw someone in your own household</span>
      </label>
      )}
      {mode === 'draw' && (
      <p className="dim">Andrew and Megan are one household. With only the two of them, turn this off or invite another household first.</p>
      )}

      <div className="stack-links">
        {mode === 'draw' && (
          <button className="btn primary big" type="button" disabled={busy || status === 'locked'} onClick={draw}>
            {status === 'draft' ? 'Re-roll' : 'Draw names'}
          </button>
        )}
        <button className="btn big" type="button" disabled={busy || status !== 'draft'} onClick={lock}>
          Lock the drawing
        </button>
        <Link className="btn big" to="/gifts/people">Family list and link</Link>
        <Link className="btn big" to="/gifts/assignment">Your person</Link>
      </div>

      {status === 'draft' && assignments && (
        <section className="card pad">
          <h2>This drawing</h2>
          <p className="lede">This is the current draft. You can re-roll or lock it. The same pairings are shown above.</p>
          <ul className="pair-list">
            {assignments.map((row) => (
              <li key={row.giver_id}>
                <strong>{row.giver}</strong> draws <strong>{row.receiver}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card pad">
        <h2>Phone and email</h2>
        <p className="lede">Only Andrew and Megan can see this. It is how we reach people about the list.</p>
        <ul className="contact-list">
          {contactRows.map((person) => (
            <li key={person.id}>
              <strong>{person.name}</strong>
              <span>{person.phone || 'No phone yet'}</span>
              <span>{person.email || 'No email yet'}</span>
            </li>
          ))}
        </ul>
        <form onSubmit={saveMegan}>
          <h3>Megan’s contact</h3>
          <p className="dim">Saving her email also makes that login an admin, once she signs in.</p>
          <label className="field">
            <span>Phone</span>
            <input value={meganPhone} onChange={(event) => setMeganPhone(event.target.value)} inputMode="tel" autoComplete="tel" />
          </label>
          <label className="field">
            <span>Email</span>
            <input value={meganEmail} onChange={(event) => setMeganEmail(event.target.value)} type="email" autoComplete="email" />
          </label>
          <button className="btn" type="submit">Save for Megan</button>
        </form>
      </section>
    </div>
  )
}
