import type { Dispatch, SetStateAction } from 'react'
import type { TaskRecord } from '../../types'

interface TaskThumbnailPanelProps {
  task: TaskRecord
  thumbSrc?: string
  onThumbnailError: () => void
  onRetryThumbnail?: () => void
  streamPreviewSrc: string
  streamPreviewLoaded: boolean
  setStreamPreviewLoaded: Dispatch<SetStateAction<boolean>>
  isServerQueued: boolean
  isFalReconnecting: boolean
  isInterrupted: boolean
  showRunningTimer: boolean
  coverRatio: string
  coverSize: string
  duration: string
}

export default function TaskThumbnailPanel({
  task,
  thumbSrc,
  onThumbnailError,
  onRetryThumbnail,
  streamPreviewSrc,
  streamPreviewLoaded,
  setStreamPreviewLoaded,
  isServerQueued,
  isFalReconnecting,
  isInterrupted,
  showRunningTimer,
  coverRatio,
  coverSize,
  duration,
}: TaskThumbnailPanelProps) {
  return (
    <div className="w-40 min-w-[10rem] h-full bg-gray-100 dark:bg-black/20 relative flex items-center justify-center overflow-hidden flex-shrink-0">
      {task.status === 'running' && streamPreviewSrc && (
        <>
          <img
            src={streamPreviewSrc}
            className={`h-full w-full object-cover ${streamPreviewLoaded ? '' : 'hidden'}`}
            alt=""
            onLoad={() => setStreamPreviewLoaded(true)}
            onError={() => setStreamPreviewLoaded(false)}
          />
          {streamPreviewLoaded && (
            <span className="absolute top-1.5 right-1.5 flex items-center gap-1 rounded bg-blue-500 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm sm:text-xs">
              预览
            </span>
          )}
        </>
      )}
      {task.status === 'running' && (!streamPreviewSrc || !streamPreviewLoaded) && (
        <div className="flex flex-col items-center gap-2" role="status">
          <svg
            className={`w-8 h-8 ${isServerQueued ? 'text-yellow-400' : 'text-blue-400 animate-spin'}`}
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
          <span className="text-xs text-gray-400 dark:text-gray-500">{task.serverStatusUnreachable ? '连接中断，正在重连…' : isServerQueued ? '排队中...' : '生成中...'}</span>
        </div>
      )}
      {task.status === 'error' && isFalReconnecting && (
        <div className="flex flex-col items-center gap-1 px-2">
          <svg
            className="w-7 h-7 text-yellow-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
            />
          </svg>
          <span className="text-xs text-yellow-500 text-center leading-tight">
            重连中
          </span>
        </div>
      )}
      {task.status === 'error' && !isFalReconnecting && (
        <div className="flex flex-col items-center gap-1 px-2">
          <svg
            className={`w-7 h-7 ${isInterrupted ? 'text-yellow-400' : 'text-red-400'}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <span className={`text-xs text-center leading-tight ${isInterrupted ? 'text-yellow-500' : 'text-red-400'}`}>
            {isInterrupted ? '已停止' : '失败'}
          </span>
        </div>
      )}
      {task.status === 'done' && thumbSrc && (
        <>
          <img
            key={thumbSrc}
            src={thumbSrc}
            onError={onThumbnailError}
            data-image-id={task.outputImages[0]}
            data-output-image-ids={task.outputImages.join(',')}
            className="saveable-image w-full h-full object-cover"
            loading="lazy"
            alt=""
          />
          {task.outputImages.length > 1 && (
            <span className="absolute bottom-1 right-1 bg-black/60 text-white text-xs px-1.5 py-0.5 rounded">
              {task.outputImages.length}
            </span>
          )}
        </>
      )}
      {task.status === 'done' && !thumbSrc && onRetryThumbnail && (
        <button
          type="button"
          className="rounded px-2 py-1 text-xs text-gray-600 hover:bg-gray-200 focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-300 dark:hover:bg-white/10"
          onClick={(event) => {
            event.stopPropagation()
            onRetryThumbnail()
          }}
        >
          图片加载失败，重试
        </button>
      )}
      {task.status === 'done' && !thumbSrc && !onRetryThumbnail && (
        <svg
          className="w-8 h-8 text-gray-300"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
          />
        </svg>
      )}
      <div className="absolute top-1.5 left-1.5 flex items-center gap-1">
        {showRunningTimer || task.status !== 'done' || !coverRatio || !coverSize ? (
          <span className="flex items-center gap-1 bg-black/50 text-white text-[10px] sm:text-xs px-1.5 py-0.5 rounded backdrop-blur-sm font-mono">
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            {duration}
          </span>
        ) : (
          <>
            <span className="bg-black/50 text-white text-[10px] sm:text-xs px-1.5 py-0.5 rounded backdrop-blur-sm font-mono">
              {coverRatio}
            </span>
            <span className="bg-black/50 text-white/90 text-[10px] sm:text-xs px-1.5 py-0.5 rounded backdrop-blur-sm font-medium">
              {coverSize}
            </span>
          </>
        )}
      </div>
    </div>
  )
}
