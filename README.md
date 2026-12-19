# Senrigan

Senrigan (千里眼, "the eye that sees a thousand miles") is a tracker that starts from the spreadsheet you already keep. Drop in an Excel workbook and Senrigan reads every sheet, works out which rows are tasks, which are goals and which are time logs, and turns them into a dashboard you can check off.

Everything runs in the browser. Files are parsed locally and your data is stored in IndexedDB on your machine; nothing is uploaded.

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

| Script               | What it does                    |
| -------------------- | ------------------------------- |
| `npm run dev`        | Start the Vite dev server       |
| `npm run build`      | Type-check and build to `dist/` |
| `npm test`           | Run the Vitest suite once       |
| `npm run test:watch` | Run Vitest in watch mode        |
| `npm run lint`       | Lint with oxlint                |
| `npm run format`     | Format with Prettier            |
| `npm run typecheck`  | Type-check without building     |

## Stack

React 19, TypeScript, Vite, CSS Modules. Tests use Vitest and Testing Library.
