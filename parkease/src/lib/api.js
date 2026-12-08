/**
 * ParkFlow data layer — pages import only from here.
 *
 * VITE_USE_MOCK=true   → api.mock.js     (everything in the browser, demo codes on screen)
 * VITE_USE_MOCK=false  → api.supabase.js (real database, real email / SMS codes)
 */
import * as mock from './api.mock'
import * as live from './api.supabase'

export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false'
const impl = USE_MOCK ? mock : live

export const {
  HOLD_MINUTES, DEMO_ADMIN,
  subscribe, getSettings, getOccupiedSlots, createBooking, getBooking, submitPayment,
  getAdminSession, adminLogin, adminLogout, listBookings, verifyBooking, rejectBooking,
  checkoutBooking, updateSettings, uploadQrImage,
  getCustomer, onAuthChange, signUp, signIn, updateCustomerProfile, changePassword,
  logoutCustomer, deleteAccount, listMyBookings,
  getWallet, requestTopup, payWithWallet, listPendingTopups, reviewTopup,
  GOOGLE_AVAILABLE, signInWithGoogle, finishGoogleSignIn,
  gateScan, parsePass,
  setBlockedSlots, releaseHold, listGateLogs,
} = impl

export { PHONE_RE, PLATE_RE } from './validation'
