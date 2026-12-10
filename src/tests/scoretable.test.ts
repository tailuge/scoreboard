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

  it("should hide scores older than 7 days", async () => {
    const week = 7 * 24 * 60 * 60 * 1000
    let clock = Date.UTC(2026, 0, 1)
    const scoreTable = new ScoreTable(mockKv, () => clock)

    await scoreTable.add("nineball", 100, "user", { some: "data" })
    const [item] = await scoreTable.topTen("nineball")
    expect(item.name).toEqual("user")

    clock += week
    expect(await scoreTable.topTen("nineball")).toHaveLength(1)

    clock += 1
    expect(await scoreTable.topTen("nineball")).toHaveLength(0)
    expect(await scoreTable.getById("nineball", item.id)).toBeUndefined()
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
