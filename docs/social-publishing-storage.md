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

Carousel order is preserved. A unified Instagram Reel/YouTube Short uploads its
video once. Dry runs make no media or publishing requests. Upload failures stop
publication. Upload and post creation requests use stable idempotency keys so
retries reuse the same hosted URLs and post request body. For immediate
publishing the CLI follows Zernio's job and reports the resulting post status.
Zernio delivers the configured first comment after the destination publishes.

Zernio's temporary uploads expire after seven days; attaching them to a created
or updated post promotes the media to permanent storage. Upload immediately
before creating/updating the post. Do not store unattached temporary URLs for
later production runs.

## Existing posts

Changing the publishing code does not change saved Zernio posts. Draft and
scheduled records can have their media replaced with Zernio uploads while keeping
their captions, platform configuration, and schedules. Published records cannot
have their media replaced or be deleted through the normal post API. Ask Zernio
support about migrating or removing historical dashboard references while
preserving live platform posts.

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
