import type { StateCreator } from 'zustand'
import { dismissAllTooltips } from '../../lib/tooltipDismiss'
import type { TaskRecord } from '../../types'
import type { AppState } from '../appState'
import { createPromptLibraryVisibilityState, createSquareShareTargetState } from '../simpleActionDomain'
import { genId } from '../shared'
import { clearTaskCategory, renameTaskCategory } from '../tasks/taskDomain'
import {
  addCategoryToList,
  addPromptLibraryItem,
  applyFavoriteCollectionIdsToTask,
  createCategoryListItem,
  createDefaultFavoriteCollection,
  createFavoriteCollectionListItem,
  createPromptLibraryItem,
  deleteCategoryFromList,
  deletePromptLibraryItemFromList,
  ensureDefaultFavoriteCollection,
  getTaskFavoriteCollectionIds,
  getActiveCategoryAfterDelete,
  normalizeFavoriteCollections,
  normalizeFavoriteCollectionIds,
  normalizeTaskFavoriteState,
  renameCategoryInList,
  resolveDefaultFavoriteCollectionId,
  updatePromptLibraryItemInList,
} from './userCollectionNormalizers'

type StoreSet = Parameters<StateCreator<AppState>>[0]
type StoreGet = Parameters<StateCreator<AppState>>[1]

type CollectionSlice = Pick<
  AppState,
  | 'categories'
  | 'activeCategoryId'
  | 'setActiveCategoryId'
  | 'addCategory'
  | 'renameCategory'
  | 'deleteCategory'
  | 'favoriteCollections'
  | 'setFavoriteCollections'
  | 'defaultFavoriteCollectionId'
  | 'setDefaultFavoriteCollectionId'
  | 'activeFavoriteCollectionId'
  | 'setActiveFavoriteCollectionId'
  | 'favoritePickerTaskIds'
  | 'openFavoritePicker'
  | 'closeFavoritePicker'
  | 'manageFavoriteCollectionsOpen'
  | 'openManageFavoriteCollections'
  | 'closeManageFavoriteCollections'
  | 'selectedFavoriteCollectionIds'
  | 'setSelectedFavoriteCollectionIds'
  | 'toggleFavoriteCollectionSelection'
  | 'clearFavoriteCollectionSelection'
  | 'createFavoriteCollection'
  | 'renameFavoriteCollection'
  | 'deleteFavoriteCollection'
  | 'updateTasksFavoriteCollections'
  | 'promptLibrary'
  | 'showPromptLibrary'
  | 'setShowPromptLibrary'
  | 'savePromptToLibrary'
  | 'updatePromptLibraryItem'
  | 'deletePromptLibraryItem'
  | 'shareToSquareTarget'
  | 'setShareToSquareTarget'
>

type CollectionSliceDeps = {
  putTask: (task: TaskRecord) => Promise<unknown>
}

export function createCollectionSlice(set: StoreSet, get: StoreGet, deps: CollectionSliceDeps): CollectionSlice {
  return {
    categories: [],
    activeCategoryId: 'all',
    setActiveCategoryId: (activeCategoryId) => set({ activeCategoryId, selectedTaskIds: [] }),
    addCategory: (name) => {
      const category = createCategoryListItem(genId(), name)
      if (!category) return null
      set((state) => ({
        categories: addCategoryToList(state.categories, category),
        activeCategoryId: category.id,
      }))
      return category.id
    },
    renameCategory: (id, name) => {
      const trimmed = name.trim()
      if (!trimmed) return
      set((state) => ({
        categories: renameCategoryInList(state.categories, id, trimmed),
        tasks: renameTaskCategory(state.tasks, id, trimmed),
      }))
      for (const task of get().tasks.filter((item) => item.categoryId === id)) void deps.putTask(task)
    },
    deleteCategory: (id) => {
      set((state) => ({
        categories: deleteCategoryFromList(state.categories, id),
        activeCategoryId: getActiveCategoryAfterDelete(state.activeCategoryId, id),
        tasks: clearTaskCategory(state.tasks, id),
      }))
      for (const task of get().tasks.filter((item) => item.categoryId == null && item.categoryName == null)) void deps.putTask(task)
    },

    favoriteCollections: [createDefaultFavoriteCollection()],
    setFavoriteCollections: (collections) => set((state) => {
      const nextCollections = normalizeFavoriteCollections(collections)
      const defaultFavoriteCollectionId = resolveDefaultFavoriteCollectionId(nextCollections, state.defaultFavoriteCollectionId)
      return {
        favoriteCollections: nextCollections,
        defaultFavoriteCollectionId,
        tasks: state.tasks.map((task) => normalizeTaskFavoriteState(task, nextCollections, defaultFavoriteCollectionId)),
      }
    }),
    defaultFavoriteCollectionId: createDefaultFavoriteCollection().id,
    setDefaultFavoriteCollectionId: (defaultFavoriteCollectionId) => set((state) => (
      defaultFavoriteCollectionId === null || state.favoriteCollections.some((collection) => collection.id === defaultFavoriteCollectionId)
        ? { defaultFavoriteCollectionId }
        : {}
    )),
    activeFavoriteCollectionId: null,
    setActiveFavoriteCollectionId: (activeFavoriteCollectionId) => set({
      activeFavoriteCollectionId,
      selectedTaskIds: [],
      selectedFavoriteCollectionIds: [],
    }),
    favoritePickerTaskIds: null,
    openFavoritePicker: (taskIds) => set({
      favoritePickerTaskIds: Array.from(new Set(taskIds)).filter(Boolean),
    }),
    closeFavoritePicker: () => set({ favoritePickerTaskIds: null }),
    manageFavoriteCollectionsOpen: false,
    openManageFavoriteCollections: () => set({ manageFavoriteCollectionsOpen: true }),
    closeManageFavoriteCollections: () => set({ manageFavoriteCollectionsOpen: false }),
    selectedFavoriteCollectionIds: [],
    setSelectedFavoriteCollectionIds: (updater) => set((state) => ({
      selectedFavoriteCollectionIds: typeof updater === 'function' ? updater(state.selectedFavoriteCollectionIds) : updater,
    })),
    toggleFavoriteCollectionSelection: (id, force) => set((state) => {
      const selected = state.selectedFavoriteCollectionIds.includes(id)
      const shouldSelect = force ?? !selected
      return {
        selectedFavoriteCollectionIds: shouldSelect
          ? [...state.selectedFavoriteCollectionIds, id]
          : state.selectedFavoriteCollectionIds.filter((item) => item !== id),
      }
    }),
    clearFavoriteCollectionSelection: () => set({ selectedFavoriteCollectionIds: [] }),
    createFavoriteCollection: (name) => {
      const collection = createFavoriteCollectionListItem(genId(), name)
      if (!collection) return null
      const exists = get().favoriteCollections.some((item) => item.name === collection.name)
      if (exists) {
        get().showToast('收藏夹名称已存在', 'info')
        return null
      }
      set((state) => ({ favoriteCollections: [...state.favoriteCollections, collection] }))
      return collection.id
    },
    renameFavoriteCollection: (id, name) => {
      const collection = createFavoriteCollectionListItem(id, name)
      if (!collection) return
      set((state) => ({
        favoriteCollections: state.favoriteCollections.map((item) =>
          item.id === id ? { ...item, name: collection.name, updatedAt: Date.now() } : item,
        ),
      }))
    },
    deleteFavoriteCollection: async (id) => {
      const state = get()
      if (state.favoriteCollections.length <= 1) {
        state.showToast('至少保留一个收藏夹', 'info')
        return
      }
      const collection = state.favoriteCollections.find((item) => item.id === id)
      if (!collection) return

      const nextCollections = ensureDefaultFavoriteCollection(state.favoriteCollections.filter((item) => item.id !== id))
      const nextDefaultFavoriteCollectionId = state.defaultFavoriteCollectionId === id
        ? resolveDefaultFavoriteCollectionId(nextCollections, null)
        : resolveDefaultFavoriteCollectionId(nextCollections, state.defaultFavoriteCollectionId)
      const tasksToPersist: TaskRecord[] = []
      set((current) => {
        const nextTasks = current.tasks
          .map((task) => {
            const ids = getTaskFavoriteCollectionIds(task, current.favoriteCollections, current.defaultFavoriteCollectionId).filter((item) => item !== id)
            const nextTask = applyFavoriteCollectionIdsToTask(task, ids)
            if (nextTask !== task) tasksToPersist.push(nextTask)
            return nextTask
          })
        return {
          favoriteCollections: nextCollections,
          defaultFavoriteCollectionId: nextDefaultFavoriteCollectionId,
          activeFavoriteCollectionId: current.activeFavoriteCollectionId === id ? null : current.activeFavoriteCollectionId,
          selectedFavoriteCollectionIds: current.selectedFavoriteCollectionIds.filter((item) => item !== id),
          tasks: nextTasks,
        }
      })
      await Promise.all(tasksToPersist.map((task) => deps.putTask(task)))
      get().showToast(`已删除收藏夹「${collection.name}」`, 'success')
    },
    updateTasksFavoriteCollections: async (taskIds, collectionIds) => {
      const ids = new Set(taskIds)
      const tasksToPersist: TaskRecord[] = []
      set((state) => {
        const normalizedIds = normalizeFavoriteCollectionIds(collectionIds, state.favoriteCollections)
        const tasks = state.tasks.map((task) => {
          if (!ids.has(task.id)) return task
          const nextTask = applyFavoriteCollectionIdsToTask(task, normalizedIds)
          tasksToPersist.push(nextTask)
          return nextTask
        })
        return { tasks }
      })
      await Promise.all(tasksToPersist.map((task) => deps.putTask(task)))
    },

    promptLibrary: [],
    showPromptLibrary: false,
    setShowPromptLibrary: (showPromptLibrary) => {
      if (showPromptLibrary) dismissAllTooltips()
      set(createPromptLibraryVisibilityState(showPromptLibrary))
    },
    savePromptToLibrary: (content, title) => {
      const item = createPromptLibraryItem(genId(), content, title)
      if (!item) return
      set((state) => ({ promptLibrary: addPromptLibraryItem(state.promptLibrary, item) }))
    },
    updatePromptLibraryItem: (id, patch) => set((state) => ({
      promptLibrary: updatePromptLibraryItemInList(state.promptLibrary, id, patch),
    })),
    deletePromptLibraryItem: (id) => set((state) => ({
      promptLibrary: deletePromptLibraryItemFromList(state.promptLibrary, id),
    })),
    shareToSquareTarget: null,
    setShareToSquareTarget: (shareToSquareTarget) => {
      if (shareToSquareTarget) dismissAllTooltips()
      set(createSquareShareTargetState(shareToSquareTarget))
    },
  }
}
