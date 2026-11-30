# Media search, Saved, and add-ons

The main search bar looks up media through connected add-ons and external databases. Saved is the media library: opening a result or playing a preview does not save it. The existing saved-posts view remains accessible through Posts. The player's folder/artwork button opens saved media.

Saved supports collections (arbitrary names, one per line), movie/show/music filters, series and season/episode selection, album/artist grouping, title/recent sorting, search, and resume views. Import files is optional; importing a file explicitly adds it to Saved. Unsave removes its saved status while retaining an imported file as an available local source. Saved records and files live in the browser's IndexedDB; external Saved results are metadata/source references. Starting a torrent explicitly downloads pieces into the private server-side playback cache.

## Add-ons

Saved → Add-ons → Add accepts an HTTP add-on `manifest.json` URL, including configured URLs and `stremio://` links. Remote manifests require HTTPS; localhost HTTP is supported for self-hosted desktop add-ons. The application is a standalone HTTP protocol client. It does not embed or require the Stremio application or an account. The official add-on SDK is a development-only test dependency.

Supported:

- Manifest discovery and string/object resource declarations, types and ID-prefix filtering.
- Catalog browsing, search-capable catalogs in the main search bar, required extras, and older `extraSupported` declarations.
- Detailed metadata, posters/artwork, cast, and video/season/episode data.
- Stream discovery, direct HTTP(S) media through a local Range-capable proxy, and external playback links.
- Inline `video.streams` supplied by metadata, including their exclusive source behavior.
- Subtitle resources and stream-provided subtitles, with video ID/size and the standard OpenSubtitles file hash for sufficiently large local files.

Requests are made in response to user searches, explicit catalog browsing, playback source selection, or enabled automatic metadata matching during import. Catalogs are not recommendations and are not loaded as a feed on launch. Add-on `player` and `library` activity-reporting resources are not invoked. Next-episode continuation is off by default and requires an explicit playback preference.

Torrent hashes/magnets, exact torrent file indexes, browser-compatible torrent streams, native HLS and FFmpeg conversion of finite video are implemented by the standalone [playback engine](playback-engine.md). Unsupported protocols (including YouTube-specific IDs, IPFS, NZB/archive extraction and DRM) remain explicit. Add-ons requiring configuration should be configured with their provider before pasting the ready manifest URL.

Configured transport URLs can contain keys and are stored server-side in `.local/media-addons.json` with private file permissions. The installed list exposes manifest details and an opaque key, not the configured transport URL. Playback uses temporary local tickets; provider-request headers stay on the server. API routes accept local, same-origin access only. Credentials must be entered in the local application, not chat.

## Metadata and cast

Automatic metadata searches connected search-capable add-ons and database providers when enabled. Filename parsing recognizes release years and SxxExx episode markers. A single exact title/year match may be applied automatically; ambiguous results remain for manual Match metadata selection. Matching runs sequentially and does not overwrite edits or resurrect deleted files while a lookup is pending. Turn Automatic metadata off in Saved to stop future matching. File contents remain local; title queries are sent to the lookup providers.

Movie/show defaults use Cinemeta's HTTP metadata service. Music defaults use Apple's catalog; album/artist/book/game searches also use the existing catalog adapters. Cast appears only after pressing Cast and only contains information supplied by the provider. Missing cast remains unavailable. Artwork is supplied by the database/add-on; no artwork or identity match is invented.

## Music for a title

Open a movie/show result → Music. Search returns published soundtrack albums; choose an album to see its available tracklist. Track totals are compared with the provider's album count; partial lists show their returned/expected counts. This is not a guarantee of every song or unreleased cue heard in a film/episode.

Preview plays the provider's available sample, clearly marked Preview. Save stores the selected track in Saved; Save album saves the available tracklist. Saving metadata does not provide a full-song license or download. Music supplied directly by a connected add-on can use that add-on's playback sources. The Apple catalog's availability and previews depend on its region and inventory.

## Validation

`npm run check` and `npm test` cover the app and protocol/data helpers. The fixture under `test/fixtures/media-platform.cjs` uses the real official add-on SDK to test manifest/catalog/meta/stream/subtitles and inline streams. It serves synthetic movie/show/cast/album data and locally generated media on ports 3001/33333, and redirects the default Cinemeta/Apple requests only inside that test process. These fixture results do not establish live third-party catalog correctness. It requires development dependencies, ffmpeg, and no installed add-ons in this checkout; stop it to clean up its registry and temporary files.

Browser checks passed main-bar media search, explicit Saved behavior, cast, album tracklists, previews and saving, HTTP Range playback, add-on subtitles, automatic metadata/artwork matching, collection persistence, season/episode selection, and mobile layout. A real HTTPS integration also passed the official public static Big Buck Bunny add-on's manifest, catalog, metadata and stream listing; its media was not downloaded or played during that check.

The current cloud network policy blocks `v3-cinemeta.strem.io` and `itunes.apple.com`, so live searches from those services remain unverified here. Those domains and any chosen add-on/media/artwork hosts need network access in the running environment. No environment was published or GitHub push made by this change.

References:

- https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/protocol.md
- https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/manifest.md
- https://github.com/Stremio/stremio-static-addon-example
- https://performance-partners.apple.com/search-api

Saved collections can contain nested folders with no application depth or count cap. New collections use the currently open folder as their default parent. Use a folder's Move control or drag it onto another folder; move it to Saved using the root breadcrumb. Moving a folder preserves its descendants and media memberships, and self/descendant moves are rejected. Folder search includes descendant folders and media. Existing flat collections remain at the root until moved; hierarchy persists locally alongside the existing collection registry.

## Shared items and organization

Saved uses one item ID for organization and playback progress. Select → Organize supports bulk copy/move from the current collection, tags with custom colors, watched/unwatched state, queue/play-next, removal from Saved, and explicit merge. Drag items onto a collection to move from the current collection; hold Ctrl to copy. View options includes duplicate review. Local duplicates use a full-file SHA-256 calculated only on that explicit action; metadata duplicates require exact provider identifiers or original URLs. Similar titles are not treated as identity proof. Review and confirm before merging.

Merge keeps the selected primary ID, all files/provider alternatives, collections, tags, notes, original post variants, and the furthest existing progress. Existing queue references are remapped. Undo restores records, queue references, progress, memberships and saved state. Undo is session-scoped, also covers folder moves, and is available in the same toolbar or Ctrl/Cmd+Z outside text fields. No separate organization page or search input was introduced. Backups include linked files, alternatives, notes and playback preferences.

The existing details panel opens Organize, Sources, Replace file, and Notes. Sources selects a preferred local file or public/provider alternative. Add file adds another copy; Replace file replaces the selected local file while keeping item ID, notes, tags, collection membership and resume time. Undo can recover the old file. A provider link can remain alongside an owned file. File bytes imported into IndexedDB are retained; no external desktop file path permission is assumed. Missing references can be repaired by choosing a file again.

Saved supports explicit podcast and audiobook types, in-progress and watched/unwatched filters, and track/disc metadata. Artist/album/series grouping uses the existing view controls. Full text search also matches notes and applied tag names. Completion is distinct from a resume offset; finishing an item marks it watched/completed while resetting its resume offset. Source records and saved copies retain their existing identity/evidence rules.

## Sources and recovery

Availability labels distinguish local files, streams, provider selection, external originals, unavailable items and known removed/missing records. They do not claim a remote URL has been tested just because it exists. Playback errors offer Retry, linked source choice and original links where available. Trying another linked source automatically is opt-in per item; it defaults off. Remote accounts, DRM, network policy and provider permissions are not bypassed.

An add-on stream picker can remember the chosen provider and stream label for that item. It fetches fresh temporary playback tickets when the user plays it again; opaque playback tickets are not saved as enduring provider identity. Choose provider stream reopens selection. Compatible multi-level HLS exposes Automatic/manual quality and HLS audio tracks through the same player; direct files without alternate levels/tracks keep those controls unavailable. Converted finite media still depends on FFmpeg; some source-specific protocols and DRM remain unsupported as described in playback-engine.md.

Public source pages now distinguish empty loaded updates from unavailable updates, and unavailable profile discovery from an empty biography. Old successful cached content stays available during refresh failures. Actual live YouTube/Wikidata/etc. remain dependent on the environment network configuration and provider credentials; fixture success does not establish live access.

## Continuation and local audio

Player options → Continuation holds queue continuation, episode continuation, shuffle, gapless local music, and a custom crossfade duration in whole seconds. Every option starts off. Queue continuation uses only the explicitly built queue; shuffle does not choose recommendations or unrelated library items. Episode continuation follows provider season/episode order. The existing next/previous buttons navigate episodes without introducing another transport. Queue position and resume state persist; reloading restores paused playback.

Gapless/crossfade uses decoded local music scheduled on a Web Audio sample clock. It preloads only the next explicit local queue item, honors repeat/queue changes, and leaves external streams on their ordinary playback path. Crossfade is clamped to the available track durations. It requires decodable audio and enough browser memory; large or unsupported files can use the offered standard-playback fallback. Audio controls include optional RMS normalization for local audio, with bounded gain and peak protection; it does not modify files and is not an EBU R128/LUFS mastering measurement. Reduce loud peaks remains a separate optional compressor. Remote streams are not decoded wholesale to normalize them.

Checks: `scripts/verify-media-workspace-desktop.cjs` exercises bulk organization/undo, full-file duplicate merge/undo, sources/notes, real scheduled crossfade timing and RMS gain, queue completion and paused reload. `scripts/verify-media-recovery-desktop.cjs` checks relinking/progress and failed-stream fallback against the owned Sources fixture. `scripts/verify-media-provider-preferences.cjs` checks official add-on SDK integration, remembered provider selection and subtitles against the owned media fixture. The latter two fixture processes must be started explicitly. These desktop scripts use `NAV_PLAYWRIGHT_MODULE` and `NAV_CHROMIUM_PATH` to select existing installations.

## PDF and EPUB reading

Import a PDF or EPUB through Saved → Import files, then choose Read on its card or details. Existing catalog items can be linked to a file through Sources → Add file or Replace file. A direct PDF/EPUB URL can also be added through Sources; opening it downloads the contents through the existing public media proxy. Catalog metadata alone does not provide a readable file. No book lookup or download runs just by opening Saved.

PDF preserves page layout with selectable text, previous/next pages, a custom page number, custom zoom, optional page themes and a table of contents when supplied by the PDF. Password-protected PDFs prompt locally; passwords are not saved. EPUB supports chapter navigation, EPUB 3 navigation/EPUB 2 NCX, internal chapter links, embedded images, custom text size, three font families and dark/light/sepia themes. EPUB uses a consistent reading layout rather than publisher CSS. Scripts, forms, embedded media and automatic external requests are blocked. External links require a click. DRM-encrypted EPUB chapters are unsupported.

Page/chapter and scroll position are stored with the item in IndexedDB. Reader preferences are local and included in full backups, along with book files and reading position. In progress and smart collections use reading progress. Finished is an explicit choice in Appearance. Books open in the reader without taking over ongoing music. PDF rendering, fonts, character maps and EPUB assets are served locally; no reader CDN is required.

Verification: `npm run verify:books` uses owned, generated PDF/EPUB fixtures in headless Chromium. Set `NAV_PLAYWRIGHT_MODULE` and `NAV_CHROMIUM_PATH` if they are not installed on the default paths. It checks PDF rendering/selectable text/navigation/resume/zoom, EPUB chapters/type/themes/scroll restoration/reload, isolation of scripts and remote images, malformed-file handling and player separation. Optional `NAV_AXE_PATH` enables an accessibility audit of the reader controls.

## Contextual controls

Saved uses the Filters button in the shared search bar for type, grouping, sorting and library options. Collections are navigated through folders and breadcrumbs. Item editing is available in Details; file replacement is in Details → Sources alongside the other file and link choices. Cast, soundtrack and metadata controls appear when applicable. Books are excluded from audio queue actions. Settings groups timestamp precision and messaging connections under Messages. Page headings already supplied by workspace tabs remain available to assistive technology without a second visible title.

## Photos and personal videos

Saved → Gallery shows photos and videos in date groups. Use Import files or drop files into Saved; dropping onto a collection imports into that collection. Collections also serve as photo/video albums, including nested collections. Gallery uses the same tags, notes, duplicate review, backup, bulk organization and search as the rest of Saved. It has no separate file store or album hierarchy. The Sources folder remains in All rather than the gallery.

JPEG/PNG/WebP/AVIF and other browser-readable images open in a viewer with previous/next navigation, custom integer zoom, fit, view rotation and original-file download. Info shows dimensions, file size/type and available EXIF capture/camera details only when opened. Gallery groups by EXIF capture date, falling back to file modification date and then import date. The existing search bar also matches original filenames, camera make/model and capture dates. Rotation and zoom affect the view; originals are unchanged.

Thumbnail generation and EXIF parsing happen locally. Videos imported from Gallery are personal videos and skip film metadata searches. Video previews require an explicit Play action and use the existing player, including its timeline, volume and playback controls. Photos do not enter the audio queue. Photo controls omit music/film metadata, completion and playback actions; Gallery omits grouping/sorting controls that would conflict with its date timeline. Generated thumbnails are retained in backups but do not inflate the original-file count.

Files remain in browser IndexedDB and can be exported in the existing full backup. This does not add an Immich server, phone backup, face recognition or cloud synchronization. Format support depends on the browser; unsupported HEIC/RAW/codecs are not converted, and their originals remain downloadable. No application file-size cap is introduced.

`npm run verify:gallery` generates owned JPEG/PNG/video fixtures and checks EXIF dates, thumbnails, albums/reload, shared tags/search, zoom/rotation, byte-identical original download, drag-and-drop, unsupported-image handling, and explicit playback through one player. It requires Chromium, Playwright and FFmpeg; `NAV_AXE_PATH` optionally enables a WCAG audit of the viewer.

## Duplicate upload prevention

File imports automatically compare SHA-256 fingerprints of the original bytes before generating previews or storing a new item. Renamed files and identical files within one batch are skipped; different files with the same name are retained. This applies to Import files, the player's import action, collection uploads and drag-and-drop. Originals already attached as alternate sources are also checked. Older files without fingerprints are checked lazily when their size matches an incoming file. Derived thumbnails are excluded from matching.

Importing an existing file into another collection reuses the existing item and adds that collection membership. An unsaved existing item returns to Saved. Its title, notes, tags, other collections and reading/playback state are retained. Add file and Replace file reject a file that already exists in the library rather than creating another stored copy or silently merging items. Existing duplicates remain available for explicit review through Filters → Duplicates.

Hashing reads 4 MiB slices rather than loading the complete original into the hash buffer. Imports are serialized, with an origin-wide Web Lock and a fresh library read where the browser supports Web Locks. Failed reads/writes do not reserve a fingerprint, so failed files can be retried. Import status reports imported, skipped and failed counts without adding another control. This is exact-byte matching; edited, resized or recompressed versions remain separate files.

Checks: `npm run verify:duplicates` exercises the real browser upload/drop paths, renamed copies, same-batch duplicates, different bytes under the same name, legacy files, collection reuse, concurrent tabs, Add/Replace protection, and read/write failure recovery. Hash tests verify SHA-256 values and bounded reads. Gallery, book and existing library organization checks cover the surrounding workflows.
