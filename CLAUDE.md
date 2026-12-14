# Inventory & Order Management System

Full-stack portfolio project: manage products, sales orders, purchase orders and a stock-movement audit log.

- **Frontend:** React + TypeScript (Vite), deployed to Azure Static Web Apps
- **Backend:** .NET 8 Web API + EF Core, deployed to Azure App Service
- **Database:** Azure SQL (EF Core in-memory provider when no connection string is set)
- **CI/CD:** GitHub Actions (two workflows in `.github/workflows/`)

## Layout

```
frontend/   React app (src/pages, src/api, src/auth, src/components, src/theme, src/types)
backend/    InventoryOrderSystem.Api (Controllers, Services, Models, Dtos, Data, Migrations)
            InventoryOrderSystem.Tests (xUnit service tests)
docs/       CODE_GUIDE.md, FUNDAMENTALS.md, AZURE_DEPLOYMENT_LOG.md
```

## Commands

```bash
# Frontend (run inside frontend/)
npm run dev        # Vite dev server on :5173
npm test           # Vitest + React Testing Library (vitest run)
npm run build      # tsc -b && vite build
npm run lint       # oxlint

# Backend (run from repo root)
dotnet build backend/InventoryOrderSystem.sln
dotnet test  backend/InventoryOrderSystem.sln
```

The frontend reads the API address from `VITE_API_BASE_URL` (default `http://localhost:5000`).
CORS in `appsettings.json` allows `http://localhost:5173`.

## Backend conventions

- Flow is **Controller -> Service (behind an `I*Service` interface) -> `AppDbContext`**. Controllers pick HTTP
  status codes; business rules live in services.
- DTOs are C# `record`s in `Dtos/`. Never return EF entities from a controller.
- Register new services in `Program.cs` (`AddScoped<IThing, Thing>()`).
- Order and purchase-order status changes go through `OrderStatusMachine` /
  `PurchaseOrderStatusMachine` in `Models/`. Do not set `Status` directly.

## Stock rules (do not break these)

- Any change to `Product.QuantityOnHand` must also write a `StockMovement` row.
- Stock writes use the `RowVersion` optimistic-concurrency check with a bounded retry, then fail with a clear
  `InvalidOperationException`. The limit is 3, except order creation, which retries the whole transaction up
  to 10 times with a short random delay (also on deadlock).
- Order and purchase-order numbers come from database sequences via `Data/DocumentNumbers.cs`. Gaps are expected.
- Order creation updates products in product ID order, to avoid deadlocks. Keep that.
- Multi-item operations (create order, receive purchase order) run in one transaction so a failure on any
  line rolls everything back.
- `OrderService` clears the whole change tracker on a conflict; `PurchaseOrderService` detaches only the
  conflicting `Product`, because the purchase-order lines are mid-edit. Keep that difference.

## Auth

- JWT bearer. Token is issued by `TokenService`, validated by the middleware in `Program.cs`.
- Server-side `[Authorize]` / `[Authorize(Roles = "Admin")]` is the real enforcement. Hiding UI is UX only.
- Admin-only: deactivate/reactivate products, cancel orders, cancel purchase orders.
- Reads for products, categories and suppliers are public (`[AllowAnonymous]`); every write needs a token.

## Database

- Schema changes need an EF Core migration (`dotnet ef migrations add <Name>`), generated against a real SQL
  Server connection string (the in-memory provider cannot create migrations).
- Production applies pending migrations on startup (`Database.Migrate()` in `Program.cs`). Development uses
  `EnsureCreated()`, which does nothing on an existing database.

## Frontend conventions

- All HTTP goes through `src/api/*.ts` using the shared `apiClient` (it attaches the JWT and handles 401).
  Do not call axios directly from pages.
- `src/types/index.ts` mirrors the backend DTOs; keep them in sync when a DTO changes.
- Update state immutably (`[...prev, x]`, `{ ...form, field }`); always give list items a stable `key`.
- Effects that fetch must clean up stale responses (see the `cancelled` flag in `ProductDetailDrawer`).
- Colours come from CSS variables in `src/index.css`; the theme is switched by `data-theme` on `<html>`.

## AI description feature

- Frontend calls `POST /api/ai/generate-description`; the backend calls Groq. The key never reaches the browser.
- Config: `Groq:ApiKey` (user-secrets locally, App Service setting in production), `Groq:Model`
  (defaults to `openai/gpt-oss-120b`).

## Secrets

- Never commit keys, connection strings or tokens. `.gitignore` covers `.env` files.
- Local secrets: `dotnet user-secrets`. Production: Azure App Service configuration.

## Testing and CI

- Add or update tests with every behaviour change: xUnit for services, Vitest + RTL for pages.
- Both workflows run tests before deploying. The backend `deploy` job has `needs: build`, so a failing
  test means no deploy.
- A push to `main` deploys to production. Experiment on a throwaway branch; the backend workflow can be run
  manually on any branch (`workflow_dispatch`).

## Do not

- Do not edit `Migrations/` snapshots by hand.
- Do not widen role checks or add `[AllowAnonymous]` to write endpoints.
- Do not put real secrets or API keys in docs, tests, or the frontend.
- Do not claim features or test counts that the code does not have; re-count before updating the landing page.
