"use client"

import * as React from "react"
import { CheckIcon, CopyIcon, PlugZapIcon, RadioIcon } from "lucide-react"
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
import { ScrollArea } from "@/components/ui/scroll-area"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api } from "@/lib/api"
import type { MCPInfoResponse } from "@/lib/plan-types"

interface MCPConnectDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentSlug: string
  liveConnected: boolean
}

export function MCPConnectDialog({
  open,
  onOpenChange,
  currentSlug,
  liveConnected,
}: MCPConnectDialogProps) {
  const [info, setInfo] = React.useState<MCPInfoResponse | null>(null)
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!open) return
    let active = true
    api
      .getMCPInfo()
      .then((data) => {
        if (active) setInfo(data)
      })
      .catch(() => null)
    return () => {
      active = false
    }
  }, [open])

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      toast.success("Copied to clipboard")
      window.setTimeout(() => setCopiedKey(null), 1500)
    } catch {
      toast.error("Could not access clipboard")
    }
  }

  const stdioConfig = info
    ? JSON.stringify(
        {
          mcpServers: {
            "oneinfra-3d-planner": {
              command: info.stdio_command,
              args: info.stdio_args,
              cwd: info.stdio_command.replace(/\/\.venv\/bin\/python$/, ""),
            },
          },
        },
        null,
        2
      )
    : ""

  const httpConfig = info
    ? JSON.stringify(
        {
          mcpServers: {
            "oneinfra-3d-planner": {
              url: info.http_endpoint,
              ...(info.auth_required ? { headers: { Authorization: "Bearer YOUR_MCP_API_TOKEN" } } : {}),
            },
          },
        },
        null,
        2
      )
    : ""

  const samplePrompt = `Using oneinfra-3d-planner MCP, edit project "${currentSlug}" (or initiate a new plan: total area 2400 sqft, 60L x 40W, built-up 55L x 35W, exterior wall thickness 9 in, ceiling height 11 ft, East facing, 40ft road). Place Vastu-aligned rooms, doors, exterior windows, aligned stairs, RCC columns, and furniture, then run validate_and_fix_plan until 0 errors.`

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PlugZapIcon className="size-4 text-primary" />
            Connect AI Client via OneInfra MCP
            <Badge variant={liveConnected ? "secondary" : "outline"} className="ml-auto gap-1 text-[11px]">
              <RadioIcon className={liveConnected ? "size-3 text-emerald-600" : "size-3 text-muted-foreground"} />
              {liveConnected ? "Live Sync On" : "Connecting..."}
            </Badge>
          </DialogTitle>
          <DialogDescription>
            Talk to Claude Desktop, Cursor, or Antigravity to build and edit plans step-by-step — your 2D canvas and 3D model update live in this tab.
          </DialogDescription>
        </DialogHeader>

        {!info ? (
          <div className="flex items-center justify-center py-8">
            <Spinner />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Tabs defaultValue="stdio">
              <TabsList>
                <TabsTrigger value="stdio">Local (stdio — Recommended)</TabsTrigger>
                <TabsTrigger value="http">Remote / Streamable HTTP</TabsTrigger>
              </TabsList>

              <TabsContent value="stdio" className="mt-2 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Paste into Claude Desktop, Cursor, or Antigravity MCP config:</span>
                  <Button variant="outline" size="xs" onClick={() => copyText("stdio", stdioConfig)}>
                    {copiedKey === "stdio" ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
                    Copy JSON
                  </Button>
                </div>
                <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed">
                  {stdioConfig}
                </pre>
              </TabsContent>

              <TabsContent value="http" className="mt-2 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Streamable HTTP endpoint mounted on your FastAPI server:</span>
                  <Button variant="outline" size="xs" onClick={() => copyText("http", httpConfig)}>
                    {copiedKey === "http" ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
                    Copy JSON
                  </Button>
                </div>
                <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed">
                  {httpConfig}
                </pre>
              </TabsContent>
            </Tabs>

            <div className="flex flex-col gap-1.5 rounded-lg border bg-primary/5 p-3">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Try this prompt in your AI client</span>
                <Button variant="ghost" size="xs" onClick={() => copyText("prompt", samplePrompt)}>
                  {copiedKey === "prompt" ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
                  Copy Prompt
                </Button>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{samplePrompt}</p>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                Available MCP Tools ({info.tools.length})
              </span>
              <ScrollArea className="max-h-24">
                <div className="flex flex-wrap gap-1.5">
                  {info.tools.map((t) => (
                    <Badge key={t} variant="outline" className="font-mono text-[10px]">
                      {t}
                    </Badge>
                  ))}
                </div>
              </ScrollArea>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
