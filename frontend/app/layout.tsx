import type { Metadata, Viewport } from "next"
import { Geist_Mono, Inter } from "next/font/google"

import { ThemeProvider } from "@/components/theme-provider"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

import "./globals.css"

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" })

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PUBLIC_APP_URL || "http://localhost:3000"),
  title: "OneInfra — AI Architecture Studio & 3D Home Viewer",
  description:
    "Drawing-first AI architecture studio for Indian homes. Turn an architect's plan into a validated 2D and 3D model, then share an interactive view-only plan.",
  applicationName: "OneInfra",
  icons: {
    icon: [{ url: "/brand/oneinfra-mark.svg", type: "image/svg+xml" }],
    apple: [{ url: "/brand/oneinfra-apple.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "OneInfra — Architecture Studio",
    description: "Architect's drawings, reviewed in 3D. View and share validated home plans.",
    images: [{ url: "/brand/oneinfra-og.png", width: 1200, height: 630, alt: "OneInfra Architecture Studio" }],
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("antialiased", fontMono.variable, "font-sans", inter.variable)}
    >
      <body>
        <ThemeProvider>
          <TooltipProvider>
            {children}
            <Toaster position="bottom-right" richColors />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
