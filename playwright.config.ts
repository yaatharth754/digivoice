import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 120000,
  use: {
    baseURL: "http://127.0.0.1:3493",
    viewport: { width: 1440, height: 850 },
    reducedMotion: "reduce",
    launchOptions: {
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
    },
  },
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3493",
    url: "http://127.0.0.1:3493",
    env: { GEMINI_API_KEY: "", AWS_BEARER_TOKEN_BEDROCK: "", GROQ_API_KEY: "", DATABASE_URL: "", SMTP_HOST: "", DIGIVOICE_OWNER_PASSWORD: "", SUPABASE_URL: "", SUPABASE_PUBLISHABLE_KEY: "" },
    reuseExistingServer: false,
  },
})
