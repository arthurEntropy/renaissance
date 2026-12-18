# Image hosting migration plan

## Goal and decisions

Move the app's Midjourney images to storage under the project's control, incrementally, as exported ZIP batches become available. Keep the existing app on Render.

**Implementation status:** Five batches migrated 7,033 tracked images to R2, including 171 in the final batch. Nine additional source-only images were uploaded and all hard-coded application image URLs were replaced. The final local scan found zero active Midjourney references, pending entries, or conflicts. The [former pending image list](PENDING-MIDJOURNEY-IMAGES.md) is retained for reference, as are original URLs in migration metadata. Public delivery and checksums were verified; production deployment and sync have not yet been tested. The owner confirmed that the local dataset can be the working copy and that production will not be edited during migration; the existing Data Sync tool can be used after backing up production.

- Track **Midjourney URLs only**. Leave other image hosts unchanged.
- Preserve the exact original URL and an individual migrated boolean for each image, plus an overall migrated boolean for each file.
- Process ZIPs locally with a resumable command-line tool or an agent operating that tool. An admin UI and uploading large ZIPs through Render are not required.
- Generate and upload image variants from each downloaded original.
- Do not change public access or authentication as part of this migration.
- Plan a separate future feature for uploading new images into the app.

## What we found

The local data is an inventory sample, not necessarily the live dataset. A scan found 7,668 Midjourney URL occurrences in 7,035 JSON files; 85 files have multiple occurrences, and 739 occurrences are inside arrays. Some are in nested records such as tabletop roll logs. Five URLs have query strings, which must be preserved in the original-URL field. Re-inventory the authoritative production data before migration and account for files added later.

The supplied ZIP is about **305 MiB** and contains **361 files**, despite being a small batch. Inspection of names, without extracting the archive, found two distinct image matches against the current local data:

- The selected background URL contains job ID `b380594a-e352-4deb-b7b0-c3fff0095472` and image index `3`; the ZIP contains a PNG ending in `b380594a-e352-4deb-b7b0-c3fff0095472_3.png`.
- The equipment rules image matches job ID `093dd4bc-f31b-4af6-a6ad-69529757dc14`, index `1`.

The existing optimizer in `packages/frontend/src/utils/imageOptimization.js` only rewrites Midjourney URLs. Simply replacing URLs with R2 URLs would therefore serve originals instead of appropriately sized variants. The frontend update below must be deployed before changing live URLs.

The existing Render data-import endpoint accepts at most 200 MB and is not an image ZIP uploader; even this sample exceeds that limit. Local batch processing avoids relying on the web service to buffer or store large archives.

## R2 in this architecture

R2 is Cloudflare's S3-compatible **object storage**: a bucket stores named objects such as images or backups. It is not a mounted filesystem or a drop-in database. The app can remain on Render while browsers load images from a custom domain backed by an R2 bucket and Cloudflare's cache.

R2 can also hold private backups and other files, but replacing the app's live `DATA_DIR` would require a separate redesign: the current backend expects local files and filesystem operations. Do not put live data, backups, user information, credentials, or migration reports into the public image bucket. Object storage does not by itself provide the app's file-level workflow or multi-file transactions.

### Setup for the owner

1. Create or sign in to a Cloudflare account and enable R2 billing. Check current R2 pricing and usage limits before enabling it.
2. Create a **Standard** bucket dedicated to public image assets. Select an appropriate location and name. Its contents will be publicly accessible when the image domain is enabled.
3. Add a domain the owner controls to the same Cloudflare account and connect a subdomain such as `images.example.com` to that bucket. Confirm the domain/DNS requirements for the account before changing nameservers. Cloudflare's `r2.dev` address is rate-limited and intended for development, not production.
4. Create an R2 API token restricted to the image bucket and the operations needed for upload and verification. Record the account endpoint, bucket name, access key ID, secret access key, and public image domain securely. Keep credentials in local environment variables or a secret manager, never in the frontend, Git, logs, reports, or chat.
5. Upload a harmless test object; verify its public URL, correct content type, cache headers, and CDN behavior from a browser. Remove the test object afterward.
6. Configure a separate, private backup destination and test a restore. An R2 copy can be useful, but a separate backup is still needed for accidental deletion or provider/account problems.

References: [R2 S3 setup](https://developers.cloudflare.com/r2/get-started/s3/), [public buckets and custom domains](https://developers.cloudflare.com/r2/buckets/public-buckets/), [R2 cache](https://developers.cloudflare.com/cache/interaction-cloudflare-products/r2/), and [R2 pricing](https://developers.cloudflare.com/r2/pricing/).

## Migration metadata

Add a reserved top-level `imageMigration` object only to JSON files containing tracked Midjourney URLs. Preserve all existing fields and shapes; do not convert string arrays into arrays of objects. Example before migration:

```json
{
  "imageUrl": "https://cdn.midjourney.com/b380594a-e352-4deb-b7b0-c3fff0095472/0_3.png",
  "imageMigration": {
    "migrated": false,
    "images": [
      {
        "originalUrl": "https://cdn.midjourney.com/b380594a-e352-4deb-b7b0-c3fff0095472/0_3.png",
        "migrated": false,
        "targetUrl": null
      }
    ]
  }
}
```

### Invariants

- `originalUrl` is the exact pre-migration URL, including any query string or fragment. Once recorded, it is never overwritten by the migration. `targetUrl` is the canonical R2 original URL after successful migration.
- Create one entry per **distinct exact original URL within a file**. Multiple active occurrences of that URL in the same file use the same entry; occurrences across files each get an entry. Identity for matching downloads is separate from the exact URL.
- Each entry's `migrated` becomes true only after all required objects are uploaded and verified and the applicable active reference(s) in that file are safely updated. The file-level boolean is true only when every tracked entry in that file is migrated and no tracked reference conflict remains.
- Initialize all entries and file booleans to false without changing active URLs. Rerunning initialization must not reset completed entries or overwrite originals. Exclude the `imageMigration` subtree itself from discovery and replacement.
- Recursively inspect nested objects and arrays; also detect a Midjourney URL embedded within a larger string. Replace only the matching URL, not surrounding text. Record and report malformed, unsupported, or ambiguous references; never mark them successful. Tests must cover query strings and embedded URLs.
- During the migration, rescan for newly added Midjourney URLs before each batch and register them without changing prior entries. If a user edits, removes, moves, or changes a tracked reference, reconcile against the current file: do not overwrite a newer value or rely on a stale array index. Preserve historical originals; report a conflict for manual resolution where association is unclear.
- Existing entity saves and frontend editors must preserve this server-owned metadata and must not silently restore stale active URLs or remove entries. Audit the full save paths, including sockets and admin tools; add version checks or coordinated write protection as needed.

## Matching an exported image

1. Parse the job UUID and the image/grid index from each active Midjourney URL. For the observed URL shape `/UUID/0_N.png` and ZIP filename ending `UUID_N.png`, use **both UUID and index**. Normalized matching may ignore variant suffixes and URL query strings, but the recorded original URL must remain exact.
2. Index ZIP entries using a strict filename parser, not the prompt text. Support case-insensitive UUIDs and the actual file extensions found in exports. A UUID alone is insufficient because one job can contain multiple images.
3. Verify other export and URL shapes before mapping them. The sample ZIP includes indices beyond `3`; do not assume every possible index or URL shape maps the same way. Report unsupported formats, duplicate keys, conflicting bytes, and ambiguous matches rather than guessing.
4. Match one exported image to every data reference with that identity, including duplicates in different files. ZIP images not referenced by the app are skipped and counted, not uploaded.
5. Validate image signatures and decodeability before processing. Do not trust filename extensions alone. Do not extract arbitrary paths: reject traversal, symlinks, encrypted or malformed entries, excessive entry counts, oversized images, decompression bombs, and unexpected formats, with explicit configurable resource limits.

## Object and variant specification

Use the downloaded original as the source, retain it unchanged, and generate WebP variants locally with a maintained image library such as [sharp](https://sharp.pixelplumbing.com/). Proposed immutable key layout:

```text
midjourney/v1/<job-uuid>/<image-index>/<source-sha256>/original.<ext>
midjourney/v1/<job-uuid>/<image-index>/<source-sha256>/w32.webp
midjourney/v1/<job-uuid>/<image-index>/<source-sha256>/w128.webp
midjourney/v1/<job-uuid>/<image-index>/<source-sha256>/w384.webp
midjourney/v1/<job-uuid>/<image-index>/<source-sha256>/w640.webp
midjourney/v1/<job-uuid>/<image-index>/<source-sha256>/w1024.webp
midjourney/v1/<job-uuid>/<image-index>/<source-sha256>/w2048.webp
```

- Store the public `original.<ext>` URL as the active canonical URL and as `targetUrl`. For a supported owned-image URL, the frontend maps its requested resolution to the sibling `w<width>.webp` object. Existing Midjourney behavior remains available for unmigrated records; non-Midjourney, non-owned URLs remain unchanged.
- Widths correspond to existing resolution constants, including the 32px resolution supported by the resolution-specific helper. Use bounded dimensions with preserved aspect ratio, auto-orientation, and **no enlargement**. Still create each named variant when the original is smaller so every expected URL exists.
- Choose initial WebP quality based on a visual sample; document the setting and encoder version. Retain the source separately so variants can be regenerated. Use a new versioned path when the encoding pipeline or source changes; never overwrite immutable assets in place.
- Set correct content types and `Cache-Control` for immutable objects. Validate each source and variant's dimensions, type, checksum, and size; confirm R2 upload success and public delivery before updating records. Do not publish a data URL for missing or unverified variants.
- Audit direct `<img>`, CSS backgrounds, preloads, rich text, and other call sites: the optimizer must recognize owned assets everywhere an optimized variant is expected. Existing raw-original display paths must continue to work. A separately managed public domain must be configurable rather than hard-coded.
- Limit concurrent decoding and uploads to keep local memory and CPU bounded. Stream ZIP entries where practical; do not load an entire archive or all decoded images into memory.

## Local batch workflow

Implement a local Node.js CLI with explicit `scan`, `initialize`, `plan`, `apply`, and `report` stages. Exact command names may change during implementation; the behaviors are required.

1. **Establish authority and backup.** Identify whether production `DATA_DIR` on Render or the local working data is authoritative. Export and verify a restorable backup of the live data and separately preserve the local working tree. Never assume a repository checkout is the current live database. Reports and snapshots can contain sensitive data: store them privately and do not commit them.
2. **Deploy compatibility first.** Deploy and test the owned-image URL resolver and metadata-preserving save behavior while all current URLs still work as before. No data migration occurs in this step.
3. **Inventory and initialize.** Run a dry-run inventory against the authoritative dataset, show counts and unsupported references, then explicitly initialize metadata. Update the live dataset using the safe commit process below; confirm rerunning initialization has no effect.
4. **Plan a batch.** The owner supplies a local ZIP path. Index its entries against the current inventory, show matched unique images, affected files and references, unmatched entries, previously migrated items, conflicts, and estimated local work. No data or R2 writes in dry-run.
5. **Process and upload.** After explicit approval, process only unambiguous matches, generate variants, and upload them to the deterministic R2 keys. Maintain a private durable manifest with source checksums, target URLs, upload/verification results, and errors. Verify existing objects before reusing them; never overwrite a key with conflicting content.
6. **Commit verified matches.** Update all currently matching references and metadata using the safe live-data process. Record per-file success or conflict. An uploaded object alone is not a completed migration.
7. **Report and repeat.** Report ZIP entries examined, unmatched and invalid entries, matched unique images, already completed images, uploaded images, migrated references and files, partially migrated files, conflicts, and failures. Save a resumable private report, without credentials or raw sensitive file contents. Re-running the same ZIP is safe and does not reset progress. Repeat with later ZIPs; reconcile incomplete or unmatched images.

Do not delete source ZIPs, originals, backups, or R2 objects automatically. A crash or interrupted upload must be recoverable from the manifest and current authoritative data. Keep incomplete entries false; retries must be idempotent.

Before putting matches in the public bucket, review references from private or user-generated records. An image in the public bucket is accessible to anyone with its URL regardless of app login. Flag images whose publication is uncertain for owner review rather than silently exposing them.

### Safe production-data updates

- The owner has chosen local processing followed by the existing Admin > Data Sync upload. **Upload replaces all production data**, not just changed image fields. It is appropriate only while the local dataset is the intended replacement and no production changes need to be retained. Take and verify a production backup first, stop all edits and socket activity, and refresh clients after the import. The existing import has a 200 MB request limit and clears the destination before copying, so a failed import may require restoring the backup.
- The local CLI checks file hashes and atomically replaces individual files, but it does not lock other writers. The `--offline` flag is an operator assertion, not an enforced maintenance mode. Stop local backend processes and other writers while initializing or applying a batch. Do not run multiple migration commands against the same dataset concurrently.
- Ordinary entity saves preserve existing migration metadata and reject a stale original URL when the stored entry is already migrated. Raw admin edits and whole-directory imports can bypass this protection; avoid stale browser tabs and re-run the report after edits. There is no cross-file or R2 transaction.

## Operating the implemented tool

The following commands run from the repository root with Node 22 and development dependencies installed. No credentials are needed for scanning or planning.

```sh
# Summary and read-only dry run
node packages/backend/scripts/migrateImages.js scan --data-dir data
node packages/backend/scripts/migrateImages.js plan --data-dir data --zip /path/to/batch.zip

# Detailed report, including pending and conflicting originals; keep it private
node packages/backend/scripts/migrateImages.js report --data-dir data --output /private/path/image-report.json

# Register new references before a batch, after stopping local writers and taking a backup
node packages/backend/scripts/migrateImages.js initialize --data-dir data --offline
```

Downloaded ZIPs can remain in the Downloads folder: pass their full path to `--zip`. There is no need to extract them or move them into the repository.

The initial local initialization is already complete: 7,035 files, 7,668 active occurrences, and 7,238 distinct per-file entries. A private pre-initialization backup was made in this session's `files` directory. A full-copy rehearsal verified that no existing JSON values changed and a second initialization changed zero files. Keep separate backups outside the repository and verify production before replacing it.

For uploads, create a **private** Node environment file outside the repository, readable only by the owner (for example with permissions `600`). Populate it locally from the Cloudflare credentials document; do not paste credentials into chat, source code, shell command arguments, or a report:

```dotenv
R2_ENDPOINT=https://YOUR_ACCOUNT_ID.r2.cloudflarestorage.com
R2_BUCKET=renaissance-images
R2_ACCESS_KEY_ID=YOUR_ACCESS_KEY_ID
R2_SECRET_ACCESS_KEY=YOUR_SECRET_ACCESS_KEY
IMAGE_PUBLIC_BASE_URL=https://images.renaissancegame.com
```

The token needs bucket object read and write access. Do not use the public image domain as the S3 endpoint. If the public domain changes, set the frontend build variable `VITE_IMAGE_BASE_URL` to the same HTTPS origin.

Review the `plan` output, including every affected file, for private/user-generated images before explicitly approving public upload. Then, with the local backend and other writers stopped:

```sh
node --env-file=/private/path/r2.env packages/backend/scripts/migrateImages.js apply \
  --data-dir data --zip /path/to/batch.zip --offline --ack-public \
  --report /private/path/batch-report.json
```

The CLI processes one image at a time; it does not extract ZIP paths to disk. It limits archives to 100,000 entries, matched sources to 100 MiB and 100 million pixels, and rejects unsafe paths, symlinks, encryption, ambiguous duplicate keys, and unsupported formats. Only observed UUID plus indices 0–3 are matched; other indices are skipped for review. Each source and its six WebP variants are uploaded with conditional creation, SHA-256 metadata, content types and immutable cache headers. Existing objects are reused only after verification. Both authenticated R2 reads and public CDN reads are checked before changing the local JSON. Variants use sharp 0.35.6 and WebP quality 80; changing the encoder requires a new object-key version.

The report is private and is rewritten after each image. A failed batch exits nonzero; inspect the report and rerun after resolving errors. An interrupted or partly successful batch is reconciled from the current data and verified objects on the next run. Do not remove the ZIP or backups automatically. Individual file updates already completed before an error remain completed.

Before syncing, deploy and test the updated frontend and backend. Download a fresh production Data Sync archive and preserve it privately, and verify that the local dataset is the desired replacement. Create a separate archive with the contents of `data`, not the containing directory:

```sh
tar -czf /private/path/renaissance-local-data.tar.gz -C data .
```

Confirm its size is under 200 MB, then use Admin > Data Sync to upload it. Verify the import and browser images, and refresh open clients. Do not sync if production has changes that must be retained. Never upload the credentials, reports, image ZIPs, or backups to the public bucket.

**Remaining scope:** The CLI inventories JSON data only; the hard-coded application image URLs were migrated separately. The complete production sync and browser rendering after deployment have not yet been validated.

### Frontend loading after migration

Art, concept, and item cards defer offscreen images using native lazy loading. Item-card backgrounds and gallery neighbor preloads start when their container is within 600px of the viewport; full-size modal images load only when opened. Small art-library grids use the 384px variant, while large grids use 640px. Full-size maps retain their original resolution for zooming.

The art library virtualizes both grouped and ungrouped grids, rendering rows near the viewport while retaining focused rows. Its filters and modal navigation still use the full dataset, but browser Find can only search mounted cards. Ability, equipment, and grouped concept cards use responsive independent columns rather than masonry measurements.

Variant numbers are bounding-box limits, not guaranteed image widths: portrait or small originals may produce narrower files. Do not use these numbers as `srcset` width descriptors without recording the actual dimensions.

## Implementation sequence and acceptance checks

1. **Inventory and safety:** implement read-only scanning and dry-run reports; identify live data, backups, duplicate references, nested arrays, query strings, and unsupported cases.
2. **Owned-image resolver:** implement and deploy R2 URL-to-variant resolution with compatibility tests for existing Midjourney and unrelated URLs.
3. **Metadata:** implement idempotent initialization and server-owned preservation. Test one-image, multi-image, duplicate, nested/array, partial, new-reference, edited-reference, and repeated-run cases.
4. **Local ZIP and image pipeline:** implement safe indexing, image validation, variant generation, deterministic upload, verification, progress and retries. Test truncated ZIPs, malicious paths, oversized inputs, duplicates, partial uploads, R2 failures, and interrupted/repeated runs.
5. **Production commit:** implement and test the coordinated writer/maintenance approach, conflict reporting, per-file atomic writes, and rollback on a representative isolated dataset. Test stale editor and concurrent/socket writes explicitly.
6. **Pilot the provided ZIP:** dry-run must find the two known local matches; confirm the actual exported PNG is correct before upload. Migrate the selected background and the equipment rules image on an isolated copy, then test a controlled live batch only after backup and explicit approval. Verify all required sizes, actual browser rendering, original URL preservation, counts, and repeat-run behavior.
7. **Incremental rollout:** process subsequent ZIPs; monitor pending and conflict reports. Completion means every tracked reference is migrated or explicitly documented as unresolved, every true flag has verified objects and matching active URLs, and no active tracked Midjourney URLs remain.

Unit tests should cover parsing and state transitions; integration tests should use temporary datasets and a mock or isolated R2 bucket. Add a small end-to-end browser check for original and resized assets after deployment. No real data or bucket mutation should occur during automated tests.

## Future work: new image uploads

Design this separately after the migration. The intended direction is an authenticated upload workflow that accepts a user-selected image, validates it, generates the same variant set, uploads it to R2, and stores the owned canonical URL. It should include limits, authorization, error handling, retries, and cleanup, without exposing bucket credentials to browsers. Decide whether this is admin-only or available to other users and how private images should work before implementing it.

Until then, future Midjourney downloads can be added to later migration batches. Do not automatically fetch Midjourney URLs without confirming authorization: [Midjourney's terms](https://docs.midjourney.com/hc/en-us/articles/32083055291277-Terms-of-Service) restrict automated access.
