import React from "react"
import { Seo } from "@/components/Seo"
import LeaderboardTable from "../components/LeaderboardTable"
import styles from "./leaderboard.module.css"
import { LEADERBOARD_TABLES } from "@/config"

const LOBBY_URL = "https://billiards.tailuge.workers.dev/lobby"

const LeaderboardPage: React.FC = () => {
  return (
    <div className={styles.page}>
      <Seo
        title="Free Open Source Billiards Leaderboard - Top Snooker & Pool Scores"
        description="Check the latest rankings and high scores for free open source Snooker, 8-Ball, 9-Ball, and Three-Cushion billiards. ビリヤードのリーダーボード、スヌーカー、8ボール、9ボール、3クッション。 당구 순위표, 스누커, 8볼, 9볼, 3쿠션."
        keywords="billiards, leaderboard, rankings, snooker, 8-ball, 9-ball, eightball, nineball, carom, three-cushion, ビリヤード, リーダーボード, ランキング, スヌーカー, 8ボール, 9ボール, 3クッション, 당구, 순위표, 랭킹, 스누커, 8볼, 9볼, 3쿠션"
        canonical="https://scoreboard-tailuge.vercel.app/leaderboard"
        ogUrl="https://scoreboard-tailuge.vercel.app/leaderboard"
      />

      <div className={styles.inner}>
        <header className={styles.header}>
          <div>
            <h1 className={styles.title}>Leaderboard</h1>
            <p className={styles.note}>
              Top scores from the last seven days. Open a row to watch its
              replay.
            </p>
          </div>
          <a className={styles.lobbyLink} href={LOBBY_URL}>
            Back to lobby
          </a>
        </header>

        <div className={styles.grid}>
          {LEADERBOARD_TABLES.map((game) => (
            <section key={game.ruleType} className={styles.panel}>
              <h2 className={styles.panelTitle} title={game.name}>
                {game.name}
              </h2>
              <LeaderboardTable ruleType={game.ruleType} />
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}

export default LeaderboardPage
