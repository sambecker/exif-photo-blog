# Photo import

Requires Node >= 22 and Vercel Blob, S3, Cloudflare R2, or MinIO storage
(Vercel Blob uploads load `@vercel/blob` from this repo's installed
dependencies). The script signs
in with the site's admin credentials, read from `ADMIN_EMAIL` and
`ADMIN_PASSWORD` in the environment (the same values set on the server), and
sends the resulting Auth.js session cookie with each `/api/import/*` and
`/api/photos/list` request. Without an admin session, these endpoints return
401.

```sh
export ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=...

node scripts/photo-import.mjs \
  --base https://photos.example.com \
  upload /path/to/photo.jpg --title 'Photo title'

node scripts/photo-import.mjs \
  --base https://photos.example.com list
```

`--visibility` uses the same options as the admin photo form: `private`
(Private, visible only to admins), `default` (Default, viewable everywhere), or
`exclude` (Hide from feeds). Unlike admin uploads, which default to Default,
imports default to `private` so they can be reviewed before publishing.
Upload output is one JSON line; `title` is the supplied override, or `null`
when the existing server pipeline selects the title from EXIF/AI.
List output is JSON with each photo's `visibility`, up to 10,000 photos,
including private ones; `list --visibility` filters by one option.
Accepted file types are the same as admin uploads
(jpg, jpeg, png).
Image bytes go directly to storage, avoiding the serverless request body limit
of 4.5 MB: a presigned PUT for S3, R2, or MinIO, or for Vercel Blob a
`@vercel/blob/client` upload with a client token from the admin upload endpoint
(`/api/storage/vercel-blob`). The session cookie is sent only to the site, never
to storage. Existing photo processing limits still apply.
Uploads are not idempotent: use `list` before retrying an uncertain upload.

Sign-in uses the standard Auth.js credentials flow: `GET /api/auth/csrf`, then
`POST /api/auth/callback/credentials` with `csrfToken`, `email`, and `password`.
Wrong credentials produce no session cookie and the script exits with an error.
To keep credentials off plain HTTP, `--base` must use `https://`, except for
`localhost`, `127.0.0.1`, and `[::1]`.

For proxies, Node 24 supports `HTTPS_PROXY` with `node --use-env-proxy`.

# MCP server

`photo-mcp.mjs` runs a local [MCP](https://modelcontextprotocol.io) server over
stdio so AI agents can manage photos with the same admin sign-in as
`photo-import.mjs` (no extra server setup). It loads
`@modelcontextprotocol/sdk` from this repo's dev dependencies.

```sh
claude mcp add photos \
  -e ADMIN_EMAIL=admin@example.com -e ADMIN_PASSWORD=... \
  -- node /path/to/exif-photo-blog/scripts/photo-mcp.mjs \
  --base https://photos.example.com
```

Tools:

- `site_vocabulary`: existing tags, albums, recipes, cameras, lenses, and
  films, plus recent published titles, captions, and tags
  (`GET /api/photos/vocabulary`)
- `list_photos`, `list_uploads`: photos (optionally by visibility) and pending
  uploads (`GET /api/photos/list`, `GET /api/import/uploads`)
- `get_photo`: editable fields, EXIF, and a 640px preview image
  (`GET /api/photos/[photoId]`)
- `update_photo`: edit title, caption, semantic description, tags, albums,
  favorite, or visibility (`PATCH /api/photos/[photoId]`); omitted fields are
  unchanged, and `tags`/`albums` replace existing lists
- `upload_photo`, `add_upload`: add a local file or a pending upload as a photo,
  private by default

There is no delete tool; delete photos from the admin dashboard.
Set `PHOTO_AGENT_GUIDE` to a local markdown file to add your own instructions
(naming, tagging, people, places) to the server's instructions for agents.
