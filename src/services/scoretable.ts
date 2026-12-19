import type { VercelKV } from "@vercel/kv"
import { ScoreData } from "@/types/score"
import { isValidGameType } from "@/utils/gameTypes"
import { GAME_BASE_URL } from "@/config"
import { getUID } from "@/utils/uid"

// How many entries each game type keeps in its sorted set. Reads (topTen,
// topTenMulti, getById) use the same window, so every retained entry is visible.
const DEFAULT_RETAIN_COUNT = 10
const RETAIN_BY_RULE_TYPE: Record<string, number> = { sagu: 60 }

// Subcategories that get a board of their own. The board is named by the
// client, so this has to be an allowlist rather than a free-form suffix:
// anything else would mint a fresh KV key on demand. A variant becomes part of
// the key, `hiscore<ruletype>:<variant>`, and never reaches the game itself.
export const BOARD_VARIANTS: Record<string, readonly string[]> = {
  threecushion: ["traditional"],
}

// Scores drop off the leaderboard 7 days after they were submitted.
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000

export class ScoreTable {
  readonly prefix = "hiscore"
  readonly replayUrl = GAME_BASE_URL
  readonly notFound = "https://scoreboard-tailuge.vercel.app/notfound.html"

  constructor(
    private readonly store: VercelKV | Partial<VercelKV>,
    private readonly now = () => Date.now()
  ) {}

  dbKey(ruletype: string) {
    const parts = ruletype.split(":")
    if (parts.length > 2) {
      throw new Error("Invalid ruletype")
    }
    const [base, variant] = parts
    if (!isValidGameType(base)) {
      throw new Error("Invalid ruletype")
    }
    if (variant === undefined) {
      return `${this.prefix}${base}`
    }
    if (!BOARD_VARIANTS[base]?.includes(variant)) {
      throw new Error("Invalid ruletype")
    }
    return `${this.prefix}${base}:${variant}`
  }

  // Rows without `at` were written before retention existed, so they expire.
  private isLive(row: ScoreData) {
    return typeof row.at === "number" && row.at >= this.now() - RETENTION_MS
  }

  async add(ruletype: string, score: number, name: string, data: any) {
    const scoreData: ScoreData = {
      name: name,
      score: score,
      data: data,
      likes: 0,
      id: getUID(),
      at: this.now(),
    }
    await this.store.zadd(this.dbKey(ruletype), {
      score: score,
      member: scoreData,
    })
    // Evict before trim, so an expired score never holds a slot.
    await this.evictOldestExpired(ruletype)
    return this.trim(ruletype)
  }

  retainCount(ruletype: string) {
    return RETAIN_BY_RULE_TYPE[ruletype] ?? DEFAULT_RETAIN_COUNT
  }

  // Only runs when the board is over its retain count. Removes one expired
  // row (oldest `at` first); a row without `at` counts as oldest.
  private async evictOldestExpired(ruletype: string) {
    const key = this.dbKey(ruletype)
    const rows: ScoreData[] = await this.store.zrange(key, 0, -1)
    if (rows.length <= this.retainCount(ruletype)) {
      return
    }
    const expired = rows.filter((row) => !this.isLive(row))
    if (expired.length === 0) {
      return
    }
    const oldest = expired.reduce((a, b) => {
      const atA = typeof a.at === "number" ? a.at : -Infinity
      const atB = typeof b.at === "number" ? b.at : -Infinity
      return atB < atA ? b : a
    })
    await this.store.zrem(key, oldest)
  }

  async trim(ruletype: string) {
    // Ranks 0..-(n+1) are dropped, which leaves the highest n members.
    return await this.store.zremrangebyrank(
      this.dbKey(ruletype),
      0,
      -(this.retainCount(ruletype) + 1)
    )
  }

  private formatReplayUrl(data: string): string {
    return this.replayUrl + data
  }

  async topTen(ruletype: string) {
    const data = (
      await this.store.zrange(
        this.dbKey(ruletype),
        0,
        this.retainCount(ruletype) - 1
      )
    ).reverse()
    return data.map((row: ScoreData) => ({
      name: row.name,
      likes: row.likes ?? 0,
      id: row.id,
      score: Math.floor(row.score),
    }))
  }

  async topTenMulti(ruletypes: readonly string[]) {
    const p = (this.store as any).pipeline()
    for (const type of ruletypes) {
      p.zrange(this.dbKey(type), 0, this.retainCount(type) - 1)
    }
    const results = await p.exec()
    const allData = {}
    ruletypes.forEach((type, i) => {
      const data = ((results[i] as ScoreData[]) || []).reverse()
      allData[type] = data.map((row: ScoreData) => ({
        name: row.name,
        likes: row.likes ?? 0,
        id: row.id,
        score: Math.floor(row.score),
      }))
    })
    return allData
  }

  async getById(ruletype: string, id: string): Promise<ScoreData> {
    const data = await this.store.zrange(
      this.dbKey(ruletype),
      0,
      this.retainCount(ruletype) - 1
    )
    return data
      .map((item: any) => ({
        name: item.name,
        score: item.score,
        data: item.data,
        likes: item.likes,
        id: item.id,
        at: item.at,
      }))
      .find((item: ScoreData) => item.id === id)
  }

  async like(ruletype: string, id: string) {
    const item = await this.getById(ruletype, id)
    if (!item) {
      return 0
    }
    await this.store.zrem(this.dbKey(ruletype), item)
    item.likes = (item.likes ?? 0) + 1
    await this.store.zadd(this.dbKey(ruletype), {
      score: item.score,
      member: item,
    })
    return item.likes
  }

  async get(ruletype: string, id: string) {
    const item = await this.getById(ruletype, id)
    return this.formatReplayUrl(item.data)
  }
}
