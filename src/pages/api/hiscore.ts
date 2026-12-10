import type { NextRequest } from "next/server"
import { kv } from "@vercel/kv"
import { ScoreTable } from "@/services/scoretable"
import { ScoreData } from "@/types/score"
import { corsResponse } from "@/utils/cors"
import { nodeApiHandler } from "@/utils/nodeApiHandler"

export const config = { api: { bodyParser: false } }

const scoretable = new ScoreTable(kv)

export default nodeApiHandler(handler)

async function handler(request: NextRequest) {
  const url = request.nextUrl
  const body = await request.text()
  const params = new URLSearchParams(body)
  const raw = params.get("state")

  // The client reports its own version and score as plain params, so the
  // compressed state blob no longer needs to be decoded here.
  if (Number(params.get("v")) !== 1) {
    return corsResponse(
      "Please update your client or use version hosted at https://github.com/tailuge/billiards",
      { status: 400 }
    )
  }

  if (!raw) {
    return corsResponse("Invalid score state", { status: 400 })
  }

  const rawScore = Number(params.get("score"))
  if (!Number.isFinite(rawScore)) {
    return corsResponse("Invalid score state", { status: 400 })
  }

  const ruletype = url.searchParams.get("ruletype")
  if (!ruletype) {
    return corsResponse("ruletype is required", { status: 400 })
  }

  const base = new Date("2024").valueOf()
  const score = rawScore + (Date.now() - base) / base
  const player = url.searchParams.get("id") || "***"
  let data
  try {
    data = await scoretable.topTen(ruletype)
  } catch {
    return corsResponse("Invalid ruletype", { status: 400 })
  }

  if (
    !data.some((row) => {
      const rowData = row as ScoreData
      return urlState(rowData) === raw
    })
  ) {
    await scoretable.add(ruletype, score, player, body)
  }

  return Response.redirect(url.origin + "/leaderboard.html")
}

function urlState(row: ScoreData) {
  try {
    return new URLSearchParams(row.data).get("state")
  } catch {
    return null
  }
}
