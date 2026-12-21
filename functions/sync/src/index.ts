/**
 * The sync job's AWS Lambda handler. EventBridge Scheduler runs it every three
 * hours; each run syncs the handles that are due. See docs/sync.md.
 */
import { createClient, type AwsCredentialsProvider } from '@aws-amplifygen3/backend-client-js'
import { livePlatforms } from './platforms/index.ts'
import { runSync } from './worker.ts'

function env(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} isn’t set.`)
  return value
}

/** Lambda gives the function its execution role's credentials in these variables. */
const roleCredentials: AwsCredentialsProvider = async () => ({
  accessKeyId: env('AWS_ACCESS_KEY_ID'),
  secretAccessKey: env('AWS_SECRET_ACCESS_KEY'),
  sessionToken: process.env.AWS_SESSION_TOKEN,
})

// Signed requests run as service_role, which can write every user's solves.
const db = createClient(env('AMPLIFY_BACKEND_URL'), { awsCredentialsProvider: roleCredentials })
const platforms = livePlatforms()

export async function handler() {
  const summary = await runSync(db, platforms, {
    log: (event) => console.log(JSON.stringify(event)),
  })
  console.log(JSON.stringify({ event: 'run', ...summary }))
  return summary
}
