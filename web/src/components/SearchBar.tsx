import { clearFailedTasks, emptyTrash, useStore, type AppState } from '../store'
import { UNCATEGORIZED_CATEGORY_ID } from '../lib/categories'
import { taskMatchesFilterStatus } from '../store/tasks/taskDomain'
import Select from '../shared/ui/Select'
import { ChevronLeftIcon, FavoriteIcon, FolderIcon, SearchIcon } from '../shared/ui/icons'

export default function SearchBar() {
  const searchQuery = useStore((s) => s.searchQuery)
  const setSearchQuery = useStore((s) => s.setSearchQuery)
  const filterStatus = useStore((s) => s.filterStatus)
  const setFilterStatus = useStore((s) => s.setFilterStatus)
  const filterFavorite = useStore((s) => s.filterFavorite)
  const setFilterFavorite = useStore((s) => s.setFilterFavorite)
  const activeFavoriteCollectionId = useStore((s) => s.activeFavoriteCollectionId)
  const setActiveFavoriteCollectionId = useStore((s) => s.setActiveFavoriteCollectionId)
  const openManageFavoriteCollections = useStore((s) => s.openManageFavoriteCollections)
  const taskView = useStore((s) => s.taskView)
  const setTaskView = useStore((s) => s.setTaskView)
  const categories = useStore((s) => s.categories)
  const activeCategoryId = useStore((s) => s.activeCategoryId)
  const setActiveCategoryId = useStore((s) => s.setActiveCategoryId)
  const addCategory = useStore((s) => s.addCategory)
  const renameCategory = useStore((s) => s.renameCategory)
  const deleteCategory = useStore((s) => s.deleteCategory)
  const tasks = useStore((s) => s.tasks)
  const setConfirmDialog = useStore((s) => s.setConfirmDialog)

  const handleAddCategory = () => {
    const name = window.prompt('新分类名称')
    if (!name) return
    addCategory(name)
  }
  const activeCategory = categories.find((category) => category.id === activeCategoryId)
  const trashCount = tasks.filter((task) => task.deletedAt).length
  const failedCount = tasks.filter((task) => !task.deletedAt && taskMatchesFilterStatus(task, 'error')).length
  const inCollectionOverview = filterFavorite && !activeFavoriteCollectionId
  const handleFavoriteClick = () => {
    if (activeFavoriteCollectionId) {
      setActiveFavoriteCollectionId(null)
      return
    }
    setFilterFavorite(!filterFavorite)
  }

  return (
    <div data-no-drag-select className="mt-6 mb-4 flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <div className="flex flex-shrink-0 rounded-xl border border-gray-200 bg-white p-1 dark:border-white/[0.08] dark:bg-gray-900">
          <button
            onClick={() => setTaskView('gallery')}
            className={`rounded-lg px-3 py-1.5 text-sm transition ${taskView === 'gallery' ? 'bg-blue-500 text-white' : 'text-gray-500 hover:bg-gray-50 dark:hover:bg-white/[0.06]'}`}
          >
            画廊
          </button>
          <button
            onClick={() => setTaskView('trash')}
            className={`rounded-lg px-3 py-1.5 text-sm transition ${taskView === 'trash' ? 'bg-red-500 text-white' : 'text-gray-500 hover:bg-gray-50 dark:hover:bg-white/[0.06]'}`}
          >
            回收站
          </button>
        </div>
        <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
          <Select
            value={activeCategoryId}
            onChange={(val) => setActiveCategoryId(val)}
            options={[
              { label: '全部分类', value: 'all' },
              { label: '未分类', value: UNCATEGORIZED_CATEGORY_ID },
              ...categories.map((category) => ({ label: category.name, value: category.id })),
            ]}
            className="px-3 py-2.5 rounded-xl border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-white/[0.06] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition"
          />
        </div>
        <button
          onClick={handleAddCategory}
          className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition hover:bg-gray-50 dark:border-white/[0.08] dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-white/[0.06]"
        >
          新分类
        </button>
        {activeCategory && (
          <>
            <button
              onClick={() => {
                const name = window.prompt('重命名分类', activeCategory.name)
                if (name) renameCategory(activeCategory.id, name)
              }}
              className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition hover:bg-gray-50 dark:border-white/[0.08] dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-white/[0.06]"
            >
              重命名
            </button>
            <button
              onClick={() => {
                if (window.confirm(`删除分类「${activeCategory.name}」？分类内任务会变为未分类。`)) deleteCategory(activeCategory.id)
              }}
              className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm text-red-500 transition hover:bg-red-50 dark:border-red-500/20 dark:bg-gray-900 dark:hover:bg-red-500/10"
            >
              删除分类
            </button>
          </>
        )}
        {taskView === 'trash' && trashCount > 0 && (
          <button
            onClick={() => {
              if (window.confirm(`确定彻底删除回收站中的 ${trashCount} 条记录吗？`)) void emptyTrash()
            }}
            className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm text-red-500 transition hover:bg-red-50 dark:border-red-500/20 dark:bg-gray-900 dark:hover:bg-red-500/10"
          >
            清空回收站
          </button>
        )}
        {taskView === 'gallery' && filterStatus === 'error' && failedCount > 0 && (
          <button
            onClick={() => {
              setConfirmDialog({
                title: '清除失败记录',
                message: `确定要清除当前画廊中的 ${failedCount} 条失败记录吗？完全失败的任务会被删除，部分失败任务只会清除失败标记。`,
                confirmText: '清除失败',
                tone: 'warning',
                action: () => {
                  void clearFailedTasks()
                },
              })
            }}
            className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm text-red-500 transition hover:bg-red-50 dark:border-red-500/20 dark:bg-gray-900 dark:hover:bg-red-500/10"
          >
            清除失败
          </button>
        )}
      </div>
      <div className="flex gap-3">
      <div className="flex gap-2 flex-shrink-0 z-20">
        <button
          onClick={handleFavoriteClick}
          className={`p-2.5 rounded-xl border transition-all ${
            filterFavorite
              ? 'border-yellow-400 bg-yellow-50 dark:bg-yellow-500/10 text-yellow-500'
              : 'border-gray-200 dark:border-white/[0.08] bg-white dark:bg-gray-900 text-gray-400 hover:bg-gray-50 dark:hover:bg-white/[0.06]'
          }`}
          title={activeFavoriteCollectionId ? '返回收藏夹' : filterFavorite ? '退出收藏夹视图' : '收藏夹'}
        >
          {activeFavoriteCollectionId ? <ChevronLeftIcon className="w-5 h-5" /> : <FavoriteIcon className="w-5 h-5" filled={filterFavorite} />}
        </button>
        {inCollectionOverview && (
          <button
            onClick={openManageFavoriteCollections}
            className="p-2.5 rounded-xl border border-gray-200 bg-white text-gray-400 transition-all hover:bg-gray-50 hover:text-gray-600 dark:border-white/[0.08] dark:bg-gray-900 dark:hover:bg-white/[0.06] dark:hover:text-gray-300"
            title="管理收藏夹"
          >
            <FolderIcon className="w-5 h-5" />
          </button>
        )}
        <div className="relative w-28">
          <Select
            value={filterStatus}
            onChange={(val) => setFilterStatus(val as AppState['filterStatus'])}
            options={[
              { label: '全部状态', value: 'all' },
              { label: '已完成', value: 'done' },
              { label: '生成中', value: 'running' },
              { label: '失败', value: 'error' },
            ]}
            className="px-3 py-2.5 rounded-xl border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-white/[0.06] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition"
          />
        </div>
      </div>
      <div className="relative flex-1 z-10">
        <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-gray-500" />
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          type="text"
          placeholder={inCollectionOverview ? '搜索收藏夹名称...' : '搜索提示词、参数...'}
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition"
        />
      </div>
      </div>
    </div>
  )
}
