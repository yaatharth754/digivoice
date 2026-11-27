# Support dashboard

A Next.js app with a customer support overview: KPI stats, conversation volume, channel mix, CSAT, first-reply time, the on-duty team, and recent tickets. The interface uses React, Tailwind CSS, and shadcn/ui on Radix. The dashboard block is Efferd `dashboard-3`, inside Efferd `app-shell-3`.

Charts and lists ship with sample data inside the component files. Controls update their own selection. They do not load data from an API.

## Requirements

- Bun
- Node.js 20 or newer

## 1. Install dependencies

From the project root:

```bash
bun install
```

## 2. Add the home page

`app/layout.tsx` wraps every route. `app/page.tsx` renders the dashboard at `/`.

`app/layout.tsx`:

```tsx
import { Geist, Geist_Mono } from "next/font/google"

import "./globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { TooltipProvider } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" })

export const metadata = {
  title: "Support dashboard",
}

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("antialiased", fontMono.variable, "font-sans", geist.variable)}
    >
      <body>
        <ThemeProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
```

`app/page.tsx`:

```tsx
import { AppShell } from "@/components/app-shell"
import { Dashboard } from "@/components/dashboard"

export default function Page() {
  return (
    <AppShell>
      <Dashboard />
    </AppShell>
  )
}
```

`AppShell` is the sidebar layout. `Dashboard` is the overview in `components/dashboard.tsx`.

## 3. Start the dev server

```bash
bun run dev
```

Open [http://localhost:3000](http://localhost:3000).

## 4. Use the screen

- The sidebar lists Overview, Queue, Team insights, a Conversations group (Unassigned, Assigned to me, Recently closed), Customers, Channels, and a Workspace group (Branding, Team & roles, API keys, Webhooks), plus Billing, Settings, Help Center, and System status. Those links are placeholders in `components/app-shared.tsx`.
- Collapse the sidebar with its trigger. On a small screen, the same navigation opens from the header.
- Charts and the ticket list keep the sample series.
- Press `d` to switch between light and dark. The shortcut is ignored while you are typing in a field. The default theme follows the operating system.

## 5. Change the sample content

| What you want to change | Where |
| --- | --- |
| Which sections appear, and in what order | `components/dashboard.tsx` |
| Sidebar labels and links | `components/app-shared.tsx` |
| KPI numbers | `components/stats.tsx` |
| Conversation, channel, CSAT, and reply-time charts | matching files in `components/` |
| On-duty team and recent conversations | `components/team-on-duty.tsx` and `components/recent-conversations.tsx` |
| Colors and radius | `app/globals.css` |

Each section component exports a piece of the page. Import a new one from `components/dashboard.tsx` to add it to the page.

## 6. Check and ship

```bash
bun run lint
bun run typecheck
bun run build
bun run start
```

`bun run start` serves the production build at [http://localhost:3000](http://localhost:3000). Run `bun run build` again after you change the code.

`bun run format` rewrites TypeScript files with Prettier.

## Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | Dev server with hot reload |
| `bun run build` | Production build |
| `bun run start` | Serve the production build |
| `bun run lint` | ESLint |
| `bun run typecheck` | TypeScript without emitting files |
| `bun run format` | Format `*.ts` and `*.tsx` |

## Project layout

```text
app/                  root layout, home page, and styles
components/           dashboard, shell, and section cards
components/ui/        shadcn/ui components
hooks/                shared hooks
lib/utils.ts          class name helper
```

Import project files with the `@/` alias. `@/components/dashboard` is `components/dashboard.tsx`.
