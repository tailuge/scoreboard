import type { NextRequest } from "next/server"
import { kv } from "@vercel/kv"
import { ScoreTable } from "@/services/scoretable"
import { corsResponse, CORS_HEADERS } from "@/utils/cors"
import { nodeApiHandler } from "@/utils/nodeApiHandler"

export const config = { api: { bodyParser: false } }

const scoretable = new ScoreTable(kv)

export default nodeApiHandler(handler)

// The id lives in the path (/api/rank/{id}); the edge runtime this route used
// to run on also folded it into the query string, the Node one does not.
function pathId(pathname: string): string | undefined {
  const segment = pathname.split("/").filter(Boolean).pop()
  return segment ? decodeURIComponent(segment) : undefined
}

async function handler(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams
  const ruletype = searchParams.get("ruletype")
  const id = searchParams.get("id") ?? pathId(request.nextUrl.pathname)

  if (!ruletype || !id) {
    return corsResponse("ruletype and id are required", { status: 400 })
  }

  if (request.method === "GET") {
    let url
    try {
      url = await scoretable.get(ruletype, id)
    } catch {
      return corsResponse("Invalid ruletype", { status: 400 })
    }
    const dest = new URL(url)
    for (const [key, value] of searchParams.entries()) {
      if (key !== "ruletype" && key !== "id") {
        dest.searchParams.set(key, value)
      }
    }
    return new Response(null, {
      status: 302,
      headers: {
        Location: dest.toString(),
        ...CORS_HEADERS,
      },
    })
  }

  if (request.method === "PUT") {
    try {
      await scoretable.like(ruletype, id)
    } catch {
      return corsResponse("Invalid ruletype", { status: 400 })
    }
  }

  return corsResponse(null, { status: 200 })
}
