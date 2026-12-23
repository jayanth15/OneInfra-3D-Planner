"use client"

import * as React from "react"
import { CheckCircle2Icon, CompassIcon, PrinterIcon } from "lucide-react"

import { MiniFloorSvg } from "@/components/mini-floor-svg"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { api } from "@/lib/api"
import { FACING_LABELS, formatArea, formatDimensions } from "@/lib/measurements"
import { computePlanAreasClient } from "@/lib/plan-compiler"
import type {
  ArchitecturalPlanDocument,
  Facing,
  PlanAnalysisResponse,
} from "@/lib/plan-types"

interface BlueprintPrintSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  slug: string
  title: string
  subtitle?: string
  location?: string
  bhkLabel?: string
  plan: ArchitecturalPlanDocument
}

export function BlueprintPrintSheet({
  open,
  onOpenChange,
  slug,
  title,
  subtitle,
  location,
  bhkLabel,
  plan,
}: BlueprintPrintSheetProps) {
  const [analysis, setAnalysis] = React.useState<PlanAnalysisResponse | null>(null)
  const areas = React.useMemo(() => computePlanAreasClient(plan), [plan])

  React.useEffect(() => {
    if (!open || !slug) return
    let active = true
    api
      .getProjectAnalysis(slug)
      .then((res) => {
        if (active) setAnalysis(res)
      })
      .catch(() => null)
    return () => {
      active = false
    }
  }, [open, slug])

  const branding = plan.branding
  const facingLabel = FACING_LABELS[plan.plot.facing as Facing] ?? plan.plot.facing

  const handlePrint = () => {
    window.print()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] sm:max-w-5xl print:max-h-none print:max-w-none print:border-0 print:shadow-none">
        <DialogHeader className="print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle>Architectural Blueprint &amp; Area Summary Sheet</DialogTitle>
              <DialogDescription>
                Client-ready PDF sheet with dimensioned floors, sq.ft / sq.yd / sq.m schedule, Vastu scorecard, and cost estimate.
              </DialogDescription>
            </div>
            <Button size="sm" onClick={handlePrint}>
              <PrinterIcon data-icon="inline-start" />
              Print / Save PDF
            </Button>
          </div>
        </DialogHeader>

        <ScrollArea className="max-h-[76vh] pr-2 print:max-h-none print:overflow-visible">
          <div id="blueprint-print-area" className="flex flex-col gap-5 rounded-lg border bg-white p-6 text-slate-900 print:border-0 print:p-0">
            {/* Title Block */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
              <div className="flex flex-col gap-1">
                {branding?.company_name ? (
                  <div className="flex items-center gap-2">
                    {branding.logo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={branding.logo_url} alt={branding.company_name} className="h-7 w-auto object-contain" />
                    ) : null}
                    <span className="text-xs font-bold tracking-wider text-indigo-700 uppercase">
                      {branding.company_name}
                    </span>
                    {branding.tagline ? (
                      <span className="text-xs text-slate-500">· {branding.tagline}</span>
                    ) : null}
                  </div>
                ) : (
                  <span className="text-xs font-bold tracking-wider text-indigo-700 uppercase">
                    OneInfra Architectural Presentation
                  </span>
                )}
                <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  {subtitle ? <span>{subtitle}</span> : null}
                  {bhkLabel ? <Badge variant="secondary">{bhkLabel}</Badge> : null}
                  {location ? <span>· {location}</span> : null}
                </div>
              </div>

              <div className="flex flex-col items-end gap-0.5 text-right text-xs text-slate-600 tabular-nums">
                <div className="font-semibold text-slate-900">
                  Plot: {formatDimensions(plan.plot.width_ft, plan.plot.length_ft)} ({formatArea(areas.plot_sqft, "sqft")})
                </div>
                <div className="flex items-center gap-1">
                  <CompassIcon className="size-3.5 text-indigo-600" />
                  <span>{facingLabel}-Facing · {plan.plot.road.width_ft}&apos; Road ({plan.plot.road.side})</span>
                </div>
                {branding?.phone || branding?.email ? (
                  <div className="text-[11px] text-slate-500">
                    {[branding.phone, branding.email].filter(Boolean).join(" · ")}
                  </div>
                ) : null}
                {branding?.prepared_by ? (
                  <div className="text-[11px] text-slate-500">Prepared by {branding.prepared_by}</div>
                ) : null}
              </div>
            </div>

            {/* Floor Blueprints */}
            <div className={`grid gap-4 ${plan.floors.length > 1 ? "grid-cols-1 md:grid-cols-2 print:grid-cols-2" : "grid-cols-1"}`}>
              {plan.floors.map((floor, idx) => {
                const fs = areas.floors[idx]
                return (
                  <div key={floor.id} className="flex flex-col gap-2 rounded-md border border-slate-300 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900">{floor.name}</span>
                      <span className="text-slate-600 tabular-nums">
                        Built-up: {formatArea(fs?.built_up_sqft ?? 0, "sqft")} · H: {floor.default_wall_height_ft}&apos; · Wall: {floor.default_exterior_wall_thickness_in ?? 9}&quot;
                      </span>
                    </div>
                    <MiniFloorSvg
                      plot={plan.plot}
                      floor={floor}
                      className="aspect-[4/3] w-full rounded border border-slate-200 bg-white"
                    />
                  </div>
                )
              })}
            </div>

            {/* Area Schedule Table */}
            <div className="flex flex-col gap-2">
              <h2 className="text-xs font-bold tracking-wider text-slate-700 uppercase">Area Schedule</h2>
              <div className="overflow-x-auto rounded-md border border-slate-300">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="border-b border-slate-300 bg-slate-100 text-[11px] font-semibold">
                    <tr>
                      <th className="px-3 py-2">Metric</th>
                      <th className="px-3 py-2 text-right">sq.ft</th>
                      <th className="px-3 py-2 text-right">sq.yd (gaj)</th>
                      <th className="px-3 py-2 text-right">sq.m</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {[
                      { label: "Total Plot Area", val: areas.plot_sqft },
                      { label: "Total Built-up Area", val: areas.total_built_up_sqft },
                      { label: "Total Carpet Area", val: areas.total_carpet_sqft },
                      { label: "Balcony / Terrace Area", val: areas.total_balcony_sqft },
                      { label: "Parking / Sit-out Area", val: areas.total_parking_sqft },
                      { label: "Open Setback Area (Ground)", val: areas.open_setback_sqft },
                    ].map((row) => (
                      <tr key={row.label}>
                        <td className="px-3 py-1.5 font-medium">{row.label}</td>
                        <td className="px-3 py-1.5 text-right">{formatArea(row.val, "sqft")}</td>
                        <td className="px-3 py-1.5 text-right">{formatArea(row.val, "sqyd")}</td>
                        <td className="px-3 py-1.5 text-right">{formatArea(row.val, "sqm")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Room Dimension Schedule */}
            <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2">
              {plan.floors.map((floor) => (
                <div key={`sched-${floor.id}`} className="flex flex-col gap-1.5">
                  <h3 className="text-xs font-bold tracking-wider text-slate-700 uppercase">
                    {floor.name} Rooms ({floor.built_up_area.spaces.length})
                  </h3>
                  <div className="rounded-md border border-slate-300">
                    <table className="w-full text-left text-[11px] tabular-nums">
                      <tbody className="divide-y divide-slate-200">
                        {floor.built_up_area.spaces.map((sp) => (
                          <tr key={sp.id}>
                            <td className="px-2.5 py-1 font-medium">{sp.name}</td>
                            <td className="px-2.5 py-1 text-right text-slate-600">
                              {formatDimensions(sp.size.width_ft, sp.size.length_ft)}
                            </td>
                            <td className="px-2.5 py-1 text-right font-semibold">
                              {Math.round(sp.size.width_ft * sp.size.length_ft)} sq.ft
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>

            {/* Vastu Scorecard & Cost Tiers */}
            {analysis ? (
              <>
                <Separator />
                <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold tracking-wider text-slate-700 uppercase">Vastu Scorecard</h3>
                      <Badge variant="secondary">
                        Grade {analysis.vastu.grade} ({analysis.vastu.score}/{analysis.vastu.max_score})
                      </Badge>
                    </div>
                    <div className="flex flex-col gap-1 text-[11px]">
                      {analysis.vastu.checks.map((c) => (
                        <div key={c.id} className="flex items-start gap-1.5">
                          <CheckCircle2Icon
                            className={
                              c.status === "pass"
                                ? "mt-0.5 size-3.5 shrink-0 text-emerald-600"
                                : "mt-0.5 size-3.5 shrink-0 text-amber-500"
                            }
                          />
                          <span>
                            <strong>{c.title}</strong> ({c.zone}): {c.detail}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <h3 className="text-xs font-bold tracking-wider text-slate-700 uppercase">
                      Indicative Turnkey Budget ({formatArea(analysis.total_built_up_sqft, "sqft")})
                    </h3>
                    <div className="flex flex-col gap-1.5">
                      {analysis.cost_tiers.map((tier) => (
                        <div key={tier.tier} className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs tabular-nums">
                          <div>
                            <div className="font-semibold">{tier.label}</div>
                            <div className="text-[10px] text-slate-500">₹{tier.rate_per_sqft_inr.toLocaleString("en-IN")} / sq.ft</div>
                          </div>
                          <div className="text-right font-bold text-indigo-700">
                            ₹{tier.estimated_lakhs.toFixed(1)} Lakhs
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            ) : null}

            {plan.notes ? (
              <p className="border-t border-slate-200 pt-3 text-[11px] text-slate-600">
                <strong>Notes:</strong> {plan.notes}
              </p>
            ) : null}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
