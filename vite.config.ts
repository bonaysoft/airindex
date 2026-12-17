import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      { extends: true, test: { name: 'node', exclude: [...configDefaults.exclude, 'src/**/*.test.tsx'] } },
      { extends: true, test: { name: 'ui', include: ['src/**/*.test.tsx'], environment: 'jsdom' } },
    ],
  },
  plugins: [tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
