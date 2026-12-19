# Senrigan

Senrigan (千里眼, "the eye that sees a thousand miles") is a tracker that starts from the spreadsheet you already keep. Drop in an Excel workbook and Senrigan reads every sheet, works out which rows are tasks, which are goals and which are time logs, and turns them into a dashboard you can check off.

Everything runs in the browser. Files are parsed locally and your data is stored in IndexedDB on your machine; nothing is uploaded.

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
