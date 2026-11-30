# Subscriptions, offline copies, and smart collections

## OPML

Sources → Subscriptions imports/exports OPML. Import previews feed/folder counts, supports a parent category, and adds subscriptions only after Import. It does not refresh providers or start account discovery during import. Nested folder names are retained and matching feed links are reused. Export contains enabled RSS-compatible connections, including derivable YouTube channel RSS, Mastodon, Tumblr and Reddit feeds. Accounts without a real RSS equivalent are omitted rather than inventing a feed URL. Private-network URLs, embedded URL credentials, malformed XML and document entities are rejected. Invalid links are reported as skipped.

Standard readers can use the exported RSS URLs. Additional `navSource*`, `navKind` and `navUrl` attributes preserve multi-feed source grouping and account types on reimport into this app. Imported custom IDs group feeds inside that file; they do not establish a verified external identity. Source account discovery and evidence rules still apply separately. OPML files contain the subscription URLs, which can include private feed tokens; keep exports appropriately private.

## Offline copies

An item's existing details actions include Download (or Download preview), Available offline, and Remove download. Supported downloads are complete direct HTTP files, a chosen direct HTTP add-on stream, public single-track streams, and catalog previews where supplied. A provider item may need to be played/selected first so its current direct stream is known. Album collections, HLS/DASH manifests, live channels, torrents and DRM are not converted into offline downloads by this feature. Downloading a preview keeps its preview label; it does not obtain a full licensed track.

Progress is visible and Cancel aborts the transfer. A file is stored only after the full response has completed and the storage transaction succeeds. A failed/cancelled transfer does not leave a partial saved copy. No application file-size cap is added, but browser memory/storage and provider restrictions still apply. Finite files without a Content-Length are supported when their transfer ends normally.

Downloaded copies are linked alternatives on the same item ID. Tags, collections, notes, original links and playback progress stay attached. Playback prefers an available local copy when no explicit source preference is set; when the browser is offline, local copies are used without provider requests. Imported files and downloaded copies are labeled separately. Remove download removes only downloaded alternatives, retaining imported files and original provider links. The operation is undoable. Playback-cache cleanup keeps these saved files, and full app backups include them. The application must still be available locally or already loaded; this does not add a service-worker offline app shell.

## Smart collections

New collection has Manual and Smart types. Smart rules can combine media type, source selection, tags, unread posts, completion, in-progress state and offline availability. Criteria are ANDed; selected sources are alternatives and all selected tags must match. Empty source/tag selections mean any. Rules never recommend items or play anything automatically.

A smart collection evaluates saved media and already loaded, enabled posts from followed sources, including local posts. It does not fetch more source history in the background. Unread applies to post read state; completion applies to watched/completed media state. Media in-progress uses the existing playback position. Availability of source records still depends on connected providers and the fetched history window.

Edit rules replaces Add items inside a smart collection, since membership is computed. Generated source post results can be read or saved individually through the existing details panel. Reading a post updates unread membership. The existing search bar searches the open collection, including post bodies; no second search field is added. Rules and nested folder placement persist across reload and full backup/restore. Manual collection membership is separate from rule membership.

## Verification

`npm run check` and `npm test` cover XML round-tripping, URL/entity rejection, offline-copy preservation and rule semantics. `scripts/verify-portability-offline-smart.cjs` uses the owned Sources fixture on port 3004 and installed Playwright/Chromium selected with `NAV_PLAYWRIGHT_MODULE` / `NAV_CHROMIUM_PATH`. It checks import/export and deduplication without import-time refreshes, nested categories, unread rules, shared-bar collection search, read-state membership, reload, a completed download, playback with the browser offline, removal retaining the original source, and transfer cancellation. These are actual local HTTP/IndexedDB/browser checks, not live-provider verification.
