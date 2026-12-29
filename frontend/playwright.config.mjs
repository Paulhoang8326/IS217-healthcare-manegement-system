import { defineConfig } from '@playwright/test';

const port = 4187;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  use: { baseURL },
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port}`,
    url: baseURL,
    env: { VITE_API_URL: baseURL, VITE_GOOGLE_CLIENT_ID: '' },
  },
});
