import { defineConfig, loadEnv } from 'vite'
import { fragmentDownloads } from './dev-fragments.js'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    fragmentDownloads(loadEnv(mode, process.cwd(), 'VITE_').VITE_API_URL || 'https://bimchat-api-production.up.railway.app'),
  ],
}))
