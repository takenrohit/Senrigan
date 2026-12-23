# Senrigan

Senrigan (千里眼, "the eye that sees a thousand miles") is a tracker that starts from the spreadsheet you already keep. Drop in an Excel workbook and Senrigan reads every sheet, works out which rows are tasks, which are goals and which are time logs, and turns them into a dashboard you can check off.

Files are parsed in the browser and never uploaded. Without an account, your data is stored in IndexedDB on your machine. With an account, it's saved to the site's database and syncs across devices; see [docs/cloud.md](docs/cloud.md).

## What's in it

- **Overview:** totals that roll to their new values, an activity heatmap, a timeline with each day's details on hover, the current goal with its next tasks, and a time log for each tracked activity.
- **Tasks:** grouped by goal. Tick a task and the checkbox animates; drag rows to reorder (mouse, touch or keyboard). Changes appear at once and save in the background. If a save fails it's rolled back with a message.
- **Goals:** a card per goal with a thin progress ring, its time window, how many days are left, its outcome, and the other columns the sheet had for it.
- **CP:** competitive-programming problem lists, for signed-in users. Save your LeetCode and Codeforces usernames, make lists, and paste a problem link to add it, or import a spreadsheet of problem links: one list per topic (or whichever column you pick), with solved rows ticked off and the sheet's difficulty shown where the platform's isn't known. Every three hours a sync job ticks off what you've solved on LeetCode and Codeforces; see [docs/sync.md](docs/sync.md). Each problem shows its difficulty and topic, and you can tick problems off by hand, drag to reorder, change a topic, or write remarks on it. Remarks can also come from a notes column in an imported sheet. Upcoming LeetCode and Codeforces contests are listed with a countdown, and each can be added to your calendar with a reminder.
- **Import:** a review of every sheet before anything is created, with the option to change each verdict.
- **Command palette:** Ctrl+K (⌘K on a Mac) searches pages, goals and tasks. Enter ticks a task off, opens a goal, or logs 15 minutes on a track.

Animations respect `prefers-reduced-motion`. The light that follows the cursor is on the overview only, and only with a mouse.

### Keyboard

| Keys                         | Where             | Does                                        |
| ---------------------------- | ----------------- | ------------------------------------------- |
| Ctrl+K / ⌘K                  | Anywhere          | Open or close the command palette           |
| ↑ ↓, Enter, Shift+Enter, Esc | Command palette   | Move, run, show the task in its list, close |
| Space, then ↑ ↓, Space       | Drag handle       | Pick up a task or problem, move it, drop it |
| Arrow keys, Home, End        | Heatmap, timeline | Step through days                           |

## How a workbook is read

Every sheet goes through the same three steps.

1. **Find the table.** The header is the first row of short labels, so title and instruction rows above it are skipped. Summary blocks under the table and "Total" rows are left out.
2. **Give each column a role.** Header words suggest one ("Status", "Due", "Done when", "Track") and the values have to agree. Otherwise the values decide: dates, checkboxes, comma-separated lists, row numbers, or the column of names that becomes the title.
3. **Decide what the sheet holds.**
   - **Tasks:** a title column plus progress, grouping or dates.
   - **Goals:** a sheet whose names another sheet groups by (for example `Roadmap.Phase` and `Checklist.Track`), or rows with an outcome or a time window. Windows such as "Jan 2027" or "Dec 17–31, 2026" become date ranges.
   - **Time log:** one dated row per day with minute columns. A header like `DSA (60)` sets a 60-minute daily target.
   - Weekday rotations, comparison tables, empty templates and hidden option lists are left out, each with a one-line reason.

Nothing is created until you confirm. The review shows each verdict, what every column becomes and a preview of the rows, and you can switch any sheet between tasks, goals and skip. Importing a file with the same name again updates what came from it and keeps your progress: ticked tasks stay ticked and time you logged in Senrigan wins over the sheet.

## Development

Requires Node 22 or newer.

```sh
npm install
npm run dev          # http://localhost:5173
```

| Script               | What it does                       |
| -------------------- | ---------------------------------- |
| `npm run dev`        | Start the Vite dev server          |
| `npm run build`      | Type-check and build to `dist/`    |
| `npm test`           | Run the Vitest suite once          |
| `npm run test:watch` | Run Vitest in watch mode           |
| `npm run lint`       | Lint with oxlint                   |
| `npm run format`     | Format with Prettier               |
| `npm run typecheck`  | Type-check without building        |
| `npm run test:db`    | Database tests (local backend)     |
| `npm run sync:local` | One sync against the local backend |

## Stack

React 19, TypeScript, Vite and CSS Modules, with Zustand for state, IndexedDB through `idb`, SheetJS for reading spreadsheets, dnd-kit for drag and drop and d3-shape for the timeline curve. Tests use Vitest and Testing Library.

| Folder          | Holds                                                               |
| --------------- | ------------------------------------------------------------------- |
| `src/workbook/` | Reading files and working out what each sheet and column means      |
| `src/data/`     | Records, IndexedDB, the store with optimistic saves, derived data   |
| `src/features/` | One folder per page, plus the import review and the command palette |
| `src/ui/`       | Shared pieces: heatmap, timeline, rings, rolling numbers, checkbox  |
