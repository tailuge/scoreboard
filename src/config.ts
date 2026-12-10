// Centralized configuration for external URLs
// Change these values to point to a different game replay host
// https://tailuge.github.io/billiards/dist/
// https://billiards.tailuge.workers.dev/
export const GAME_BASE_URL = "https://billiards.tailuge.workers.dev/"

export const GAME_TYPES = [
  { name: "Snooker", ruleType: "snooker" },
  { name: "9-Ball", ruleType: "nineball" },
  { name: "Eight Ball", ruleType: "eightball" },
  { name: "Three Cushion", ruleType: "threecushion" },
  { name: "Sagu", ruleType: "sagu" },
  { name: "Libre", ruleType: "libre" },
] as const

export type GameRuleType = (typeof GAME_TYPES)[number]["ruleType"]

// Boards rendered on /leaderboard: the game types above plus the three cushion
// variant, which is a scoreboard-only subcategory. It has hiscores but no elo,
// presence or match results, so it must stay out of GAME_TYPES.
// The three cushion boards lead the page, traditional first.
const THREE_CUSHION_TABLES = [
  {
    name: "Three Cushion (Traditional)",
    ruleType: "threecushion:traditional",
  },
  { name: "Three Cushion", ruleType: "threecushion" },
]

export const LEADERBOARD_TABLES: { name: string; ruleType: string }[] = [
  ...THREE_CUSHION_TABLES,
  ...GAME_TYPES.filter((game) => game.ruleType !== "threecushion").map(
    (game) => ({ name: game.name, ruleType: game.ruleType })
  ),
]
