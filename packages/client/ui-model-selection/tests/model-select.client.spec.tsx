// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ModelSelection } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ComponentProps } from 'react'
import type { ModelDirectoryState } from '../src/client/directory.ts'
import { ModelSelect } from '../src/client/ModelSelect.tsx'
import { zh } from '../src/client/locales.ts'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'

// The seat's key domain is model ∪ common; the stub mirrors the real lookup
// chain: package dictionary, then common vocabulary, then the key.
const t: ComponentProps<typeof ModelSelect>['t'] = (key, params) => {
  const template = (zh as Record<string, string>)[key]
    ?? (commonZh as Record<string, string>)[key]
    ?? key
  return params === undefined
    ? template
    : template.replace(/\{(\w+)\}/g, (match, name: string) => name in params ? String(params[name]) : match)
}

const reasoning = {
  efforts: [
    { id: 'off', name: 'Off' },
    { id: 'high', name: 'High' },
    { id: 'max', name: 'Max', description: 'Largest budget' },
  ],
  defaultEffort: 'high',
}

function state(overrides: Partial<ModelDirectoryState> = {}): ModelDirectoryState {
  return {
    current: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
    routable: true,
    groups: [{
      id: 'deepseek-official',
      name: 'DeepSeek',
      models: [{
        id: 'deepseek-v4-flash',
        name: 'DeepSeek-V4-Flash',
        description: 'Fast catalog description',
        reasoning,
      }],
    }],
    failures: [],
    status: 'ready',
    error: null,
    ...overrides,
  }
}

afterEach(cleanup)

describe('ModelSelect reasoning effort', () => {
  it('renders effort names without descriptions and submits the effort as part of the session selection', async () => {
    const directory = createSnapshotStore<ModelDirectoryState>(state())
    const select = vi.fn(async (selection: ModelSelection) => {
      directory.set(state({ current: selection }))
      return true
    })
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={select}
      t={t}
    />)

    const trigger = screen.getByRole('button', {
      name: '选择模型，当前 DeepSeek-V4-Flash，推理等级 High',
    })
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitem', { name: /推理等级/ }))
    expect(screen.getAllByRole('menuitemradio').map(item => item.textContent))
      .toEqual(['Off', 'High', 'Max'])
    expect(screen.queryByText('Largest budget')).toBeNull()

    fireEvent.click(screen.getByRole('menuitemradio', { name: /Max/ }))
    await waitFor(() => {
      expect(select).toHaveBeenCalledWith({
        provider: 'deepseek-official',
        model: 'deepseek-v4-flash',
        reasoningEffort: 'max',
      })
      expect(trigger.getAttribute('aria-label')).toBe('选择模型，当前 DeepSeek-V4-Flash，推理等级 Max')
    })
  })

  it('offers provider default only when the adapter does not configure a model default', () => {
    const directory = createSnapshotStore(state({
      groups: [{
        id: 'provider',
        name: 'Provider',
        models: [{
          id: 'model',
          name: 'Model',
          reasoning: { efforts: [{ id: 'standard', name: 'Standard' }] },
        }],
      }],
      current: { provider: 'provider', model: 'model' },
    }))
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={vi.fn().mockResolvedValue(true)}
      t={t}
    />)

    fireEvent.click(screen.getByRole('button', {
      name: '选择模型，当前 Model，推理等级 Default',
    }))
    fireEvent.click(screen.getByRole('menuitem', { name: /推理等级/ }))
    expect(screen.getAllByRole('menuitemradio').map(item => item.textContent))
      .toEqual(['Default', 'Standard'])
  })

  it('keeps focus in the dialog when a drilled pane has no controls', () => {
    const directory = createSnapshotStore(state({
      groups: [{
        id: 'provider',
        name: 'Provider',
        models: [{
          id: 'model',
          name: 'Model',
          reasoning: { efforts: [], defaultEffort: 'high' },
        }],
      }],
      current: { provider: 'provider', model: 'model' },
    }))
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={vi.fn().mockResolvedValue(true)}
      t={t}
    />)

    fireEvent.click(screen.getByRole('button', { name: '选择模型，当前 Model，推理等级 high' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /推理等级/ }))
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('shows the durable model id when the catalog has no matching display name', () => {
    const directory = createSnapshotStore(state({
      current: { provider: 'deepseek-official', model: 'removed-model' },
    }))
    const select = vi.fn().mockResolvedValue(true)
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={select}
      t={t}
    />)

    const trigger = screen.getByRole('button', { name: '选择模型，当前 deepseek-official/removed-model' })
    expect(trigger.textContent).toContain('deepseek-official/removed-model')
    fireEvent.click(trigger)
    expect(screen.queryByRole('menuitem', { name: /推理等级/ })).toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: /模型/ }))
    expect(screen.queryByRole('menuitemradio', { name: 'removed-model' })).toBeNull()
    expect(screen.getByRole('menuitemradio', { name: 'DeepSeek-V4-Flash' })).toBeTruthy()
    expect(screen.queryByText('Fast catalog description')).toBeNull()
  })

  it('shows loading until the catalog and Session projection are both ready', async () => {
    const directory = createSnapshotStore<ModelDirectoryState>(state({
      current: null,
      routable: null,
      groups: [],
      status: 'loading',
    }))
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={vi.fn().mockResolvedValue(true)}
      t={t}
    />)

    expect(screen.getByRole('button', { name: '正在加载模型…' }).textContent)
      .toContain('正在加载模型…')
    directory.set(state())
    await waitFor(() => {
      expect(screen.getByRole('button', {
        name: '选择模型，当前 DeepSeek-V4-Flash，推理等级 High',
      })).toBeTruthy()
    })
  })

  it('announces a rejected selection as a transient toast and keeps the in-menu strip for loads', async () => {
    const groups = [{
      id: 'deepseek-official',
      name: 'DeepSeek',
      models: [
        { id: 'deepseek-v4-flash', name: 'DeepSeek-V4-Flash', reasoning },
        { id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro' },
      ],
    }]
    const directory = createSnapshotStore<ModelDirectoryState>(state({ groups }))
    const select = vi.fn(async () => {
      directory.set(state({ groups, status: 'error', error: 'model-unavailable: session already contains images' }))
      return false
    })
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={select}
      t={t}
    />)

    fireEvent.click(screen.getByRole('button', { name: /选择模型|当前/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /模型/ }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /DeepSeek-V4-Pro/ }))
    const toast = await screen.findByRole('alert')
    expect(toast.textContent).toContain('模型操作失败：model-unavailable: session already contains images')
    // The selection failure does not render the in-menu load strip (no Retry).
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull()
  })

  it('renders no Agent-bound control for an addressed subagent session', () => {
    const load = vi.fn()
    render(<ModelSelect
      locked={false}
      available={false}
      directory={createSnapshotStore(state())}
      load={load}
      select={vi.fn().mockResolvedValue(false)}
      t={t}
    />)

    expect(screen.queryByRole('button')).toBeNull()
    expect(load).not.toHaveBeenCalled()
  })
})

describe('ModelSelect model search', () => {
  function renderPicker(
    groups: ModelDirectoryState['groups'],
    current: ModelSelection,
    select = vi.fn().mockResolvedValue(true),
  ) {
    const directory = createSnapshotStore<ModelDirectoryState>(state({ groups, current }))
    render(<ModelSelect
      locked={false}
      available
      directory={directory}
      load={vi.fn()}
      select={select}
      t={t}
    />)
    fireEvent.click(screen.getByRole('button', { name: /选择模型/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /模型/ }))
    return directory
  }

  it('filters models across groups by name or id and reports no matches', () => {
    renderPicker(
      [{
        id: 'openrouter',
        name: 'OpenRouter',
        models: [
          { id: 'z-ai/glm-5.3', name: 'GLM-5.3' },
          { id: 'moonshotai/kimi-k2.5', name: 'Kimi K2.5' },
        ],
      }],
      { provider: 'openrouter', model: 'z-ai/glm-5.3' },
    )

    expect(screen.getByRole('menuitemradio', { name: 'GLM-5.3' })).toBeTruthy()
    expect(screen.getByRole('menuitemradio', { name: 'Kimi K2.5' })).toBeTruthy()

    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'glm' } })
    expect(screen.getByRole('menuitemradio', { name: 'GLM-5.3' })).toBeTruthy()
    expect(screen.queryByRole('menuitemradio', { name: 'Kimi K2.5' })).toBeNull()

    fireEvent.change(search, { target: { value: 'kimi' } })
    expect(screen.getByRole('menuitemradio', { name: 'Kimi K2.5' })).toBeTruthy()
    expect(screen.queryByRole('menuitemradio', { name: 'GLM-5.3' })).toBeNull()

    fireEvent.change(search, { target: { value: 'does-not-exist' } })
    expect(screen.getByText('没有匹配的模型。')).toBeTruthy()
    expect(screen.queryByRole('menuitemradio')).toBeNull()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('matches by raw model id even when the display name does not contain the query', () => {
    renderPicker(
      [{
        id: 'openrouter',
        name: 'OpenRouter',
        models: [{ id: 'z-ai/glm-5.3', name: 'GLM-5.3' }],
      }],
      { provider: 'openrouter', model: 'z-ai/glm-5.3' },
    )
    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'glm-5' } })
    expect(screen.getByRole('menuitemradio', { name: 'GLM-5.3' })).toBeTruthy()
  })

  it('gives the searchbox first ownership before Escape backs out, closes, and restores focus', async () => {
    renderPicker(
      [{
        id: 'openrouter',
        name: 'OpenRouter',
        models: [
          { id: 'z-ai/glm-5.3', name: 'GLM-5.3' },
          { id: 'moonshotai/kimi-k2.5', name: 'Kimi K2.5' },
        ],
      }],
      { provider: 'openrouter', model: 'z-ai/glm-5.3' },
    )

    const search = screen.getByRole('searchbox') as HTMLInputElement
    const trigger = screen.getByRole('button', { name: '选择模型，当前 GLM-5.3' })
    expect(screen.getByRole('dialog').contains(search)).toBe(true)
    expect(search.closest('[role="menu"]')).toBeNull()
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
    expect(document.activeElement).toBe(search)
    fireEvent.change(search, { target: { value: 'glm' } })
    fireEvent.keyDown(search, { key: 'Escape' })
    expect(search.value).toBe('')
    expect(document.activeElement).toBe(search)
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(2)

    fireEvent.keyDown(search, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(search)
    fireEvent.keyDown(search, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(search)

    fireEvent.keyDown(search, { key: 'Escape' })
    expect(screen.queryByRole('searchbox')).toBeNull()
    const modelRow = screen.getByRole('menuitem', { name: /模型/ })
    expect(document.activeElement).toBe(modelRow)

    fireEvent.keyDown(modelRow, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => { expect(document.activeElement).toBe(trigger) })
  })

  it('resets the query after the menu closes and reopens', () => {
    renderPicker(
      [{
        id: 'openrouter',
        name: 'OpenRouter',
        models: [
          { id: 'z-ai/glm-5.3', name: 'GLM-5.3' },
          { id: 'moonshotai/kimi-k2.5', name: 'Kimi K2.5' },
        ],
      }],
      { provider: 'openrouter', model: 'z-ai/glm-5.3' },
    )

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'kimi' } })
    expect(screen.queryByRole('menuitemradio', { name: 'GLM-5.3' })).toBeNull()
    const trigger = screen.getByRole('button', { name: /选择模型/ })
    fireEvent.click(trigger)
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitem', { name: /模型/ }))

    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('')
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(2)
  })

  it('matches a provider group without changing the trigger identity from the full directory', () => {
    renderPicker(
      [
        {
          id: 'openrouter',
          name: 'OpenRouter',
          models: [{ id: 'z-ai/glm-5.3', name: 'GLM-5.3' }],
        },
        {
          id: 'deepseek-official',
          name: 'Partner Gateway',
          models: [{ id: 'deepseek-v4-flash', name: 'DeepSeek-V4-Flash' }],
        },
      ],
      { provider: 'openrouter', model: 'z-ai/glm-5.3' },
    )

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'partner' } })
    expect(screen.getByRole('menuitemradio', { name: 'DeepSeek-V4-Flash' })).toBeTruthy()
    expect(screen.queryByRole('menuitemradio', { name: 'GLM-5.3' })).toBeNull()
    expect(screen.getByRole('button', { name: '选择模型，当前 GLM-5.3' }).textContent).toContain('GLM-5.3')
  })

  it('recovers from no results and submits a model after clearing the query', async () => {
    const select = vi.fn().mockResolvedValue(true)
    renderPicker(
      [{
        id: 'openrouter',
        name: 'OpenRouter',
        models: [
          { id: 'z-ai/glm-5.3', name: 'GLM-5.3' },
          { id: 'moonshotai/kimi-k2.5', name: 'Kimi K2.5' },
        ],
      }],
      { provider: 'openrouter', model: 'z-ai/glm-5.3' },
      select,
    )

    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'does-not-exist' } })
    expect(screen.getByText('没有匹配的模型。')).toBeTruthy()
    fireEvent.keyDown(search, { key: 'Escape' })
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Kimi K2.5' }))

    await waitFor(() => {
      expect(select).toHaveBeenCalledWith({ provider: 'openrouter', model: 'moonshotai/kimi-k2.5' })
    })
  })
})
