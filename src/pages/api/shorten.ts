import type { NextRequest } from "next/server"
import { kv } from "@vercel/kv"
import { Shortener } from "@/services/shortener"
import { corsResponse } from "@/utils/cors"
import { nodeApiHandler } from "@/utils/nodeApiHandler"

export const config = { api: { bodyParser: false } }

const shortener = new Shortener(kv)

export default nodeApiHandler(handler)

async function handler(request: NextRequest) {
  try {
    const json = await request.json()
    const body = await shortener.shorten(json)
    return corsResponse(JSON.stringify(body))
  } catch {
    return corsResponse("Request failed", { status: 400 })
  }
}
