import { useEffect, useMemo, useRef, useState } from 'react'
import type { FavoriteCollection, TaskRecord } from '../types'
import {
  ALL_FAVORITES_COLLECTION_ID,
  ensureImageThumbnailCached,
  getTaskFavoriteCollectionIds,
  subscribeImageThumbnail,
  useStore,
} from '../store'
import { downloadImageEntriesAsZip, downloadImageIds, formatExportFileTime, sanitizeFileNamePart } from '../lib/downloadImages'
import ModalFrame from '../shared/ui/ModalFrame'
import { Checkbox } from '../shared/ui/Checkbox'
import { CloseIcon, DownloadIcon, EditIcon, FavoriteIcon, FolderIcon, PlusIcon, TrashIcon } from '../shared/ui/icons'
import { useCloseOnEscape } from '../hooks/useCloseOnEscape'
import { usePreventBackgroundScroll } from '../hooks/usePreventBackgroundScroll'

type CollectionCard = {
  id: string
  name: string
  collection?: FavoriteCollection
  tasks: TaskRecord[]
}

function getCollectionTasks(collectionId: string, tasks: TaskRecord[]) {
  const favoriteTasks = tasks.filter((task) => task.isFavorite && !task.deletedAt)
  if (collectionId === ALL_FAVORITES_COLLECTION_ID) return favoriteTasks
  return favoriteTasks.filter((task) => getTaskFavoriteCollectionIds(task).includes(collectionId))
}

function latestCoverTask(tasks: TaskRecord[]) {
  return [...tasks]
    .filter((task) => task.outputImages?.length)
    .sort((a, b) => b.createdAt - a.createdAt)[0]
}

function CoverThumbnail({ task }: { task?: TaskRecord }) {
  const imageId = task?.outputImages?.[0]
  const [src, setSrc] = useState('')

  useEffect(() => {
    setSrc('')
    if (!imageId) return
    let cancelled = false
    const unsubscribe = subscribeImageThumbnail(imageId, (thumbnail) => {
      if (!cancelled) setSrc(thumbnail.dataUrl)
    })
    ensureImageThumbnailCached(imageId).then((thumbnail) => {
      if (!cancelled && thumbnail) setSrc(thumbnail.dataUrl)
    }).catch(() => {
      if (!cancelled) setSrc('')
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [imageId])

  if (src) return <img src={src} className="h-full w-full object-cover" alt="" />
  return (
    <div className="flex h-full w-full items-center justify-center bg-gray-100 text-gray-300 dark:bg-white/[0.04] dark:text-gray-600">
      <FavoriteIcon className="h-9 w-9" />
    </div>
  )
}

function createTaskZipEntries(tasks: TaskRecord[]) {
  return tasks.flatMap((task, taskIndex) =>
    (task.outputImages || []).map((imageId, imageIndex) => ({
      imageId,
      fileName: `${String(taskIndex + 1).padStart(2, '0')}-${sanitizeFileNamePart(task.prompt || 'image')}-${String(imageIndex + 1).padStart(2, '0')}`,
    })),
  )
}

function CollectionOverviewCard({
  card,
  isDefault,
  onOpen,
  onDownload,
  onRename,
  onDelete,
  onSetDefault,
}: {
  card: CollectionCard
  isDefault: boolean
  onOpen: () => void
  onDownload: () => void
  onRename: () => void
  onDelete: () => void
  onSetDefault: () => void
}) {
  const isVirtualAll = card.id === ALL_FAVORITES_COLLECTION_ID
  const imageCount = card.tasks.reduce((count, task) => count + (task.outputImages?.length ?? 0), 0)
  return (
    <div className="group rounded-lg border border-gray-200 bg-white transition hover:border-yellow-300 hover:shadow-sm dark:border-white/[0.08] dark:bg-gray-900 dark:hover:border-yellow-500/50">
      <button type="button" onClick={onOpen} className="block w-full text-left">
        <div className="aspect-[4/3] overflow-hidden rounded-t-lg">
          <CoverThumbnail task={latestCoverTask(card.tasks)} />
        </div>
        <div className="p-3">
          <div className="flex items-center gap-2">
            <FolderIcon className="h-4 w-4 shrink-0 text-yellow-500" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800 dark:text-gray-100" title={card.name}>{card.name}</span>
            {isDefault && <span className="rounded bg-yellow-50 px-1.5 py-0.5 text-[11px] text-yellow-600 dark:bg-yellow-500/10 dark:text-yellow-300">默认</span>}
          </div>
          <div className="mt-1 text-xs text-gray-400 dark:text-gray-500">
            {card.tasks.length} 条记录 · {imageCount} 张图片
          </div>
        </div>
      </button>
      <div className="flex items-center justify-end gap-1 border-t border-gray-100 px-2 py-1.5 dark:border-white/[0.06]">
        <button type="button" onClick={onDownload} disabled={imageCount === 0} className="rounded-md p-1.5 text-gray-400 transition hover:bg-green-50 hover:text-green-500 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-green-500/10" title="下载收藏夹">
          <DownloadIcon className="h-4 w-4" />
        </button>
        {!isVirtualAll && (
          <>
            <button type="button" onClick={onSetDefault} className="rounded-md p-1.5 text-gray-400 transition hover:bg-yellow-50 hover:text-yellow-500 dark:hover:bg-yellow-500/10" title={isDefault ? '取消默认收藏夹' : '设为默认收藏夹'}>
              <FavoriteIcon filled={isDefault} className="h-4 w-4" />
            </button>
            <button type="button" onClick={onRename} className="rounded-md p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/[0.08] dark:hover:text-gray-200" title="重命名">
              <EditIcon className="h-4 w-4" />
            </button>
            <button type="button" onClick={onDelete} className="rounded-md p-1.5 text-gray-400 transition hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10" title="删除收藏夹">
              <TrashIcon className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    </div>
  )
}

export function FavoriteCollectionsView() {
  const tasks = useStore((s) => s.tasks)
  const searchQuery = useStore((s) => s.searchQuery)
  const favoriteCollections = useStore((s) => s.favoriteCollections)
  const defaultFavoriteCollectionId = useStore((s) => s.defaultFavoriteCollectionId)
  const setDefaultFavoriteCollectionId = useStore((s) => s.setDefaultFavoriteCollectionId)
  const setActiveFavoriteCollectionId = useStore((s) => s.setActiveFavoriteCollectionId)
  const createFavoriteCollection = useStore((s) => s.createFavoriteCollection)
  const renameFavoriteCollection = useStore((s) => s.renameFavoriteCollection)
  const deleteFavoriteCollection = useStore((s) => s.deleteFavoriteCollection)
  const showToast = useStore((s) => s.showToast)
  const setConfirmDialog = useStore((s) => s.setConfirmDialog)
  const openManageFavoriteCollections = useStore((s) => s.openManageFavoriteCollections)
  const zipDownloadRoutes = useStore((s) => s.settings.zipDownloadRoutes)

  const cards = useMemo<CollectionCard[]>(() => {
    const allTasks = getCollectionTasks(ALL_FAVORITES_COLLECTION_ID, tasks)
    return [
      { id: ALL_FAVORITES_COLLECTION_ID, name: '全部收藏', tasks: allTasks },
      ...favoriteCollections.map((collection) => ({
        id: collection.id,
        name: collection.name,
        collection,
        tasks: getCollectionTasks(collection.id, tasks),
      })),
    ]
  }, [favoriteCollections, tasks])

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return cards
    return cards.filter((card) => card.name.toLowerCase().includes(q))
  }, [cards, searchQuery])

  const handleCreate = () => {
    const name = window.prompt('新收藏夹名称')
    if (!name) return
    createFavoriteCollection(name)
  }

  const handleDownload = async (card: CollectionCard) => {
    const entries = createTaskZipEntries(card.tasks)
    if (entries.length === 0) {
      showToast('收藏夹没有可下载的图片', 'info')
      return
    }
    const timeStr = formatExportFileTime(new Date())
    const fileNameBase = `${card.id === ALL_FAVORITES_COLLECTION_ID ? 'favorites-all' : `favorites-${card.name}`}-${timeStr}`
    const result = zipDownloadRoutes.includes('favorite-collection-selection')
      ? await downloadImageEntriesAsZip(entries, fileNameBase)
      : await downloadImageIds(entries.map((entry) => entry.imageId), fileNameBase)
    if (result.successCount === 0) showToast('下载失败', 'error')
    else if (result.failCount > 0) showToast(`部分下载失败：成功 ${result.successCount}，失败 ${result.failCount}`, 'error')
    else showToast(`下载成功：${result.successCount} 张图片`, 'success')
  }

  return (
    <div data-favorite-collections-root className="relative min-h-[50vh] pb-10">
      <div data-no-drag-select className="mb-4 flex items-center justify-between gap-3">
        <div className="text-sm text-gray-500 dark:text-gray-400">
          {cards[0]?.tasks.length ?? 0} 条收藏记录
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={openManageFavoriteCollections} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition hover:bg-gray-50 dark:border-white/[0.08] dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-white/[0.06]">
            管理收藏夹
          </button>
          <button type="button" onClick={handleCreate} className="inline-flex items-center gap-1.5 rounded-lg bg-yellow-500 px-3 py-2 text-sm text-white transition hover:bg-yellow-600">
            <PlusIcon className="h-4 w-4" />
            新收藏夹
          </button>
        </div>
      </div>
      {filteredCards.length === 0 ? (
        <div className="py-20 text-center text-sm text-gray-400 dark:text-gray-500">没有找到匹配的收藏夹</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredCards.map((card) => (
            <CollectionOverviewCard
              key={card.id}
              card={card}
              isDefault={card.id === defaultFavoriteCollectionId}
              onOpen={() => setActiveFavoriteCollectionId(card.id)}
              onDownload={() => { void handleDownload(card) }}
              onRename={() => {
                if (!card.collection) return
                const name = window.prompt('重命名收藏夹', card.collection.name)
                if (name) renameFavoriteCollection(card.collection.id, name)
              }}
              onDelete={() => {
                if (!card.collection) return
                setConfirmDialog({
                  title: '删除收藏夹',
                  message: `确定要删除收藏夹「${card.collection.name}」吗？记录本身不会被删除。`,
                  action: () => { void deleteFavoriteCollection(card.collection!.id) },
                })
              }}
              onSetDefault={() => setDefaultFavoriteCollectionId(card.id === defaultFavoriteCollectionId ? null : card.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function getInitialCheckedCollectionIds(tasks: TaskRecord[], defaultFavoriteCollectionId: string | null) {
  if (!tasks.length) return defaultFavoriteCollectionId ? [defaultFavoriteCollectionId] : []
  const idSets = tasks.map((task) => new Set(getTaskFavoriteCollectionIds(task)))
  const first = Array.from(idSets[0])
  const same = idSets.every((ids) => ids.size === first.length && first.every((id) => ids.has(id)))
  if (same && first.length > 0) return first
  const union = Array.from(new Set(idSets.flatMap((ids) => Array.from(ids))))
  return union.length > 0 ? union : defaultFavoriteCollectionId ? [defaultFavoriteCollectionId] : []
}

export function FavoriteCollectionPickerModal() {
  const taskIds = useStore((s) => s.favoritePickerTaskIds)
  const close = useStore((s) => s.closeFavoritePicker)
  const tasks = useStore((s) => s.tasks)
  const collections = useStore((s) => s.favoriteCollections)
  const defaultFavoriteCollectionId = useStore((s) => s.defaultFavoriteCollectionId)
  const createFavoriteCollection = useStore((s) => s.createFavoriteCollection)
  const updateTasksFavoriteCollections = useStore((s) => s.updateTasksFavoriteCollections)
  const openManageFavoriteCollections = useStore((s) => s.openManageFavoriteCollections)
  const [checkedIds, setCheckedIds] = useState<string[]>([])
  const panelRef = useRef<HTMLDivElement>(null)

  const selectedTasks = useMemo(() => tasks.filter((task) => taskIds?.includes(task.id)), [taskIds, tasks])

  useEffect(() => {
    if (!taskIds) return
    setCheckedIds(getInitialCheckedCollectionIds(selectedTasks, defaultFavoriteCollectionId))
  }, [defaultFavoriteCollectionId, selectedTasks, taskIds])

  useCloseOnEscape(Boolean(taskIds), close)
  usePreventBackgroundScroll(Boolean(taskIds), panelRef)

  if (!taskIds) return null

  const toggleChecked = (id: string, checked: boolean) => {
    setCheckedIds((current) => checked ? Array.from(new Set([...current, id])) : current.filter((item) => item !== id))
  }

  const handleCreate = () => {
    const name = window.prompt('新收藏夹名称')
    if (!name) return
    const id = createFavoriteCollection(name)
    if (id) toggleChecked(id, true)
  }

  const handleSave = () => {
    void updateTasksFavoriteCollections(taskIds, checkedIds).then(close)
  }

  return (
    <ModalFrame
      panelRef={panelRef}
      onClose={close}
      panelClassName="w-full max-w-md overflow-hidden rounded-2xl border border-white/50 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-gray-900"
      dataNoDragSelect
    >
      <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-white/[0.08]">
        <div>
          <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">收藏夹</h2>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">为 {taskIds.length} 条记录选择归属</p>
        </div>
        <button type="button" onClick={close} className="rounded-full p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/[0.08] dark:hover:text-gray-200">
          <CloseIcon className="h-5 w-5" />
        </button>
      </div>
      <div className="max-h-[55vh] overflow-y-auto p-3">
        {collections.map((collection) => (
          <label key={collection.id} className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-2.5 transition hover:bg-gray-50 dark:hover:bg-white/[0.05]">
            <Checkbox
              checked={checkedIds.includes(collection.id)}
              onChange={(checked) => toggleChecked(collection.id, checked)}
              label={collection.name}
            />
            {collection.id === defaultFavoriteCollectionId && <span className="rounded bg-yellow-50 px-1.5 py-0.5 text-[11px] text-yellow-600 dark:bg-yellow-500/10 dark:text-yellow-300">默认</span>}
          </label>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-gray-100 px-5 py-4 dark:border-white/[0.08]">
        <div className="flex gap-2">
          <button type="button" onClick={handleCreate} className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-600 transition hover:bg-gray-50 dark:border-white/[0.08] dark:text-gray-300 dark:hover:bg-white/[0.06]">新建</button>
          <button type="button" onClick={openManageFavoriteCollections} className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-600 transition hover:bg-gray-50 dark:border-white/[0.08] dark:text-gray-300 dark:hover:bg-white/[0.06]">管理</button>
        </div>
        <button type="button" onClick={handleSave} className="rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-600">保存</button>
      </div>
    </ModalFrame>
  )
}

export function ManageFavoriteCollectionsModal() {
  const open = useStore((s) => s.manageFavoriteCollectionsOpen)
  const close = useStore((s) => s.closeManageFavoriteCollections)
  const collections = useStore((s) => s.favoriteCollections)
  const defaultFavoriteCollectionId = useStore((s) => s.defaultFavoriteCollectionId)
  const setDefaultFavoriteCollectionId = useStore((s) => s.setDefaultFavoriteCollectionId)
  const createFavoriteCollection = useStore((s) => s.createFavoriteCollection)
  const renameFavoriteCollection = useStore((s) => s.renameFavoriteCollection)
  const deleteFavoriteCollection = useStore((s) => s.deleteFavoriteCollection)
  const setConfirmDialog = useStore((s) => s.setConfirmDialog)
  const panelRef = useRef<HTMLDivElement>(null)

  useCloseOnEscape(open, close)
  usePreventBackgroundScroll(open, panelRef)

  if (!open) return null

  return (
    <ModalFrame
      panelRef={panelRef}
      onClose={close}
      panelClassName="w-full max-w-lg overflow-hidden rounded-2xl border border-white/50 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-gray-900"
      dataNoDragSelect
    >
      <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-white/[0.08]">
        <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">管理收藏夹</h2>
        <button type="button" onClick={close} className="rounded-full p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/[0.08] dark:hover:text-gray-200">
          <CloseIcon className="h-5 w-5" />
        </button>
      </div>
      <div className="max-h-[58vh] overflow-y-auto p-3">
        {collections.map((collection) => {
          const isDefault = collection.id === defaultFavoriteCollectionId
          return (
            <div key={collection.id} className="flex items-center gap-2 rounded-lg px-2 py-2.5 hover:bg-gray-50 dark:hover:bg-white/[0.05]">
              <FolderIcon className="h-4 w-4 shrink-0 text-yellow-500" />
              <span className="min-w-0 flex-1 truncate text-sm text-gray-700 dark:text-gray-200" title={collection.name}>{collection.name}</span>
              <button type="button" onClick={() => setDefaultFavoriteCollectionId(isDefault ? null : collection.id)} className={`rounded-md p-1.5 transition ${isDefault ? 'text-yellow-500 hover:bg-yellow-50 dark:hover:bg-yellow-500/10' : 'text-gray-400 hover:bg-yellow-50 hover:text-yellow-500 dark:hover:bg-yellow-500/10'}`} title={isDefault ? '取消默认收藏夹' : '设为默认收藏夹'}>
                <FavoriteIcon filled={isDefault} className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => {
                const name = window.prompt('重命名收藏夹', collection.name)
                if (name) renameFavoriteCollection(collection.id, name)
              }} className="rounded-md p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/[0.08] dark:hover:text-gray-200" title="重命名">
                <EditIcon className="h-4 w-4" />
              </button>
              <button type="button" disabled={collections.length <= 1} onClick={() => setConfirmDialog({
                title: '删除收藏夹',
                message: `确定要删除收藏夹「${collection.name}」吗？记录本身不会被删除。`,
                action: () => { void deleteFavoriteCollection(collection.id) },
              })} className="rounded-md p-1.5 text-gray-400 transition hover:bg-red-50 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-red-500/10" title={collections.length <= 1 ? '至少保留一个收藏夹' : '删除'}>
                <TrashIcon className="h-4 w-4" />
              </button>
            </div>
          )
        })}
      </div>
      <div className="flex justify-between border-t border-gray-100 px-5 py-4 dark:border-white/[0.08]">
        <button type="button" onClick={() => {
          const name = window.prompt('新收藏夹名称')
          if (name) createFavoriteCollection(name)
        }} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-600 transition hover:bg-gray-50 dark:border-white/[0.08] dark:text-gray-300 dark:hover:bg-white/[0.06]">
          <PlusIcon className="h-4 w-4" />
          新收藏夹
        </button>
        <button type="button" onClick={close} className="rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-600">完成</button>
      </div>
    </ModalFrame>
  )
}
