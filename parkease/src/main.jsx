import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'
import { App as NativeApp } from '@capacitor/app'
import App from './App.jsx'
import { IS_ADMIN_APP } from './lib/app'
import './index.css'

// Android app: the phone's back button goes back a page, and closes the app from the first page
// (the admin app's first pages are the dashboard and its login)
const HOME = IS_ADMIN_APP ? ['/admin', '/admin/login'] : ['/']
if (Capacitor.isNativePlatform()) {
  NativeApp.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack && window.history.length > 1 && !HOME.includes(window.location.pathname)) window.history.back()
    else NativeApp.exitApp()
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
