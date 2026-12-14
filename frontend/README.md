# Frontend

The React and TypeScript client for the Inventory & Order Management System. See the [main README](../README.md) for the whole project.

## Setup

Create `.env.local` with the API address:

```
VITE_API_BASE_URL=http://localhost:5256
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Start the development server |
| `npm test` | Run the Vitest tests once |
| `npm run test:watch` | Run tests as files change |
| `npm run lint` | Lint with Oxlint |
| `npm run build` | Type-check and build for production |

## Layout

| Folder in `src` | Contents |
| --- | --- |
| `pages` | One component per page, with tests in `pages/__tests__` |
| `api` | API calls, built on a shared Axios client in `client.ts` |
| `auth` | Login state and route protection |
| `theme` | Light and dark theme |
| `components` | Shared layout |

Styles are in `src/index.css`.
