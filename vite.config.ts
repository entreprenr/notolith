import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/.build-tools/**', '**/src-tauri/**'] },
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react-dom/client'],
          codemirror: ['@codemirror/commands', '@codemirror/autocomplete'],
          markdown: ['@codemirror/lang-markdown'],
        },
      },
    },
  },
})
