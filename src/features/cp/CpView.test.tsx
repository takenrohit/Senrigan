import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { accountStore } from '../../data/cloud/account.ts'
import type { CpData, Problem } from '../../data/cp/cpApi.ts'
import { memoryRepository } from '../../data/repository.ts'
import { createAppStore, StoreContext } from '../../data/store.ts'
import { fakeBackend, rohit } from '../../test/fakeBackend.ts'
import { memoryCpApi } from '../../test/memoryCpApi.ts'
import { CpView } from './CpView.tsx'

const initial = accountStore.getState()

const twoSum: Problem = {
  platform: 'leetcode',
  slug: 'two-sum',
  title: 'Two Sum',
  difficulty: 'Easy',
  rating: null,
  tags: ['Array', 'Hash Table'],
}

const graphs: Partial<CpData> = {
  lists: [{ id: 'graphs', title: 'Graphs', position: 0 }],
  items: [
    { id: 'a', listId: 'graphs', platform: 'leetcode', slug: 'two-sum', topic: null, position: 0 },
    {
      id: 'b',
      listId: 'graphs',
      platform: 'leetcode',
      slug: 'course-schedule',
      topic: null,
      position: 1,
    },
  ],
  solves: [
    {
      platform: 'leetcode',
      slug: 'course-schedule',
      solvedAt: '2026-12-01T10:00:00Z',
      source: 'manual',
    },
  ],
}

async function renderCp(seed: Partial<CpData> = graphs) {
  const api = memoryCpApi(seed, [twoSum])
  const app = createAppStore(memoryRepository())
  act(() =>
    accountStore.setState({
      state: { status: 'signedIn', user: rohit },
      backend: fakeBackend({ cp: api }),
    }),
  )
  render(
    <StoreContext.Provider value={app}>
      <CpView />
    </StoreContext.Provider>,
  )
  await screen.findByRole('region', { name: 'Your handles' })
  return { api, app, user: userEvent.setup() }
}

const list = (name: string) => screen.getByRole('region', { name })
const progress = (name: string) => within(list(name)).getByRole('img').getAttribute('aria-label')

describe('CpView', () => {
  afterEach(() => {
    act(() => accountStore.setState(initial, true))
  })

  it('explains that it needs accounts on a site without them', () => {
    render(<CpView />)
    expect(screen.getByText(/accounts aren’t set up for this site/)).toBeInTheDocument()
  })

  it('asks a signed-out visitor to sign in', () => {
    act(() => accountStore.setState({ state: { status: 'signedOut' }, backend: fakeBackend() }))
    render(<CpView />)
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '#/account')
  })

  it('starts with a form for the first list', async () => {
    const { api, user } = await renderCp({})

    await user.type(screen.getByLabelText('Name your first list'), 'Dynamic programming{Enter}')

    expect(await screen.findByRole('region', { name: 'Dynamic programming' })).toHaveTextContent(
      'No problems yet',
    )
    expect(api.data.lists.map((saved) => saved.title)).toEqual(['Dynamic programming'])
  })

  it('shows a list’s problems with their details and progress', async () => {
    await renderCp()

    const rows = within(list('Graphs')).getAllByRole('listitem')
    expect(rows.map((row) => within(row).getByRole('link').textContent)).toEqual([
      'Two Sum',
      'Course Schedule',
    ])
    expect(within(list('Graphs')).getByRole('link', { name: 'Two Sum' })).toHaveAttribute(
      'href',
      'https://leetcode.com/problems/two-sum/',
    )
    expect(await within(rows[0]!).findByText('Easy')).toBeInTheDocument()
    expect(
      within(rows[0]!).getByRole('button', { name: 'Array, topic of “Two Sum”' }),
    ).toBeVisible()
    expect(screen.getByRole('checkbox', { name: 'Course Schedule' })).toBeChecked()
    expect(progress('Graphs')).toBe('1 of 2 problems solved')
  })

  it('ticks a problem off by hand', async () => {
    const { api, user } = await renderCp()

    await user.click(screen.getByRole('checkbox', { name: 'Two Sum' }))

    expect(screen.getByRole('checkbox', { name: 'Two Sum' })).toBeChecked()
    expect(progress('Graphs')).toBe('2 of 2 problems solved')
    await vi.waitFor(() => expect(api.data.solves).toHaveLength(2))
  })

  it('adds a problem as soon as its link is pasted', async () => {
    const { api, user } = await renderCp()

    await user.click(within(list('Graphs')).getByRole('button', { name: 'Add a problem' }))
    await user.paste('https://codeforces.com/contest/1950/problem/A')

    expect(await within(list('Graphs')).findByRole('link', { name: '1950A' })).toBeInTheDocument()
    expect(api.data.items.at(-1)).toMatchObject({ platform: 'codeforces', slug: '1950-A' })
    expect(screen.getByRole('textbox', { name: 'Problem link for Graphs' })).toHaveValue('')
  })

  it('explains a link it can’t read', async () => {
    const { user } = await renderCp()

    await user.click(within(list('Graphs')).getByRole('button', { name: 'Add a problem' }))
    await user.keyboard('two sum{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent(/Paste a link to a LeetCode/)
  })

  it('saves a handle', async () => {
    const { api, user } = await renderCp()

    await user.type(screen.getByLabelText('Codeforces'), 'rohit_cf')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(
      await screen.findByRole('link', { name: 'Open rohit_cf on Codeforces' }),
    ).toHaveAttribute('href', 'https://codeforces.com/profile/rohit_cf')
    expect(api.data.handles).toEqual([
      { platform: 'codeforces', handle: 'rohit_cf', verified: false },
    ])
  })

  it('shows when each handle was last synced, or why it couldn’t be', async () => {
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
    await renderCp({
      handles: [
        { platform: 'leetcode', handle: 'rohit_k', verified: false },
        { platform: 'codeforces', handle: 'nobody', verified: false },
        { platform: 'codechef', handle: 'rohit_cc', verified: false },
      ],
      syncs: [
        { platform: 'leetcode', handle: 'rohit_k', syncedAt: minutesAgo(12), error: null },
        {
          platform: 'codeforces',
          handle: 'nobody',
          syncedAt: null,
          error: 'No Codeforces user has the handle nobody.',
        },
      ],
    })

    const field = (name: string) => screen.getByLabelText(name).closest('form')!
    expect(field('LeetCode')).toHaveTextContent('Synced 12 minutes ago')
    expect(field('Codeforces')).toHaveTextContent('No Codeforces user has the handle nobody.')
    expect(field('CodeChef')).toHaveTextContent('Tick CodeChef problems off by hand.')
  })

  it('waits for the first sync of a new handle', async () => {
    const { user } = await renderCp({
      syncs: [
        { platform: 'leetcode', handle: 'old_name', syncedAt: '2026-12-01T00:00:00Z', error: null },
      ],
    })

    await user.type(screen.getByLabelText('LeetCode'), 'new_name')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(
      await within(screen.getByLabelText('LeetCode').closest('form')!).findByText(
        'Waiting for the first sync.',
      ),
    ).toBeInTheDocument()
  })

  it('renames a list', async () => {
    const { api, user } = await renderCp()

    await user.click(screen.getByRole('button', { name: 'Rename “Graphs”' }))
    await user.clear(screen.getByRole('textbox', { name: 'List name' }))
    await user.keyboard('Graph theory{Enter}')

    expect(screen.getByRole('region', { name: 'Graph theory' })).toBeInTheDocument()
    await vi.waitFor(() => expect(api.data.lists[0]?.title).toBe('Graph theory'))
  })

  it('asks before deleting a list', async () => {
    const { api, user } = await renderCp()

    await user.click(screen.getByRole('button', { name: 'Delete “Graphs”' }))
    expect(list('Graphs')).toHaveTextContent('Delete this list and its 2 problems?')
    await user.click(within(list('Graphs')).getByRole('button', { name: 'Delete' }))

    expect(screen.queryByRole('region', { name: 'Graphs' })).not.toBeInTheDocument()
    await vi.waitFor(() => expect(api.data.lists).toEqual([]))
  })

  it('sets a problem’s topic', async () => {
    const { api, user } = await renderCp()

    await user.click(screen.getByRole('button', { name: 'Array, topic of “Two Sum”' }))
    await user.keyboard('Hashing{Enter}')

    expect(screen.getByRole('button', { name: 'Hashing, topic of “Two Sum”' })).toBeInTheDocument()
    await vi.waitFor(() => expect(api.data.items[0]?.topic).toBe('Hashing'))
  })

  it('removes a problem, with an undo', async () => {
    const { app, user } = await renderCp()

    await user.click(screen.getByRole('button', { name: 'Remove “Two Sum”' }))

    expect(screen.queryByRole('link', { name: 'Two Sum' })).not.toBeInTheDocument()
    expect(app.getState().toasts.at(-1)?.message).toBe('Removed “Two Sum”.')
    act(() => app.getState().toasts.at(-1)?.action?.run())
    expect(await screen.findByRole('link', { name: 'Two Sum' })).toBeInTheDocument()
  })
})
