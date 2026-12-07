import { DEFAULT_PARAMS, type AppSettings, type TaskParams } from '../types'
import { getActiveApiProfile } from './apiProfiles'
import { normalizeImageSize } from './size'

export const DEFAULT_FAL_IMAGE_SIZE = '1360x1024'
export const MAX_FAL_OUTPUT_IMAGES = 4
export const MAX_OPENAI_OUTPUT_IMAGES = 10

export type RawTaskParams = Partial<TaskParams> | Record<string, unknown> | null | undefined

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function isQuality(value: unknown): value is TaskParams['quality'] {
  return value === 'auto' || value === 'low' || value === 'medium' || value === 'high'
}

function isOutputFormat(value: unknown): value is TaskParams['output_format'] {
  return value === 'png' || value === 'jpeg' || value === 'webp'
}

function isModeration(value: unknown): value is TaskParams['moderation'] {
  return value === 'auto' || value === 'low'
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

export function pickTaskParams(params: RawTaskParams): Partial<TaskParams> {
  if (!isRecord(params)) return {}

  const picked: Partial<TaskParams> = {}
  if (typeof params.size === 'string') picked.size = params.size
  if (isQuality(params.quality)) picked.quality = params.quality
  if (isOutputFormat(params.output_format)) picked.output_format = params.output_format
  if (params.output_compression === null) picked.output_compression = params.output_compression
  else {
    const outputCompression = numberValue(params.output_compression)
    if (outputCompression !== undefined) picked.output_compression = outputCompression
  }
  if (isModeration(params.moderation)) picked.moderation = params.moderation
  const n = numberValue(params.n)
  if (n !== undefined) picked.n = n
  if (typeof params.transparent_output === 'boolean') picked.transparent_output = params.transparent_output
  return picked
}

export function hydrateTaskParams(params: RawTaskParams): TaskParams {
  return {
    ...DEFAULT_PARAMS,
    ...pickTaskParams(params),
  }
}

export function getOutputImageLimitForSettings(settings: AppSettings) {
  return getActiveApiProfile(settings).provider === 'fal' ? MAX_FAL_OUTPUT_IMAGES : MAX_OPENAI_OUTPUT_IMAGES
}

export function normalizeParamsForSettings(
  params: RawTaskParams,
  settings: AppSettings,
  options: { hasInputImages?: boolean } = {},
): TaskParams {
  const activeProfile = getActiveApiProfile(settings)
  const outputImageLimit = getOutputImageLimitForSettings(settings)
  const safeParams = hydrateTaskParams(params)
  const nextParams: TaskParams = {
    ...safeParams,
    size: normalizeImageSize(safeParams.size) || DEFAULT_PARAMS.size,
    n: Math.min(outputImageLimit, Math.max(1, safeParams.n || DEFAULT_PARAMS.n)),
  }

  if (activeProfile.provider === 'openai' && activeProfile.codexCli) {
    nextParams.quality = DEFAULT_PARAMS.quality
  }

  if (activeProfile.provider === 'fal') {
    if (!options.hasInputImages && nextParams.size === 'auto') nextParams.size = DEFAULT_FAL_IMAGE_SIZE
    if (nextParams.quality === 'auto') nextParams.quality = 'high'
    nextParams.moderation = DEFAULT_PARAMS.moderation
    nextParams.output_compression = DEFAULT_PARAMS.output_compression
    nextParams.transparent_output = false
  }

  if (nextParams.output_format === 'png') {
    nextParams.output_compression = DEFAULT_PARAMS.output_compression
  } else {
    nextParams.transparent_output = false
  }

  return nextParams
}

export function getChangedParams(current: TaskParams, next: TaskParams): Partial<TaskParams> {
  const patch: Partial<TaskParams> = {}
  for (const key of Object.keys(next) as Array<keyof TaskParams>) {
    if (current[key] !== next[key]) {
      ;(patch as Record<keyof TaskParams, TaskParams[keyof TaskParams]>)[key] = next[key]
    }
  }
  return patch
}
