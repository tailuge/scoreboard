import React from "react"
import type { GetServerSideProps } from "next"
import Link from "next/link"
import { kv } from "@vercel/kv"
import { Seo } from "@/components/Seo"
import { GAME_TYPES } from "@/config"
import {
  PlayerRatingStore,
  type PlayerEntry,
} from "@/services/PlayerRatingStore"
import styles from "./elo.module.css"

const LOBBY_URL = "https://billiards.tailuge.workers.dev/lobby"
const TOP_PLAYERS = 20

type GameElo = {
  name: string
  ruleType: string
  players: PlayerEntry[]
}

export const getServerSideProps: GetServerSideProps = async () => {
  const store = new PlayerRatingStore(kv)
  const ruleTypes = GAME_TYPES.map((g) => g.ruleType)
  const batchResults = await store.getTopNBatch(ruleTypes, TOP_PLAYERS)

  // getTopNBatch already ranks each board by conservative rating
  const games = GAME_TYPES.map((g) => ({
    name: g.name,
    ruleType: g.ruleType,
    players: batchResults[g.ruleType] ?? [],
  }))

  return { props: { games } }
}

export default function EloPage({ games }: { games: GameElo[] }) {
  return (
    <div className={styles.page}>
      <Seo
        title="Billiards ELO Ratings - Snooker, 8-Ball, 9-Ball, Three Cushion"
        description="Glicko-2 ELO ratings for free open source billiards. Top rated players in Snooker, 8-Ball, 9-Ball, Three Cushion, Sagu and Libre."
        keywords="billiards, elo, ratings, glicko, snooker, 8-ball, 9-ball, carom, three-cushion"
        canonical="https://scoreboard-tailuge.vercel.app/elo"
        ogUrl="https://scoreboard-tailuge.vercel.app/elo"
      />

      <div className={styles.inner}>
        <header className={styles.header}>
          <div>
            <h1 className={styles.title}>ELO ratings</h1>
            <p className={styles.note}>
              Glicko-2. Score is rating minus twice the rating deviation.
            </p>
          </div>
          <a className={styles.lobbyLink} href={LOBBY_URL}>
            Back to lobby
          </a>
        </header>

        <div className={styles.grid}>
          {games.map((game) => (
            <section key={game.ruleType} className={styles.panel}>
              <h2 className={styles.panelTitle} title={game.name}>
                {game.name}
              </h2>
              {game.players.length === 0 ? (
                <p className={styles.empty}>
                  No rated games yet. Finish a game to appear here.
                </p>
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr className={styles.headRow}>
                        <th
                          scope="col"
                          className={`${styles.cell} ${styles.rank}`}
                        >
                          #
                        </th>
                        <th scope="col" className={styles.cell}>
                          Player
                        </th>
                        <th
                          scope="col"
                          className={`${styles.cell} ${styles.num}`}
                        >
                          Rating
                        </th>
                        <th
                          scope="col"
                          className={`${styles.cell} ${styles.record}`}
                        >
                          w/l
                        </th>
                        <th
                          scope="col"
                          className={`${styles.cell} ${styles.score}`}
                        >
                          Score
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {game.players.map((player, index) => (
                        <tr key={player.name} className={styles.row}>
                          <td className={`${styles.cell} ${styles.rank}`}>
                            <span className={styles.rankNumber}>
                              {index + 1}
                            </span>
                          </td>
                          <td className={`${styles.cell} ${styles.name}`}>
                            <Link
                              href={`/player/${encodeURIComponent(player.name)}?ruleType=${game.ruleType}`}
                              className={styles.nameLink}
                              title={player.name}
                            >
                              {player.name}
                            </Link>
                          </td>
                          <td
                            className={`${styles.cell} ${styles.num}`}
                            title={`Rating deviation ±${player.rd}`}
                          >
                            <span className={styles.ratingCell}>
                              <span className={styles.ratingValue}>
                                {player.rating}
                              </span>
                              <span className={styles.rd}>±{player.rd}</span>
                            </span>
                          </td>
                          <td className={`${styles.cell} ${styles.record}`}>
                            <span className={styles.wins}>{player.wins}</span>
                            <span className={styles.sep}>/</span>
                            <span className={styles.losses}>
                              {player.losses}
                            </span>
                          </td>
                          <td className={`${styles.cell} ${styles.score}`}>
                            {player.conservativeRating}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
