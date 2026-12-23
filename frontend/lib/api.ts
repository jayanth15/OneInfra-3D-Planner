import type {
  AIGeneratePlanRequest,
  AIGeneratePlanResponse,
  AIStatusResponse,
  ArchitecturalPlanDocument,
  AuthStatus,
  MCPInfoResponse,
  PlanAnalysisResponse,
  PlanChatRequest,
  PlanChatResponse,
  ProjectRecord,
  ValidationReport,
} from "./plan-types"

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || ""

export interface SchemaFieldError {
  path: string
  message: string
}

export class ApiError extends Error {
  status: number
  validation?: ValidationReport
  schemaErrors?: SchemaFieldError[]
  constructor(
    message: string,
    status: number,
    validation?: ValidationReport,
    schemaErrors?: SchemaFieldError[]
  ) {
    super(message)
    this.status = status
    this.validation = validation
    this.schemaErrors = schemaErrors
  }
}

function formatFastApiLoc(loc: unknown): string {
  if (!Array.isArray(loc)) return ""
  const parts = loc.filter((seg, i) => !(i === 0 && (seg === "body" || seg === "query")))
  let out = ""
  for (const seg of parts) {
    if (typeof seg === "number") {
      out += `[${seg}]`
    } else {
      out += out ? `.${String(seg)}` : String(seg)
    }
  }
  return out
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  })

  if (!res.ok) {
    let message = `Request failed (${res.status})`
    let validation: ValidationReport | undefined
    let schemaErrors: SchemaFieldError[] | undefined
    try {
      const data = (await res.json()) as {
        detail?:
          | string
          | { message?: string; validation?: ValidationReport }
          | Array<{ loc?: unknown; msg?: string }>
      }
      if (typeof data.detail === "string") {
        message = data.detail
      } else if (Array.isArray(data.detail)) {
        schemaErrors = data.detail.map((item) => ({
          path: formatFastApiLoc(item.loc),
          message: item.msg ?? "Invalid value",
        }))
        if (schemaErrors.length > 0) {
          const first = schemaErrors[0]
          message = first.path ? `${first.path}: ${first.message}` : first.message
          if (schemaErrors.length > 1) {
            message += ` (+${schemaErrors.length - 1} more)`
          }
        }
      } else if (data.detail && typeof data.detail === "object") {
        message = data.detail.message ?? message
        validation = data.detail.validation
      }
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(message, res.status, validation, schemaErrors)
  }

  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export const api = {
  getAuth: () => apiFetch<AuthStatus>("/api/auth/me"),
  login: (email: string, password: string) =>
    apiFetch<AuthStatus>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  logout: () => apiFetch<AuthStatus>("/api/auth/logout", { method: "POST" }),

  getSchema: () => apiFetch<Record<string, unknown>>("/api/schema"),
  validatePlan: (plan: ArchitecturalPlanDocument) =>
    apiFetch<ValidationReport>("/api/validate-plan", {
      method: "POST",
      body: JSON.stringify(plan),
    }),

  listProjects: () => apiFetch<ProjectRecord[]>("/api/projects"),
  getProject: (slug: string) => apiFetch<ProjectRecord>(`/api/projects/${encodeURIComponent(slug)}`),
  createProject: (payload: {
    title: string
    slug?: string
    subtitle?: string
    description?: string
    location?: string
    status?: "published" | "draft"
    bhk_label?: string
    plan_data: ArchitecturalPlanDocument
  }) =>
    apiFetch<ProjectRecord>("/api/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateProject: (
    slug: string,
    payload: Partial<{
      title: string
      subtitle: string
      description: string
      location: string
      status: "published" | "draft"
      bhk_label: string
      plan_data: ArchitecturalPlanDocument
    }>
  ) =>
    apiFetch<ProjectRecord>(`/api/projects/${encodeURIComponent(slug)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  duplicateProject: (slug: string) =>
    apiFetch<ProjectRecord>(`/api/projects/${encodeURIComponent(slug)}/duplicate`, {
      method: "POST",
    }),
  deleteProject: (slug: string) =>
    apiFetch<void>(`/api/projects/${encodeURIComponent(slug)}`, { method: "DELETE" }),

  getAIStatus: () => apiFetch<AIStatusResponse>("/api/ai/status"),
  generateAIPlan: (payload: AIGeneratePlanRequest) =>
    apiFetch<AIGeneratePlanResponse>("/api/ai/generate-plan", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getMCPInfo: () => apiFetch<MCPInfoResponse>("/api/mcp/info"),
  getProjectAnalysis: (slug: string) =>
    apiFetch<PlanAnalysisResponse>(`/api/projects/${encodeURIComponent(slug)}/analysis`),
  autoGenerateColumns: (slug: string) =>
    apiFetch<ProjectRecord>(`/api/projects/${encodeURIComponent(slug)}/auto-columns`, {
      method: "POST",
    }),
  getDxfExportUrl: (slug: string) => `${API_BASE}/api/projects/${encodeURIComponent(slug)}/export.dxf`,
  getProjectEventsUrl: (slug: string) => `${API_BASE}/api/projects/${encodeURIComponent(slug)}/events`,
  sendPlanChat: (slug: string, payload: PlanChatRequest) =>
    apiFetch<PlanChatResponse>(`/api/projects/${encodeURIComponent(slug)}/chat`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  streamPlanChat: async (
    slug: string,
    payload: PlanChatRequest,
    handlers: {
      onTool?: (evt: { name: string; summary: string; modified: boolean; project?: ProjectRecord }) => void
      onDone?: (resp: PlanChatResponse) => void
    }
  ): Promise<PlanChatResponse> => {
    const res = await fetch(`${API_BASE}/api/projects/${encodeURIComponent(slug)}/chat/stream`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      const text = await res.text()
      let message = `Request failed (${res.status})`
      try {
        const parsed = JSON.parse(text) as { detail?: string }
        if (typeof parsed.detail === "string") message = parsed.detail
      } catch {
        if (text) message = text
      }
      throw new ApiError(message, res.status)
    }

    if (!res.body) {
      throw new ApiError("Empty streaming response from AI Architect", 502)
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ""
    let finalResponse: PlanChatResponse | null = null

    const handleLine = (rawLine: string) => {
      const line = rawLine.trim()
      if (!line) return
      const msg = JSON.parse(line) as
        | { type: "started" | "ping" }
        | { type: "tool"; name: string; summary: string; modified: boolean; project?: ProjectRecord }
        | ({ type: "done" } & PlanChatResponse)
        | { type: "error"; detail: string }

      if (msg.type === "tool") {
        handlers.onTool?.(msg)
      } else if (msg.type === "done") {
        finalResponse = msg
        handlers.onDone?.(msg)
      } else if (msg.type === "error") {
        throw new ApiError(msg.detail || "AI Architect error", 502)
      }
    }

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const rawLine of lines) {
        handleLine(rawLine)
      }
    }
    buffer += decoder.decode()
    if (buffer.trim()) {
      handleLine(buffer)
    }

    if (!finalResponse) {
      throw new ApiError("AI stream closed before returning a final response", 502)
    }
    return finalResponse
  },
  resetPlanChat: (slug: string) =>
    apiFetch<{ status: string; slug: string }>(`/api/projects/${encodeURIComponent(slug)}/chat/reset`, {
      method: "POST",
    }),
}

