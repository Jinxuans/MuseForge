import type { TaskRecord } from '../../types'
import {
  cleanupExpiredTrashTasks as cleanupExpiredTrashTasksInService,
  emptyTrash as emptyTrashInService,
  moveTasksToCategory as moveTasksToCategoryInService,
  moveTasksToTrash as moveTasksToTrashInService,
  permanentlyDeleteTasks as permanentlyDeleteTasksInService,
  restoreTasksFromTrash as restoreTasksFromTrashInService,
  type TaskCleanupContext,
} from '../../services/taskCleanup'
import type { AppState } from '../appState'
import { taskHasOutputErrors, taskMatchesFilterStatus } from './taskDomain'

type TaskCleanupActionState = Pick<AppState, 'categories' | 'showToast'>

type TaskCleanupActionsDeps = {
  createContext: () => TaskCleanupContext
  getState: () => TaskCleanupActionState
}

export function createTaskCleanupActions({ createContext, getState }: TaskCleanupActionsDeps) {
  async function permanentlyDeleteTasks(taskIds: string[], options: { showToast?: boolean } = { showToast: true }) {
    await permanentlyDeleteTasksInService(createContext(), taskIds, options)
  }

  return {
    moveTasksToCategory(taskIds: string[], categoryId: string | null) {
      const { categories } = getState()
      const category = categoryId ? categories.find((item) => item.id === categoryId) ?? null : null
      void moveTasksToCategoryInService(createContext(), taskIds, category)
    },

    moveTasksToTrash(taskIds: string[]) {
      void moveTasksToTrashInService(createContext(), taskIds)
    },

    restoreTasksFromTrash(taskIds: string[]) {
      void restoreTasksFromTrashInService(createContext(), taskIds)
    },

    async removeMultipleTasks(taskIds: string[]) {
      await permanentlyDeleteTasks(taskIds, { showToast: true })
    },

    async removeTask(task: TaskRecord) {
      await permanentlyDeleteTasks([task.id], { showToast: false })
      getState().showToast('记录已删除', 'success')
    },

    async clearFailedTasks(taskIds?: string[]) {
      const ctx = createContext()
      const targetTaskIds = taskIds ? new Set(taskIds) : null
      const failedTasks = ctx.tasks
        .filter((task) => taskMatchesFilterStatus(task, 'error') && (!targetTaskIds || targetTaskIds.has(task.id)))
      const failedTaskIds = failedTasks
        .filter((task) => task.status === 'error')
        .map((task) => task.id)
      const partialFailedTaskIds = new Set(
        failedTasks
          .filter((task) => task.status !== 'error' && taskHasOutputErrors(task))
          .map((task) => task.id),
      )

      if (failedTaskIds.length) await permanentlyDeleteTasks(failedTaskIds, { showToast: true })

      if (partialFailedTaskIds.size) {
        const latestCtx = createContext()
        const updated = latestCtx.tasks.map((task) => partialFailedTaskIds.has(task.id)
          ? { ...task, outputErrors: undefined }
          : task,
        )
        latestCtx.setTasks(updated)
        const nextSelectedTaskIds = latestCtx.selectedTaskIds.filter((id) => !partialFailedTaskIds.has(id))
        if (nextSelectedTaskIds.length !== latestCtx.selectedTaskIds.length) {
          latestCtx.setSelectedTaskIds(nextSelectedTaskIds)
        }
        await Promise.all(updated.filter((task) => partialFailedTaskIds.has(task.id)).map((task) => latestCtx.putTask(task)))
        latestCtx.showToast(`已清除 ${partialFailedTaskIds.size} 条部分失败记录`, 'success')
      }
    },

    async emptyTrash() {
      await emptyTrashInService(createContext())
    },

    cleanupExpiredTrashTasks(now = Date.now()) {
      return cleanupExpiredTrashTasksInService(createContext(), now)
    },
  }
}
