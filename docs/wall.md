# The wall and browser state

## Anonymous public wall

- **Public page at `/wall`:** successful generations publish their **top comparison line** and the original thought, tone, context, effect, and length. No user identity is stored. The homepage reminds users that the wall is public and that names and private details should be left out of a thought.
- **One line per thought:** only the top comparison is published, and the wall keeps one line for each original thought. If the same thought or exact line already exists, nothing new is inserted. Existing duplicates are collapsed on read (and in the Blob snapshot), keeping the most-liked line for each thought.
- **Sorting and pagination:** sort by **Most liked** or **Newest**, with numbered pagination at **10 lines per page**. The first page is server-rendered; other pages and sort changes fetch only that page from `/api/lines`.
- **Likes:** heart like button stored on the line counter. Repeat likes are prevented per browser in `localStorage`; unlike history is not stored.

## Storage backends

The wall picks a backend in this order:

1. **PostgreSQL** when `DATABASE_URL` is configured: table `sideways_lines` (see [Database](database.md) and `db/migrations/002_generated_lines.sql`).
2. **Vercel Blob** when `BLOB_READ_WRITE_TOKEN` is configured: a private JSON document at `sideways-wall/lines.json` with read-modify-write updates. On Vercel this is the connected private `sideways-wall` store.
3. **None:** the app still generates comparisons, but the wall shows an unavailable state.

The Blob backend is fine for small traffic, but concurrent writes can race. Use PostgreSQL for a busy public wall.

## Homepage connections

- Returning visitors (a `localStorage` visit marker) see a featured line from the wall below the hero, with a like button, a `hide` control, and links through to `/wall`.
- The wall page has toggles for the featured wall line and the thought suggestions (`sideways.featured.hidden.v1`, `sideways.suggestions.hidden.v1`).
- The homepage also has a **Start from** suggestions section with shuffle and hide/show controls.

## Generation and browser state

- **Draft inputs survive navigation:** the thought, tone, setting, effect, length, and manual-effect flag live in a client store (`lib/generation-store.ts`) and are mirrored to `sessionStorage` (`sideways.draft.v1`). They survive client-side navigation and page refresh.
- **Generation runs across pages:** "Find the words" starts the request in the global store, not a component effect. You can navigate to `/how-it-works`, `/why`, or `/wall` while it runs. When it finishes, a toast appears on the current page with an action to open or scroll to the results on the homepage.
- **History is browser-local:** up to 50 completed generations are stored in `localStorage` (`sideways.history.v1`) and can be restored or cleared from the homepage.
- **No server-side run persistence:** prompts, full candidate pools, and traces are not saved server-side. Only the top line and original thought are published to the public wall (if a wall backend is configured).

## Sideways agent skill export

The results Export menu has **Copy Sideways skill** and **Download Sideways skill**, producing a standalone `SKILL.md` with `name: sideways` frontmatter, when-to-use guidance, workflow, output contract, tone/length guidance, and the current generation as a worked example so an agent can use it directly. A standard Markdown export of the generation is also available.
