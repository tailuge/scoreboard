import type { NextApiRequest, NextApiResponse } from "next"
import { kv } from "@vercel/kv"
import { ScoreTable } from "@/services/scoretable"
import { PlayerRatingStore } from "@/services/PlayerRatingStore"
import { MatchResultService } from "@/services/MatchResultService"
import { VALID_RULE_TYPES } from "@/utils/gameTypes"
import { CORS_HEADERS } from "@/utils/cors"
import { markUsageFromServer } from "@/utils/usage"

export const config = {
  runtime: "nodejs",
}

const scoreTable = new ScoreTable(kv)
const playerRatingStore = new PlayerRatingStore(kv)
const matchResultService = new MatchResultService(kv)

// In-process cache for the leaderboard. Only recomputed hourly because
// getTopNBatch reads every player's rating for every rule type and grows with
// the player base. Node runtime shares this across warm invocations. Each
// limitElo value gets its own entry.
const TOP_PLAYERS_TTL_MS = 60 * 60 * 1000
const topPlayersCache = new Map<
  number,
  {
    value: Awaited<ReturnType<typeof playerRatingStore.getTopNBatch>>
    expiresAt: number
  }
>()

async function getCachedTopNBatch(limitElo: number) {
  const cached = topPlayersCache.get(limitElo)
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value
  }
  const value = await playerRatingStore.getTopNBatch(
    VALID_RULE_TYPES as any,
    limitElo
  )
  topPlayersCache.set(limitElo, {
    value,
    expiresAt: Date.now() + TOP_PLAYERS_TTL_MS,
  })
  return value
}

function setCorsHeaders(res: NextApiResponse) {
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    res.setHeader(key, value)
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const limitElo = Number.parseInt((req.query.limitElo as string) || "10", 10)
  const limitMatches = Number.parseInt(
    (req.query.limitMatches as string) || "32",
    10
  )

  try {
    markUsageFromServer("lobby").catch(() => undefined)

    const [hiscores, topPlayers, recentMatches] = await Promise.all([
      scoreTable.topTenMulti(VALID_RULE_TYPES),
      getCachedTopNBatch(limitElo),
      matchResultService.getMatchResults(limitMatches),
    ])

    setCorsHeaders(res)
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=120, stale-while-revalidate=60"
    )
    return res.json({ hiscores, topPlayers, recentMatches })
  } catch {
    setCorsHeaders(res)
    return res.status(500).json({ error: "Internal Server Error" })
  }
}
