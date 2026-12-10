import { NextRequest, userAgent } from "next/server"
import { kv } from "@vercel/kv"
import { MatchResultService } from "@/services/MatchResultService"
import { PlayerRatingStore } from "@/services/PlayerRatingStore"
import { updateMatchRatings } from "@/services/RatingService"
import { getUID } from "@/utils/uid"
import { isValidGameType } from "@/utils/gameTypes"
import { nodeApiHandler } from "@/utils/nodeApiHandler"

export const config = { api: { bodyParser: false } }

const matchResultService = new MatchResultService(kv)
const playerRatingStore = new PlayerRatingStore(kv)

export default nodeApiHandler(handler)

async function handler(request: NextRequest) {
  const { method } = request

  switch (method) {
    case "GET":
      return handleGet(request)
    case "POST":
      return handlePost(request)
    default:
      return new Response(`Method ${method} Not Allowed`, {
        status: 405,
        headers: { Allow: "GET, POST" },
      })
  }
}

async function handleGet(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl
    const ruleType = searchParams.get("ruleType") || undefined

    if (ruleType && !isValidGameType(ruleType)) {
      return new Response("Invalid ruleType", { status: 400 })
    }

    const limit = Number.parseInt(searchParams.get("limit") || "32", 10)

    const results = await matchResultService.getMatchResults(limit, ruleType)
    return Response.json(results, {
      headers: {
        "Cache-Control":
          "public, max-age=0, s-maxage=15, stale-while-revalidate=8",
      },
    })
  } catch {
    return new Response("Internal Server Error", { status: 500 })
  }
}

async function handlePost(request: NextRequest) {
  try {
    const { replayData, ...data } = await request.json()

    const locationCountry =
      request.headers?.get("x-vercel-ip-country") || undefined
    const locationRegion =
      request.headers?.get("x-vercel-ip-region") || undefined
    const locationCityRaw =
      request.headers?.get("x-vercel-ip-city") || undefined
    const locationCity = locationCityRaw
      ? decodeURIComponent(locationCityRaw)
      : undefined

    let browser, os, ua
    try {
      const uaInfo = userAgent(request)
      browser = uaInfo.browser
      os = uaInfo.os
      ua = uaInfo.ua
    } catch {
      // User agent parsing is best-effort
    }

    // Basic validation
    // winner and winnerScore are required.
    // loser and loserScore are optional for solo results.
    if (!data.winner || typeof data.winnerScore !== "number") {
      return new Response("Missing required fields", { status: 400 })
    }

    const newResult = {
      ruleType: "nineball",
      ...data,
      id: getUID(),
      timestamp: Date.now(),
      locationCountry,
      locationRegion,
      locationCity,
      userAgent: ua,
      browser: browser?.name,
      os: os?.name,
    }

    await matchResultService.addMatchResult(newResult, replayData)

    if (newResult.loser) {
      try {
        const ruleType = newResult.ruleType ?? "nineball"
        const [wRating, lRating] = await Promise.all([
          playerRatingStore.getOrCreate(ruleType, newResult.winner),
          playerRatingStore.getOrCreate(ruleType, newResult.loser),
        ])
        const [newW, newL] = await updateMatchRatings(wRating, lRating)
        await Promise.all([
          playerRatingStore.save(ruleType, newResult.winner, newW),
          playerRatingStore.save(ruleType, newResult.loser, newL),
        ])
      } catch {
        // A failed ELO update must not fail the match upload
      }
    }

    return Response.json(newResult, { status: 201 })
  } catch {
    return new Response("Internal Server Error", { status: 500 })
  }
}
