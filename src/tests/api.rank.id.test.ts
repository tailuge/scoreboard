import handler from "@/pages/api/rank/[id]"
import { ScoreTable } from "@/services/scoretable"
import { NextRequest } from "next/server"

jest.mock("@/services/scoretable")

const mockScoreTable = ScoreTable as jest.MockedClass<typeof ScoreTable>

describe("/api/rank/[id] handler", () => {
  let req: NextRequest

  beforeEach(() => {
    jest.clearAllMocks()

    const mockResponseConstructor = jest.fn((body, init) => ({
      status: init?.status || 200,
      headers: new Map(Object.entries(init?.headers || {})),
    })) as any
    globalThis.Response = mockResponseConstructor
  })

  it("should redirect on GET request", async () => {
    const getSpy = jest
      .spyOn(mockScoreTable.prototype, "get")
      .mockResolvedValue("https://some-url.com")

    const ruletype = "eightball"
    const id = "123"
    const url = `https://localhost/api/rank/${id}?ruletype=${ruletype}&id=${id}`
    req = {
      method: "GET",
      nextUrl: new URL(url),
    } as unknown as NextRequest

    const response = await handler(req)

    expect(getSpy).toHaveBeenCalledWith(ruletype, id)
    expect(response.status).toBe(302)
    expect(response.headers.get("Location")).toBe("https://some-url.com/")
  })

  it("should forward extra query params to destination url", async () => {
    jest
      .spyOn(mockScoreTable.prototype, "get")
      .mockResolvedValue("https://some-url.com")

    const url =
      "https://localhost/api/rank/123?ruletype=eightball&id=123&userName=Alice&lod=2"
    req = {
      method: "GET",
      nextUrl: new URL(url),
    } as unknown as NextRequest

    const response = await handler(req)
    const location = response.headers.get("Location")

    expect(response.status).toBe(302)
    expect(location).toContain("userName=Alice")
    expect(location).toContain("lod=2")
    expect(location).not.toContain("ruletype=")
    expect(location).not.toContain("id=123")
  })

  it("should resolve a variant board without leaking it to the game", async () => {
    const getSpy = jest
      .spyOn(mockScoreTable.prototype, "get")
      .mockResolvedValue("https://some-url.com")

    const url =
      "https://localhost/api/rank/abc?ruletype=threecushion:traditional&id=abc"
    req = {
      method: "GET",
      nextUrl: new URL(url),
    } as unknown as NextRequest

    const response = await handler(req)
    const location = response.headers.get("Location")

    expect(getSpy).toHaveBeenCalledWith("threecushion:traditional", "abc")
    expect(response.status).toBe(302)
    expect(location).not.toContain("traditional")
  })

  it("should read the id from the path when no id param is sent", async () => {
    const getSpy = jest
      .spyOn(mockScoreTable.prototype, "get")
      .mockResolvedValue("https://some-url.com")

    const url =
      "https://localhost/api/rank/123?ruletype=threecushion:traditional"
    req = {
      method: "GET",
      nextUrl: new URL(url),
    } as unknown as NextRequest

    const response = await handler(req)

    expect(getSpy).toHaveBeenCalledWith("threecushion:traditional", "123")
    expect(response.status).toBe(302)
    expect(response.headers.get("Location")).not.toContain("traditional")
  })

  it("should like the id from the path when no id param is sent", async () => {
    const likeSpy = jest
      .spyOn(mockScoreTable.prototype, "like")
      .mockResolvedValue(0)

    const url = "https://localhost/api/rank/456?ruletype=nineball"
    req = {
      method: "PUT",
      nextUrl: new URL(url),
    } as unknown as NextRequest

    const response = await handler(req)

    expect(likeSpy).toHaveBeenCalledWith("nineball", "456")
    expect(response.status).toBe(200)
  })

  it("should call like on PUT request", async () => {
    const likeSpy = jest
      .spyOn(mockScoreTable.prototype, "like")
      .mockResolvedValue(0)

    const ruletype = "nineball"
    const id = "456"
    const url = `https://localhost/api/rank/${id}?ruletype=${ruletype}&id=${id}`
    req = {
      method: "PUT",
      nextUrl: new URL(url),
    } as unknown as NextRequest

    const response = await handler(req)

    expect(likeSpy).toHaveBeenCalledWith(ruletype, id)
    expect(response.status).toBe(200)
  })

  it("should return 400 for invalid ruletype on GET", async () => {
    jest.spyOn(mockScoreTable.prototype, "get").mockImplementationOnce(() => {
      throw new Error("Invalid ruletype")
    })

    const url = "https://localhost/api/rank/123?ruletype=invalid&id=123"
    req = {
      method: "GET",
      nextUrl: new URL(url),
    } as unknown as NextRequest

    const response = await handler(req)

    expect(response.status).toBe(400)
  })

  it("should return 400 for invalid ruletype on PUT", async () => {
    jest.spyOn(mockScoreTable.prototype, "like").mockImplementationOnce(() => {
      throw new Error("Invalid ruletype")
    })

    const url = "https://localhost/api/rank/123?ruletype=invalid&id=123"
    req = {
      method: "PUT",
      nextUrl: new URL(url),
    } as unknown as NextRequest

    const response = await handler(req)

    expect(response.status).toBe(400)
  })
})
