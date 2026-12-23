"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BoxIcon,
  CheckCircle2Icon,
  LayersIcon,
  LockKeyholeIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api"

export default function AdminLoginPage() {
  const router = useRouter()
  const [email, setEmail] = React.useState("admin@oneinfra.local")
  const [password, setPassword] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    api
      .getAuth()
      .then((auth) => {
        if (auth.authenticated) router.replace("/admin")
      })
      .catch(() => null)
  }, [router])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await api.login(email, password)
      toast.success("Welcome back")
      router.replace("/admin")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid credentials")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="studio-backdrop flex min-h-dvh items-center justify-center p-4 sm:p-6 lg:p-8">
      <div className="studio-rise grid w-full max-w-5xl overflow-hidden rounded-[28px] border bg-card shadow-[0_35px_100px_-50px_color-mix(in_oklab,var(--foreground)_50%,transparent)] lg:grid-cols-[1.05fr_0.95fr]">
        {/* Brand panel */}
        <div className="relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-primary-foreground lg:flex">
          <div className="studio-grid absolute inset-0 opacity-20 [background-size:36px_36px]" />
          <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-[var(--brand-brass)]/20 blur-3xl" />
          <div className="relative flex items-center gap-2.5">
            <Image src="/brand/oneinfra-mark.svg" alt="" width={38} height={38} priority className="size-[38px] rounded-xl shadow-sm ring-1 ring-primary-foreground/20" />
            <div className="flex flex-col leading-none">
              <span className="text-sm font-semibold tracking-tight">OneInfra</span>
              <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.18em] text-primary-foreground/60">
                Architecture Studio
              </span>
            </div>
          </div>

          <div className="relative flex flex-col gap-5">
            <h1 className="max-w-md text-[clamp(2rem,1.5rem+2.2vw,3rem)] font-semibold leading-[1.05] tracking-[-0.035em] text-balance">
              From drawing to a home you can explore in 3D.
            </h1>
            <p className="max-w-sm text-sm leading-relaxed text-primary-foreground/70">
              The studio is built for an AI-first workflow. Bring an architect&apos;s plan or a brief,
              review the live model and publish a polished customer experience.
            </p>
            <ul className="mt-1 flex flex-col gap-3 text-[13px] text-primary-foreground/85">
              {[
                { icon: SparklesIcon, label: "Drawing-first AI planning with MCP support" },
                { icon: LayersIcon, label: "Live 2D and 3D plan review" },
                { icon: ShieldCheckIcon, label: "Validated, view-only client links" },
              ].map((item) => (
                <li key={item.label} className="flex items-center gap-3">
                  <span className="flex size-7 items-center justify-center rounded-lg bg-primary-foreground/10">
                    <item.icon className="size-3.5" />
                  </span>
                  {item.label}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative flex items-center gap-2 text-[11px] text-primary-foreground/55">
            <CheckCircle2Icon className="size-3.5" />
            Manual drafting tools are intentionally retired.
          </div>
        </div>

        {/* Form panel */}
        <div className="flex flex-col justify-center px-6 py-8 sm:px-10 sm:py-12">
          <div className="mb-8 flex items-center justify-between gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeftIcon className="size-3.5" />
              Back to Showcase
            </Link>
            <span className="flex size-9 items-center justify-center rounded-xl bg-secondary text-secondary-foreground lg:hidden">
              <BoxIcon className="size-4" />
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">
              Admin access
            </span>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Welcome back</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Sign in to open the Studio, review AI-managed plans and publish customer links.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="login-email">Admin email</FieldLabel>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="username"
                  placeholder="you@company.com"
                  className="h-11 rounded-xl"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </Field>

              <Field data-invalid={Boolean(error) || undefined}>
                <FieldLabel htmlFor="login-pw">Password</FieldLabel>
                <Input
                  id="login-pw"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="h-11 rounded-xl"
                  aria-invalid={Boolean(error) || undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                {error ? (
                  <FieldDescription className="flex items-center gap-1.5 text-destructive">
                    <LockKeyholeIcon className="size-3.5" />
                    {error}
                  </FieldDescription>
                ) : null}
              </Field>
            </FieldGroup>

            <Button type="submit" size="lg" className="h-11 rounded-xl" disabled={submitting}>
              {submitting ? <Spinner data-icon="inline-start" /> : null}
              Sign in to Studio
              {!submitting ? <ArrowRightIcon data-icon="inline-end" /> : null}
            </Button>
          </form>

          <p className="mt-8 text-center text-[11px] leading-relaxed text-muted-foreground">
            Admin credentials are configured in <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px]">backend/.env</code>.
            Customers never need an account — they open a shared view-only link.
          </p>
        </div>
      </div>
    </div>
  )
}
