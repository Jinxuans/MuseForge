import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PARAMS } from '../types'
import { createDefaultOpenAIProfile } from './apiProfiles'
import { backendTaskToTaskRecord, createBackendEditTask, getTaskOutputAssets, mapServerTaskStatus, serverTaskParams, type CreativeTaskDTO } from './backendTasks'

describe('backend task mapping', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('maps server statuses to local task statuses', () => {
    expect(mapServerTaskStatus('queued')).toBe('running')
    expect(mapServerTaskStatus('running')).toBe('running')
    expect(mapServerTaskStatus('succeeded')).toBe('done')
    expect(mapServerTaskStatus('failed')).toBe('error')
    expect(mapServerTaskStatus('canceled')).toBe('error')
  })

  it('prefers outputAssets over raw assets', () => {
    const task: CreativeTaskDTO = {
      id: 'task_1',
      type: 'image_generation',
      status: 'succeeded',
      prompt: 'prompt',
      model: 'gpt-image-2',
      params: { size: '1024x1024' },
      outputAssets: [
        {
          id: 'asset_1',
          mime: 'image/png',
          publicUrl: '/files/results/task_1/0.png',
          sizeBytes: 1,
          sha256: 'abc',
          metadata: { revised_prompt: 'rewritten prompt' },
        },
      ],
      assets: [
        { id: 'asset_legacy', mime: 'image/png', publicUrl: '/files/results/task_1/legacy.png', sizeBytes: 1, sha256: 'def' },
      ],
      createdAt: '2026-05-23T00:00:00.000Z',
      completedAt: '2026-05-23T00:01:00.000Z',
    }

    expect(getTaskOutputAssets(task)).toHaveLength(1)
    const mapped = backendTaskToTaskRecord(task, {
      profile: createDefaultOpenAIProfile(),
      outputImageIds: ['img_1'],
    })

    expect(mapped.id).toBe('task_1')
    expect(mapped.status).toBe('done')
    expect(mapped.outputImages).toEqual(['img_1'])
    expect(mapped.apiMode).toBe('images')
    expect(mapped.params.size).toBe('1024x1024')
    expect(mapped.params.quality).toBe(DEFAULT_PARAMS.quality)
    expect(mapped.rawImageUrls).toEqual(['/files/results/task_1/0.png'])
    expect(mapped.revisedPromptByImage).toEqual({ img_1: 'rewritten prompt' })
    expect(mapped.finishedAt).toBeGreaterThan(mapped.createdAt)
    expect(mapped.serverTaskId).toBe('task_1')
  })

  it('keeps snake_case task params compatible with the v1 contract', () => {
    expect(serverTaskParams({
      id: 'task_2',
      type: 'generation',
      status: 'queued',
      prompt: 'prompt',
      model: 'gpt-image-2',
      params_json: { size: '1024x1536', quality: 'high' },
    })).toEqual({ size: '1024x1536', quality: 'high' })
  })

  it('strips worker command metadata from server task params', () => {
    const mapped = backendTaskToTaskRecord({
      id: 'task_3',
      type: 'image_edit',
      status: 'queued',
      prompt: 'prompt',
      model: 'gpt-image-2',
      params_json: {
        fields: { size: '1024x1536', quality: 'high' },
        images: [{ storage_key: 'uploads/task/input_0.jpeg' }],
        mask: { storage_key: 'uploads/task/mask.png' },
      },
    })

    expect(mapped.params).toEqual({ ...DEFAULT_PARAMS })
    expect(mapped.params).not.toHaveProperty('fields')
    expect(mapped.params).not.toHaveProperty('images')
    expect(mapped.params).not.toHaveProperty('mask')
  })

  it('maps cached backend input assets into task input references', () => {
    const mapped = backendTaskToTaskRecord({
      id: 'task_5',
      type: 'image_edit',
      status: 'queued',
      prompt: 'prompt',
      model: 'gpt-image-2',
      params: { size: '1024x1024' },
    }, {
      inputImageIds: ['input-image-a'],
      maskImageId: 'mask-image-a',
    })

    expect(mapped.inputImageIds).toEqual(['input-image-a'])
    expect(mapped.maskTargetImageId).toBe('input-image-a')
    expect(mapped.maskImageId).toBe('mask-image-a')
  })

  it('does not append object metadata fields when creating backend edit tasks', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      ok: true,
      data: {
        id: 'task_4',
        type: 'image_edit',
        status: 'queued',
        prompt: 'prompt',
        model: 'gpt-image-2',
      },
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }))

    await createBackendEditTask({
      model: 'gpt-image-2',
      prompt: 'prompt',
      params: {
        ...DEFAULT_PARAMS,
        fields: { model: 'gpt-image-2' },
        images: [{ storage_key: 'uploads/task/input_0.jpeg' }],
        mask: { storage_key: 'uploads/task/mask.png' },
      } as any,
      images: [new Blob(['input'], { type: 'image/jpeg' })],
    })

    const [, init] = fetchMock.mock.calls[0]
    const body = (init as RequestInit).body as FormData
    expect(body.get('fields')).toBeNull()
    expect(body.get('images')).toBeNull()
    expect(body.get('mask')).toBeNull()
    expect(body.getAll('image[]')).toHaveLength(1)
  })
})
