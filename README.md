# Playbook

A private Kanban board built with React, TypeScript and Vite. Plan a sprint in your browser or connect Supabase for a separate board per guest.

## Run locally

Use Node.js 24 LTS and npm. From the repository root, run

```sh
npm ci
npm run dev:local
```

Open the URL Vite prints. **Local preview** always saves to browser storage. Return to the same browser profile, host and port to reopen that board.

### Try a sprint

1. Load sample tasks or choose **New task**. Assign multiple teammates and labels. Add teammates by name in **Team** or choose **New member** while editing a task. Names and avatars are private to your board.
2. Open a card to post a comment. Comments appear in chronological order with timestamps.
3. Drag a card between columns using the grip on touchscreens. With a keyboard, focus a card, press Enter, change **Column** and save.
4. Combine title search with priority, assignee and label filters. Totals still cover the entire board. Playbook highlights open tasks due today or tomorrow using your local calendar.

The four starting columns are permanent. Deleting a custom column returns its tasks and their comments to **To Do**.

## Connect Supabase

1. In a new Supabase project, enable anonymous sign-ins. Run [the schema](supabase/schema.sql) once in the SQL Editor.
2. Create `.env.local` next to `package.json`. Fill in both values using the project's HTTPS URL and browser publishable key.

   ```dotenv
   VITE_SUPABASE_URL=
   VITE_SUPABASE_PUBLISHABLE_KEY=
   ```

3. Start or restart `npm run dev` and check for **Guest board**. With both settings absent, this command starts a local preview.

Keep `.env.local` out of Git. Vite bundles `VITE_` values into the frontend, so never use a secret key, service role key or database password here. For a hosted build, provide the same two settings before `npm run build` and serve `dist/`.

Local tasks and guest tasks stay separate. Playbook reuses the guest session in your browser. Clearing site data can permanently remove access to that guest board.

## How a move is saved

Click **Save changes** and [Dialogs.tsx](src/Dialogs.tsx) passes the task to [board.ts](src/board.ts), which returns a new board. [useBoard.ts](src/useBoard.ts) updates React state, so the card moves while [supabase.ts](src/supabase.ts) saves. A failed save restores the previous board. A failed drag also offers **Retry**.

In guest mode, `save_playbook` checks the revision and saves in one transaction. If another tab saved first, reload and reapply your edit. Sending a whole board simplifies recovery but increases network traffic as the board grows.

The `playbook_boards` table holds revisions, custom columns, teammates and labels. Each task belongs to a guest, and each comment references both its task and its owner. Row Level Security limits reads and writes on all three tables to the current guest.

## Checks

```sh
npm test
npm run lint
npm run build
```

The browser tests use Playwright and installed Google Chrome. Run each server in one terminal and its test in a second terminal. These examples use PowerShell.

**Local interaction tests** exercise dragging, a failed save, retry, keyboard editing and the narrow layout.

```powershell
# Terminal 1
npm run dev:local -- --host 127.0.0.1 --port 5173 --strictPort

# Terminal 2
$env:BOARD_URL = 'http://127.0.0.1:5173'
npm run test:browser
```

**Optional Supabase tests** create real guest sessions and write test data. Use a test project configured as above. The tests check persistence and compare what separate guest sessions see.

```powershell
# Terminal 1
npm run dev -- --host 127.0.0.1 --port 5180 --strictPort

# Terminal 2
$env:BOARD_URL = 'http://127.0.0.1:5180'
npm run test:cloud
```
