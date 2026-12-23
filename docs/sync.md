# The sync job

The sync job ticks problems off the CP page by itself. Every three hours it reads each user's public LeetCode and Codeforces profile, saves the problems they've solved, and looks up titles, difficulties and tags for the problems in everyone's lists. It also saves both platforms' upcoming contests for the CP page's contest list.

It's an AWS Lambda function in [`functions/sync`](../functions/sync), started by an EventBridge Scheduler schedule. Both are defined in [`functions/template.yaml`](../functions/template.yaml) and deployed with AWS SAM, separately from the site.

## What it reads

- **Codeforces:** the public API (`user.status`, `problemset.problems`, `contest.list`), one request every two seconds, the limit Codeforces publishes. The first sync reads a handle's whole history. Later syncs read only submissions newer than the last one seen.
- **LeetCode:** the GraphQL endpoint that leetcode.com's own pages use (`recentAcSubmissionList`, `question`, `upcomingContests`), one request a second. LeetCode shows anyone only a user's 20 most recent accepted submissions, so the first sync can't see older solves. Users tick those by hand. LeetCode has no public API and its terms don't allow scraping, so this part can stop working or be blocked at any time. If that happens, Codeforces keeps syncing and LeetCode syncs show an error on the CP page.

Senrigan never asks for passwords or session cookies. Everything it reads is public.

## How a run works

1. For each platform, the job reads the contests that are coming up or running and saves them with `save_contests`. In one transaction, that saves new and moved contests, deletes upcoming ones the platform no longer lists (cancelled), and deletes finished ones. A platform that can't be read keeps the contests it had.
2. `claim_sync_jobs` makes sure every LeetCode and Codeforces handle has a row in `sync_state`, then claims up to 40 that are due. A handle is due when it has never been synced, its next sync time has passed, or its owner changed it. Claimed rows are locked for 10 minutes, so two runs never sync the same handle.
3. For each handle, the job reads new solves and saves them to `solves` with `source = 'sync'`. A problem already ticked off keeps its row and its date.
4. It caches the details of newly solved problems in `problem_cache`. Codeforces sends them with the submissions; LeetCode problems are looked up, 20 per request.
5. It records the result in `sync_state`: when it finished and when the handle is next due, about three hours later. After a failure, it waits 15 minutes, then 30, 60 and so on up to 12 hours. A handle the platform doesn't know waits a day. The error shows under the handle on the CP page.
6. Last, `uncached_problems` lists up to 300 problems from users' lists that the cache doesn't know yet, and the job looks them up.

Users can read their own `sync_state` rows but not write them. Anyone can read `contests`, signed in or not. Only the job, which runs as `service_role`, can write it or call the job's functions.

## Run it on your computer

With `aws amplifygen3 local run` running:

```sh
npm run sync:local
```

This runs one sync against the local backend, with real requests to LeetCode and Codeforces. Add a handle on the local CP page first. A handle is synced once, then not again for three hours; change it on the page to sync it again sooner.

## Deploy it (once per environment)

You need the [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) and the AWS CLI, signed in as for the backend.

1. Deploy the site first, by merging into `main`. The deployment applies the `sync_state` migration the job needs.

2. Get the backend's address and branch:

   ```sh
   aws amplifygen3 backend info --env production --output json
   ```

   Note `BackendUrl` and `BranchArn`.

3. From the `functions` folder, build and deploy. Replace the two values with the ones from step 2:

   ```sh
   cd functions
   npm ci --prefix sync
   sam build
   sam deploy --stack-name senrigan-sync-production --resolve-s3 --capabilities CAPABILITY_IAM \
     --no-confirm-changeset --no-fail-on-empty-changeset \
     --parameter-overrides BackendUrl=<BackendUrl> BranchArn=<BranchArn>
   ```

   On Windows PowerShell, put the command on one line or end each line with a backtick (`` ` ``) instead of `\`.

4. Run it once without waiting for the schedule. Use the `FunctionName` that `sam deploy` printed:

   ```sh
   aws lambda invoke --function-name <FunctionName> out.json
   ```

   `out.json` shows the run's summary, such as `{"synced":1,"failed":0,"solvesFound":12,"problemsCached":12,"contestsSaved":7}`.

5. Read its logs:

   ```sh
   aws logs tail /aws/lambda/<FunctionName> --since 1h --format short
   ```

To deploy for `preview` as well, repeat steps 2 to 4 with `--env preview` and the stack name `senrigan-sync-preview`. To deploy a new version of the job, run `sam build` and `sam deploy` again from the commit you want. To remove it, run `sam delete --stack-name senrigan-sync-production`.

## Costs

The function runs 8 times a day for up to a few minutes, mostly waiting between requests. That's about 240 runs a month, a small fraction of Lambda's free allowance. Logs are kept for 14 days.

The bigger cost is the backend. Each run wakes it if it's asleep, and it stays awake for a few minutes after, which counts towards the Basic plan's monthly compute. Running every three hours keeps the job inside that plan; syncing much more often would need the Pro plan.
