import { describe, expect, it } from 'vitest'
import { DEFAULT_PARAMS, type TaskRecord } from '../../types'
import { getPersistableTask } from './taskPersistence'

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

describe('task persistence', () => {
  it('stores only canonical public params on tasks', () => {
    const persistable = getPersistableTask(task({
      params: {
        ...DEFAULT_PARAMS,
        n: '2',
        fields: { model: 'gpt-image-2' },
        images: [{ storage_key: 'uploads/task/input_0.jpeg' }],
        mask: { storage_key: 'uploads/task/mask.png' },
      } as any,
      actualParams: {
        size: '1024x1536',
        images: [{ storage_key: 'uploads/task/input_0.jpeg' }],
      } as any,
      actualParamsByImage: {
        'image-a': {
          quality: 'high',
          fields: { model: 'gpt-image-2' },
        } as any,
      },
    }))

    expect(persistable.params).toEqual({ ...DEFAULT_PARAMS, n: 2 })
    expect(persistable.params).not.toHaveProperty('fields')
    expect(persistable.params).not.toHaveProperty('images')
    expect(persistable.actualParams).toEqual({ size: '1024x1536' })
    expect(persistable.actualParamsByImage).toEqual({ 'image-a': { quality: 'high' } })
  })
})
