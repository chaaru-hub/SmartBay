import { networkInterfaces } from 'node:os'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'

/** This computer's Wi-Fi / LAN address (e.g. 192.168.1.5), so the "download the app" QR code
 *  points somewhere a phone on the same network can actually reach. */
function lanIp() {
  const nets = Object.entries(networkInterfaces())
    .filter(([name]) => !/vethernet|virtual|vmware|vbox|docker|wsl|loopback|bluetooth/i.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((n) => n.family === 'IPv4' && !n.internal)
  const pick = nets.find((n) => /^192\.168\./.test(n.address)) ?? nets.find((n) => /^10\./.test(n.address)) ?? nets[0]
  return pick?.address ?? ''
}

/** Serve the APK as an Android app download (otherwise phones may save it as an unknown .bin file). */
const apkMime = {
  name: 'apk-mime',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const apk = (req.url ?? '').match(/([\w.-]+\.apk)(\?|$)/i)
      if (apk) {
        res.setHeader('Content-Type', 'application/vnd.android.package-archive')
        res.setHeader('Content-Disposition', `attachment; filename="${apk[1]}"`)
      }
      next()
    })
  },
}

// `npm run dev` listens on your Wi-Fi too, so a phone can scan the QR code and download the APK.
// `npm run dev:phone` → https as well, so a phone can open the gate scanner
// (phone browsers only allow the camera on https pages).
export default defineConfig(({ mode, command }) => ({
  plugins: [react(), tailwindcss(), apkMime, mode === 'phone' && basicSsl()].filter(Boolean),
  server: { host: true },
  define: { __LAN_IP__: JSON.stringify(command === 'serve' ? lanIp() : '') },
}))
