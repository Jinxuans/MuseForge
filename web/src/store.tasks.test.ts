import { describe, expect, it } from 'vitest'
import { DEFAULT_PARAMS, type TaskRecord } from './types'
import { createDefaultFalProfile, createDefaultOpenAIProfile, DEFAULT_SETTINGS, normalizeSettings } from './lib/apiProfiles'
import { getTaskApiProfile, markInterruptedOpenAIRunningTasks } from './store/tasks/taskDomain'
import { canCancelQueuedServerTask, mergeBackendTaskRecord } from './store/tasks/backendTaskExecution'

function task(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: 'task-a',
    prompt: 'prompt',
    params: { ...DEFAULT_PARAMS },
    inputImageIds: [],
    maskTargetImageId: null,
    maskImageId: null,
    outputImages: [],
    status: 'done',
    error: null,
    createdAt: 1,
    finishedAt: 2,
    elapsed: 1,
    ...overrides,
  }
}

describe('interrupted OpenAI running tasks', () => {
  it('marks legacy and OpenAI running tasks as interrupted', () => {
    const now = 10_000
    const legacyRunning = task({ id: 'legacy-running', status: 'running', createdAt: 1_000, finishedAt: null, elapsed: null })
    const openAIRunning = task({ id: 'openai-running', apiProvider: 'openai', status: 'running', createdAt: 2_000, finishedAt: null, elapsed: null })
    const falRunning = task({ id: 'fal-running', apiProvider: 'fal', status: 'running', createdAt: 3_000, finishedAt: null, elapsed: null })
    const customAsyncRunning = task({ id: 'custom-running', apiProvider: 'custom-provider', customTaskId: 'task-1', status: 'running', createdAt: 4_000, finishedAt: null, elapsed: null })
    const backendRunning = task({ id: 'backend-running', status: 'running', serverTaskId: 'server-1', serverTaskStatus: 'running' })
    const doneTask = task({ id: 'done-task', apiProvider: 'openai', status: 'done' })

    const result = markInterruptedOpenAIRunningTasks([legacyRunning, openAIRunning, falRunning, customAsyncRunning, backendRunning, doneTask], now)

    expect(result.interruptedTasks.map((item) => item.id)).toEqual(['legacy-running', 'openai-running'])
    expect(result.tasks.find((item) => item.id === 'legacy-running')).toMatchObject({
      status: 'error',
      error: expect.stringContaining('请求中断'),
      finishedAt: now,
      elapsed: 9_000,
    })
    expect(result.tasks.find((item) => item.id === 'openai-running')).toMatchObject({
      status: 'error',
      error: expect.stringContaining('请求中断'),
      finishedAt: now,
      elapsed: 8_000,
    })
    expect(result.tasks.find((item) => item.id === 'fal-running')).toEqual(falRunning)
    expect(result.tasks.find((item) => item.id === 'custom-running')).toEqual(customAsyncRunning)
    expect(result.tasks.find((item) => item.id === 'backend-running')).toEqual(backendRunning)
    expect(result.tasks.find((item) => item.id === 'done-task')).toEqual(doneTask)
  })
})

describe('queued backend task cancellation', () => {
  it('only treats queued backend tasks as cancelable', () => {
    expect(canCancelQueuedServerTask(task({ status: 'running', serverTaskId: 'server-task', serverTaskStatus: 'queued' }))).toBe(true)
    expect(canCancelQueuedServerTask(task({ status: 'running', serverTaskId: 'server-task', serverTaskStatus: 'running' }))).toBe(false)
    expect(canCancelQueuedServerTask(task({ status: 'done', serverTaskId: 'server-task', serverTaskStatus: 'queued' }))).toBe(false)
    expect(canCancelQueuedServerTask(task({ status: 'running', serverTaskStatus: 'queued' }))).toBe(false)
  })
})

describe('backend task merging', () => {
  it('fills missing input and mask references from backend sync', () => {
    const current = task({ id: 'local-task', serverTaskId: 'server-task', inputImageIds: [], maskImageId: null, maskTargetImageId: null })
    const mapped = task({
      id: 'server-task',
      serverTaskId: 'server-task',
      inputImageIds: ['input-image-a'],
      maskImageId: 'mask-image-a',
      maskTargetImageId: 'input-image-a',
    })

    const merged = mergeBackendTaskRecord(current, mapped, [])

    expect(merged.id).toBe('local-task')
    expect(merged.inputImageIds).toEqual(['input-image-a'])
    expect(merged.maskTargetImageId).toBe('input-image-a')
    expect(merged.maskImageId).toBe('mask-image-a')
  })
})

describe('reused task API profile', () => {
  const openaiProfile = createDefaultOpenAIProfile({ id: 'openai-profile', apiKey: 'openai-key' })
  const falProfile = createDefaultFalProfile({ id: 'fal-profile', name: 'fal 配置', apiKey: 'fal-key' })
  const settings = normalizeSettings({
    ...DEFAULT_SETTINGS,
    profiles: [openaiProfile, falProfile],
    activeProfileId: openaiProfile.id,
    reuseTaskApiProfileTemporarily: true,
  })

  it('resolves a task API profile by stored profile id', () => {
    const resolved = getTaskApiProfile(settings, task({ apiProvider: 'fal', apiProfileId: falProfile.id }))

    expect(resolved?.id).toBe(falProfile.id)
  })

  it('does not resolve a task API profile by stored name or model', () => {
    const resolved = getTaskApiProfile(settings, task({
      apiProvider: 'fal',
      apiProfileName: falProfile.name,
      apiModel: falProfile.model,
    }))

    expect(resolved).toBeNull()
  })
})
