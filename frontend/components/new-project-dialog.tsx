"use client"

import * as React from "react"
import { ArrowRightIcon, SparklesIcon } from "lucide-react"
import { toast } from "sonner"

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
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api"
import { formatArea } from "@/lib/measurements"
import { buildPlanFromTemplate } from "@/lib/plan-templates"
import type { Facing, ProjectRecord } from "@/lib/plan-types"

const FACING_ITEMS: Array<{ label: string; value: Facing }> = [
  { label: "East", value: "E" },
  { label: "North", value: "N" },
  { label: "West", value: "W" },
  { label: "South", value: "S" },
]

interface NewProjectDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (project: ProjectRecord) => void
}

export function NewProjectDialog({ open, onOpenChange, onCreated }: NewProjectDialogProps) {
  const [title, setTitle] = React.useState("")
  const [location, setLocation] = React.useState("Chennai, Tamil Nadu")
  const [bhk, setBhk] = React.useState("3 BHK")
  const [widthFt, setWidthFt] = React.useState("30")
  const [lengthFt, setLengthFt] = React.useState("40")
  const [roadWidthFt, setRoadWidthFt] = React.useState("30")
  const [facing, setFacing] = React.useState<Facing>("E")
  const [description, setDescription] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)

  const pw = Math.max(15, Number(widthFt) || 30)
  const pl = Math.max(20, Number(lengthFt) || 40)
  const rw = Math.max(10, Number(roadWidthFt) || 30)
  const plotSqFt = pw * pl

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      toast.error("Please enter a project title.")
      return
    }
    setSubmitting(true)
    try {
      // A clean survey plot is the starting canvas. The AI/MCP agent builds the
      // actual rooms, openings and furniture from the architect's drawing or brief.
      const planData = buildPlanFromTemplate("minimal_plot", pw, pl, facing, rw)
      const created = await api.createProject({
        title: title.trim(),
        subtitle: `${pw}' × ${pl}' ${facing}-facing site · ${bhk.trim() || "3 BHK"}`,
        description: description.trim(),
        location: location.trim(),
        status: "draft",
        bhk_label: bhk.trim() || "3 BHK",
        plan_data: planData,
      })
      toast.success(`Created "${created.title}"`)
      setTitle("")
      setDescription("")
      onCreated(created)
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create project")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl">
        <div className="studio-grid border-b bg-muted/30 px-6 pb-5 pt-6">
          <DialogHeader>
            <div className="mb-2 flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <SparklesIcon className="size-4" />
            </div>
            <DialogTitle className="text-xl tracking-tight">Start a new project</DialogTitle>
            <DialogDescription className="max-w-md leading-relaxed">
              Set the site basics now. In the workspace, the AI reads the architect&apos;s drawing or
              your brief and builds the 2D and 3D plan — nothing needs manual drafting.
            </DialogDescription>
          </DialogHeader>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="max-h-[62dvh] overflow-y-auto px-6 py-5">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="np-title">Project title</FieldLabel>
                <Input
                  id="np-title"
                  placeholder="e.g., Jayanth's Home"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                  required
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="np-location">City / location</FieldLabel>
                  <Input
                    id="np-location"
                    placeholder="Chennai, Tamil Nadu"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="np-bhk">Configuration</FieldLabel>
                  <Input
                    id="np-bhk"
                    placeholder="3 BHK"
                    value={bhk}
                    onChange={(e) => setBhk(e.target.value)}
                  />
                </Field>
              </div>

              <div className="rounded-xl border bg-muted/25 p-3.5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">Site reference</span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {formatArea(plotSqFt, "sqft")} · {formatArea(plotSqFt, "sqm")}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field>
                    <FieldLabel htmlFor="np-w">Width (ft)</FieldLabel>
                    <Input id="np-w" type="number" min={15} max={200} value={widthFt} onChange={(e) => setWidthFt(e.target.value)} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="np-l">Length (ft)</FieldLabel>
                    <Input id="np-l" type="number" min={20} max={200} value={lengthFt} onChange={(e) => setLengthFt(e.target.value)} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="np-rw">Road (ft)</FieldLabel>
                    <Input id="np-rw" type="number" min={10} max={120} value={roadWidthFt} onChange={(e) => setRoadWidthFt(e.target.value)} />
                  </Field>
                  <Field>
                    <FieldLabel>Facing</FieldLabel>
                    <Select items={FACING_ITEMS} value={facing} onValueChange={(v) => v && setFacing(v as Facing)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {FACING_ITEMS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                  The AI will treat these as provisional site inputs and ask before changing them when you
                  supply an architect&apos;s drawing.
                </p>
              </div>

              <Field>
                <FieldLabel htmlFor="np-desc">Client description <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
                <Textarea
                  id="np-desc"
                  rows={2}
                  placeholder="A short note shown on the customer showcase page"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </Field>
            </FieldGroup>
          </div>

          <DialogFooter className="border-t bg-muted/20 px-6 py-4">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Spinner data-icon="inline-start" /> : null}
              Create draft &amp; open AI workspace
              {!submitting ? <ArrowRightIcon data-icon="inline-end" /> : null}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
