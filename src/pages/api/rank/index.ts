import type { NextRequest } from "next/server"
import { kv } from "@vercel/kv"
import { ScoreTable } from "@/services/scoretable"
import { corsResponse } from "@/utils/cors"
import { VALID_RULE_TYPES } from "@/utils/gameTypes"
import { nodeApiHandler } from "@/utils/nodeApiHandler"

export const config = { api: { bodyParser: false } }

const scoretable = new ScoreTable(kv)

export default nodeApiHandler(handler)

async function handler(request: NextRequest) {
  const url = request.nextUrl
  const ruletype = url.searchParams.get("ruletype")

  if (ruletype === "all") {
    try {
      const allData = await scoretable.topTenMulti(VALID_RULE_TYPES)
      return corsResponse(JSON.stringify(allData), {
        headers: {
          "Cache-Control":
            "public, max-age=0, s-maxage=60, stale-while-revalidate=30",
        },
      })
    } catch {
      return corsResponse("Internal Server Error", { status: 500 })
    }
  }

  if (!ruletype) {
    return corsResponse("ruletype is required", { status: 400 })
  }

  try {
    const data = await scoretable.topTen(ruletype)
    return corsResponse(JSON.stringify(data), {
      headers: {
        "Cache-Control":
          "public, max-age=0, s-maxage=60, stale-while-revalidate=30",
      },
    })
  } catch {
    return corsResponse("Invalid ruletype", { status: 400 })
  }
}
