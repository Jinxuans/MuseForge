import { useEffect, useState, useRef } from 'react'
import type { TaskRecord } from '../types'
import { canCancelQueuedServerTask, useStore, ensureImageCached, ensureImageThumbnailCached, subscribeImageThumbnail } from '../store'
import { formatImageRatio } from '../lib/size'
import { isAgentTaskPromptPending } from '../lib/taskPromptDisplay'
import TaskActionStrip from './taskCard/TaskActionStrip'
import TaskMetaTags from './taskCard/TaskMetaTags'
import TaskThumbnailPanel from './taskCard/TaskThumbnailPanel'
import { formatTaskDuration } from './taskCard/taskCardHelpers'

interface Props {
  task: TaskRecord
  onReuse: () => void
  onEditOutputs: () => void
  onDelete: () => void
  onClick: (e: React.MouseEvent | React.TouchEvent) => void
  isSelected?: boolean
  disableSwipe?: boolean
}

export default function TaskCard({
  task,
  onReuse,
  onEditOutputs,
  onDelete,
  onClick,
  isSelected,
  disableSwipe,
}: Props) {
  const [localCover, setLocalCover] = useState<{
    imageId: string
    dataUrl?: string
    width?: number
    height?: number
  }>()
  const [failedLocalCover, setFailedLocalCover] = useState<string>()
  const [remoteCoverRequest, setRemoteCoverRequest] = useState<{
    url: string
    src?: string
    failed?: boolean
  }>()
  const [now, setNow] = useState(Date.now())
  const [isSwiping, setIsSwiping] = useState(false)
  const [swipeStartedSelected, setSwipeStartedSelected] = useState(false)
  const [swipeActionActive, setSwipeActionActive] = useState(false)
  const [swipeDirection, setSwipeDirection] = useState<-1 | 0 | 1>(0)
  const [streamPreviewLoaded, setStreamPreviewLoaded] = useState(false)
  const toggleTaskSelection = useStore((s) => s.toggleTaskSelection)
  const setShareToSquareTarget = useStore((s) => s.setShareToSquareTarget)
  const settings = useStore((s) => s.settings)
  const streamPreviewSrc = useStore((s) => s.streamPreviews[task.id] || '')
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const swipeResetTimerRef = useRef<number | null>(null)
  const suppressClickUntilRef = useRef(0)
  const horizontalSwipeRef = useRef(false)
  const swipeDirectionRef = useRef<-1 | 0 | 1>(0)
  const swipeActionActiveRef = useRef(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const swipeOffsetRef = useRef(0)
  const pendingSwipeOffsetRef = useRef(0)
  const swipeFrameRef = useRef<number | null>(null)

  const updateSwipeDirection = (nextDirection: -1 | 0 | 1) => {
    if (swipeDirectionRef.current === nextDirection) return
    swipeDirectionRef.current = nextDirection
    setSwipeDirection(nextDirection)
  }

  const updateSwipeActionActive = (nextActive: boolean) => {
    if (swipeActionActiveRef.current === nextActive) return
    swipeActionActiveRef.current = nextActive
    setSwipeActionActive(nextActive)
  }

  const applySwipeOffset = (offset: number) => {
    swipeOffsetRef.current = offset
    if (cardRef.current) {
      cardRef.current.style.transform = offset ? `translateX(${offset}px)` : ''
    }
  }

  const cancelSwipeFrame = () => {
    if (swipeFrameRef.current != null) {
      window.cancelAnimationFrame(swipeFrameRef.current)
      swipeFrameRef.current = null
    }
  }

  const scheduleSwipeOffset = (offset: number) => {
    if (swipeFrameRef.current == null && swipeOffsetRef.current === offset) return
    pendingSwipeOffsetRef.current = offset
    if (swipeFrameRef.current != null) return
    swipeFrameRef.current = window.requestAnimationFrame(() => {
      swipeFrameRef.current = null
      applySwipeOffset(pendingSwipeOffsetRef.current)
    })
  }

  const isTagScrollTarget = (target: EventTarget | null) => {
    return target instanceof Element && Boolean(target.closest('[data-tag-scroll-area]'))
  }

  const handleTouchStart = (e: React.TouchEvent) => {
    if (disableSwipe || isTagScrollTarget(e.target)) {
      touchStartRef.current = null
      horizontalSwipeRef.current = false
      setIsSwiping(false)
      cancelSwipeFrame()
      applySwipeOffset(0)
      updateSwipeDirection(0)
      updateSwipeActionActive(false)
      return
    }

    if (swipeResetTimerRef.current != null) {
      window.clearTimeout(swipeResetTimerRef.current)
      swipeResetTimerRef.current = null
    }
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    horizontalSwipeRef.current = false
    setSwipeStartedSelected(Boolean(isSelected))
    updateSwipeActionActive(false)
    updateSwipeDirection(0)
    cancelSwipeFrame()
    applySwipeOffset(0)
    setIsSwiping(true)
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    if (isTagScrollTarget(e.target)) return
    if (!touchStartRef.current) return
    const deltaX = e.touches[0].clientX - touchStartRef.current.x
    const deltaY = e.touches[0].clientY - touchStartRef.current.y
    
    // 如果主要是水平滑动
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 10) {
      horizontalSwipeRef.current = true
      e.preventDefault()
      // 限制滑动距离，例如最大 60px
      const boundedOffset = Math.max(-60, Math.min(60, deltaX))
      const nextDirection = boundedOffset > 0 ? 1 : boundedOffset < 0 ? -1 : 0
      const nextActionActive = Math.abs(deltaX) >= 40
      scheduleSwipeOffset(boundedOffset)
      updateSwipeDirection(nextDirection)
      updateSwipeActionActive(nextActionActive)
    }
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (isTagScrollTarget(e.target)) {
      touchStartRef.current = null
      horizontalSwipeRef.current = false
      setIsSwiping(false)
      cancelSwipeFrame()
      updateSwipeDirection(0)
      updateSwipeActionActive(false)
      return
    }

    setIsSwiping(false)
    cancelSwipeFrame()
    updateSwipeDirection(0)
    
    if (!touchStartRef.current) return
    const deltaX = e.changedTouches[0].clientX - touchStartRef.current.x
    touchStartRef.current = null
    const isSwipeAction = horizontalSwipeRef.current && Math.abs(deltaX) > 40
    horizontalSwipeRef.current = false
    updateSwipeActionActive(isSwipeAction)
    swipeResetTimerRef.current = window.setTimeout(() => {
      updateSwipeActionActive(false)
      swipeResetTimerRef.current = null
    }, 220)

    // 如果是水平滑动，且垂直偏移较小，认为是滑动选择
    if (isSwipeAction) {
      suppressClickUntilRef.current = Date.now() + 350
      e.preventDefault()
      e.stopPropagation()
      toggleTaskSelection(task.id)
    }
  }

  const handleTouchCancel = () => {
    touchStartRef.current = null
    horizontalSwipeRef.current = false
    setIsSwiping(false)
    cancelSwipeFrame()
    updateSwipeDirection(0)
    updateSwipeActionActive(false)
  }

  useEffect(() => () => {
    if (swipeResetTimerRef.current != null) {
      window.clearTimeout(swipeResetTimerRef.current)
    }
    cancelSwipeFrame()
  }, [])

  useEffect(() => {
    if (!isSwiping) {
      applySwipeOffset(0)
    }
  }, [isSwiping])

  useEffect(() => {
    setStreamPreviewLoaded(false)
  }, [streamPreviewSrc, task.id])

  // 定时更新运行中任务的计时
  useEffect(() => {
    if (task.status !== 'running' && !(task.status === 'error' && (task.falRecoverable || task.customRecoverable))) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    setNow(Date.now())
    return () => clearInterval(id)
  }, [task.customRecoverable, task.falRecoverable, task.status])

  const coverImageId = task.outputImages?.[0]
  const serverCoverUrl = task.serverOutputAssetIds?.length ? task.rawImageUrls?.[0] : undefined

  useEffect(() => {
    if (!coverImageId) return

    let cancelled = false
    let hasThumbnail = false
    const applyThumbnail = (thumbnail: { dataUrl: string; width?: number; height?: number }) => {
      if (cancelled) return
      hasThumbnail = true
      setLocalCover({ imageId: coverImageId, ...thumbnail })
    }

    const unsubscribe = subscribeImageThumbnail(coverImageId, applyThumbnail)
    async function loadLocalCover(imageId: string) {
      const thumbnail = await ensureImageThumbnailCached(imageId).catch(() => undefined)
      if (cancelled || hasThumbnail) return
      if (thumbnail) {
        applyThumbnail(thumbnail)
        return
      }

      const dataUrl = await ensureImageCached(imageId).catch(() => undefined)
      if (!cancelled && !hasThumbnail) setLocalCover({ imageId, dataUrl })
    }

    void loadLocalCover(coverImageId)
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [coverImageId])

  const currentLocalCover = localCover?.imageId === coverImageId ? localCover : undefined
  const localCoverSrc = currentLocalCover?.dataUrl
  const useLocalCover = Boolean(localCoverSrc && localCoverSrc !== failedLocalCover)
  const remoteRequest = remoteCoverRequest?.url === serverCoverUrl ? remoteCoverRequest : undefined
  const canShowRemoteCover = (!coverImageId || currentLocalCover) && !remoteRequest?.failed
  const remoteCoverSrc = canShowRemoteCover ? remoteRequest?.src ?? serverCoverUrl : undefined
  const thumbSrc = useLocalCover ? localCoverSrc : remoteCoverSrc

  const coverWidth = useLocalCover ? currentLocalCover?.width : undefined
  const coverHeight = useLocalCover ? currentLocalCover?.height : undefined
  const coverRatio = coverWidth && coverHeight ? formatImageRatio(coverWidth, coverHeight) : ''
  const coverSize = coverWidth && coverHeight ? [coverWidth, coverHeight].join('×') : ''

  const handleThumbnailError = () => {
    if (useLocalCover) {
      setFailedLocalCover(localCoverSrc)
    } else if (serverCoverUrl) {
      setRemoteCoverRequest({ ...remoteRequest, url: serverCoverUrl, failed: true })
    }
  }

  const retryThumbnail = () => {
    if (!serverCoverUrl) return
    let src = serverCoverUrl
    try {
      const retryUrl = new URL(serverCoverUrl, window.location.origin)
      if (retryUrl.origin === window.location.origin && retryUrl.pathname.startsWith('/files/')) {
        retryUrl.searchParams.set('thumbnail_retry', String(Date.now()))
        src = retryUrl.href
      }
    } catch {
      // Retry the original URL if it cannot be resolved here.
    }
    setRemoteCoverRequest({ url: serverCoverUrl, src })
  }

  const duration = formatTaskDuration(task, now)
  const showSwipeAction = swipeActionActive
  const isFalReconnecting = task.status === 'error' && Boolean(task.falRecoverable)
  const isCustomReconnecting = task.status === 'error' && Boolean(task.customRecoverable)
  const isServerQueued = task.status === 'running' && task.serverTaskStatus === 'queued'
  const showRunningTimer = task.status === 'running' || isFalReconnecting || isCustomReconnecting
  const swipeBgClass = showSwipeAction
    ? swipeStartedSelected
      ? 'bg-gray-500 dark:bg-gray-600'
      : 'bg-blue-500'
    : 'bg-gray-200 dark:bg-gray-700'

  const showPendingPrompt = isAgentTaskPromptPending(task)
  const isInterrupted = task.status === 'error' && task.error === '已停止生成。'
  const showCancelQueued = canCancelQueuedServerTask(task)

  return (
    <div className="relative rounded-xl">
      {/* 侧滑底图 */}
      <div
        className={`absolute inset-0 rounded-xl flex items-center transition-opacity duration-200 pointer-events-none ${
          isSwiping || swipeDirection !== 0 || swipeActionActive ? 'opacity-100' : 'opacity-0'
        } ${swipeBgClass} ${
          swipeDirection > 0 ? 'justify-start pl-6' : 'justify-end pr-6'
        }`}
      >
        <svg className={`w-8 h-8 transition-transform duration-150 ${showSwipeAction ? 'scale-110 text-white' : 'scale-90 text-white/60'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          {swipeStartedSelected && showSwipeAction ? (
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          ) : (
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
          )}
        </svg>
      </div>

      <div
        ref={cardRef}
        className={`relative bg-white dark:bg-gray-900 rounded-xl border overflow-hidden cursor-pointer touch-pan-y will-change-transform duration-200 hover:shadow-lg dark:hover:bg-gray-800/80 ${
          isSwiping ? '!bg-white dark:!bg-gray-900' : ''
        } ${
          !isSwiping ? 'transition-[box-shadow,border-color,background-color,transform]' : 'transition-[box-shadow,border-color,background-color]'
        } ${
          task.status === 'running'
            ? 'border-blue-400 generating'
            : isSelected
            ? 'border-blue-500 shadow-md ring-2 ring-blue-500/50'
            : 'border-gray-200 dark:border-white/[0.08] hover:border-gray-300 dark:hover:border-white/[0.18]'
        }`}
        onClick={(e) => {
          if (Date.now() < suppressClickUntilRef.current) {
            e.preventDefault()
            e.stopPropagation()
            return
          }
          onClick(e)
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        draggable={task.status === 'done' && task.outputImages?.length > 0}
        onDragStart={(e) => {
          if (task.status !== 'done' || !task.outputImages?.length) return;
          const imageIds = task.outputImages;
          e.dataTransfer.setData('text/plain', `agent-images:${imageIds.join(',')}`);
          e.dataTransfer.effectAllowed = 'copy';
          // Optionally set drag image if we have thumbSrc
          if (thumbSrc) {
            const preview = document.createElement('div');
            preview.style.cssText = 'position:fixed;left:-1000px;top:-1000px;width:100px;height:100px;border-radius:12px;overflow:hidden;box-shadow:0 4px 12px rgba(0,0,0,0.25);';
            const previewImg = document.createElement('img');
            previewImg.src = thumbSrc;
            previewImg.style.cssText = 'width:100px;height:100px;object-fit:cover;display:block;';
            preview.appendChild(previewImg);
            document.body.appendChild(preview);
            e.dataTransfer.setDragImage(preview, 50, 50);
            setTimeout(() => preview.remove(), 0);
          }
        }}
      >
        {/* 选中时的角标 */}
      {isSelected && (
        <div className="absolute top-2 right-2 z-10 w-5 h-5 bg-blue-500 rounded-full flex items-center justify-center shadow-sm">
          <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
          </svg>
        </div>
      )}
      <div className="flex h-40">
        <TaskThumbnailPanel
          task={task}
          thumbSrc={thumbSrc}
          onThumbnailError={handleThumbnailError}
          onRetryThumbnail={remoteRequest?.failed ? retryThumbnail : undefined}
          streamPreviewSrc={streamPreviewSrc}
          streamPreviewLoaded={streamPreviewLoaded}
          setStreamPreviewLoaded={setStreamPreviewLoaded}
          isServerQueued={isServerQueued}
          isFalReconnecting={isFalReconnecting}
          isInterrupted={isInterrupted}
          showRunningTimer={showRunningTimer}
          coverRatio={coverRatio}
          coverSize={coverSize}
          duration={duration}
        />

        {/* 右侧信息区域 */}
        <div className="flex-1 p-3 flex flex-col min-w-0">
          <div className="flex-1 min-h-0 mb-2 overflow-hidden">
            {showPendingPrompt ? (
              <div className="leading-relaxed">
                <p className="text-sm text-gray-700 dark:text-gray-300">正在生成……</p>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">输入内容将在响应完成时接收</p>
              </div>
            ) : (
              <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed line-clamp-3">
                {task.prompt || '(无提示词)'}
              </p>
            )}
          </div>
          <div className="mt-auto flex flex-col gap-1.5">
            {/* 参数与信息：横向滚动 */}
            <TaskMetaTags task={task} />
            <TaskActionStrip
              task={task}
              showCancelQueued={showCancelQueued}
              isFalReconnecting={isFalReconnecting}
              alwaysShowRetryButton={Boolean(settings.alwaysShowRetryButton)}
              onReuse={onReuse}
              onEditOutputs={onEditOutputs}
              onDelete={onDelete}
              onShareToSquare={() => setShareToSquareTarget({ kind: 'task', taskId: task.id })}
            />
          </div>
        </div>
      </div>
      </div>
    </div>
  )
}
