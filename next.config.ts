import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  output: process.env.DIGIVOICE_STANDALONE === "1" ? "standalone" : undefined,
  // Edge TTS uses the native WebSocket client, so keep it outside the bundle.
  serverExternalPackages: ["ws"],
}

export default nextConfig
