import { BackendApiError } from '../lib/backendClient'
import { getBackendTask, type CreativeTaskDTO } from '../lib/backendTasks'
import { mapServerTaskStatus } from '../lib/backendTaskStatus'

const BACKEND_TASK_POLL_INTERVAL_MS = 1500
const STATUS_REQUEST_TIMEOUT_MS = 12_000
const INITIAL_RETRY_DELAY_MS = 3000
const MAX_RETRY_DELAY_MS = 30_000

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function shouldRetryStatusRequest(error: unknown) {
  if (!(error instanceof BackendApiError)) return true
  const { status } = error
  return status < 400 || status === 408 || status === 429 || status >= 500
}

export async function waitForBackendTaskCompletion(
  taskId: string,
  options: {
    initialTask?: CreativeTaskDTO
    shouldContinue: () => boolean
    onPoll: (task: CreativeTaskDTO) => void
    onRetry: () => void
  },
) {
  let latest = options.initialTask
  let nextDelay = latest ? BACKEND_TASK_POLL_INTERVAL_MS : 0
  let retryDelay = INITIAL_RETRY_DELAY_MS

  while (options.shouldContinue()) {
    if (latest && mapServerTaskStatus(latest.status) !== 'running') return latest
    if (nextDelay) await delay(nextDelay)
    if (!options.shouldContinue()) return null

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), STATUS_REQUEST_TIMEOUT_MS)
    try {
      latest = await getBackendTask(taskId, controller.signal)
    } catch (error) {
      if (!options.shouldContinue()) return null
      if (!shouldRetryStatusRequest(error)) throw error
      options.onRetry()
      nextDelay = retryDelay
      retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY_MS)
      continue
    } finally {
      clearTimeout(timeout)
    }

    if (!options.shouldContinue()) return null
    if (mapServerTaskStatus(latest.status) !== 'running') return latest
    options.onPoll(latest)
    nextDelay = BACKEND_TASK_POLL_INTERVAL_MS
    retryDelay = INITIAL_RETRY_DELAY_MS
  }
  return null
}
