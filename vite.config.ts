import { defineConfig } from 'vite'
import { sveltekit } from '@sveltejs/kit/vite'
import adapter from '@sveltejs/adapter-static'

const api = process.env.NERDHUB_API_ORIGIN ?? 'http://localhost:5172'
const proxy = Object.fromEntries(['/api', '/signin-oidc'].map(path => [
  path, { target: api },
]))

export default defineConfig({
  plugins: [sveltekit({ adapter: adapter({ fallback: '200.html' }), files: { assets: 'public' } })],
  server: { proxy },
  preview: { proxy },
})
