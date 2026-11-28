import { ownerGuard } from "./lib/server/owner"

export function proxy(request: Request) {
  if (
    process.env.DATABASE_URL ||
    process.env.SMTP_HOST ||
    process.env.DIGIVOICE_OWNER_PASSWORD
  ) {
    return ownerGuard(request)
  }
}
export const config = { matcher: "/" }
