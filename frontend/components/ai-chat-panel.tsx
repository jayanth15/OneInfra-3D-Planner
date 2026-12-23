"use client"

import * as React from "react"
import {
  ArrowUpRightIcon,
  BotIcon,
  CheckCircle2Icon,
  SendIcon,
  SparklesIcon,
  Trash2Icon,
  UserIcon,
  WrenchIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api"
import type {
  ArchitecturalPlanDocument,
  ChatToolCallRecord,
  ProjectRecord,
} from "@/lib/plan-types"
import { cn } from "@/lib/utils"

interface ChatMessage {
  id: string
  role: "user" | "assistant"
  content: string
  toolCalls?: ChatToolCallRecord[]
  planModified?: boolean
  error?: boolean
}

const STARTER_PROMPTS = [
  "Summarize this plan and flag anything that needs the architect's confirmation",
  "Check room sizes, doors, windows and circulation for issues",
  "Furnish the living and dining areas with the premium furniture library",
  "Run all checks and report errors, warnings, Vastu notes and cost tiers",
]

interface AIChatPanelProps {
  slug: string
  currentPlan: ArchitecturalPlanDocument
  dirty: boolean
  onProjectUpdated: (project: ProjectRecord) => void
}

export function AIChatPanel({
  slug,
  currentPlan,
  dirty,
  onProjectUpdated,
}: AIChatPanelProps) {
  const [messages, setMessages] = React.useState<ChatMessage[]>([])
  const [liveToolCalls, setLiveToolCalls] = React.useState<ChatToolCallRecord[]>([])
  const [input, setInput] = React.useState("")
  const [sending, setSending] = React.useState(false)
  const [modelName, setModelName] = React.useState<string | null>(null)
  const bottomRef = React.useRef<HTMLDivElement | null>(null)
  const msgSeqRef = React.useRef(0)

  React.useEffect(() => {
    let active = true
    api
      .getAIStatus()
      .then((res) => {
        if (active) setModelName(res.model)
      })
      .catch(() => null)
    return () => {
      active = false
    }
  }, [])

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, liveToolCalls, sending])

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim()
    if (!text || sending) return

    msgSeqRef.current += 1
    const userMsg: ChatMessage = {
      id: `u_${msgSeqRef.current}`,
      role: "user",
      content: text,
    }
    setMessages((prev) => [...prev, userMsg])
    setLiveToolCalls([])
    setInput("")
    setSending(true)

    try {
      const resp = await api.streamPlanChat(
        slug,
        {
          message: text,
          current_plan: dirty ? currentPlan : undefined,
        },
        {
          onTool: (evt) => {
            setLiveToolCalls((prev) => [...prev, { name: evt.name, summary: evt.summary }])
            if (evt.modified && evt.project) {
              onProjectUpdated(evt.project)
            }
          },
        }
      )
      setModelName(resp.model)
      msgSeqRef.current += 1
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${msgSeqRef.current}`,
          role: "assistant",
          content: resp.reply,
          toolCalls: resp.tool_calls,
          planModified: resp.plan_modified,
        },
      ])
      if (resp.plan_modified) {
        onProjectUpdated(resp.project)
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "AI chat request failed"
      toast.error(errMsg)
      msgSeqRef.current += 1
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${msgSeqRef.current}`,
          role: "assistant",
          content: `I couldn't complete that request. ${errMsg}`,
          error: true,
        },
      ])
    } finally {
      setLiveToolCalls([])
      setSending(false)
    }
  }

  const handleResetChat = async () => {
    try {
      await api.resetPlanChat(slug)
      setMessages([])
      toast.success("Chat session cleared")
    } catch {
      setMessages([])
    }
  }

  const shortModel = modelName
    ? modelName.replace(/^openrouter:/, "").split("/").pop() ?? modelName
    : "AI agent"

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      {/* Assistant identity */}
      <div className="flex items-center justify-between gap-2 border-b px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="relative flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
            <BotIcon className="size-4" />
            <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-card bg-emerald-500" />
          </span>
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-[13px] font-semibold">Architect AI</span>
            <span className="truncate text-[10px] text-muted-foreground" title={modelName ?? undefined}>
              {shortModel} · updates the live model
            </span>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon-xs"
          className="rounded-lg text-muted-foreground"
          onClick={handleResetChat}
          disabled={sending || messages.length === 0}
          title="Clear chat history"
          aria-label="Clear chat history"
        >
          <Trash2Icon />
        </Button>
      </div>

      {/* Conversation */}
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 p-3.5">
          {messages.length === 0 ? (
            <div className="flex flex-col gap-4 rounded-2xl border border-dashed bg-muted/20 p-4">
              <div className="flex size-9 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                <SparklesIcon className="size-4" />
              </div>
              <div className="text-[13px] leading-relaxed">
                <p className="font-semibold tracking-tight">What would you like to change?</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Tell me what you need or ask a question about this plan. I can review drawing
                  details, update the layout through tools, furnish rooms and run checks. The 2D
                  and 3D views update automatically.
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Try asking
                </span>
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendMessage(prompt)}
                    className="group flex items-start justify-between gap-2 rounded-xl border bg-card px-3 py-2.5 text-left text-xs leading-snug text-foreground transition-colors hover:border-primary/35 hover:bg-accent/50 disabled:opacity-50"
                  >
                    <span>{prompt}</span>
                    <ArrowUpRightIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={cn(
                "flex flex-col gap-1.5",
                msg.role === "user" ? "items-end" : "items-start"
              )}
            >
              <div className="flex items-center gap-1.5 px-1 text-[10px] font-medium text-muted-foreground">
                {msg.role === "user" ? (
                  <>
                    <span>You</span>
                    <UserIcon className="size-3" />
                  </>
                ) : (
                  <>
                    <BotIcon className="size-3 text-primary" />
                    <span>Architect AI</span>
                    {msg.planModified ? (
                      <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[9px] text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2Icon className="mr-0.5 size-2.5" />
                        Plan updated
                      </Badge>
                    ) : null}
                  </>
                )}
              </div>

              {msg.toolCalls && msg.toolCalls.length > 0 ? (
                <div className="flex max-w-full flex-col gap-1">
                  {msg.toolCalls.map((tc, i) => (
                    <div
                      key={`${tc.name}-${i}`}
                      className="flex items-center gap-1.5 rounded-lg border bg-muted/35 px-2.5 py-1 text-[10px] text-muted-foreground"
                    >
                      <WrenchIcon className="size-2.5 shrink-0 text-primary" />
                      <span className="font-mono font-semibold text-foreground">{tc.name}</span>
                      <span className="truncate">— {tc.summary}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              <div
                className={cn(
                  "max-w-[94%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap",
                  msg.role === "user"
                    ? "rounded-br-md bg-primary text-primary-foreground"
                    : msg.error
                      ? "rounded-bl-md border border-destructive/35 bg-destructive/10 text-destructive"
                      : "rounded-bl-md border bg-background text-foreground shadow-[0_6px_18px_-14px_rgba(0,0,0,0.4)]"
                )}
              >
                {msg.content}
              </div>
            </div>
          ))}

          {sending ? (
            <div className="flex flex-col gap-2">
              {liveToolCalls.length > 0 ? (
                <div className="flex max-w-full flex-col gap-1">
                  {liveToolCalls.map((tc, i) => (
                    <div
                      key={`live-${tc.name}-${i}`}
                      className="flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-50/70 px-2.5 py-1 text-[10px] text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
                    >
                      <CheckCircle2Icon className="size-2.5 shrink-0 text-emerald-600" />
                      <span className="font-mono font-semibold">{tc.name}</span>
                      <span className="truncate">— {tc.summary}</span>
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="flex w-fit items-center gap-2 rounded-2xl rounded-bl-md border bg-background px-3.5 py-2.5 text-xs text-muted-foreground">
                <Spinner className="size-3.5" />
                <span>
                  {liveToolCalls.length > 0
                    ? `Completed ${liveToolCalls.length} step${liveToolCalls.length === 1 ? "" : "s"} · continuing…`
                    : "Architect AI is planning and running tools…"}
                </span>
              </div>
            </div>
          ) : null}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void sendMessage(input)
        }}
        className="border-t bg-muted/15 p-3"
      >
        <div className="rounded-2xl border bg-card p-2 shadow-[0_10px_28px_-24px_rgba(0,0,0,0.55)] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
          <Textarea
            rows={2}
            value={input}
            disabled={sending}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault()
                void sendMessage(input)
              }
            }}
            placeholder="Ask about this plan or describe a change…"
            className="min-h-12 resize-none border-0 bg-transparent px-2 py-1 text-[13px] shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
          <div className="mt-1 flex items-center justify-between gap-2 pl-2">
            <span className="text-[10px] text-muted-foreground">
              Enter to send · Shift+Enter for a new line
            </span>
            <Button
              type="submit"
              size="sm"
              className="rounded-xl px-3"
              disabled={sending || !input.trim()}
            >
              {sending ? <Spinner data-icon="inline-start" /> : <SendIcon data-icon="inline-start" />}
              Send
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}
