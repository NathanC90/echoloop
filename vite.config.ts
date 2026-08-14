import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `base` matters for GitHub Pages: served from /echoloop/, every asset 404s at the
// domain root without it. Override with BASE_PATH=/ for other hosts.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/echoloop/',
  plugins: [react()],
})
