import { UsageService } from "@/services/usageservice"

export function markUsage(metric: string) {
  fetch(`/api/usage/${metric}`, {
    method: "PUT",
  }).catch(() => undefined)
}

export async function markUsageFromServer(metric: string) {
  const usageService = new UsageService(metric)
  await usageService.incrementCount(Date.now())
}
