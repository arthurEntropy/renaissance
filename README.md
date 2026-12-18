# Renaissance

IN WHICH YOU WILL FIND, behind a great deal of scaffolding and dusty tarps, a Vue.js application for the Renaissance TTRPG: a plane that I'm building as I'm flying it.

This project is equal parts coding practice and dumping ground for the unending cavalcade of game ideas and imagined places that enter unbidden into my brain at all hours and without heed for what I ought to be thinking about at the time.

Let me be unequivocal: this game is a sort of head cheese of parts both invented and - crucially - borrowed, and thus is not at all intended for publishing. Though I have trafficked in and continue to traffic in more Millenial side hustles than can possibly be adviseable, this is not one of them. I'm just here to have fun. And anyway, if you're reading this, you probably know me. Or, if you're a potential employer, you should definitely hire me because I'm fun to work with and I get stuff done.

## Features

- **Character Management:** Complete character sheets with skills, abilities, ancestry, culture, and equipment
- **Bestiary:** Filter beasts by type and biome effects, group by type combination in collapsible sections, and sort by challenge. Admins can refresh a beast's editable challenge from its attributes, trained wielded equipment's treasure cost, and ability XP costs divided by five.
- **Real-time Multiplayer Combat:** Live engagement sessions with WebSocket-powered dice rolling and result tracking
- **Advanced Dice System:** Custom dice font integration with animated rolling mechanics supporting d4, d6, d8, d10, d12, and d20
- **Equipment System:** Comprehensive equipment management with engagement dice, successes, and wielding mechanics
- **Rich Text Editing:** Integrated TipTap editor for game design buildout by admin and some character fields for users
- **Data Management:** JSON-based data storage for characters, abilities, ancestries, cultures, equipment, and world elements
- **Admin tools:** Browse tools alphabetically from the desktop sidebar or mobile sections. The Data Viewer searches filenames and UTF-8 file contents under `DATA_DIR`, and lets admins create, edit, and delete files in existing directories. Edits affect live data; export a backup first and reload the page afterward to refresh other tools. JSON must be valid, binary files cannot be edited or searched by content, symbolic links are excluded, and file submissions are limited to 20 MB. Changes made elsewhere must be reloaded before saving or deleting.
- **Image cleanup:** When explicitly enabled on the authoritative production server, admins can scan for and delete unused R2 uploads and migrated image families, including their variants. Candidates are unchecked by default and are rechecked before deletion. The scan considers saved data and application source, not unsaved edits, backups, other environments, or external uses. There is no minimum image age; stop editing during cleanup and review candidates carefully. Deletion is permanent. Objects outside the recognized upload and migration key formats are skipped.
- **Admin reporting:** Count skill mentions and directional `Roll X vs Y` combinations, compare ability and improvement XP costs by mestiere, and compare equipment keeping costs by culture. Cost reports can be sorted by count, total, or average; missing costs are excluded from averages.
- **Background images:** Admins can add, reorder, edit, and remove preference images; the first image is the default. Existing installations using a separate `DATA_DIR` should copy the initial `data/backgroundImages` records into that directory to preserve existing selections.
- **Image uploads:** Approved users can upload JPEG, PNG, or WebP images (up to 20 MB, single frame, maximum 40 megapixels) alongside existing URL fields. Images are converted to WebP and stored publicly in R2; where required, save or apply the surrounding form to use the returned URL. Canceling a form does not delete the uploaded object.
- **Discord Integration:** Automated webhook notifications for skill checks and engagement results with rich embeds showing dice rolls, outcomes, and character information

Engagement matchmaking is scoped to the active campaign; sessions started without
an active campaign match only other sessions without a campaign. Only accepted
members of the associated campaign can spectate, so sessions without a campaign
cannot be spectated. Participants must control the character they select.

## Tech Stack

- **Frontend:** Vue 3, Vite, Pinia, Vue Router
- **Backend:** Express.js, Socket.IO for real-time multiplayer
- **Rich Text:** TipTap editor with custom dice font integration
- **Styling:** CSS custom properties with design tokens

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for contribution guidelines and [`docs/DEVELOPMENT-GUIDE.md`](docs/DEVELOPMENT-GUIDE.md) for comprehensive development patterns and standards.

## Requirements

- Node.js 22.12 or later
- Yarn package manager

## Project Setup

```
yarn install
```

## Development

### Start both frontend and backend (recommended)

```
yarn dev
```

### Start individually

```
# Backend only
yarn dev:backend

# Frontend only
yarn dev:frontend
```

The frontend will be available at `http://localhost:5173` and will proxy API requests to the backend at `http://localhost:3000`.

## Production

### Build for production

```
yarn build
```

### Preview production build locally

```
yarn preview
```

## Code Quality

### Lint and fix code

```
yarn lint
```

## Project Structure

```
packages/
├── frontend/          # Vue.js frontend application
│   ├── src/
│   │   ├── components/   # Vue components (character sheets, modals, dice displays)
│   │   ├── pages/        # Vue pages (character selection, equipment, etc.)
│   │   ├── stores/       # Pinia state management
│   │   ├── services/     # API services and business logic
│   │   ├── composables/  # Vue composition functions (dice rolling, engagement)
│   │   ├── constants/    # Game constants and enums
│   │   └── assets/       # Static assets including custom dice font
│   ├── public/           # Static assets
│   ├── vite.config.js    # Vite configuration
│   └── package.json      # Frontend dependencies
├── backend/           # Express.js backend API
│   ├── controllers/      # Route handlers
│   ├── utils/           # Backend utilities
│   ├── server.js        # Express server with Socket.IO
│   └── package.json     # Backend dependencies
shared/                # Shared utilities and constants
├── constants/            # Shared constants between frontend/backend
├── types/               # Type definitions
└── utils/               # Utility functions (dice font, string helpers)
data/                  # JSON data files for the Renaissance RPG system
├── abilities/           # Character abilities and traits
├── ancestries/          # Character ancestries
├── characters/          # Saved character data
├── cultures/            # Character cultures and backgrounds
├── equipment/           # Weapons, armor, and gear
├── engagementSuccesses/ # Combat success conditions
├── mestieri/            # Character professions/classes
├── rules/               # Game rules and mechanics
├── users/               # User accounts and preferences
└── worldElements/       # World-building content
docs/                  # Documentation (if any)
```

## Environment Variables

Create a git-ignored `.env` file in the project root for local backend and frontend configuration:

```dotenv
# Backend Configuration
PORT=3000
DISCORD_WEBHOOK_URL=
FIREBASE_SERVICE_ACCOUNT_PATH=/absolute/path/to/firebase-service-account.json
FIREBASE_PROJECT_ID=
R2_ENDPOINT=
R2_BUCKET=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
IMAGE_PUBLIC_BASE_URL=https://images.renaissancegame.com

# Frontend Configuration (for Vite dev server)
VITE_API_URL=http://localhost:3000
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
```

### Variable Descriptions

- **PORT:** Backend server port (default: 3000)
- **DISCORD_WEBHOOK_URL:** Optional Discord webhook for sending game notifications
- **FIREBASE_SERVICE_ACCOUNT_PATH, FIREBASE_PROJECT_ID:** Local Firebase Admin service-account JSON file and project ID. The backend also supports `FIREBASE_SERVICE_ACCOUNT_KEY` containing the JSON, as used in production.
- **R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY:** Cloudflare R2 endpoint, bucket and credentials used by the backend for uploads. Keep the credentials secret.
- **R2_IMAGE_CLEANUP_ENABLED:** Set to `true` only on the server with the authoritative production data to enable admin image cleanup. Leave unset locally when development and production share a bucket.
- **IMAGE_PUBLIC_BASE_URL:** HTTPS origin serving the public R2 bucket (defaults to `https://images.renaissancegame.com`). Uploaded images are publicly accessible.
- **VITE_API_URL and VITE_FIREBASE_***: Frontend API endpoint and Firebase client configuration. Vite exposes `VITE_` values to the browser: never use that prefix for secrets.

The backend and Vite load the root `.env` automatically. Environment variables already set in the process take precedence. Keep `.env` and any referenced credential files private (`chmod 600`), and never commit or share them. Restart the dev servers after changes.

### Configure R2 uploads

For production on Render:

1. In Cloudflare, confirm the R2 S3 API credentials have object-write access to the intended bucket. `R2_ENDPOINT` is the account's R2 S3 API HTTPS origin, not the public image domain.
2. In the [Render Dashboard](https://dashboard.render.com/), open the backend web service and select **Environment**.
3. Under **Environment Variables**, select **Edit** if shown, then **Add variable**. Add `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `IMAGE_PUBLIC_BASE_URL` using the values in the private local `.env`. Do not put credentials in frontend `VITE_` variables.
4. Save using **Save, rebuild, and deploy** so the new backend dependencies and configuration are deployed together. If the code is already deployed, **Save and deploy** applies the variables to the existing build.
5. Once deployed, sign in as an approved user, upload a non-sensitive test image, save the surrounding form, reload it, and confirm the image loads from the public domain. If it fails, check the backend logs and R2 bucket permissions and public-domain configuration; do not share secrets.

To enable image cleanup, add `R2_IMAGE_CLEANUP_ENABLED=true` in the authoritative production backend's Render environment and deploy. The R2 credentials need permission to list and delete bucket objects. Do not enable cleanup against a local or stale copy of production data. The scan must be able to read `DATA_DIR`, frontend source and public files, shared code, and backend source; it fails rather than offering candidates if a scan directory cannot be read. Scan results are a point-in-time view, not a lock against concurrent edits.

See [Render's environment variable documentation](https://render.com/docs/configure-environment-variables) for current dashboard details.

## Contributing

This project uses:

- **ESLint** for code linting and formatting
- **Prettier** for consistent code style
- **Yarn workspaces** for monorepo management

Run `yarn lint` to check code quality before committing changes.

## Repository

- **Main branch:** `maestro` (default)
- **License:** Private repository
- **Version:** 0.1.0 (Active Development)
