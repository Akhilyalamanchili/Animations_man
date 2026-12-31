import {cpSync} from 'node:fs'
import { defineConfig } from 'vite'

// Serve the runtime that matches the installed MediaPipe version, including offline LANs.
cpSync('node_modules/@mediapipe/tasks-vision/wasm','public/vision/wasm',{recursive:true})

const headers = {'Content-Security-Policy': "frame-ancestors 'none'"}
export default defineConfig({
  server: {headers,fs:{deny:['**/.motion-tls/**','.env','.env.*','*.{crt,pem}','**/.git/**','**/.vision/**']}},
  preview: {headers},
  build: { rollupOptions: { input: ['index.html', 'overlay.html','camera.html'] } }
})
