import { useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AppShell from './components/AppShell.jsx'
import EmailLinkHandler from './components/EmailLinkHandler.jsx'
import LoadRetry from './components/LoadRetry.jsx'
import { useBell } from './lib/store.jsx'
import Calendar from './pages/Calendar.jsx'
import AuthConfirm from './pages/AuthConfirm.jsx'
import Gate from './pages/Gate.jsx'
import Assignment from './pages/Assignment.jsx'
import GiftDetail from './pages/GiftDetail.jsx'
import Family from './pages/Family.jsx'
import Gifts from './pages/Gifts.jsx'
import More from './pages/More.jsx'
import JoinList from './pages/JoinList.jsx'
import Reminders from './pages/Reminders.jsx'
import SecretSanta from './pages/SecretSanta.jsx'
import GuestRsvp from './pages/GuestRsvp.jsx'
import History from './pages/History.jsx'
import Home from './pages/Home.jsx'
import Learning from './pages/Learning.jsx'
import Inbox from './pages/Inbox.jsx'
import Meals from './pages/Meals.jsx'
import Parties from './pages/Parties.jsx'
import PartyDetail from './pages/PartyDetail.jsx'
import PublicGift from './pages/PublicGift.jsx'
import FamilyDirectory from './pages/FamilyDirectory.jsx'
import FamilyProfiles from './pages/FamilyProfiles.jsx'
import Settings from './pages/Settings.jsx'

function BootScreen() {
  const { retryBoot } = useBell()
  const retryRef = useRef(retryBoot)
  retryRef.current = retryBoot
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 10000)
    // A phone that was asleep mid-load: try again as soon as the tab is back.
    function onVisible() {
      if (document.visibilityState === 'visible') retryRef.current()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
  return (
    <div className="gate">
      <div className="gate-bg" aria-hidden="true" />
      <div className="card gate-card">
        <img className="bell" src="/icons/icon-192.png" alt="" />
        <div className="eyebrow">Mi Casa</div>
        <h1>Opening the house…</h1>
        {slow && <LoadRetry message="Couldn’t load — try again." onRetry={() => { setSlow(false); retryRef.current() }} />}
      </div>
    </div>
  )
}

function Protected({ children }) {
  const { entered, ready } = useBell()
  if (!ready) return <BootScreen />
  if (!entered) return <Navigate to="/enter" replace />
  return children
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function Toast() {
  const { state } = useBell()
  if (!state.toast) return null
  return (
    <div className="toast" role="status">
      {state.toast}
    </div>
  )
}

export default function App() {
  return (
    <>
      <EmailLinkHandler />
      <ScrollToTop />
      <Toast />
    <Routes>
      <Route path="/enter" element={<Gate />} />
      <Route path="/auth/confirm" element={<AuthConfirm />} />
      <Route path="/r/:slug" element={<GuestRsvp />} />
      <Route path="/g/:slug" element={<PublicGift />} />
      <Route path="/join/:token" element={<JoinList />} />
      <Route
        element={
          <Protected>
            <AppShell />
          </Protected>
        }
      >
        <Route path="/" element={<Home />} />
        <Route path="/family" element={<Family />} />
        <Route path="/more" element={<More />} />
        <Route path="/parties" element={<Parties />} />
        <Route path="/parties/:id" element={<PartyDetail />} />
        <Route path="/inbox" element={<Inbox />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/history" element={<History />} />
        <Route path="/meals" element={<Meals />} />
        <Route path="/learning" element={<Learning />} />
        <Route path="/learning/:kidKey" element={<Learning />} />
        <Route path="/gifts" element={<Gifts />} />
        <Route path="/gifts/santa" element={<SecretSanta />} />
        <Route path="/gifts/people" element={<FamilyProfiles />} />
        <Route path="/gifts/family" element={<FamilyDirectory />} />
        <Route path="/gifts/assignment" element={<Assignment />} />
        <Route path="/gifts/reminders" element={<Reminders />} />
        <Route path="/gifts/:kidKey" element={<GiftDetail />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  )
}
