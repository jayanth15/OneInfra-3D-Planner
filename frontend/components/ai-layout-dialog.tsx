"use client"

import * as React from "react"
import { SparklesIcon } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api"
import { formatArea } from "@/lib/measurements"
import type {
  AIGeneratePlanResponse,
  AIStatusResponse,
  ArchitecturalPlanDocument,
  Facing,
} from "@/lib/plan-types"

const FACING_OPTIONS: Array<{ label: string; value: Facing }> = [
  { label: "East (E)", value: "E" },
  { label: "North (N)", value: "N" },
  { label: "West (W)", value: "W" },
  { label: "South (S)", value: "S" },
  { label: "North-East (NE)", value: "NE" },
]

interface AILayoutDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentPlan: ArchitecturalPlanDocument
  onApplyPlan: (plan: ArchitecturalPlanDocument, summary: string) => void
}

function AILayoutDialogForm({
  currentPlan,
  onOpenChange,
  onApplyPlan,
}: Omit<AILayoutDialogProps, "open">) {
  const firstFloor = currentPlan.floors[0]
  const [status, setStatus] = React.useState<AIStatusResponse | null>(null)
  const [prompt, setPrompt] = React.useState(
    "East-facing 3BHK duplex with covered car parking, NE pooja room, spacious living & dining, SE kitchen with utility, and SW master bedroom."
  )
  const [widthFt, setWidthFt] = React.useState(String(currentPlan.plot.width_ft))
  const [lengthFt, setLengthFt] = React.useState(String(currentPlan.plot.length_ft))
  const [builtUpWidthFt, setBuiltUpWidthFt] = React.useState(
    String(firstFloor?.built_up_area.footprint.width_ft ?? "")
  )
  const [builtUpLengthFt, setBuiltUpLengthFt] = React.useState(
    String(firstFloor?.built_up_area.footprint.length_ft ?? "")
  )
  const [wallHeightFt, setWallHeightFt] = React.useState(
    String(firstFloor?.default_wall_height_ft ?? 10)
  )
  const [wallThicknessIn, setWallThicknessIn] = React.useState(
    String(firstFloor?.default_exterior_wall_thickness_in ?? 9)
  )
  const [roadWidthFt, setRoadWidthFt] = React.useState(String(currentPlan.plot.road.width_ft))
  const [facing, setFacing] = React.useState<Facing>(currentPlan.plot.facing)
  const [floors, setFloors] = React.useState(String(currentPlan.floors.length || 2))
  const [bhk, setBhk] = React.useState("3")
  const [includeCurrent, setIncludeCurrent] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [preview, setPreview] = React.useState<AIGeneratePlanResponse | null>(null)

  React.useEffect(() => {
    let active = true
    api
      .getAIStatus()
      .then((res) => {
        if (active) setStatus(res)
      })
      .catch(() => {
        if (active) setStatus(null)
      })
    return () => {
      active = false
    }
  }, [])

  const handleGenerate = async () => {
    setLoading(true)
    setPreview(null)
    try {
      const buW = Number(builtUpWidthFt)
      const buL = Number(builtUpLengthFt)
      const wH = Number(wallHeightFt)
      const wT = Number(wallThicknessIn)
      const resp = await api.generateAIPlan({
        prompt,
        plot_width_ft: Math.max(16, Number(widthFt) || 30),
        plot_length_ft: Math.max(22, Number(lengthFt) || 40),
        built_up_width_ft: Number.isFinite(buW) && buW > 0 ? buW : undefined,
        built_up_length_ft: Number.isFinite(buL) && buL > 0 ? buL : undefined,
        wall_height_ft: Number.isFinite(wH) && wH >= 7 ? wH : undefined,
        wall_thickness_in: Number.isFinite(wT) && wT >= 3 ? wT : undefined,
        facing,
        road_width_ft: Math.max(10, Number(roadWidthFt) || 30),
        floors: Math.min(3, Math.max(1, Number(floors) || 2)),
        bhk: Math.min(6, Math.max(1, Number(bhk) || 3)),
        current_plan: includeCurrent ? currentPlan : undefined,
      })
      setPreview(resp)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate layout")
    } finally {
      setLoading(false)
    }
  }

  return (
    <DialogContent className="sm:max-w-xl">
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          <SparklesIcon className="size-4 text-primary" />
          AI Layout Generator
          {status ? (
            <Badge variant={status.llm_configured ? "default" : "secondary"} className="max-w-56 truncate">
              {status.llm_configured ? status.model : "Vastu Smart Fallback"}
            </Badge>
          ) : null}
        </DialogTitle>
        <DialogDescription>
          Generates a self-validated Vastu-aware 2D &amp; 3D plan with automatic geometry repair.
        </DialogDescription>
      </DialogHeader>

      <FieldGroup>
        <div className="grid grid-cols-3 gap-2.5">
          <Field>
            <FieldLabel htmlFor="ai-w">Plot Width (ft)</FieldLabel>
            <Input id="ai-w" type="number" value={widthFt} onChange={(e) => setWidthFt(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-l">Plot Length (ft)</FieldLabel>
            <Input id="ai-l" type="number" value={lengthFt} onChange={(e) => setLengthFt(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-rw">Road Width (ft)</FieldLabel>
            <Input id="ai-rw" type="number" value={roadWidthFt} onChange={(e) => setRoadWidthFt(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-4 gap-2.5">
          <Field>
            <FieldLabel htmlFor="ai-buw">Built-up W (ft)</FieldLabel>
            <Input id="ai-buw" type="number" placeholder="Auto" value={builtUpWidthFt} onChange={(e) => setBuiltUpWidthFt(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-bul">Built-up L (ft)</FieldLabel>
            <Input id="ai-bul" type="number" placeholder="Auto" value={builtUpLengthFt} onChange={(e) => setBuiltUpLengthFt(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-wh">Wall H (ft)</FieldLabel>
            <Input id="ai-wh" type="number" step="0.5" value={wallHeightFt} onChange={(e) => setWallHeightFt(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-wt">Wall Thick (in)</FieldLabel>
            <Input id="ai-wt" type="number" step="0.5" value={wallThicknessIn} onChange={(e) => setWallThicknessIn(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <Field>
            <FieldLabel>Facing</FieldLabel>
            <Select items={FACING_OPTIONS} value={facing} onValueChange={(v) => v && setFacing(v as Facing)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {FACING_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-floors">Floors</FieldLabel>
            <Input id="ai-floors" type="number" min={1} max={3} value={floors} onChange={(e) => setFloors(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-bhk">BHK</FieldLabel>
            <Input id="ai-bhk" type="number" min={1} max={6} value={bhk} onChange={(e) => setBhk(e.target.value)} />
          </Field>
        </div>

        {status?.llm_configured ? (
          <div className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
            <span>Modify current plan instead of starting fresh</span>
            <Switch checked={includeCurrent} onCheckedChange={setIncludeCurrent} />
          </div>
        ) : null}

        <Field>
          <FieldLabel htmlFor="ai-prompt">Requirements</FieldLabel>
          <Textarea id="ai-prompt" rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        </Field>
      </FieldGroup>

      {preview ? (
        <Alert>
          <AlertDescription className="flex flex-col gap-1.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <span>{preview.summary}</span>
            </div>
            <div className="text-muted-foreground tabular-nums">
              Plot: {formatArea(preview.validation.areas.plot_sqft)} · Carpet:{" "}
              {formatArea(preview.validation.areas.total_carpet_sqft)} · Built-up:{" "}
              {formatArea(preview.validation.areas.total_built_up_sqft)} ·{" "}
              {preview.validation.valid
                ? "0 errors"
                : `${preview.validation.error_count} error(s)`}
            </div>
            <ul className="list-disc pl-4 text-muted-foreground">
              {preview.vastu_notes.map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button variant="secondary" onClick={handleGenerate} disabled={loading}>
          {loading ? <Spinner data-icon="inline-start" /> : <SparklesIcon data-icon="inline-start" />}
          {preview ? "Regenerate" : "Generate Plan"}
        </Button>
        {preview ? (
          <Button onClick={() => { onApplyPlan(preview.plan_data, preview.summary); onOpenChange(false) }}>
            Apply to Studio
          </Button>
        ) : null}
      </DialogFooter>
    </DialogContent>
  )
}

export function AILayoutDialog({ open, onOpenChange, currentPlan, onApplyPlan }: AILayoutDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <AILayoutDialogForm
          currentPlan={currentPlan}
          onOpenChange={onOpenChange}
          onApplyPlan={onApplyPlan}
        />
      ) : null}
    </Dialog>
  )
}
