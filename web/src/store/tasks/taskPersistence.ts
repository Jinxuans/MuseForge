import type { ResponsesOutputItem, TaskRecord } from '../../types'
import { hydrateTaskParams, pickTaskParams } from '../../lib/paramCompatibility'
import { getPersistableResponseOutputItem } from '../agent/agentConversationPersistence'

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function getPersistableRawResponsePayload(rawResponsePayload?: string) {
  if (!rawResponsePayload) return rawResponsePayload
  try {
    const payload = JSON.parse(rawResponsePayload) as { output?: unknown }
    if (!Array.isArray(payload.output)) return rawResponsePayload
    const output = payload.output.map((item) =>
      isRecord(item) ? getPersistableResponseOutputItem(item as ResponsesOutputItem) : item,
    )
    return JSON.stringify({ ...payload, output }, null, 2)
  } catch {
    return rawResponsePayload
  }
}

function equivalentJson(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function getPersistableActualParamsByImage(task: TaskRecord) {
  if (!task.actualParamsByImage) return task.actualParamsByImage
  return Object.fromEntries(
    Object.entries(task.actualParamsByImage).map(([imageId, params]) => [imageId, pickTaskParams(params)]),
  )
}

export function getPersistableTask(task: TaskRecord): TaskRecord {
  const rawResponsePayload = getPersistableRawResponsePayload(task.rawResponsePayload)
  const params = hydrateTaskParams(task.params)
  const actualParams = task.actualParams ? pickTaskParams(task.actualParams) : task.actualParams
  const actualParamsByImage = getPersistableActualParamsByImage(task)
  const changed =
    rawResponsePayload !== task.rawResponsePayload ||
    !equivalentJson(params, task.params) ||
    !equivalentJson(actualParams, task.actualParams) ||
    !equivalentJson(actualParamsByImage, task.actualParamsByImage)

  return changed
    ? {
        ...task,
        params,
        rawResponsePayload,
        actualParams,
        actualParamsByImage,
      }
    : task
}
