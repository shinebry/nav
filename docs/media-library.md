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

Requests are made in response to user searches, explicit catalog browsing, playback source selection, or enabled automatic metadata matching during import. Catalogs are not recommendations and are not loaded as a feed on launch. Add-on `player` and `library` activity-reporting resources are not invoked. Automatic next-episode playback is not introduced.

Torrent hashes/magnets, exact torrent file indexes, browser-compatible torrent streams, native HLS and FFmpeg conversion of finite video are implemented by the standalone [playback engine](playback-engine.md). YouTube video IDs open the official embedded player in Nav, subject to YouTube’s embedding rules. Set `NAV_STREMIO_SERVER_URL=http://127.0.0.1:11470` on the Nav host to use an existing Stremio streaming server for RAR, ZIP, 7z, TAR, TGZ, NZB, and FTP sources. HTTPS player frames can open in Nav in a sandbox, with a provider link available if embedding fails. IPFS and provider-specific DRM remain unsupported. Add-ons requiring configuration should be configured with their provider before pasting the ready manifest URL.

Configured transport URLs can contain keys and are stored server-side in `.local/media-addons.json` with private file permissions. The installed list exposes manifest details and an opaque key, not the configured transport URL. Playback uses temporary local tickets; provider-request headers stay on the server. API routes accept local, same-origin access only. Credentials must be entered in the local application, not chat.

## Playback and appearance

In the Sources picker, filter by resolution, release quality, add-on, text, or in-app playback availability. Resolution and release quality use the labels and filenames supplied by the add-on. These preferences are stored in the current browser.

Use **Cinema mode** above the video to enlarge it and dim the surrounding app while staying in the window. Escape exits cinema mode. **Settings → Appearance** offers Dark, Light, and a custom two-color gradient.

## Music, lyrics, and radio

Imported tracks use readable file tags or an artist–title filename to identify the recording. Nav checks LRCLIB for lyrics after import when it can identify the artist and title and no timed lyrics are available yet. Nav keeps saved and database lyrics separately and prefers a timed version by default. Plain lyrics are available in the expanded view when there is no timing. The dock displays one timed line using the existing seek bar, with toggle, timestamp, and expand controls. **Select or manage lines → Select lines** can copy selected text or save a PNG.

**Music sources** shows the active recording, alternate saved sources with a matching track identity, and the available lyric versions with **Timed** or **Untimed** labels. Apply a preference to the track, the saved album, or selected songs by the same artist. Audio provider preferences fall back to each song's own source when there is no matching alternative. Explicit and clean-version labels come from provider metadata.

Reuse starts as **Unverified**. For a direct audio URL, provide the artist release and the matching Wikimedia Commons file record in **Music sources → Verify license**. Nav checks for the exact audio URL, the attribution link and a matching Creative Commons statement before displaying the license and its reuse conditions. A missing match does not establish either permission or a prohibition.

For an imported audio file, **Stems → Separate track** runs the open-source Demucs HTDemucs model on the Nav server. The mixer provides vocals, drums, bass, and other instruments with individual gain, live level meters, and mute controls. Open **Equalizer** in Stems to adjust bass, mids, and treble through the same audio pipeline. It follows the existing time bar and can switch back to the original mix. Separation leaves the original file unchanged and clears temporary stem files after loading. Install Demucs and a Torchaudio WAV backend such as SoundFile on the server, or set `NAV_DEMUCS_PATH` to its executable. Nav also detects `.local/demucs/bin/demucs`. The model is cached under `.local/demucs-models` by default.

On browsers with Document Picture-in-Picture, the dock can float music playback with an independent lyrics toggle. Translation uses the browser's Translator API where the selected language pair is available. Translated lines keep the original timestamps.

Search **Radio** or **College radio** to find public stations from Radio Browser. Save stations to reopen them from the library. Under **Saved → View options → Add music link**, save a direct audio URL or a provider page. Supported links open provider players for Spotify, SoundCloud, Apple Music, Deezer, TIDAL, and YouTube Music, or public Bandcamp audio when available. Other provider pages open externally. Embedded players follow their provider's playback rules and do not expose a time position to Nav's lyric controls.

### Song, album, and label views

Open a song from search, Saved, an album track list, or **Player → View song**. The compact release header shows available artwork, artist, date, and explicit status. Apple Music catalog tracks can open their album and available track list. A label appears only when MusicBrainz matches the release and agrees on the label. Select a label to browse its MusicBrainz catalog in pages. The **Artists** view collects the distinct artists credited on all loaded releases.

Click a playable album track to start it. Its **⋯** menu contains song details and saving. The popularity toggle shows available ListenBrainz and Last.fm scrobbles and views for a linked YouTube video. To reduce double counting, the estimate uses the larger of the two scrobble counts plus the linked video's views. It is not a count of unique listeners or a total for every streaming service. **Credits** shows roles linked to a matching MusicBrainz recording.

For native audio with a linked YouTube video, add its URL in **Music sources** and use **Video** or **Song** on the dock. Video starts at the current audio position when supported by the embed. Switching back restores the preserved audio position rather than inferring alignment from the video.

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
