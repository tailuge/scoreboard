import { ScoreTable } from "../services/scoretable"
import { mockKv } from "./mockkv"

describe("ScoreTable", () => {
  afterEach(async () => {
    await mockKv.flushall()
  })

  it("should add a new high score and like it", async () => {
    const scoreTable = new ScoreTable(mockKv)
    await scoreTable.add("nineball", 100, "user", { some: "data" })
    const items = await scoreTable.topTen("nineball")
    expect(items).toHaveLength(1)
    const item = items[0]
    expect(item.name).toEqual("user")
    expect(item.score).toEqual(100)
    expect(item.likes).toEqual(0)
    await scoreTable.like("nineball", item.id)
    const likedItem = await scoreTable.getById("nineball", item.id)
    expect(likedItem.likes).toEqual(1)
  })

  it("should retain 60 sagu scores but only 10 for other rule types", async () => {
    const scoreTable = new ScoreTable(mockKv)

    for (let score = 1; score <= 65; score++) {
      await scoreTable.add("sagu", score, `sagu-${score}`, { score })
      await scoreTable.add("nineball", score, `nineball-${score}`, { score })
    }

    const sagu = await mockKv.zrange(scoreTable.dbKey("sagu"), 0, -1)
    const nineball = await mockKv.zrange(scoreTable.dbKey("nineball"), 0, -1)

    expect(sagu).toHaveLength(60)
    expect(nineball).toHaveLength(10)
    // Reads match retention: sagu returns all 60 kept entries, others 10.
    expect(await scoreTable.topTen("sagu")).toHaveLength(60)
    expect(await scoreTable.topTen("nineball")).toHaveLength(10)
  })

  const week = 7 * 24 * 60 * 60 * 1000

  it("should keep an expired row while the board has space", async () => {
    let clock = Date.UTC(2026, 0, 1)
    const scoreTable = new ScoreTable(mockKv, () => clock)

    await scoreTable.add("nineball", 100, "user", { some: "data" })
    const [item] = await scoreTable.topTen("nineball")
    expect(item.name).toEqual("user")

    clock += week + 1
    const rows = await scoreTable.topTen("nineball")
    expect(rows).toHaveLength(1)
    expect(await scoreTable.getById("nineball", item.id)).toBeDefined()
  })

  it("should remove just the oldest expired row when a full board gets a new score", async () => {
    let clock = Date.UTC(2026, 0, 1)
    const scoreTable = new ScoreTable(mockKv, () => clock)

    for (let i = 1; i <= 10; i++) {
      await scoreTable.add("nineball", i, `old-${i}`, { i })
      clock += 1
    }
    clock += week

    await scoreTable.add("nineball", 100, "new", {})

    const stored = await mockKv.zrange(scoreTable.dbKey("nineball"), 0, -1)
    expect(stored).toHaveLength(10)
    expect(stored.map((row: any) => row.name)).not.toContain("old-1")
    expect(stored.map((row: any) => row.name)).toContain("new")
    expect(stored.map((row: any) => row.name)).toContain("old-2")
  })

  it("should remove the lowest ranked score when a full board has no expired rows", async () => {
    let clock = Date.UTC(2026, 0, 1)
    const scoreTable = new ScoreTable(mockKv, () => clock)
    clock += 1

    for (let i = 1; i <= 10; i++) {
      await scoreTable.add("nineball", i, `score-${i}`, { i })
    }
    await scoreTable.add("nineball", 11, "score-11", {})

    const stored = await mockKv.zrange(scoreTable.dbKey("nineball"), 0, -1)
    expect(stored).toHaveLength(10)
    expect(stored.map((row: any) => row.name)).not.toContain("score-1")
    expect(stored.map((row: any) => row.name)).toContain("score-11")
  })

  it("should remove an expired high score before trimming a fresh low score", async () => {
    let clock = Date.UTC(2026, 0, 1)
    const scoreTable = new ScoreTable(mockKv, () => clock)

    await scoreTable.add("nineball", 100, "old-high", {})
    clock += week + 1
    for (let i = 1; i <= 9; i++) {
      await scoreTable.add("nineball", i, `live-${i}`, { i })
    }
    await scoreTable.add("nineball", 0.5, "fresh-low", {})

    const stored = await mockKv.zrange(scoreTable.dbKey("nineball"), 0, -1)
    expect(stored).toHaveLength(10)
    expect(stored.map((row: any) => row.name)).not.toContain("old-high")
    expect(stored.map((row: any) => row.name)).toContain("fresh-low")
  })

  it("should treat a row without at as expired when evicting", async () => {
    const scoreTable = new ScoreTable(mockKv, () => Date.UTC(2026, 0, 1))
    const key = scoreTable.dbKey("nineball")
    for (let i = 1; i <= 10; i++) {
      await mockKv.zadd(key, {
        score: i,
        member: {
          name: `legacy-${i}`,
          score: i,
          data: "",
          likes: 0,
          id: `l${i}`,
        },
      })
    }

    await scoreTable.add("nineball", 100, "new", {})

    const stored = await mockKv.zrange(key, 0, -1)
    expect(stored).toHaveLength(10)
    expect(stored.map((row: any) => row.name)).toContain("new")
    expect(stored.map((row: any) => row.name)).not.toContain("legacy-1")
    expect(stored.filter((row: any) => row.at === undefined)).toHaveLength(9)
  })

  it("should give an allowlisted variant its own board", async () => {
    const scoreTable = new ScoreTable(mockKv)
    await scoreTable.add("threecushion", 100, "main", { some: "data" })
    await scoreTable.add("threecushion:traditional", 100, "variant", {
      some: "data",
    })

    expect(scoreTable.dbKey("threecushion")).toBe("hiscorethreecushion")
    expect(scoreTable.dbKey("threecushion:traditional")).toBe(
      "hiscorethreecushion:traditional"
    )

    const main = await scoreTable.topTen("threecushion")
    const variant = await scoreTable.topTen("threecushion:traditional")
    expect(main.map((row) => row.name)).toEqual(["main"])
    expect(variant.map((row) => row.name)).toEqual(["variant"])

    // An id belongs to exactly one board.
    expect(
      await scoreTable.getById("threecushion", variant[0].id)
    ).toBeUndefined()

    // Likes apply to the variant board only.
    await scoreTable.like("threecushion:traditional", variant[0].id)
    expect((await scoreTable.topTen("threecushion:traditional"))[0].likes).toBe(
      1
    )
    expect((await scoreTable.topTen("threecushion"))[0].likes).toBe(0)

    const multi = await scoreTable.topTenMulti([
      "threecushion",
      "threecushion:traditional",
    ])
    expect(multi["threecushion"]).toHaveLength(1)
    expect(multi["threecushion:traditional"]).toHaveLength(1)
  })

  it("should reject variants that are not on the allowlist", async () => {
    const scoreTable = new ScoreTable(mockKv)
    for (const ruletype of [
      "threecushion:junk",
      "nineball:traditional",
      "threecushion:",
      "threecushion:traditional:extra",
      ":traditional",
    ]) {
      expect(() => scoreTable.dbKey(ruletype)).toThrow("Invalid ruletype")
    }
  })

  it("should throw error for invalid ruletype", async () => {
    const scoreTable = new ScoreTable(mockKv)
    await expect(
      scoreTable.add("invalid" as any, 100, "user", {})
    ).rejects.toThrow("Invalid ruletype")
    await expect(scoreTable.topTen("invalid" as any)).rejects.toThrow(
      "Invalid ruletype"
    )
    await expect(scoreTable.getById("invalid" as any, "id")).rejects.toThrow(
      "Invalid ruletype"
    )
    await expect(scoreTable.like("invalid" as any, "id")).rejects.toThrow(
      "Invalid ruletype"
    )
    await expect(scoreTable.get("invalid" as any, "id")).rejects.toThrow(
      "Invalid ruletype"
    )
  })
})
