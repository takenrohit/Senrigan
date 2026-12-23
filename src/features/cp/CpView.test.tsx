import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { accountStore } from '../../data/cloud/account.ts'
import type { Contest, CpData, Problem } from '../../data/cp/cpApi.ts'
import { memoryRepository } from '../../data/repository.ts'
import { createAppStore, StoreContext } from '../../data/store.ts'
import { fakeBackend, rohit } from '../../test/fakeBackend.ts'
import { memoryCpApi } from '../../test/memoryCpApi.ts'
import { buildWorkbook } from '../../test/workbooks.ts'
import { cpImport } from './cpImport.ts'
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
    {
      id: 'a',
      listId: 'graphs',
      platform: 'leetcode',
      slug: 'two-sum',
      topic: null,
      difficulty: null,
      remarks: '',
      position: 0,
    },
    {
      id: 'b',
      listId: 'graphs',
      platform: 'leetcode',
      slug: 'course-schedule',
      topic: null,
      difficulty: null,
      remarks: '',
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

async function renderCp(seed: Partial<CpData> = graphs, contests: Contest[] = []) {
  const api = memoryCpApi(seed, [twoSum], contests)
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

const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()

function contest(
  platform: Contest['platform'],
  id: string,
  title: string,
  startsIn: number,
  lasts = 120,
): Contest {
  return {
    platform,
    id,
    title,
    startsAt: at(startsIn),
    endsAt: at(startsIn + lasts),
    url: `https://contests.test/${id}`,
  }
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

  it('asks a signed-out visitor to sign in, and still shows contests', async () => {
    const cp = memoryCpApi(
      {},
      [],
      [contest('leetcode', 'weekly-contest-534', 'Weekly Contest 534', 45)],
    )
    act(() =>
      accountStore.setState({ state: { status: 'signedOut' }, backend: fakeBackend({ cp }) }),
    )
    render(<CpView />)
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '#/account')
    expect(await screen.findByRole('link', { name: 'Weekly Contest 534' })).toBeInTheDocument()
  })

  describe('upcoming contests', () => {
    const contests = [
      contest('codeforces', '2307', 'Codeforces Round (Div. 2)', 3 * 24 * 60),
      contest('leetcode', 'weekly-contest-534', 'Weekly Contest 534', 45, 90),
      // Started half an hour ago.
      contest('codeforces', '2306', 'Hello 2027', -30, 180),
      // Already over, so it isn't shown.
      contest('leetcode', 'weekly-contest-533', 'Weekly Contest 533', -200, 90),
    ]
    const rows = async () =>
      within(await screen.findByRole('list', { name: 'Contests' })).getAllByRole('listitem')
    const titleOf = (row: HTMLElement) => within(row).getAllByRole('link')[0]?.textContent

    it('lists running and upcoming contests, soonest first, with a countdown', async () => {
      await renderCp(graphs, contests)

      const items = await rows()
      expect(items.map(titleOf)).toEqual([
        'Hello 2027',
        'Weekly Contest 534',
        'Codeforces Round (Div. 2)',
      ])
      expect(items.map((row) => row.getAttribute('data-urgency'))).toEqual([
        'live',
        'soon',
        'later',
      ])
      expect(items[0]).toHaveTextContent('Live, ends in 2 h 30 min')
      expect(items[1]).toHaveTextContent('in 45 min')
      expect(items[2]).toHaveTextContent('in 3 d')
      expect(within(items[1]!).getByRole('link', { name: 'Weekly Contest 534' })).toHaveAttribute(
        'href',
        'https://contests.test/weekly-contest-534',
      )
    })

    it('shows one platform’s contests', async () => {
      const { user } = await renderCp(graphs, contests)
      await rows()

      await user.click(screen.getByRole('radio', { name: 'LeetCode' }))
      expect((await rows()).map(titleOf)).toEqual(['Weekly Contest 534'])

      await user.click(screen.getByRole('radio', { name: 'Codeforces' }))
      expect((await rows()).map(titleOf)).toEqual(['Hello 2027', 'Codeforces Round (Div. 2)'])
    })

    it('offers each contest as a calendar file with a reminder', async () => {
      await renderCp(graphs, contests)
      const [, weekly] = await rows()

      const link = within(weekly!).getByRole('link', {
        name: 'Add “Weekly Contest 534” to your calendar',
      })
      expect(link).toHaveAttribute('download', 'leetcode-weekly-contest-534.ics')
      const href = link.getAttribute('href')!
      expect(href.startsWith('data:text/calendar;charset=utf-8,')).toBe(true)
      expect(decodeURIComponent(href)).toContain('SUMMARY:Weekly Contest 534')
      expect(decodeURIComponent(href)).toContain('TRIGGER:-PT15M')
    })

    it('shows six at first, then all of them', async () => {
      const many = Array.from({ length: 8 }, (_, i) =>
        contest('codeforces', String(3000 + i), `Round ${i + 1}`, 60 * (i + 2)),
      )
      const { user } = await renderCp(graphs, many)

      expect(await rows()).toHaveLength(6)
      await user.click(screen.getByRole('button', { name: 'Show all 8 contests' }))
      expect(await rows()).toHaveLength(8)
    })

    it('says when there are none yet', async () => {
      await renderCp(graphs, [])
      expect(await screen.findByText(/No upcoming contests yet/)).toBeInTheDocument()
      expect(
        screen.queryByRole('radiogroup', { name: 'Show contests from' }),
      ).not.toBeInTheDocument()
    })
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

  describe('remarks', () => {
    const row = (name: string) => screen.getByRole('link', { name }).closest('li')!
    const remarksOf = (api: { data: CpData }, id: string) =>
      api.data.items.find((item) => item.id === id)?.remarks

    it('adds remarks to a problem, saved when you click away', async () => {
      const { api, user } = await renderCp()

      await user.click(screen.getByRole('button', { name: 'Add remarks to “Two Sum”' }))
      const box = screen.getByRole('textbox', { name: 'Remarks on “Two Sum”' })
      expect(box).toHaveFocus()
      await user.type(box, 'Map each value to its index.{Enter}Watch for duplicates.')
      await user.click(document.body)

      await vi.waitFor(() =>
        expect(remarksOf(api, 'a')).toBe('Map each value to its index.\nWatch for duplicates.'),
      )
      // Closed, the row shows the first line and the button says the problem has remarks.
      await user.click(screen.getByRole('button', { name: 'Remarks on “Two Sum”' }))
      expect(
        screen.queryByRole('textbox', { name: 'Remarks on “Two Sum”' }),
      ).not.toBeInTheDocument()
      expect(row('Two Sum')).toHaveTextContent('Map each value to its index.')
      expect(row('Two Sum')).not.toHaveTextContent('Watch for duplicates.')
    })

    it('closes without saving on Escape', async () => {
      const seeded = {
        ...graphs,
        items: graphs.items!.map((item) =>
          item.id === 'a' ? { ...item, remarks: 'Hash map' } : item,
        ),
      }
      const { api, user } = await renderCp(seeded)
      expect(row('Two Sum')).toHaveTextContent('Hash map')

      await user.click(screen.getByRole('button', { name: 'Remarks on “Two Sum”' }))
      await user.type(screen.getByRole('textbox', { name: 'Remarks on “Two Sum”' }), ', then sort')
      await user.keyboard('{Escape}')

      expect(
        screen.queryByRole('textbox', { name: 'Remarks on “Two Sum”' }),
      ).not.toBeInTheDocument()
      expect(remarksOf(api, 'a')).toBe('Hash map')
      expect(row('Two Sum')).not.toHaveTextContent('then sort')
    })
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
    expect(screen.queryByLabelText('CodeChef')).not.toBeInTheDocument()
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

  describe('importing a spreadsheet', () => {
    const lc = (slug: string) => `https://leetcode.com/problems/${slug}/`
    const sheet = buildWorkbook([
      {
        name: 'Question Bank',
        rows: [
          ['Topic', 'Subtopic', 'Question', 'Difficulty', 'Status', 'Problem Link'],
          ['01. Basics', 'Complexity', 'Big-O notes', 'Easy', 'Not Started', null],
          // LeetCode says Easy; LeetCode's wins once it's known.
          ['02. Arrays', 'Arrays', 'Two Sum', 'Hard', 'Solved', lc('two-sum')],
          [
            '02. Arrays',
            'Prefix sums',
            'Subarray Sum Equals K',
            'Medium',
            'Not Started',
            lc('subarray-sum-equals-k'),
          ],
          ['Graphs', 'BFS', 'Course Schedule', 'Medium', 'Not Started', lc('course-schedule')],
          ['Graphs', 'BFS', 'Rotting Oranges', 'Medium', 'Revise', lc('rotting-oranges')],
        ],
      },
    ])
    const openFile = (name = 'DSA_Master_Tracker (1).xlsx', bytes: BlobPart = sheet) =>
      act(() => cpImport.getState().open(new File([bytes], name)))
    const review = () => screen.getByRole('region', { name: 'Import problem lists' })

    afterEach(() => {
      cpImport.getState().reset()
    })

    it('shows what the file would add before saving anything', async () => {
      const { api } = await renderCp()
      await openFile()

      expect(review()).toHaveTextContent('4 LeetCode problems in “Question Bank”.')
      expect(screen.getByLabelText('Make a list for each')).toHaveValue('Topic')
      expect(screen.getByLabelText('Topic of each problem')).toHaveValue('Subtopic')
      expect(review()).toHaveTextContent('Creates 1 list and adds to 1 list you already have:')
      expect(
        within(screen.getByRole('list', { name: 'Lists this import adds to' }))
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual(['02. Arrays2', 'Graphs+1'])
      expect(review()).toHaveTextContent(
        'Difficulty comes from the “Difficulty” column until the platform’s is known.',
      )
      expect(review()).toHaveTextContent('Ticks off 1 problem the file marks solved.')
      expect(review()).toHaveTextContent('1 problem is already in your lists')
      expect(review()).toHaveTextContent(
        '1 row has no LeetCode or Codeforces link, so it’s left out: Big-O notes.',
      )
      expect(api.data.items).toHaveLength(2)
    })

    it('imports, adding to the existing list and ticking off solved problems', async () => {
      const { api, app, user } = await renderCp()
      await openFile()

      await user.click(screen.getByRole('button', { name: 'Import 3 problems' }))

      expect(await screen.findByRole('region', { name: '02. Arrays' })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Import problem lists' })).not.toBeInTheDocument()
      expect(within(list('Graphs')).getAllByRole('listitem')).toHaveLength(3)
      // Two Sum is in both lists now, and solved in both.
      expect(within(list('02. Arrays')).getByRole('checkbox', { name: 'Two Sum' })).toBeChecked()
      expect(api.data.items.find((item) => item.slug === 'subarray-sum-equals-k')).toMatchObject({
        topic: 'Prefix sums',
        difficulty: 'Medium',
      })
      // The sheet's difficulty shows where the platform's isn't known, and LeetCode's wins for Two Sum.
      const row = (name: string) =>
        within(list('02. Arrays')).getByRole('link', { name }).closest('li')!
      expect(row('Subarray Sum Equals K')).toHaveTextContent('Medium')
      expect(row('Two Sum')).toHaveTextContent('Easy')
      expect(row('Two Sum')).not.toHaveTextContent('Hard')
      expect(app.getState().toasts.at(-1)?.message).toBe(
        'Added 3 problems in 1 new list, and ticked off 1 problem.',
      )
    })

    it('imports remarks from the notes column, without replacing any', async () => {
      const { api, user } = await renderCp()
      const withNotes = buildWorkbook([
        {
          name: 'Sheet1',
          rows: [
            ['Topic', 'Problem', 'Link', 'Notes'],
            ['Graphs', 'Course Schedule', lc('course-schedule'), 'Topological sort'],
            [
              'Graphs',
              'Number of Islands',
              lc('number-of-islands'),
              'Flood fill from each land cell',
            ],
            ['Arrays', 'Two Sum', lc('two-sum'), null],
          ],
        },
      ])
      await openFile('graphs.xlsx', withNotes)

      expect(screen.getByLabelText('Remarks from')).toHaveValue('Notes')
      expect(review()).toHaveTextContent('1 new problem gets remarks from “Notes”.')
      expect(review()).toHaveTextContent(
        'Adds remarks to 1 problem already in your lists that has none.',
      )
      await user.click(screen.getByRole('button', { name: 'Import 2 problems' }))

      await screen.findByRole('region', { name: 'Arrays' })
      const remarks = Object.fromEntries(
        api.data.items.map((item) => [`${item.listId}:${item.slug}`, item.remarks]),
      )
      expect(remarks).toMatchObject({
        'graphs:course-schedule': 'Topological sort',
        'graphs:number-of-islands': 'Flood fill from each land cell',
      })
    })

    it('can put everything in one list instead', async () => {
      const { user } = await renderCp()
      await openFile()

      await user.selectOptions(
        screen.getByLabelText('Make a list for each'),
        'Nothing: one list, “DSA Master Tracker”',
      )

      expect(review()).toHaveTextContent('Creates 1 list:')
      await user.click(screen.getByRole('button', { name: 'Import 4 problems' }))
      expect(await screen.findByRole('region', { name: 'DSA Master Tracker' })).toBeInTheDocument()
    })

    it('explains a file without problem links', async () => {
      await renderCp()
      const tasks = buildWorkbook([
        {
          name: 'Tasks',
          rows: [
            ['Task', 'Done'],
            ['Read', true],
          ],
        },
      ])
      await openFile('tasks.xlsx', tasks)

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'tasks.xlsx: No LeetCode or Codeforces problem links in this file.',
      )
    })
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
