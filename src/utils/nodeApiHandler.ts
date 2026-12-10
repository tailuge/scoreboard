import type { NextApiRequest, NextApiResponse } from "next"
import { NextRequest } from "next/server"

type WebHandler = (request: NextRequest) => Promise<Response>

// Pages API routes hand Node's (req, res) to their handler, but these routes
// were written against the web Request/Response of the Edge runtime. Rebuild a
// NextRequest from the Node request (keeping the raw body) and copy the
// returned Response back onto the Node response.

function nodeHeaders(req: NextApiRequest): Headers {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue
    headers.set(key, Array.isArray(value) ? value.join(", ") : value)
  }
  return headers
}

function readBody(req: NextApiRequest): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on("data", (chunk: Buffer) => chunks.push(chunk))
    req.on("end", () => resolve(Buffer.concat(chunks)))
    req.on("error", reject)
  })
}

function requestOrigin(req: NextApiRequest): string {
  const proto = req.headers["x-forwarded-proto"] ?? "http"
  const host = req.headers.host ?? "localhost"
  return `${proto}://${host}`
}

async function toWebRequest(req: NextApiRequest): Promise<NextRequest> {
  const method = req.method ?? "GET"
  const init: RequestInit = { method, headers: nodeHeaders(req) }

  if (method !== "GET" && method !== "HEAD") {
    const body = await readBody(req)
    if (body.length > 0) {
      init.body = new Uint8Array(body)
    }
  }

  return new NextRequest(new URL(req.url ?? "/", requestOrigin(req)), init)
}

async function sendResponse(res: NextApiResponse, response: Response) {
  res.statusCode = response.status
  response.headers.forEach((value, key) => {
    res.setHeader(key, value)
  })

  const body = Buffer.from(await response.arrayBuffer())
  if (body.length > 0) {
    res.end(body)
  } else {
    res.end()
  }
}

export function nodeApiHandler(handler: WebHandler) {
  async function handle(request: NextRequest): Promise<Response>
  async function handle(
    req: NextApiRequest,
    res: NextApiResponse
  ): Promise<void>
  async function handle(
    req: NextApiRequest | NextRequest,
    res?: NextApiResponse
  ): Promise<Response | void> {
    // Direct calls (unit tests) pass a web Request and expect a Response.
    if (!res) {
      return handler(req as NextRequest)
    }

    try {
      const request = await toWebRequest(req as NextApiRequest)
      const response = await handler(request)
      await sendResponse(res, response)
    } catch (error) {
      console.error("API handler failed", error)
      if (res.headersSent) {
        res.end()
        return
      }
      res.statusCode = 500
      res.end("Internal Server Error")
    }
  }

  return handle
}
