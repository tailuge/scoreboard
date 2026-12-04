import type { NextRequest } from "next/server"
import { kv } from "@vercel/kv"
import { Shortener } from "@/services/shortener"
import { corsResponse } from "@/utils/cors"

export const config = {
  runtime: "edge",
}

const shortener = new Shortener(kv)

export default async function handler(request: NextRequest) {
  try {
    const json = await request.json()
    const body = await shortener.shorten(json)
    return corsResponse(JSON.stringify(body))
  } catch {
    return corsResponse("Request failed", { status: 400 })
  }
}
