import React from "react"
import type { GetServerSideProps } from "next"
import Link from "next/link"
import { GAME_TYPES } from "@/config"
import styles from "./player.module.css"

const LOBBY_URL = "https://billiards.tailuge.workers.dev/lobby"

const CHART_WIDTH = 720
const CHART_HEIGHT = 240
const PADDING = { top: 16, right: 16, bottom: 28, left: 50 }

type HistoryEntry = {
  date: string
  rating: number
}

interface PlayerPageProps {
  readonly name: string
  readonly ruleType: string
  readonly history: readonly HistoryEntry[]
}

export const getServerSideProps: GetServerSideProps = async ({
  req,
  params,
  query,
}) => {
  const name = params?.name as string
  const ruleType = (query?.ruleType as string) || "nineball"
  const host = req.headers.host ?? "localhost:3000"
  const protocol = host.startsWith("localhost") ? "http" : "https"
  const base = `${protocol}://${host}`

  try {
    const res = await fetch(
      `${base}/api/player/${encodeURIComponent(name)}?name=${encodeURIComponent(
        name
      )}&ruleType=${ruleType}`
    )
    const history = res.ok ? await res.json() : []
    return { props: { name, ruleType, history } }
  } catch {
    return { props: { name, ruleType, history: [] } }
  }
}

function EloGraph({ history }: { readonly history: readonly HistoryEntry[] }) {
  const gradientId = React.useId()

  if (history.length < 2) {
    return (
      <p className={styles.empty}>
        {history.length === 0
          ? "No rated games recorded yet. Finish a game to start the chart."
          : "One rated game so far. The line appears after the next one."}
      </p>
    )
  }

  const plotWidth = CHART_WIDTH - PADDING.left - PADDING.right
  const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom
  const baseline = PADDING.top + plotHeight

  const ratings = history.map((h) => h.rating)
  const lowest = Math.min(...ratings)
  const highest = Math.max(...ratings)
  const margin = Math.max(10, Math.round((highest - lowest) * 0.15))
  const floor = lowest - margin
  const ceiling = highest + margin
  const span = ceiling - floor

  const x = (index: number) =>
    PADDING.left + (index / (history.length - 1)) * plotWidth
  const y = (rating: number) =>
    PADDING.top + plotHeight - ((rating - floor) / span) * plotHeight

  const linePath = history
    .map((h, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(h.rating)}`)
    .join(" ")
  const areaPath = `${linePath} L${x(history.length - 1)},${baseline} L${x(0)},${baseline} Z`

  const labelEvery = Math.max(1, Math.ceil((history.length - 1) / 5))
  const labelAnchor = (index: number) => {
    if (index === 0) return "start"
    if (index === history.length - 1) return "end"
    return "middle"
  }

  return (
    <svg
      className={styles.chart}
      viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
      role="img"
      aria-label={`Rating from ${ratings[0]} to ${ratings[ratings.length - 1]} over ${history.length} days`}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </linearGradient>
      </defs>

      {[0, 0.25, 0.5, 0.75, 1].map((step) => {
        const lineY = PADDING.top + plotHeight - step * plotHeight
        return (
          <g key={step}>
            <line
              className={styles.gridLine}
              x1={PADDING.left}
              y1={lineY}
              x2={CHART_WIDTH - PADDING.right}
              y2={lineY}
            />
            <text
              className={styles.axisLabel}
              x={PADDING.left - 8}
              y={lineY + 4}
              textAnchor="end"
            >
              {Math.round(floor + step * span)}
            </text>
          </g>
        )
      })}

      <path d={areaPath} fill={`url(#${gradientId})`} />
      <path className={styles.line} d={linePath} />

      {history.map((h, i) => (
        <circle
          key={h.date}
          className={styles.point}
          cx={x(i)}
          cy={y(h.rating)}
          r={3}
        >
          <title>{`${h.date}: ${h.rating}`}</title>
        </circle>
      ))}

      {history.map((h, i) => {
        if (i % labelEvery !== 0 && i !== history.length - 1) return null
        return (
          <text
            key={h.date}
            className={styles.axisLabel}
            x={x(i)}
            y={CHART_HEIGHT - 8}
            textAnchor={labelAnchor(i)}
          >
            {h.date.slice(5)}
          </text>
        )
      })}
    </svg>
  )
}

export default function PlayerPage({
  name,
  ruleType,
  history,
}: PlayerPageProps) {
  const gameName =
    GAME_TYPES.find((g) => g.ruleType === ruleType)?.name ?? ruleType

  return (
    <div className={styles.page}>
      <div className={styles.inner}>
        <header className={styles.header}>
          <div>
            <h1 className={styles.title}>{name}</h1>
            <p className={styles.note}>ELO history in {gameName}.</p>
          </div>
          <nav className={styles.actions} aria-label="ELO navigation">
            <Link href="/elo" className={styles.link}>
              All ratings
            </Link>
            <a href={LOBBY_URL} className={styles.link}>
              Back to lobby
            </a>
          </nav>
        </header>

        <div className={styles.grid}>
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Rating over time</h2>
            <div className={styles.chartWrap}>
              <EloGraph history={history} />
            </div>
          </section>

          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Recorded ratings</h2>
            {history.length === 0 ? (
              <p className={styles.empty}>No rated games recorded yet.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr className={styles.headRow}>
                      <th
                        scope="col"
                        className={`${styles.cell} ${styles.date}`}
                      >
                        Date
                      </th>
                      <th
                        scope="col"
                        className={`${styles.cell} ${styles.rating}`}
                      >
                        Rating
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...history].reverse().map((entry) => (
                      <tr key={entry.date} className={styles.row}>
                        <td className={`${styles.cell} ${styles.date}`}>
                          {entry.date}
                        </td>
                        <td className={`${styles.cell} ${styles.rating}`}>
                          {entry.rating}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
