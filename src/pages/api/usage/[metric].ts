import { NextRequest } from "next/server"
import { UsageService } from "@/services/usageservice"
import { corsResponse, corsJson } from "@/utils/cors"
import { nodeApiHandler } from "@/utils/nodeApiHandler"

export const config = { api: { bodyParser: false } }

export default nodeApiHandler(handler)

async function handler(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams
  const metric = searchParams.get("metric")

  if (!metric) {
    return corsResponse("Metric is required", { status: 400 })
  }

  let usageService: UsageService
  try {
    usageService = new UsageService(metric)
  } catch {
    return corsResponse("Invalid metric name", { status: 400 })
  }

  if (request.method === "GET") {
    return corsJson(await usageService.getAllCounts(), {
      headers: {
        "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=3600",
      },
    })
  }

  if (request.method === "PUT") {
    await usageService.incrementCount(Date.now())
  }

  return corsResponse(null, { status: 200 })
}
