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
- **Admin reporting:** Count skill mentions and directional `Roll X vs Y` combinations, compare ability and improvement XP costs by mestiere, and compare equipment keeping costs by culture. Cost reports can be sorted by count, total, or average; missing costs are excluded from averages.
- **Background images:** Admins can add, reorder, edit, and remove preference images; the first image is the default. Existing installations using a separate `DATA_DIR` should copy the initial `data/backgroundImages` records into that directory to preserve existing selections.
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

Create a `.env` file in the project root for backend configuration:

```
# Backend Configuration
PORT=3000
DISCORD_WEBHOOK_URL=

# Frontend Configuration (for Vite dev server)
VITE_API_URL=http://localhost:3000
```

### Variable Descriptions

- **PORT:** Backend server port (default: 3000)
- **DISCORD_WEBHOOK_URL:** Optional Discord webhook for sending game notifications
- **VITE_API_URL:** Frontend API endpoint URL, used by services and Vite dev proxy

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
