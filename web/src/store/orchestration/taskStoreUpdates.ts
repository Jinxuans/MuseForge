import type { TaskRecord } from '../../types'
import type { AppState } from '../appState'
import {
  getExistingLocalDataSupportPromptPatch,
  getImportedDataSupportPromptPatch,
  shouldOpenSupportPromptForTaskUpdate,
  updateTaskListItem,
} from '../tasks/taskDomain'
import {
  applyFavoriteCollectionIdsToTask,
  getTaskFavoriteCollectionIds,
  normalizeFavoriteCollectionIds,
} from '../collection/userCollectionNormalizers'

type StoreSetState = (patch: Partial<AppState> | ((state: AppState) => Partial<AppState>)) => void
type TaskStoreUpdateState = Pick<
  AppState,
  | 'tasks'
  | 'setTasks'
  | 'supportPromptDismissed'
  | 'supportPromptOpen'
  | 'supportPromptSkippedForImportedData'
  | 'favoriteCollections'
  | 'defaultFavoriteCollectionId'
>

type TaskStoreUpdatesDeps = {
  getState: () => TaskStoreUpdateState
  putTask: (task: TaskRecord) => Promise<unknown>
  setState: StoreSetState
}

export function createTaskStoreUpdates({ getState, putTask, setState }: TaskStoreUpdatesDeps) {
  function skipSupportPromptForImportedData(tasks: TaskRecord[]) {
    setState((state) => getImportedDataSupportPromptPatch(tasks, state))
  }

  function showSupportPromptForExistingLocalData(tasks: TaskRecord[]) {
    setState((state) => getExistingLocalDataSupportPromptPatch(tasks, state))
  }

  function maybeOpenSupportPrompt(previousTasks: TaskRecord[], nextTasks: TaskRecord[], taskId: string) {
    const state = getState()
    if (shouldOpenSupportPromptForTaskUpdate(previousTasks, nextTasks, taskId, state)) {
      setState({ supportPromptOpen: true })
    }
  }

  function updateTaskInStore(taskId: string, patch: Partial<TaskRecord>) {
    const { tasks, setTasks, favoriteCollections, defaultFavoriteCollectionId } = getState()
    const normalizedPatch = (() => {
      const task = tasks.find((item) => item.id === taskId)
      if (!task) return patch
      if ('favoriteCollectionIds' in patch) {
        return {
          ...patch,
          favoriteCollectionIds: normalizeFavoriteCollectionIds(patch.favoriteCollectionIds, favoriteCollections),
          isFavorite: normalizeFavoriteCollectionIds(patch.favoriteCollectionIds, favoriteCollections).length > 0,
        }
      }
      if ('isFavorite' in patch) {
        const fallbackFavoriteCollectionId = defaultFavoriteCollectionId ?? favoriteCollections[0]?.id ?? null
        const ids = patch.isFavorite
          ? getTaskFavoriteCollectionIds(task, favoriteCollections, fallbackFavoriteCollectionId)
          : []
        const nextIds = patch.isFavorite && ids.length === 0 && fallbackFavoriteCollectionId ? [fallbackFavoriteCollectionId] : ids
        return applyFavoriteCollectionIdsToTask({ ...task, ...patch }, nextIds)
      }
      return patch
    })()
    const updated = updateTaskListItem(tasks, taskId, normalizedPatch)
    setTasks(updated)
    maybeOpenSupportPrompt(tasks, updated, taskId)
    const task = updated.find((item) => item.id === taskId)
    if (task) putTask(task)
  }

  return {
    showSupportPromptForExistingLocalData,
    skipSupportPromptForImportedData,
    updateTaskInStore,
  }
}
