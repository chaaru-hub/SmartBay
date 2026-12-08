import { Route, Routes, useLocation, Link, Navigate } from 'react-router-dom'
import { AnimatePresence, MotionConfig } from 'framer-motion'
import Navbar from './components/Navbar'
import DownloadQr from './components/DownloadQr'
import { IS_ADMIN_APP } from './lib/app'
import Page from './components/Page'
import ProtectedRoute from './components/ProtectedRoute'
import RequireCustomer from './components/RequireCustomer'
import Login from './pages/Login'
import Landing from './pages/Landing'
import Book from './pages/Book'
import Payment from './pages/Payment'
import MyCard from './pages/MyCard'
import Profile from './pages/Profile'
import Wallet from './pages/Wallet'
import { lazy, Suspense } from 'react'
// admin pages (and the camera QR scanner) are only downloaded when someone opens them,
// so customers get a much smaller, faster first load
const AdminLogin = lazy(() => import('./pages/admin/AdminLogin'))
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'))
const GateScanner = lazy(() => import('./pages/admin/GateScanner'))

export default function App() {
  const location = useLocation()
  return (
    <MotionConfig reducedMotion="user">
    <div className="flex min-h-screen flex-col">
      <Navbar />
      {!IS_ADMIN_APP && <DownloadQr />}
      {/* new page → start at the top, once the old page has faded out */}
      <Suspense fallback={<div className="flex-1" />}>
      <AnimatePresence mode="wait" onExitComplete={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
        {IS_ADMIN_APP ? (
          // ParkFlow Admin APK: only the admin portal and the gate scanner
          <Routes location={location} key={location.pathname}>
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route path="/admin" element={<ProtectedRoute><AdminDashboard /></ProtectedRoute>} />
            <Route path="/admin/scan" element={<ProtectedRoute><GateScanner /></ProtectedRoute>} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        ) : (
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/book" element={<RequireCustomer><Book /></RequireCustomer>} />
          <Route path="/profile" element={<RequireCustomer><Profile /></RequireCustomer>} />
          <Route path="/wallet" element={<RequireCustomer><Wallet /></RequireCustomer>} />
          <Route path="/pay/:id" element={<Payment />} />
          <Route path="/card" element={<MyCard />} />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin" element={<ProtectedRoute><AdminDashboard /></ProtectedRoute>} />
          <Route path="/admin/scan" element={<ProtectedRoute><GateScanner /></ProtectedRoute>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        )}
      </AnimatePresence>
      </Suspense>
      {/* admin on phones: the tab bar sits at the bottom instead of the footer */}
      <footer className={`mt-auto border-t border-white/5 py-6 text-center text-xs text-slate-500 ${location.pathname.startsWith('/admin') ? 'max-lg:hidden' : ''}`}>
        {!IS_ADMIN_APP && (
          <nav className="mb-2 flex items-center justify-center gap-5" aria-label="More">
            <Link to="/card" className="text-slate-400 hover:text-brand-300">My Entry Card</Link>
            <Link to="/admin" className="text-slate-400 hover:text-brand-300">Admin</Link>
          </nav>
        )}
        © {new Date().getFullYear()} ParkFlow{IS_ADMIN_APP ? ' Admin' : ' · Smoother city traffic.'}
      </footer>
    </div>
    </MotionConfig>
  )
}

function NotFound() {
  return (
    <Page className="text-center">
      <p className="font-display text-7xl font-semibold text-brand-400">404</p>
      <p className="mt-3 text-slate-400">This bay is empty. The page you're looking for doesn't exist.</p>
      <Link to="/" className="btn-primary mt-6">Back home</Link>
    </Page>
  )
}
