# Social publishing media storage

Social production keeps its archive in Google Drive (see [social archive](social-archive.md))
and publishes from Zernio-hosted media. Archive writes must succeed before queueing;
website/blog media and reusable source assets remain on Neon S3.
The post, carousel, reel/short, and series CLIs pass local production files to
`scripts/lib/zernio-client.ts`. The shared client starts each upload through the
Zernio v2 API, sends the file to its presigned URL, and confirms the upload
before creating the post. Only Zernio API requests carry the bearer token.

URL-only inputs are copied to Zernio once before post creation. Recognized Neon
bucket URLs are read through the site's absolute `/media` URL. Existing
`https://media.zernio.com` inputs can be reused directly. Local production files
are preferred so publishing does not read the archive back from Neon.

Carousel order is preserved. A short-video post shares one upload across
Instagram, YouTube, and TikTok. Dry runs make no media or publishing requests. Upload failures stop
publication. Upload and post creation requests use stable idempotency keys so
retries reuse the same hosted URLs and post request body. For immediate
publishing the CLI follows Zernio's job and reports the resulting post status.
Zernio delivers the configured first comment after the destination publishes.

Zernio's temporary uploads expire after seven days; attaching them to a created
or updated post promotes the media to permanent storage. Upload immediately
before creating/updating the post. Do not store unattached temporary URLs for
later production runs.

## Queue a short video to TikTok, Instagram, and YouTube

Connect the brand TikTok account under the Moltology profile in Zernio. The
reel CLI looks up the connected TikTok account on that profile and checks its
public video settings and posting availability (`canPostMore`) before uploading.

The usual `reel:create -- --content-json <draft.json> --custom-video <final.mp4>`
command (`--platform all`, the default) queues one unified post to Instagram Reels,
YouTube Shorts, and TikTok automatically with no extra confirmation flag. Add
`--platform tiktok` to queue only to TikTok, or `--platform instagram` / `--platform youtube`
to target a single platform. Use `--dry-run` to preview the selection without network writes.
`--tiktok-confirm` remains accepted as a backwards-compatible no-op.

Set `tiktokCaption` in the reviewed draft when the TikTok caption needs its own
copy. Otherwise the CLI uses the Instagram caption. Keep the website
invitation in the video and caption. First comments go to Instagram and
YouTube. TikTok receives the video AI disclosure from the same setting as
Instagram. Organic Moltology shorts send `commercialContentType: "none"` by
default so TikTok does not stamp a "Promotional content" label; opt in with
`--tiktok-commercial brand_organic` (or `tiktokCommercialContentType` in the draft)
only for direct product, merch, or store promotions, or `brand_content` for paid
partnerships. Comments, duets, and stitches follow the connected creator's
`publishing-limits` `interactionSettings` (overridable via `--no-tiktok-duet` /
`--no-tiktok-stitch`).

The shared `checks/frame-zero.jpg` (or frame 0 extracted from the master video)
attaches as the cover across YouTube (`mediaItems[0].thumbnail`), Instagram
(`platformOptions.thumbnailUrl`), and TikTok (`platformOptions.thumbnailUrl`)
from a single upload unless `--no-thumbnail` or per-platform cover overrides
(`--instagram-thumbnail`, `--thumb-offset`, `--tiktok-thumbnail`,
`--tiktok-cover-ms`) are passed. YouTube Shorts explicitly set
`madeForKids: false`, a format-matched `categoryId` (`23` Comedy, `24`
Entertainment, `10` Music, `27` Education; overridable via `--youtube-category`),
`defaultLanguage: "en"`, and `defaultAudioLanguage: "en"` (omitted on
instrumental-only Claw Club videos).

Use the series queue or the approved fixed time. Check
`GET /v2/posts/<postId>?include=platformOptions` for the expected schedule, account, and TikTok
options. If one destination fails, reconcile the saved unified post before
retrying. [Zernio v2 OpenAPI specification](https://zernio.com/openapi-v2.json)

## Existing posts

Changing the publishing code does not change saved Zernio posts. Draft and
scheduled records can have their media replaced with Zernio uploads while keeping
their captions, platform configuration, and schedules. Published records cannot
have their media replaced or be deleted through the normal post API. Ask Zernio
support about migrating or removing historical dashboard references while
preserving live platform posts.

To swap the video of one scheduled reel, run
`npm run reel:replace -- --post <postId> --custom-video <final.mp4> --content-json <draft.json>`
(`--dry-run` first). It archives the new file, replaces the video and cover on every
platform of that post, keeps the captions, accounts and time, checks the saved post and
updates the ledger. The script and caption must match the scheduled ones.

Do not clear the whole queue to reduce preview traffic. The `unpublish` endpoint
removes live platform content, including permanently deleting YouTube videos;
it is not a dashboard-only cleanup operation. Until historical references are
resolved, use a scheduled-post filter instead of the entire historical gallery.

Sources:

- [Media uploads and retention](https://docs.zernio.com/guides/media-uploads)
- [Zernio API v2 migration guide](https://docs.zernio.com/resources/migrations/migrating-from-v1)
- [Update post](https://docs.zernio.com/posts/update-post)
- [Delete post](https://docs.zernio.com/posts/delete-post)
- [Unpublish post](https://docs.zernio.com/posts/unpublish-post)
