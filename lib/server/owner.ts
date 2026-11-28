import { createHash, timingSafeEqual } from "node:crypto"

export function ownerGuard(request: Request) {
  const password = process.env.DIGIVOICE_OWNER_PASSWORD
  if (!password)
    return new Response("Set DIGIVOICE_OWNER_PASSWORD on the server.", {
      status: 503,
    })
  const expected =
    "Basic " + Buffer.from("owner:" + password).toString("base64")
  const digest = (value: string) => createHash("sha256").update(value).digest()
  if (
    !timingSafeEqual(
      digest(expected),
      digest(request.headers.get("authorization") ?? "")
    )
  ) {
    return new Response("Sign in as the shop owner.", {
      status: 401,
      headers: {
        "WWW-Authenticate": 'Basic realm="DigiVoice owner", charset="UTF-8"',
        "Cache-Control": "no-store",
      },
    })
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = URL.parse(request.headers.get("origin") ?? "")
    if (
      !origin ||
      !["http:", "https:"].includes(origin.protocol) ||
      origin.host !== request.headers.get("host") ||
      request.headers.get("sec-fetch-site") === "cross-site"
    ) {
      return new Response("Invalid request origin.", { status: 403 })
    }
  }
}
