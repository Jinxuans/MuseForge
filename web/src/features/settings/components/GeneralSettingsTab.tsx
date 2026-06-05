import type { AppSettings, ZipDownloadRoute } from '../../../types'
import Select from '../../../shared/ui/Select'
import { Checkbox } from '../../../shared/ui/Checkbox'
import { requestBrowserNotificationPermission, type BrowserNotificationPermissionResult } from '../../../lib/browserNotification'

interface GeneralSettingsTabProps {
  draft: AppSettings
  onCommitSettings: (settings: AppSettings) => void
}

function SettingsToggle({
  checked,
  label,
  description,
  onChange,
}: {
  checked: boolean
  label: string
  description: string
  onChange: () => void
}) {
  return (
    <div className="block">
      <div className="mb-1 flex items-center justify-between">
        <span className="block text-sm text-gray-600 dark:text-gray-300">{label}</span>
        <button
          type="button"
          onClick={onChange}
          className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${checked ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-600'}`}
          role="switch"
          aria-checked={checked}
          aria-label={label}
        >
          <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[14px]' : 'translate-x-[2px]'}`} />
        </button>
      </div>
      <div data-selectable-text className="text-xs text-gray-500 dark:text-gray-500">
        {description}
      </div>
    </div>
  )
}

const ZIP_DOWNLOAD_ROUTE_OPTIONS: Array<{ route: ZipDownloadRoute; label: string; description: string }> = [
  { route: 'task-selection', label: '任务多选', description: '下载选中的任务输出图。' },
  { route: 'favorite-collection-selection', label: '收藏夹下载', description: '下载收藏夹中的输出图。' },
  { route: 'image-context-menu-all', label: '右键下载全部', description: '从图片菜单下载同组输出图。' },
  { route: 'task-detail-all', label: '任务详情全部', description: '从任务详情下载所有输出图。' },
  { route: 'task-detail-partial', label: '中间步骤图', description: '从任务详情下载保留的流式中间步骤图。' },
  { route: 'agent-round-all', label: 'Agent 轮次', description: '下载某轮回复关联的所有图片。' },
]

export default function GeneralSettingsTab({ draft, onCommitSettings }: GeneralSettingsTabProps) {
  const showNotificationPermissionMessage = (result: Exclude<BrowserNotificationPermissionResult, { ok: true }>) => {
    if (result.reason === 'unsupported') {
      window.alert('当前浏览器不支持系统通知。')
    } else if (result.reason === 'insecure') {
      window.alert('系统通知需要在 HTTPS 或 localhost 环境下使用。')
    } else if (result.reason === 'denied') {
      window.alert('浏览器已拒绝通知权限，请在浏览器站点权限中重新开启。')
    } else {
      window.alert('未获得通知权限，暂时无法开启系统通知。')
    }
  }

  const toggleTaskCompletionNotification = async () => {
    if (draft.taskCompletionNotification) {
      onCommitSettings({ ...draft, taskCompletionNotification: false })
      return
    }

    const result = await requestBrowserNotificationPermission()
    if (result.ok) {
      onCommitSettings({ ...draft, taskCompletionNotification: true })
    } else {
      showNotificationPermissionMessage(result)
    }
  }

  const setZipDownloadRouteEnabled = (route: ZipDownloadRoute, enabled: boolean) => {
    const nextRoutes = enabled
      ? Array.from(new Set([...draft.zipDownloadRoutes, route]))
      : draft.zipDownloadRoutes.filter((item) => item !== route)
    onCommitSettings({ ...draft, zipDownloadRoutes: nextRoutes })
  }

  return (
    <div className="space-y-4">
      <div className="hidden sm:block">
        <div className="mb-1 flex items-center justify-between">
          <span className="block text-sm text-gray-600 dark:text-gray-300">任务提交方式</span>
          <div className="w-32">
            <Select
              value={draft.enterSubmit ? 'enter' : 'ctrl-enter'}
              onChange={(val) => onCommitSettings({ ...draft, enterSubmit: val === 'enter' })}
              options={[
                { label: 'Enter', value: 'enter' },
                { label: navigator.userAgent.includes('Mac') ? 'Cmd + Enter' : 'Ctrl + Enter', value: 'ctrl-enter' },
              ]}
              className="w-full px-3 py-1.5 rounded-xl border border-gray-200/60 dark:border-white/[0.08] bg-white/50 dark:bg-white/[0.03] hover:bg-white dark:hover:bg-white/[0.06] text-xs transition-all duration-200 shadow-sm text-gray-700 dark:text-gray-200 outline-none"
            />
          </div>
        </div>
        <div data-selectable-text className="text-xs text-gray-500 dark:text-gray-500">
          选择 {navigator.userAgent.includes('Mac') ? 'Cmd + Enter' : 'Ctrl + Enter'} 时，Enter 换行；选择 Enter 时，Shift + Enter 换行。
        </div>
      </div>

      <div className="sm:hidden">
        <div className="mb-1 flex items-center justify-between gap-3">
          <span className="block text-sm text-gray-600 dark:text-gray-300">任务提交方式</span>
          <div className="w-36">
            <Select
              value={draft.enterSubmit ? 'enter' : 'button'}
              onChange={(val) => onCommitSettings({ ...draft, enterSubmit: val === 'enter' })}
              options={[
                { label: '发送按钮', value: 'button' },
                { label: '回车/发送按钮', value: 'enter' },
              ]}
              className="w-full px-3 py-1.5 rounded-xl border border-gray-200/60 dark:border-white/[0.08] bg-white/50 dark:bg-white/[0.03] hover:bg-white dark:hover:bg-white/[0.06] text-xs transition-all duration-200 shadow-sm text-gray-700 dark:text-gray-200 outline-none"
            />
          </div>
        </div>
        <div data-selectable-text className="text-xs text-gray-500 dark:text-gray-500">
          选择回车/发送按钮时，回车可提交；否则仅使用发送按钮提交。
        </div>
      </div>

      <SettingsToggle
        checked={draft.clearInputAfterSubmit}
        label="提交任务后清空输入框"
        description="开启后，提交成功创建任务时会清空提示词和参考图。"
        onChange={() => onCommitSettings({ ...draft, clearInputAfterSubmit: !draft.clearInputAfterSubmit })}
      />

      <div className="block">
        <div className="mb-1 flex items-center justify-between gap-3">
          <span className="block text-sm text-gray-600 dark:text-gray-300">参考图编辑按钮</span>
          <div className="w-32">
            <Select
              value={draft.referenceImageEditAction}
              onChange={(val) => onCommitSettings({ ...draft, referenceImageEditAction: val as AppSettings['referenceImageEditAction'] })}
              options={[
                { label: '询问', value: 'ask' },
                { label: '替换参考图', value: 'replace-reference' },
                { label: '添加遮罩', value: 'add-mask' },
              ]}
              className="w-full px-3 py-1.5 rounded-xl border border-gray-200/60 dark:border-white/[0.08] bg-white/50 dark:bg-white/[0.03] hover:bg-white dark:hover:bg-white/[0.06] text-xs transition-all duration-200 shadow-sm text-gray-700 dark:text-gray-200 outline-none"
            />
          </div>
        </div>
        <div data-selectable-text className="text-xs text-gray-500 dark:text-gray-500">
          控制未添加遮罩的参考图点击编辑按钮时，是每次询问、直接替换参考图，还是直接添加遮罩。
        </div>
      </div>

      <div className="block">
        <div className="mb-2 flex items-center justify-between gap-3">
          <span className="block text-sm text-gray-600 dark:text-gray-300">使用 ZIP 批量下载</span>
          <span className="text-xs text-gray-400 dark:text-gray-500">{draft.zipDownloadRoutes.length} / {ZIP_DOWNLOAD_ROUTE_OPTIONS.length}</span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {ZIP_DOWNLOAD_ROUTE_OPTIONS.map((option) => {
            const checked = draft.zipDownloadRoutes.includes(option.route)
            return (
              <div
                key={option.route}
                role="checkbox"
                aria-checked={checked}
                tabIndex={0}
                onClick={() => setZipDownloadRouteEnabled(option.route, !checked)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  setZipDownloadRouteEnabled(option.route, !checked)
                }}
                className={`cursor-pointer rounded-lg border p-3 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${checked ? 'border-blue-500/30 bg-blue-50/50 dark:border-blue-400/30 dark:bg-blue-500/[0.05]' : 'border-gray-100 bg-gray-50/70 hover:bg-gray-100/70 dark:border-white/[0.06] dark:bg-white/[0.03] dark:hover:bg-white/[0.05]'}`}
              >
                <div onClick={(event) => event.stopPropagation()}>
                  <Checkbox
                    checked={checked}
                    onChange={(nextChecked) => setZipDownloadRouteEnabled(option.route, nextChecked)}
                    label={option.label}
                  />
                </div>
                <div data-selectable-text className="mt-1.5 pl-6 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                  {option.description}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <SettingsToggle
        checked={draft.persistInputOnRestart}
        label="重启后加载上次的输入框"
        description="关闭后，不再持久化提示词和参考图，下次启动会使用空输入框。"
        onChange={() => onCommitSettings({ ...draft, persistInputOnRestart: !draft.persistInputOnRestart })}
      />

      <SettingsToggle
        checked={draft.reuseTaskApiProfileTemporarily}
        label="复用配置时临时复用该任务的 API 配置"
        description="开启后，复用历史任务时会临时使用该任务的 API 配置，找不到该配置时提交会提示；关闭后，会继续使用当前的 API 配置。"
        onChange={() => onCommitSettings({ ...draft, reuseTaskApiProfileTemporarily: !draft.reuseTaskApiProfileTemporarily })}
      />

      <SettingsToggle
        checked={draft.alwaysShowRetryButton}
        label="成功任务仍然展示重试按钮"
        description="开启后，即使任务成功生成，也会在任务卡片和详情页显示重试按钮。"
        onChange={() => onCommitSettings({ ...draft, alwaysShowRetryButton: !draft.alwaysShowRetryButton })}
      />

      <SettingsToggle
        checked={draft.taskCompletionNotification}
        label="任务完成后发送系统通知"
        description="开启后，画廊模式图像生成完成、Agent 模式回复结束时，会发送浏览器系统通知。浏览器可能会请求通知权限或默认拒绝，请查看相关提示。"
        onChange={() => { void toggleTaskCompletionNotification() }}
      />

      <SettingsToggle
        checked={draft.agentScrollToBottomAfterSubmit}
        label="发送消息后自动滚动到底部"
        description="开启后，在 Agent 模式发送消息成功后会自动滚动到对话底部。"
        onChange={() => onCommitSettings({ ...draft, agentScrollToBottomAfterSubmit: !draft.agentScrollToBottomAfterSubmit })}
      />
    </div>
  )
}
