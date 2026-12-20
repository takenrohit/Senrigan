# Accounts and sync

Senrigan works without an account: everything is saved in the browser. When the site has an AWS Amplify backend, people can create an account, and their tasks, goals and time are then saved in a Postgres database and appear on every device they sign in on.

## How it works

- **Sign-in:** Amplify's managed auth with email and password. Settings live in the `backend.auth` block of [`amplify.jsonc`](../amplify.jsonc).
- **Data:** one table, `records`, created by [`migrations/20261220090000_create_records.sql`](../migrations/20261220090000_create_records.sql). Each row is one of the app's records stored as JSON, keyed by owner, collection and id. Row-level security limits every signed-in user to their own rows, and signed-out requests can't read the table at all.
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
