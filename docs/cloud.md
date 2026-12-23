# Accounts and sync

Senrigan works without an account: everything is saved in the browser. When the site has an AWS Amplify backend, people can create an account, and their tasks, goals and time are then saved in a Postgres database and appear on every device they sign in on.

## How it works

- **Sign-in:** Amplify's managed auth with email and password, and Google and GitHub once they're [turned on](#google-and-github-sign-in). Settings live in the `backend.auth` block of [`amplify.jsonc`](../amplify.jsonc).
- **Data:** one table, `records`, created by [`migrations/20261220090000_create_records.sql`](../migrations/20261220090000_create_records.sql). Each row is one of the app's records stored as JSON, keyed by owner, collection and id. Row-level security limits every signed-in user to their own rows, and signed-out requests can't read the table at all.
- **CP tracker:** its own tables (`platform_handles`, `lists`, `list_items`, `solves`), created by [`migrations/20261220105751_create_cp_tracker.sql`](../migrations/20261220105751_create_cp_tracker.sql), with the same rule: each user reads and writes only their own rows. A list item holds the user's topic, difficulty from an imported sheet, and remarks. `problem_cache` holds public problem titles, difficulties and tags, which anyone can read and only the backend's jobs write; `contests` holds upcoming LeetCode and Codeforces contests on the same terms. The CP page needs a backend, so it isn't shown on builds without one. Signed out, it shows only the contests.
- **Writes:** the `apply_change` database function applies each change set in one transaction, so an import lands whole or not at all. The app still shows changes at once and rolls them back if a save fails.
- **First sign-in:** if the account is empty and the browser already has data, that data is copied into the account. The browser's copy stays; signing out goes back to it.
- **Builds without a backend** (CI, a fork, `npm run dev` on its own) don't show the account link and never load the backend SDK.

The site's build gets `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` from Amplify. Neither is a secret: what a request can do is decided by row-level security.

## Turn it on for the deployed site (once)

You need the AWS CLI v2 (it includes `aws amplifygen3`).

1. Sign in, using the Region the app is in:

   ```sh
   aws login
   aws configure set region ap-south-1   # your app's Region
   ```

2. From the repository folder, check the app has no backend yet. The output shows `"Backend": null`.

   ```sh
   aws amplifygen3 app get --app senrigan --output json
   ```

3. Amplify won't add a backend while an environment deploys pull requests from forks, and `preview` does by default:

   ```sh
   aws amplifygen3 env edit --env preview --deploy-on-fork-pull-request disable
   ```

4. Create the backend. This makes the database and sign-in, empty:

   ```sh
   aws amplifygen3 app edit --app senrigan --backend add
   ```

5. Wait until `aws amplifygen3 app get --app senrigan --output json` shows `Backend.Status` as `READY`, then merge the pull request that adds this file. The deployment from `main` applies the migration and builds the site with the backend settings.

6. Check:

   ```sh
   aws amplifygen3 migration list --env production   # the migration shows as applied
   ```

   Open the site. The sidebar now shows **Sign in to sync**.

Each environment has its own database and users, so an account made on a preview deployment doesn't exist in production.

## Google and GitHub sign-in

The account page shows a **Continue with …** button for each provider the backend has turned on, and none while there are none. Signed in, the page lists the providers so a user can link the others to the same account. Linking needs the same email address on both sides.

Turning them on takes an OAuth app at each provider, a secret per environment and a few lines in `amplify.jsonc`. Do the steps in this order: a deployment whose `amplify.jsonc` names a secret that isn't stored yet fails with `CONFIG_RETRIEVAL_FAILED`.

1. Get the backend's address. The callback for each provider is this `URL` followed by `/auth/callback/google` or `/auth/callback/github`.

   ```sh
   aws amplifygen3 backend info --env production
   ```

2. **Google:** in the [Google Cloud console](https://console.cloud.google.com/), create a project, then open **Google Auth Platform**.
   - Under **Branding**, set the app name to Senrigan and add a support email.
   - Under **Audience**, choose **External** and publish the app. Senrigan only asks for the name and email, so Google doesn't need to review it.
   - Under **Clients**, create a **Web application** client and add `<URL>/auth/callback/google` to **Authorized redirect URIs**. Copy the client ID and secret.

3. **GitHub:** under **Settings → Developer settings → OAuth Apps → New OAuth App** on github.com, set the homepage to the site's address and the authorization callback URL to `<URL>/auth/callback/github`. Register it, then **Generate a new client secret**. Copy the client ID and secret.

4. Store both secrets for every environment that deploys, `production` and `preview`. Each command asks for the value without showing it.

   ```sh
   aws amplifygen3 var set GOOGLE_CLIENT_SECRET --secret --scope BACKEND --env production
   aws amplifygen3 var set GITHUB_CLIENT_SECRET --secret --scope BACKEND --env production
   aws amplifygen3 var set GOOGLE_CLIENT_SECRET --secret --scope BACKEND --env preview
   aws amplifygen3 var set GITHUB_CLIENT_SECRET --secret --scope BACKEND --env preview
   ```

   Preview deployments need the secrets to deploy, but provider sign-in only works there if you also add the preview backend's callback URLs at Google and GitHub.

5. Add the providers to the `auth` block in `amplify.jsonc`, with the two client IDs, and merge. Client IDs aren't secrets.

   ```jsonc
   "auth": {
     "appName": "Senrigan",
     "emailAndPassword": { "enabled": true, "minPasswordLength": 10 },
     "socialProviders": {
       "google": { "clientId": "…apps.googleusercontent.com", "clientSecret": "${env:GOOGLE_CLIENT_SECRET}" },
       "github": { "clientId": "…", "clientSecret": "${env:GITHUB_CLIENT_SECRET}" }
     },
     "account": { "accountLinking": { "enabled": true } }
   }
   ```

   With linking on, a signed-in user can link a provider account whose email the provider reports as verified. Signing in with a provider for an email that already has an account links to it only when that account's email is verified too. Otherwise the person is asked to sign in the way they did before and link the provider from the account page.

For `aws amplifygen3 local run`, put the same two lines in `.secrets/client_secrets.env` (Git ignores it), for example `GOOGLE_CLIENT_SECRET=…`. Without them `local run` stops with `missing_client_secret`. To try Google locally, also add `http://localhost:3001/auth/callback/google` to the client's redirect URIs. A GitHub OAuth app takes only one callback URL, so GitHub sign-in works on the deployed site only.

## Run it on your computer

Needs Docker (or Finch) running.

```sh
aws amplifygen3 local run
```

This starts a local database, sign-in and data API, applies the migrations and starts the Vite dev server with the backend settings. Emails, such as password resets, land in Mailpit at http://localhost:8025. `aws amplifygen3 local stop` stops it and keeps the data.

## Changing the table later

Never edit an applied migration. Create a new one and write the change in it:

```sh
aws amplifygen3 local migration create --description "what changes"
```

Records are JSON, so adding a field to a record type in `src/data/types.ts` needs no migration.

## Costs and limits

On Amplify's free Basic plan the backend sleeps after 5 minutes without traffic and wakes in seconds on the next request. After 7 days with no use at all it is paused, and requests fail until you run `aws amplifygen3 backend resume`. If that happens, the site shows that it couldn't reach the account and nothing is saved until the backend is back.
