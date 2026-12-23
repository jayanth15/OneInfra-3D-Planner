"use client"

import * as React from "react"
import Editor, { DiffEditor, type OnMount } from "@monaco-editor/react"
import type * as Monaco from "monaco-editor"
import {
  CheckCircle2Icon,
  Code2Icon,
  CopyIcon,
  DownloadIcon,
  FocusIcon,
  GitCompareArrowsIcon,
  ListTreeIcon,
  PlusSquareIcon,
  UploadIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Spinner } from "@/components/ui/spinner"
import { api, type SchemaFieldError } from "@/lib/api"
import {
  buildJsonSourceMap,
  findSpaceAtLine,
  findSpaceRangeById,
  resolveLineForPath,
} from "@/lib/json-path-locator"
import { makeId } from "@/lib/measurements"
import { findFreeRoomPosition, roundQuarter, roundTenth } from "@/lib/plan-mutations"
import type { ArchitecturalPlanDocument, SpaceSpec, ValidationReport } from "@/lib/plan-types"
import { cn } from "@/lib/utils"

export interface JsonPlanStudioHandle {
  jumpToPath: (jsonPath: string) => void
  jumpToSpace: (spaceId: string) => void
}

interface JsonPlanStudioProps {
  value: string
  savedValue?: string
  onChange: (nextText: string, opts?: { coalesceKey?: string }) => void
  syntaxError: string | null
  schemaErrors?: SchemaFieldError[]
  validation: ValidationReport | null
  validating: boolean
  selectedRoomId?: string | null
  activeFloorId?: string | null
  onCursorSpaceChange?: (floorId: string, spaceId: string) => void
}

type SnippetKind =
  | "bedroom"
  | "cutout"
  | "door"
  | "window"
  | "furniture"
  | "custom_wall"
  | "stair"
  | "column"

export const JsonPlanStudio = React.forwardRef<JsonPlanStudioHandle, JsonPlanStudioProps>(
  function JsonPlanStudio(
    {
      value,
      savedValue,
      onChange,
      syntaxError,
      schemaErrors,
      validation,
      validating,
      selectedRoomId,
      activeFloorId,
      onCursorSpaceChange,
    },
    ref
  ) {
    const { resolvedTheme } = useTheme()
    const editorRef = React.useRef<Monaco.editor.IStandaloneCodeEditor | null>(null)
    const monacoRef = React.useRef<typeof Monaco | null>(null)
    const fileInputRef = React.useRef<HTMLInputElement | null>(null)
    const schemaLoadedRef = React.useRef(false)
    const suppressCursorSyncRef = React.useRef(false)

    const [outlineOpen, setOutlineOpen] = React.useState(false)
    const [snippetOpen, setSnippetOpen] = React.useState(false)
    const [diffOpen, setDiffOpen] = React.useState(false)
    const [roomScopeEnabled, setRoomScopeEnabled] = React.useState(false)
    const [roomScopeDraft, setRoomScopeDraft] = React.useState<{
      spaceId: string
      text: string
      error: string | null
    } | null>(null)

    const sourceMap = React.useMemo(() => buildJsonSourceMap(value), [value])

    // Locate the currently selected room object for Scoped Room JSON editing
    const selectedRoomContext = React.useMemo(() => {
      if (!selectedRoomId) return null
      try {
        const doc = JSON.parse(value) as ArchitecturalPlanDocument
        for (let fIdx = 0; fIdx < (doc.floors ?? []).length; fIdx++) {
          const spaces = doc.floors[fIdx]?.built_up_area?.spaces ?? []
          const sIdx = spaces.findIndex((s) => s.id === selectedRoomId)
          if (sIdx >= 0) {
            return {
              floorIdx: fIdx,
              floorName: doc.floors[fIdx].name,
              spaceIdx: sIdx,
              space: spaces[sIdx],
              formatted: JSON.stringify(spaces[sIdx], null, 2),
            }
          }
        }
      } catch {
        return null
      }
      return null
    }, [value, selectedRoomId])

    const isRoomScoped = roomScopeEnabled && Boolean(selectedRoomContext)
    const activeEditorValue = isRoomScoped
      ? roomScopeDraft && roomScopeDraft.spaceId === selectedRoomContext?.space.id
        ? roomScopeDraft.text
        : selectedRoomContext?.formatted ?? ""
      : value

    const sourceMapRef = React.useRef(sourceMap)
    React.useEffect(() => {
      sourceMapRef.current = sourceMap
    }, [sourceMap])

    const cursorCallbackRef = React.useRef(onCursorSpaceChange)
    React.useEffect(() => {
      cursorCallbackRef.current = onCursorSpaceChange
    }, [onCursorSpaceChange])

    const isRoomScopedRef = React.useRef(isRoomScoped)
    React.useEffect(() => {
      isRoomScopedRef.current = isRoomScoped
    }, [isRoomScoped])

    const applySchema = React.useCallback((monaco: typeof Monaco, schema: Record<string, unknown>) => {
      type JsonDefaults = { setDiagnosticsOptions: (opts: Record<string, unknown>) => void }
      const m = monaco as unknown as {
        json?: { jsonDefaults?: JsonDefaults }
        languages?: { json?: { jsonDefaults?: JsonDefaults } }
      }
      const defaults = m.languages?.json?.jsonDefaults ?? m.json?.jsonDefaults
      defaults?.setDiagnosticsOptions({
        validate: true,
        allowComments: false,
        schemas: [
          {
            uri: "https://oneinfra.local/schemas/architectural-plan-v2.json",
            fileMatch: ["*"],
            schema,
          },
        ],
      })
    }, [])

    const revealLine = React.useCallback((line: number) => {
      const editor = editorRef.current
      if (!editor) return
      suppressCursorSyncRef.current = true
      editor.revealLineInCenter(line)
      editor.setPosition({ lineNumber: line, column: 1 })
      editor.focus()
      window.setTimeout(() => {
        suppressCursorSyncRef.current = false
      }, 250)
    }, [])

    const handleMount: OnMount = (editor, monaco) => {
      editorRef.current = editor
      monacoRef.current = monaco
      if (!schemaLoadedRef.current) {
        schemaLoadedRef.current = true
        api.getSchema().then((schema) => applySchema(monaco, schema)).catch(() => null)
      }

      // Bidirectional cursor sync: moving cursor inside a space highlights it in 2D/3D
      let lastEmittedSpaceId: string | null = null
      editor.onDidChangeCursorPosition((ev) => {
        if (suppressCursorSyncRef.current || isRoomScopedRef.current) return
        const hit = findSpaceAtLine(sourceMapRef.current, ev.position.lineNumber)
        if (hit?.floorId && hit?.spaceId && hit.spaceId !== lastEmittedSpaceId) {
          lastEmittedSpaceId = hit.spaceId
          cursorCallbackRef.current?.(hit.floorId, hit.spaceId)
        }
      })
    }

    React.useImperativeHandle(
      ref,
      () => ({
        jumpToPath(jsonPath: string) {
          if (isRoomScopedRef.current) setRoomScopeEnabled(false)
          const line = resolveLineForPath(sourceMap, jsonPath)
          revealLine(line)
        },
        jumpToSpace(spaceId: string) {
          if (isRoomScopedRef.current) return
          const hit = findSpaceRangeById(sourceMap, spaceId)
          if (hit) revealLine(hit.startLine)
        },
      }),
      [sourceMap, revealLine]
    )

    // Sync server validation + schema error markers onto accurate line numbers
    React.useEffect(() => {
      const monaco = monacoRef.current
      const editor = editorRef.current
      const model = editor?.getModel()
      if (!monaco || !model) return

      if (isRoomScoped) {
        monaco.editor.setModelMarkers(model, "oneinfra-validator", [])
        return
      }

      const lineCount = model.getLineCount()
      const clampLine = (l: number) => Math.max(1, Math.min(lineCount, l))

      const markers: Monaco.editor.IMarkerData[] = (validation?.issues ?? []).map((issue) => {
        const line = clampLine(resolveLineForPath(sourceMap, issue.json_path))
        return {
          startLineNumber: line,
          startColumn: 1,
          endLineNumber: line,
          endColumn: Math.max(2, model.getLineLength(line) + 1),
          message: `[${issue.code}] ${issue.message}${issue.suggestion ? `\nTip: ${issue.suggestion}` : ""}`,
          severity:
            issue.severity === "error" ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
        }
      })

      for (const se of schemaErrors ?? []) {
        const line = clampLine(resolveLineForPath(sourceMap, se.path))
        markers.push({
          startLineNumber: line,
          startColumn: 1,
          endLineNumber: line,
          endColumn: Math.max(2, model.getLineLength(line) + 1),
          message: `[SCHEMA] ${se.path ? `${se.path}: ` : ""}${se.message}`,
          severity: monaco.MarkerSeverity.Error,
        })
      }

      monaco.editor.setModelMarkers(model, "oneinfra-validator", markers)
    }, [validation, schemaErrors, sourceMap, isRoomScoped])

    const handleEditorChange = (nextText: string) => {
      if (isRoomScoped && selectedRoomContext) {
        try {
          const parsedSpace = JSON.parse(nextText) as SpaceSpec
          setRoomScopeDraft({ spaceId: selectedRoomContext.space.id, text: nextText, error: null })
          const doc = JSON.parse(value) as ArchitecturalPlanDocument
          const nextDoc: ArchitecturalPlanDocument = {
            ...doc,
            floors: doc.floors.map((f, fi) =>
              fi === selectedRoomContext.floorIdx
                ? {
                    ...f,
                    built_up_area: {
                      ...f.built_up_area,
                      spaces: f.built_up_area.spaces.map((s, si) =>
                        si === selectedRoomContext.spaceIdx ? parsedSpace : s
                      ),
                    },
                  }
                : f
            ),
          }
          onChange(JSON.stringify(nextDoc, null, 2), { coalesceKey: "json-room-scope" })
        } catch (err) {
          setRoomScopeDraft({
            spaceId: selectedRoomContext.space.id,
            text: nextText,
            error: err instanceof Error ? err.message : "Invalid room JSON",
          })
        }
        return
      }
      onChange(nextText, { coalesceKey: "json-edit" })
    }

    const handleInsertSnippet = (kind: SnippetKind) => {
      let doc: ArchitecturalPlanDocument
      try {
        doc = JSON.parse(value) as ArchitecturalPlanDocument
      } catch {
        toast.error("Fix JSON syntax errors before inserting a snippet")
        return
      }

      const fIdx = Math.max(
        0,
        activeFloorId ? doc.floors.findIndex((f) => f.id === activeFloorId) : 0
      )
      const floor = doc.floors[fIdx]
      if (!floor) return

      let jumpPath = `floors[${fIdx}]`
      const nextFloors = doc.floors.map((f, i) => {
        if (i !== fIdx) return f
        const bu = f.built_up_area
        const fp = bu.footprint

        if (kind === "bedroom" || kind === "cutout") {
          const w = kind === "bedroom" ? Math.min(12, fp.width_ft) : Math.min(10, fp.width_ft)
          const l = kind === "bedroom" ? Math.min(12, fp.length_ft) : Math.min(10, fp.length_ft)
          const pos = findFreeRoomPosition(f, w, l)
          const newSpace: SpaceSpec = {
            id: makeId(kind === "cutout" ? "cutout" : "sp"),
            name: kind === "cutout" ? "Double-Height Void" : "New Bedroom",
            type: kind === "cutout" ? "cutout" : "bedroom",
            position: pos,
            size: { width_ft: w, length_ft: l },
            area_sqft: roundTenth(w * l),
            ceiling_height_ft: f.default_wall_height_ft,
            floor_material: kind === "cutout" ? "concrete" : "wood",
            include_in_carpet: kind !== "cutout",
            show_label: true,
            doors: [],
            windows: [],
            furniture: [],
          }
          jumpPath = `floors[${fIdx}].built_up_area.spaces[${bu.spaces.length}]`
          return { ...f, built_up_area: { ...bu, spaces: [...bu.spaces, newSpace] } }
        }

        if (kind === "door" || kind === "window" || kind === "furniture") {
          const targetIdx = selectedRoomId
            ? Math.max(0, bu.spaces.findIndex((s) => s.id === selectedRoomId))
            : 0
          const sp = bu.spaces[targetIdx]
          if (!sp) return f
          const nextSpaces = bu.spaces.map((s, si) => {
            if (si !== targetIdx) return s
            if (kind === "door") {
              jumpPath = `floors[${fIdx}].built_up_area.spaces[${si}].doors[${s.doors.length}]`
              return {
                ...s,
                doors: [
                  ...s.doors,
                  {
                    id: makeId("d"),
                    wall: "N" as const,
                    offset_ft: roundQuarter(s.size.width_ft / 2),
                    width_ft: 3,
                    height_ft: 7,
                    kind: "door" as const,
                    swing: "in" as const,
                  },
                ],
              }
            }
            if (kind === "window") {
              jumpPath = `floors[${fIdx}].built_up_area.spaces[${si}].windows[${s.windows.length}]`
              return {
                ...s,
                windows: [
                  ...s.windows,
                  {
                    id: makeId("w"),
                    wall: "E" as const,
                    offset_ft: roundQuarter(s.size.length_ft / 2),
                    width_ft: 4.5,
                    height_ft: 4.5,
                    sill_height_ft: 3,
                    kind: "window" as const,
                  },
                ],
              }
            }
            jumpPath = `floors[${fIdx}].built_up_area.spaces[${si}].furniture[${s.furniture.length}]`
            return {
              ...s,
              furniture: [
                ...s.furniture,
                {
                  id: makeId("fn"),
                  kind: "sofa_3" as const,
                  x_ft: roundQuarter(s.size.width_ft / 2),
                  z_ft: roundQuarter(s.size.length_ft / 2),
                  width_ft: 6.5,
                  depth_ft: 2.8,
                  height_ft: 2.8,
                  rotation_deg: 0,
                },
              ],
            }
          })
          return { ...f, built_up_area: { ...bu, spaces: nextSpaces } }
        }

        if (kind === "custom_wall") {
          jumpPath = `floors[${fIdx}].built_up_area.custom_walls[${bu.custom_walls.length}]`
          return {
            ...f,
            built_up_area: {
              ...bu,
              custom_walls: [
                ...bu.custom_walls,
                {
                  id: makeId("cw"),
                  start: { x_ft: fp.x_ft, z_ft: fp.z_ft },
                  end: { x_ft: fp.x_ft + 10, z_ft: fp.z_ft },
                  height_ft: f.default_wall_height_ft,
                  thickness_in: 9,
                  kind: "exterior" as const,
                  doors: [],
                  windows: [],
                },
              ],
            },
          }
        }

        if (kind === "stair") {
          jumpPath = `floors[${fIdx}].built_up_area.stairs[${bu.stairs.length}]`
          return {
            ...f,
            built_up_area: {
              ...bu,
              stairs: [
                ...bu.stairs,
                {
                  id: makeId("st"),
                  position: { x_ft: fp.x_ft + 0.5, z_ft: fp.z_ft + 0.5 },
                  size: { width_ft: 7, length_ft: 10 },
                  direction: "S" as const,
                  style: "u_turn" as const,
                  steps: 17,
                },
              ],
            },
          }
        }

        jumpPath = `floors[${fIdx}].built_up_area.columns[${bu.columns.length}]`
        return {
          ...f,
          built_up_area: {
            ...bu,
            columns: [
              ...bu.columns,
              {
                id: makeId("col"),
                position: { x_ft: fp.x_ft, z_ft: fp.z_ft },
                width_in: 9,
                depth_in: 12,
              },
            ],
          },
        }
      })

      const nextText = JSON.stringify({ ...doc, floors: nextFloors }, null, 2)
      setRoomScopeEnabled(false)
      onChange(nextText)
      setSnippetOpen(false)
      toast.success("Inserted snippet into JSON")
      const nextMap = buildJsonSourceMap(nextText)
      window.setTimeout(() => {
        revealLine(resolveLineForPath(nextMap, jumpPath))
      }, 60)
    }

    const handleFormat = () => {
      try {
        if (isRoomScoped && selectedRoomContext) {
          const formatted = JSON.stringify(JSON.parse(activeEditorValue), null, 2)
          handleEditorChange(formatted)
        } else {
          onChange(JSON.stringify(JSON.parse(value), null, 2))
        }
        toast.success("JSON formatted")
      } catch {
        toast.error("Fix JSON syntax errors before formatting")
      }
    }

    const handleCopy = async () => {
      try {
        await navigator.clipboard.writeText(activeEditorValue)
        toast.success(isRoomScoped ? "Room JSON copied" : "Full JSON copied")
      } catch {
        toast.error("Could not access clipboard")
      }
    }

    const handleExport = () => {
      const blob = new Blob([value], { type: "application/json" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = "floor-plan-v2.json"
      a.click()
      URL.revokeObjectURL(url)
    }

    const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (!file) return
      try {
        const text = await file.text()
        setRoomScopeEnabled(false)
        onChange(JSON.stringify(JSON.parse(text), null, 2))
        toast.success(`Imported ${file.name}`)
      } catch {
        toast.error("Invalid JSON file")
      } finally {
        e.target.value = ""
      }
    }

    const errorCount = (validation?.error_count ?? 0) + (schemaErrors?.length ?? 0)
    const hasDiff = Boolean(savedValue && savedValue !== value)

    return (
      <div className="flex h-full min-h-0 flex-col bg-background">
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b bg-muted/25 px-3 py-1.5">
          <div className="flex items-center gap-1.5 text-xs">
            <Code2Icon className="size-3.5 text-primary" />
            <span className="font-semibold">
              {isRoomScoped && selectedRoomContext
                ? `${selectedRoomContext.space.name}.json`
                : "plan.v2.json"}
            </span>
            {validating ? (
              <Badge variant="outline" className="gap-1"><Spinner className="size-3" />Checking</Badge>
            ) : syntaxError || (isRoomScoped && roomScopeDraft?.error) ? (
              <Badge variant="destructive">Syntax Error</Badge>
            ) : errorCount > 0 ? (
              <Badge variant="destructive">{errorCount} Error{errorCount === 1 ? "" : "s"}</Badge>
            ) : (
              <Badge variant="secondary"><CheckCircle2Icon data-icon="inline-start" />Valid</Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {/* Outline Jump Menu */}
            <Popover open={outlineOpen} onOpenChange={setOutlineOpen}>
              <PopoverTrigger render={<Button variant="ghost" size="xs" title="Jump to section or room" />}>
                <ListTreeIcon data-icon="inline-start" />
                <span className="hidden sm:inline">Outline</span>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 p-1.5">
                <div className="px-2 py-1 text-[11px] font-semibold text-muted-foreground">
                  Jump to JSON Section
                </div>
                <ScrollArea className="max-h-72">
                  <div className="flex flex-col gap-0.5">
                    {sourceMap.outline.map((item) => (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => {
                          setRoomScopeEnabled(false)
                          setOutlineOpen(false)
                          window.setTimeout(() => revealLine(item.line), 30)
                          if (item.floorId && item.spaceId) {
                            onCursorSpaceChange?.(item.floorId, item.spaceId)
                          }
                        }}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-muted",
                          item.indent === 1 && "pl-5",
                          item.spaceId && item.spaceId === selectedRoomId && "bg-primary/10 font-medium text-primary"
                        )}
                      >
                        <span className="truncate">{item.label}</span>
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                          L{item.line}
                        </span>
                      </button>
                    ))}
                  </div>
                </ScrollArea>
              </PopoverContent>
            </Popover>

            {/* Insert Snippet Menu */}
            <Popover open={snippetOpen} onOpenChange={setSnippetOpen}>
              <PopoverTrigger render={<Button variant="ghost" size="xs" title="Insert valid JSON snippet" />}>
                <PlusSquareIcon data-icon="inline-start" />
                <span className="hidden sm:inline">Insert</span>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-56 p-1.5">
                <div className="px-2 py-1 text-[11px] font-semibold text-muted-foreground">
                  Insert v2 JSON Snippet
                </div>
                <div className="flex flex-col gap-0.5">
                  {(
                    [
                      { k: "bedroom", label: "New Room (auto-placed)" },
                      { k: "cutout", label: "Double-Height Cutout" },
                      { k: "door", label: "Door on Selected Room" },
                      { k: "window", label: "Window on Selected Room" },
                      { k: "furniture", label: "Furniture in Selected Room" },
                      { k: "custom_wall", label: "Custom Wall" },
                      { k: "stair", label: "Staircase" },
                      { k: "column", label: "RCC Column" },
                    ] as Array<{ k: SnippetKind; label: string }>
                  ).map((item) => (
                    <button
                      key={item.k}
                      type="button"
                      onClick={() => handleInsertSnippet(item.k)}
                      className="rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>

            {/* Scoped Room Toggle */}
            {selectedRoomContext ? (
              <Button
                variant={isRoomScoped ? "secondary" : "ghost"}
                size="xs"
                onClick={() => {
                  setRoomScopeDraft(null)
                  setRoomScopeEnabled((v) => !v)
                }}
                title={
                  isRoomScoped
                    ? "Switch back to full plan JSON"
                    : `Focus JSON on "${selectedRoomContext.space.name}" only`
                }
              >
                <FocusIcon data-icon="inline-start" />
                <span>{isRoomScoped ? "Full JSON" : "Room Only"}</span>
              </Button>
            ) : null}

            {/* Diff vs Saved */}
            {savedValue ? (
              <Button
                variant="ghost"
                size="icon-xs"
                disabled={!hasDiff}
                onClick={() => setDiffOpen(true)}
                title={hasDiff ? "Compare changes vs saved JSON" : "No changes since last save"}
              >
                <GitCompareArrowsIcon />
              </Button>
            ) : null}

            <Button variant="ghost" size="xs" onClick={handleFormat}>Format</Button>
            <Button variant="ghost" size="icon-xs" onClick={handleCopy} title="Copy JSON"><CopyIcon /></Button>
            <Button variant="ghost" size="icon-xs" onClick={() => fileInputRef.current?.click()} title="Import .json"><UploadIcon /></Button>
            <Button variant="ghost" size="icon-xs" onClick={handleExport} title="Export .json"><DownloadIcon /></Button>
            <input ref={fileInputRef} type="file" accept=".json,application/json" onChange={handleImportFile} className="hidden" />
          </div>
        </div>

        {isRoomScoped && selectedRoomContext ? (
          <div className="flex items-center justify-between border-b bg-primary/5 px-3 py-1 text-[11px]">
            <span className="truncate">
              Editing <strong>{selectedRoomContext.space.name}</strong> ({selectedRoomContext.floorName}) — edits merge live into full plan
            </span>
            {roomScopeDraft?.error ? (
              <span className="ml-2 shrink-0 font-medium text-destructive">Syntax error</span>
            ) : null}
          </div>
        ) : null}

        <div className="min-h-0 flex-1">
          <Editor
            defaultLanguage="json"
            theme={resolvedTheme === "dark" ? "vs-dark" : "light"}
            value={activeEditorValue}
            onChange={(next) => handleEditorChange(next ?? "")}
            onMount={handleMount}
            loading={<div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground"><Spinner />Loading JSON Studio...</div>}
            options={{
              minimap: { enabled: false },
              fontSize: 13,
              lineNumbers: "on",
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 2,
              wordWrap: "on",
              formatOnPaste: true,
              folding: true,
              renderValidationDecorations: "on",
            }}
          />
        </div>

        {/* Diff vs Last Saved Dialog */}
        <Dialog open={diffOpen} onOpenChange={setDiffOpen}>
          <DialogContent className="sm:max-w-5xl">
            <DialogHeader>
              <DialogTitle>JSON Changes vs Last Saved</DialogTitle>
              <DialogDescription>
                Left: last saved version · Right: current unsaved edits
              </DialogDescription>
            </DialogHeader>
            <div className="h-[65vh] overflow-hidden rounded-md border">
              {diffOpen ? (
                <DiffEditor
                  language="json"
                  theme={resolvedTheme === "dark" ? "vs-dark" : "light"}
                  original={savedValue ?? ""}
                  modified={value}
                  options={{
                    readOnly: true,
                    minimap: { enabled: false },
                    fontSize: 12,
                    renderSideBySide: true,
                    scrollBeyondLastLine: false,
                  }}
                />
              ) : null}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    )
  }
)
