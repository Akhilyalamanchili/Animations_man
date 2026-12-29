import { defineConfig } from 'vite'
import { attachCamera } from './camera/server.js'

const headers = {'Content-Security-Policy': "frame-ancestors 'none'"}
export default defineConfig({
  server: {headers,fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.vision/**']}},
  preview: {headers},
  plugins: [{
    name: 'motion-camera',
    configureServer: attachCamera,
    configurePreviewServer: attachCamera
  }],
  build: { rollupOptions: { input: ['index.html', 'overlay.html'] } }
})
