import React, { useMemo } from "react"
import { LeaderboardItem } from "@/types/leaderboard"
import { navigateTo } from "@/utils/navigation"
import styles from "./LeaderboardTable.module.css"
import { useLeaderboard } from "./hooks/useLeaderboard"

interface LeaderboardTableProps {
  readonly ruleType: string
  readonly limit?: number
  readonly initialData?: LeaderboardItem[]
}

type LeaderboardRowItem = LeaderboardItem & { isPlaceholder: boolean }

// Rows are a fixed height, so exactly this many fill the scroll area before
// anything scrolls. The scrollbar itself is hidden globally in globals.css.
const VISIBLE_ROWS = 10
const ROW_HEIGHT_PX = 32

function renderRank(index: number) {
  const icons = ["🏆", "🥈", "🥉", "🎖️"]
  const icon = icons[index]
  if (icon) {
    return <span className={styles.rankIcon}>{icon}</span>
  }
  return <span className={styles.rankNumber}>{index + 1}</span>
}

const PlaceholderRow: React.FC = () => (
  <tr className={styles.row}>
    <td className={`${styles.cell} ${styles.rank}`} />
    <td className={styles.cell} />
    <td className={`${styles.cell} ${styles.score}`} />
    <td className={`${styles.cell} ${styles.replay}`} />
    <td className={`${styles.cell} ${styles.like}`} />
  </tr>
)

const LeaderboardRow: React.FC<{
  item: LeaderboardItem
  index: number
  ruleType: string
  onLike: (e: React.MouseEvent, id: string) => void
}> = ({ item, index, ruleType, onLike }) => {
  const handleRowClick = () => {
    const replayUrl = `/api/rank/${item.id}?ruletype=${ruleType}`
    navigateTo(replayUrl)
  }

  return (
    <tr
      className={`${styles.row} ${styles.clickable}`}
      onClick={handleRowClick}
    >
      <td className={`${styles.cell} ${styles.rank}`}>{renderRank(index)}</td>
      <td className={`${styles.cell} ${styles.name}`} title={item.name}>
        {item.name}
      </td>
      <td className={`${styles.cell} ${styles.score}`}>{item.score}</td>
      <td className={`${styles.cell} ${styles.replay}`}>
        <a
          href={`/api/rank/${item.id}?ruletype=${ruleType}`}
          className={styles.replayLink}
        >
          replay
        </a>
      </td>
      <td className={`${styles.cell} ${styles.like}`}>
        <button
          type="button"
          onClick={(e) => onLike(e, item.id)}
          className={styles.likeButton}
        >
          👍{"\u00A0"}
          {item.likes || 0}
        </button>
      </td>
    </tr>
  )
}

function LeaderboardTable({
  ruleType,
  limit,
  initialData,
}: LeaderboardTableProps) {
  const { data, handleLike } = useLeaderboard(ruleType, initialData)
  const visibleRows = limit ?? VISIBLE_ROWS

  const rows = useMemo<LeaderboardRowItem[]>(() => {
    const displayData = limit ? data.slice(0, limit) : data
    const placeholdersCount = Math.max(0, visibleRows - displayData.length)

    return [
      ...displayData.map((item) => ({ ...item, isPlaceholder: false })),
      ...Array.from({ length: placeholdersCount }, (_, i) => ({
        id: `placeholder-${ruleType}-${i}`,
        name: "",
        score: 0,
        likes: 0,
        isPlaceholder: true,
      })),
    ]
  }, [data, limit, ruleType, visibleRows])

  const onLike = (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    handleLike(id)
  }

  return (
    <div
      className={styles.viewport}
      style={{ maxHeight: visibleRows * ROW_HEIGHT_PX }}
    >
      <table className={styles.table}>
        <tbody>
          {rows.map((item, index) =>
            item.isPlaceholder ? (
              <PlaceholderRow key={item.id} />
            ) : (
              <LeaderboardRow
                key={item.id}
                item={item}
                index={index}
                ruleType={ruleType}
                onLike={onLike}
              />
            )
          )}
        </tbody>
      </table>
    </div>
  )
}

export default LeaderboardTable
