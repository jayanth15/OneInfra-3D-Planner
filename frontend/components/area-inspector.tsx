"use client"

import { CompassIcon, LayersIcon, Maximize2Icon, RouteIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import {
  FACING_LABELS,
  formatArea,
  formatDimensions,
  formatFeetInches,
} from "@/lib/measurements"
import { computePlanAreasClient } from "@/lib/plan-compiler"
import type { ArchitecturalPlanDocument, AreaUnit } from "@/lib/plan-types"
import { ROOM_TYPE_MAP } from "@/lib/room-catalog"
import { cn } from "@/lib/utils"

interface AreaInspectorProps {
  plan: ArchitecturalPlanDocument
  unit: AreaUnit
  selectedRoomId?: string | null
  errorSpaceIds?: Set<string>
  activeFloorId?: string | null
  onSelectRoom?: (floorId: string, roomId: string) => void
}

export function AreaInspector({
  plan,
  unit,
  selectedRoomId,
  errorSpaceIds,
  activeFloorId,
  onSelectRoom,
}: AreaInspectorProps) {
  const stats = computePlanAreasClient(plan)
  const facingLabel = FACING_LABELS[plan.plot.facing] ?? plan.plot.facing

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border bg-muted/40 p-2.5">
          <div className="text-[11px] font-medium text-muted-foreground">Plot Area</div>
          <div className="text-sm font-semibold tabular-nums">{formatArea(stats.plot_sqft, unit)}</div>
          <div className="text-[11px] text-muted-foreground tabular-nums">
            {formatDimensions(plan.plot.width_ft, plan.plot.length_ft)}
          </div>
        </div>
        <div className="rounded-lg border bg-muted/40 p-2.5">
          <div className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
            <CompassIcon className="size-3" />
            Facing &amp; Road
          </div>
          <div className="text-sm font-semibold">{facingLabel}</div>
          <div className="flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
            <RouteIcon className="size-3" />
            {plan.plot.road.width_ft}&apos; W × {plan.plot.road.length_ft}&apos; L
          </div>
        </div>
        <div className="rounded-lg border bg-primary/5 p-2.5">
          <div className="text-[11px] font-medium text-muted-foreground">Total Built-up</div>
          <div className="text-sm font-semibold text-primary tabular-nums">
            {formatArea(stats.total_built_up_sqft, unit)}
          </div>
          <div className="text-[11px] text-muted-foreground">{plan.floors.length} floors</div>
        </div>
        <div className="rounded-lg border bg-muted/40 p-2.5">
          <div className="text-[11px] font-medium text-muted-foreground">Total Carpet</div>
          <div className="text-sm font-semibold tabular-nums">
            {formatArea(stats.total_carpet_sqft, unit)}
          </div>
          <div className="text-[11px] text-muted-foreground tabular-nums">
            Balc: {formatArea(stats.total_balcony_sqft, unit)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 text-[11px]">
        <Badge variant="outline">
          <Maximize2Icon data-icon="inline-start" />
          Open/Setback: {formatArea(stats.open_setback_sqft, unit)}
        </Badge>
        {stats.total_parking_sqft > 0 ? (
          <Badge variant="outline">Parking/Sit-out: {formatArea(stats.total_parking_sqft, unit)}</Badge>
        ) : null}
      </div>

      <Separator />

      <div className="flex flex-col gap-3">
        {plan.floors.map((floor, idx) => {
          const fs = stats.floors[idx]
          const isFloorActive = !activeFloorId || activeFloorId === floor.id
          return (
            <div
              key={floor.id}
              className={cn("flex flex-col gap-1.5 transition-opacity", !isFloorActive && "opacity-75")}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <LayersIcon className="size-3.5 text-muted-foreground" />
                  <span>{floor.name}</span>
                </div>
                <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                  {formatArea(fs?.built_up_sqft ?? 0, unit)} built-up
                </span>
              </div>

              <div className="flex items-center justify-between px-0.5 text-[11px] text-muted-foreground tabular-nums">
                <span>Carpet: {formatArea(fs?.carpet_sqft ?? 0, unit)}</span>
                <span>Wall H: {formatFeetInches(floor.default_wall_height_ft, true)}</span>
              </div>

              <div className="flex flex-col gap-1">
                {floor.built_up_area.spaces.map((sp) => {
                  const meta = ROOM_TYPE_MAP[sp.type] ?? ROOM_TYPE_MAP.custom
                  const sqFt = sp.size.width_ft * sp.size.length_ft
                  const active = selectedRoomId === sp.id
                  const hasErr = errorSpaceIds?.has(sp.id)
                  const diffH =
                    typeof sp.ceiling_height_ft === "number" &&
                    sp.type !== "balcony" &&
                    sp.type !== "terrace" &&
                    Math.abs(sp.ceiling_height_ft - floor.default_wall_height_ft) > 0.05

                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => onSelectRoom?.(floor.id, sp.id)}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-muted/70",
                        hasErr
                          ? "border-destructive bg-destructive/10"
                          : active
                            ? "border-primary bg-primary/10"
                            : "border-transparent bg-muted/35"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="size-2.5 shrink-0 rounded-full border"
                          style={{
                            backgroundColor: sp.color || meta.fill2d,
                            borderColor: hasErr ? "#dc2626" : meta.stroke2d,
                          }}
                        />
                        <span className="truncate font-medium">{sp.name}</span>
                        {diffH ? (
                          <Badge variant="destructive" className="px-1 py-0 text-[9px]">
                            H:{sp.ceiling_height_ft}&apos;
                          </Badge>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-col items-end leading-tight tabular-nums">
                        <span className="font-semibold">{formatArea(sqFt, unit)}</span>
                        <span className="text-[10px] text-muted-foreground">
                          {formatDimensions(sp.size.width_ft, sp.size.length_ft)}
                        </span>
                      </div>
                    </button>
                  )
                })}
                {floor.built_up_area.spaces.length === 0 ? (
                  <p className="rounded-md border border-dashed px-2.5 py-3 text-center text-xs text-muted-foreground">
                    No spaces defined in JSON yet.
                  </p>
                ) : null}
              </div>
            </div>
          )
        })}
      </div>

      {plan.notes ? (
        <>
          <Separator />
          <p className="text-xs leading-relaxed text-muted-foreground">{plan.notes}</p>
        </>
      ) : null}
    </div>
  )
}
