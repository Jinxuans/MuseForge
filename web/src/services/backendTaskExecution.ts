import type { ApiProfile, TaskRecord } from '../types'
import { backendAssetToStoredServerAsset, fetchBackendAssetAsDataUrl } from '../lib/backendAssets'
import {
  cancelBackendTask,
  createBackendEditTask,
  createBackendGenerationTask,
  getAssetRevisedPrompt,
  getTaskCompletedAt,
  getBackendTask,
  getTaskOutputAssets,
  serverTaskParams,
} from '../lib/backendTasks'
import { dataUrlToBlob, imageDataUrlToPngBlob, maskDataUrlToPngBlob } from '../lib/canvasImage'
import { replaceImageMentionsForApi } from '../lib/promptImageMentions'
import {
  canCancelQueuedServerTask,
  createBackendTaskOutputBasePatch,
  createBackendTaskOutputImagesPatch,
  getServerTaskStatusPatch,
  SERVER_TASK_CANCELED_MESSAGE,
} from '../store/tasks/backendTaskExecution'
import { waitForBackendTaskCompletion } from './backendTaskPolling'
import { BackendApiError } from '../lib/backendClient'
import { mapServerTaskStatus } from '../lib/backendTaskStatus'
import type { TaskExecutionContext } from './taskExecutionContext'

const trackedBackendTasks = new Map<string, Promise<void>>()

export function isBackendTaskTracked(localTaskId: string) {
  return trackedBackendTasks.has(localTaskId)
}

export function resumeBackendTask(ctx: TaskExecutionContext, task: TaskRecord) {
  if (!task.serverTaskId || task.deletedAt) return
  const wasPending = task.serverTaskStatus === 'queued' || task.serverTaskStatus === 'running'
  if (task.status === 'running' || (task.status === 'error' && wasPending)) {
    void trackBackendTask(ctx, task.id, task.serverTaskId)
  }
}

function trackBackendTask(ctx: TaskExecutionContext, taskId: string, serverTaskId: string, initialTask?: Awaited<ReturnType<typeof getBackendTask>>) {
  const existing = trackedBackendTasks.get(taskId)
  if (existing) return existing
  const run = followBackendTask(ctx, taskId, serverTaskId, initialTask).finally(() => trackedBackendTasks.delete(taskId))
  trackedBackendTasks.set(taskId, run)
  return run
}

async function followBackendTask(ctx: TaskExecutionContext, taskId: string, serverTaskId: string, initialTask?: Awaited<ReturnType<typeof getBackendTask>>) {
  const getCurrentTask = () => ctx.getTask(taskId)
  const shouldContinue = () => {
    const current = getCurrentTask()
    return Boolean(current && !current.deletedAt && current.serverTaskId === serverTaskId
      && current.status !== 'done' && !['failed', 'canceled'].includes(current.serverTaskStatus ?? ''))
  }

  try {
    const result = await waitForBackendTaskCompletion(serverTaskId, {
      initialTask,
      shouldContinue,
      onPoll(serverTask) {
        const current = getCurrentTask()
        const patch = getServerTaskStatusPatch(serverTask)
        if (!current || Object.entries(patch).every(([key, value]) => current[key as keyof TaskRecord] === value)
          && current.finishedAt == null && current.elapsed == null) return
        ctx.updateTask(taskId, { ...patch, finishedAt: null, elapsed: null })
      },
      onRetry() {
        if (!getCurrentTask()?.serverStatusUnreachable) {
          ctx.updateTask(taskId, { status: 'running', serverStatusUnreachable: true, finishedAt: null, elapsed: null, error: null })
        }
      },
    })
    const task = getCurrentTask()
    if (!result || !task || !shouldContinue()) return
    if (mapServerTaskStatus(result.status) !== 'done') {
      const finishedAt = getTaskCompletedAt(result) ?? Date.now()
      ctx.updateTask(taskId, {
        ...getServerTaskStatusPatch(result),
        finishedAt,
        elapsed: Math.max(0, finishedAt - task.createdAt),
      })
      return
    }

    const { outputIds } = await saveBackendTaskOutputs(ctx, taskId, task, result)
    if (!initialTask || getCurrentTask()?.deletedAt || !getCurrentTask()) return
    const outputCount = outputIds.length || getTaskOutputAssets(result).length
    ctx.showToast(`生成完成，共 ${outputCount} 张图片`, 'success')
    ctx.notifyTaskCompletion('图像生成完成', `生成完成，共 ${outputCount} 张图片。`)
  } catch (error) {
    const task = getCurrentTask()
    if (!task || !shouldContinue()) return
    const finishedAt = Date.now()
    const message = error instanceof BackendApiError && error.status === 404
      ? '服务端找不到这条任务。'
      : error instanceof Error ? error.message : String(error)
    ctx.updateTask(taskId, {
      status: 'error',
      serverTaskStatus: undefined,
      serverStatusUnreachable: false,
      error: message,
      finishedAt,
      elapsed: Math.max(0, finishedAt - task.createdAt),
    })
  }
}

async function saveBackendTaskOutputs(
  ctx: TaskExecutionContext,
  taskId: string,
  task: TaskRecord,
  serverTask: Awaited<ReturnType<typeof getBackendTask>>,
) {
  const outputAssets = getTaskOutputAssets(serverTask)
  const actualParams = serverTaskParams(serverTask)
  ctx.updateTask(taskId, createBackendTaskOutputBasePatch(serverTask, task))

  const outputIds: string[] = []
  const revisedPromptByImage: Record<string, string> = {}
  for (const asset of outputAssets) {
    try {
      const dataUrl = await fetchBackendAssetAsDataUrl(asset)
      const imageId = await ctx.storeGeneratedImage(dataUrl)
      outputIds.push(imageId)
      const revisedPrompt = getAssetRevisedPrompt(asset)
      if (revisedPrompt) revisedPromptByImage[imageId] = revisedPrompt
      await ctx.putServerAsset(backendAssetToStoredServerAsset(asset, imageId))
    } catch {
      await ctx.putServerAsset(backendAssetToStoredServerAsset(asset, null))
    }
  }

  const outputPatch = createBackendTaskOutputImagesPatch(outputIds, actualParams, revisedPromptByImage)
  if (outputPatch) ctx.updateTask(taskId, outputPatch)
  return { outputIds }
}

export async function executeBackendTask(
  ctx: TaskExecutionContext,
  taskId: string,
  task: TaskRecord,
  profile: ApiProfile,
) {
  const inputDataUrls: string[] = []
  for (const imgId of task.inputImageIds) {
    const dataUrl = await ctx.ensureImageCached(imgId)
    if (!dataUrl) throw new Error('输入图片已不存在')
    inputDataUrls.push(dataUrl)
  }

  let maskBlob: Blob | null = null
  if (task.maskImageId) {
    const maskDataUrl = await ctx.ensureImageCached(task.maskImageId)
    if (!maskDataUrl) throw new Error('遮罩图片已不存在')
    maskBlob = await maskDataUrlToPngBlob(maskDataUrl)
  }

  const generationInput = {
    model: task.apiModel || profile.model,
    prompt: replaceImageMentionsForApi(task.prompt, inputDataUrls.length),
    params: task.params,
    upstreamBaseUrl: profile.serverProfileId ? undefined : profile.baseUrl,
    apiKey: profile.serverProfileId ? undefined : profile.apiKey,
    providerProfileId: profile.serverProfileId ?? null,
  }

  const serverTask = inputDataUrls.length > 0 || maskBlob
    ? await createBackendEditTask({
        ...generationInput,
        images: await Promise.all(inputDataUrls.map((dataUrl, index) => index === 0 && maskBlob ? imageDataUrlToPngBlob(dataUrl) : dataUrlToBlob(dataUrl))),
        mask: maskBlob,
      })
    : await createBackendGenerationTask(generationInput)

  ctx.updateTask(taskId, mapServerTaskStatus(serverTask.status) === 'running'
    ? getServerTaskStatusPatch(serverTask)
    : { serverTaskId: serverTask.id })
  await trackBackendTask(ctx, taskId, serverTask.id, serverTask)
}

export async function cancelQueuedBackendTask(ctx: TaskExecutionContext, task: TaskRecord) {
  const current = ctx.getTask(task.id) ?? task
  if (!current.serverTaskId) {
    ctx.showToast('这条任务没有服务端任务 ID，无法取消', 'error')
    return false
  }
  if (!canCancelQueuedServerTask(current)) {
    ctx.showToast('任务已开始执行或已结束，无法取消排队', 'info')
    return false
  }

  try {
    const result = await cancelBackendTask(current.serverTaskId)
    if (!result.canceled) {
      resumeBackendTask(ctx, current)
      ctx.showToast('任务已开始执行，无法取消排队', 'info')
      return false
    }

    const now = Date.now()
    ctx.updateTask(current.id, {
      serverTaskStatus: 'canceled',
      serverStatusUnreachable: false,
      status: 'error',
      error: SERVER_TASK_CANCELED_MESSAGE,
      lastError: null,
      falRecoverable: false,
      customRecoverable: false,
      streamPartialImageIds: undefined,
      finishedAt: now,
      elapsed: now - current.createdAt,
    })
    ctx.setTaskStreamPreview(current.id)
    ctx.showToast('已取消排队任务', 'success')
    return true
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    ctx.showToast(`取消任务失败：${message}`, 'error')
    return false
  }
}
