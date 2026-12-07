import type { AppSettings, TaskRecord } from '../types'
import { getActiveApiProfile } from '../lib/apiProfiles'
import { backendAssetToStoredServerAsset, deleteCachedServerAsset, fetchBackendAssetAsDataUrl, getAssetPublicUrl, listBackendAssetsPage, type ListAssetsInput } from '../lib/backendAssets'
import { backendTaskToTaskRecord, getTaskInputAssets, getTaskOutputAssets, listBackendTasksPage, type CreativeTaskDTO, type ListTasksPageResult } from '../lib/backendTasks'
import { mapServerTaskStatus } from '../lib/backendTaskStatus'
import { deleteServerAsset, getAllServerAssets, putServerAsset, storeImage } from '../lib/db'
import { getBackendCapabilitiesCached, mergeBackendTaskRecord } from '../store/tasks/backendTaskExecution'
import { isBackendTaskTracked } from './backendTaskExecution'
import { cacheImage, scheduleThumbnailBackfill } from '../store/images/imageCache'

export type BackendSyncContext = {
  settings: AppSettings
  tasks: TaskRecord[]
  setTasks: (tasks: TaskRecord[]) => void
  putTask: (task: TaskRecord) => Promise<unknown>
  resumeTask: (task: TaskRecord) => void
  updateTask: (taskId: string, patch: Partial<TaskRecord>) => void
  deleteUnreferencedImageIds: (imageIds: Iterable<string>) => Promise<void>
}

export async function syncBackendTasksToStore(ctx: BackendSyncContext) {
  const capabilities = await getBackendCapabilitiesCached()
  if (!capabilities?.asyncTasks) return

  const profile = getActiveApiProfile(ctx.settings)
  const imageJobs: Array<{ taskId: string; serverTask: CreativeTaskDTO }> = []
  let cursor: string | null = null
  do {
    const page: ListTasksPageResult | null = await listBackendTasksPage({ limit: 50, cursor: cursor ?? undefined }).catch(() => null)
    if (!page) break

    const currentTasks = ctx.tasks
    const existingByServerId = new Map(currentTasks.map((task) => [task.serverTaskId ?? task.id, task]))
    const nextById = new Map(currentTasks.map((task) => [task.id, task]))
    const updatedTasks: TaskRecord[] = []
    for (const serverTask of page.items) {
      const current = existingByServerId.get(serverTask.id)
      if (current && isBackendTaskTracked(current.id)) continue
      const mapped = backendTaskToTaskRecord(serverTask, { profile })
      // A list response can have been taken before a newer detail response.
      if (current && mapped.status === 'running'
        && ['succeeded', 'failed', 'canceled'].includes(current.serverTaskStatus ?? '')) continue

      const merged = mergeBackendTaskRecord(current, mapped, [])
      nextById.set(merged.id, merged)
      updatedTasks.push(merged)
      imageJobs.push({ taskId: merged.id, serverTask })
    }
    if (updatedTasks.length) {
      ctx.setTasks(Array.from(nextById.values()).sort((a, b) => b.createdAt - a.createdAt))
      for (const task of updatedTasks) {
        void ctx.putTask(task).catch(() => undefined)
        ctx.resumeTask(task)
      }
    }
    cursor = page.nextCursor
  } while (cursor)

  for (const { taskId, serverTask } of imageJobs) {
    const current = ctx.tasks.find((task) => task.id === taskId)
    if (!current || current.deletedAt || current.serverTaskId !== serverTask.id) continue
    const inputImages = await cacheServerTaskInputImages(serverTask, current)
    const outputImageIds = current.outputImages.length || current.status !== 'done'
      ? []
      : await cacheServerTaskOutputImages(serverTask)
    const latest = ctx.tasks.find((task) => task.id === taskId)
    if (!latest || latest.deletedAt || latest.serverTaskId !== serverTask.id) continue
    const patch: Partial<TaskRecord> = {}
    if (!latest.inputImageIds.length && inputImages.inputImageIds.length) patch.inputImageIds = inputImages.inputImageIds
    if (!latest.maskImageId && inputImages.maskImageId) {
      patch.maskImageId = inputImages.maskImageId
      patch.maskTargetImageId = (patch.inputImageIds ?? latest.inputImageIds)[0] ?? null
    }
    if (!latest.outputImages.length && outputImageIds.length) {
      patch.outputImages = outputImageIds
      patch.revisedPromptByImage = backendTaskToTaskRecord(serverTask, { outputImageIds }).revisedPromptByImage
    }
    if (Object.keys(patch).length) ctx.updateTask(taskId, patch)
  }
}

async function cacheServerTaskInputImages(serverTask: CreativeTaskDTO, current: TaskRecord | undefined) {
  const shouldLoadInputImages = !current?.inputImageIds.length
  const shouldLoadMask = !current?.maskImageId
  if (!shouldLoadInputImages && !shouldLoadMask) {
    return {
      inputImageIds: current.inputImageIds,
      maskImageId: current.maskImageId ?? null,
    }
  }

  const inputImageIds = [...(current?.inputImageIds ?? [])]
  let maskImageId: string | null = current?.maskImageId ?? null
  for (const asset of getTaskInputAssets(serverTask)) {
    const url = getAssetPublicUrl(asset)
    if (!url) continue
    const isMask = asset.kind === 'mask'
    if (isMask && !shouldLoadMask) continue
    if (!isMask && !shouldLoadInputImages) continue
    try {
      const dataUrl = await fetchBackendAssetAsDataUrl(asset)
      const imageId = await storeImage(dataUrl, isMask ? 'mask' : 'upload')
      cacheImage(imageId, dataUrl)
      if (isMask) maskImageId = imageId
      else inputImageIds.push(imageId)
    } catch {
      // Input asset cache warmup is best-effort; task metadata still updates.
    }
  }
  return { inputImageIds, maskImageId }
}

async function cacheServerTaskOutputImages(serverTask: CreativeTaskDTO) {
  if (mapServerTaskStatus(serverTask.status) !== 'done') return []
  const outputIds: string[] = []
  for (const asset of getTaskOutputAssets(serverTask)) {
    const url = getAssetPublicUrl(asset)
    if (!url) continue
    try {
      const dataUrl = await fetchBackendAssetAsDataUrl(asset)
      const imageId = await storeImage(dataUrl, 'generated')
      cacheImage(imageId, dataUrl)
      outputIds.push(imageId)
    } catch {
      // Keep server sync best-effort; task metadata still updates if image caching fails.
    }
  }
  return outputIds
}

export async function syncBackendAssetsToLocalCache(
  ctx: Pick<BackendSyncContext, 'deleteUnreferencedImageIds'>,
  input: ListAssetsInput = { limit: 100 },
) {
  const capabilities = await getBackendCapabilitiesCached()
  if (!capabilities?.assets) {
    await refreshServerAssetMetadataOnly()
    return
  }

  let assets: Awaited<ReturnType<typeof listBackendAssetsPage>>['items'] = []
  try {
    let cursor: string | null = input.cursor ?? null
    do {
      const page = await listBackendAssetsPage({ ...input, cursor: cursor ?? undefined })
      assets.push(...page.items)
      cursor = page.nextCursor
    } while (cursor)
  } catch {
    await refreshServerAssetMetadataOnly()
    return
  }

  const existingAssets = await getAllServerAssets()
  const existingAssetsById = new Map(existingAssets.map((asset) => [asset.id, asset]))
  const remainingIds = new Set(existingAssets.map((asset) => asset.id))
  const cachedIds: string[] = []
  for (const asset of assets) {
    remainingIds.delete(asset.id)
    const publicUrl = getAssetPublicUrl(asset)
    if (!publicUrl) {
      await putServerAsset(backendAssetToStoredServerAsset(asset, null))
      continue
    }
    try {
      const dataUrl = await fetchBackendAssetAsDataUrl(asset)
      const imageId = await storeImage(dataUrl, 'generated')
      cacheImage(imageId, dataUrl)
      cachedIds.push(imageId)
      await putServerAsset(backendAssetToStoredServerAsset(asset, imageId))
    } catch {
      // Asset cache warmup is best-effort; task sync remains the source of visible records.
      await putServerAsset(backendAssetToStoredServerAsset(asset, null))
    }
  }
  const canPruneMissingAssets = !input.cursor && !input.kind && !input.projectId && !input.taskId
  if (canPruneMissingAssets) {
    for (const assetId of remainingIds) {
      const existing = existingAssetsById.get(assetId)
      if (!existing) continue
      await deleteServerAsset(assetId)
      if (existing.publicUrl) await deleteCachedServerAsset(existing.publicUrl)
      if (existing.localImageId) await ctx.deleteUnreferencedImageIds([existing.localImageId])
    }
  }
  if (cachedIds.length) scheduleThumbnailBackfill(cachedIds)
}

async function refreshServerAssetMetadataOnly() {
  const assets = await getAllServerAssets()
  if (!assets.length) return
  const localImageIds = assets.map((asset) => asset.localImageId).filter((id): id is string => Boolean(id))
  if (localImageIds.length) scheduleThumbnailBackfill(localImageIds)
}
