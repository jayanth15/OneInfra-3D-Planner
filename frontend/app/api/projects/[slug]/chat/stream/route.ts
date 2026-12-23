import { NextRequest } from "next/server"

export const dynamic = "force-dynamic"
export const maxDuration = 300

const API_ORIGIN = process.env.API_INTERNAL_URL || "http://127.0.0.1:8000"

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params
  const body = await request.text()

  const headers = new Headers()
  headers.set("content-type", request.headers.get("content-type") || "application/json")
  const cookie = request.headers.get("cookie")
  if (cookie) headers.set("cookie", cookie)

  let upstream: Response
  try {
    upstream = await fetch(
      `${API_ORIGIN}/api/projects/${encodeURIComponent(slug)}/chat/stream`,
      {
        method: "POST",
        headers,
        body,
        cache: "no-store",
        signal: request.signal,
      }
    )
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Backend API unreachable"
    return Response.json(
      { detail: `Could not reach backend AI stream server: ${detail}` },
      { status: 502 }
    )
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "content-type": upstream.headers.get("content-type") || "application/x-ndjson",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    },
  })
}
