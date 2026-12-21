/**
 * Runs one sync against the local backend, with real requests to LeetCode and
 * Codeforces: `aws amplifygen3 local run`, then `npm run sync:local`.
 */
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { livePlatforms } from './platforms/index.ts'
import { runSync } from './worker.ts'

const url = process.env.AMPLIFY_BACKEND_URL ?? 'http://localhost:3001'
// The local gateway accepts any signature; requests signed this way run as service_role.
process.env.AWS_REGION ??= 'us-east-1'
const db = createClient(url, {
  awsCredentialsProvider: async () => ({ accessKeyId: 'local', secretAccessKey: 'local' }),
})

const summary = await runSync(db, livePlatforms(), {
  log: (event) => console.log(JSON.stringify(event)),
})
console.log(JSON.stringify({ event: 'run', ...summary }))
