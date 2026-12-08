import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// base './' so the built files load from inside the Android app
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
})
