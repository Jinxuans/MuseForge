import type { AppSettings, TaskRecord } from '../types'
import { getActiveApiProfile } from '../lib/apiProfiles'
import { normalizeParamsForSettings } from '../lib/paramCompatibility'
import { createTransparentOutputMeta, getTransparentRequestParams } from '../lib/transparentImage'
import type { TaskExecutionContext } from './taskExecutionContext'

export async function createRetryTask(ctx: TaskExecutionContext, task: TaskRecord, settings: AppSettings, taskId: string) {
  const activeProfile = getActiveApiProfile(settings)
  const normalizedParams = normalizeParamsForSettings(task.params, settings, { hasInputImages: task.inputImageIds.length > 0 })
  const shouldUseTransparentOutput = normalizedParams.output_format === 'png' && normalizedParams.transparent_output
  const taskParams = shouldUseTransparentOutput
    ? getTransparentRequestParams(normalizedParams)
    : { ...normalizedParams, transparent_output: false }
  const transparentMeta = taskParams.transparent_output
    ? createTransparentOutputMeta(task.prompt.trim())
    : null
  const newTask: TaskRecord = {
    id: taskId,
    categoryId: task.categoryId ?? null,
    categoryName: task.categoryName ?? null,
    deletedAt: null,
    parentTaskId: task.id,
    parentImageId: task.outputImages[0] ?? task.parentImageId ?? null,
    prompt: task.prompt,
    params: taskParams,
    ...(transparentMeta ? {
      transparentOutput: true,
      transparentPrompt: transparentMeta.effectivePrompt,
    } : {}),
    apiProvider: activeProfile.provider,
    apiProfileId: activeProfile.id,
    apiProfileName: activeProfile.name,
    apiMode: activeProfile.apiMode,
    apiModel: activeProfile.model,
    inputImageIds: [...task.inputImageIds],
    maskTargetImageId: task.maskTargetImageId ?? null,
    maskImageId: task.maskImageId ?? null,
    outputImages: [],
    status: 'running',
    error: null,
    createdAt: Date.now(),
    finishedAt: null,
    elapsed: null,
  }

  ctx.prependTask(newTask)
  await ctx.putTask(newTask)
  return newTask
}
