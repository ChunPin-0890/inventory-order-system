# Inventory & Order Management System

A full-stack portfolio project for tracking products, stock, sales orders, and purchase orders.

**Live demo:** https://kind-pebble-0d895a610.7.azurestaticapps.net

The API runs on Azure's Free plan. If it has used up its quota, the demo can't sign in or load data until the quota resets.

## Screenshots

Taken from a local run with sample data.

![Dashboard with summary cards, stock by category and orders by status](docs/screenshots/dashboard.jpg)

![Products list with one row expanded to show stock against its reorder point](docs/screenshots/products.jpg)

![Sales orders with their items, totals and status](docs/screenshots/orders.jpg)

<img src="docs/screenshots/mobile-dashboard.jpg" alt="Dashboard on a phone-sized screen" width="280">

## Features

- Products with categories, low-stock flags, and expandable detail rows
- Stock adjustments, with every change recorded as a stock movement
- Sales orders that deduct stock in one transaction, with retry on concurrent updates
- Purchase orders that add stock when received
- Dashboard with summary cards and charts
- AI product descriptions and price suggestions (Groq)
- Staff and Admin roles, rate-limited login and AI endpoints
- Light and dark themes, responsive layout

The full list, including API endpoints and access rules, is in [docs/FEATURES_AND_FUNCTIONS.md](docs/FEATURES_AND_FUNCTIONS.md).

## Tech stack

| Part | Tools |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Recharts, Vitest |
| Backend | .NET 8, ASP.NET Core, Entity Framework Core, xUnit |
| Database | Azure SQL (in-memory database for local development) |
| Hosting | Azure App Service, Azure Static Web Apps, GitHub Actions |

## Run it locally

You need the [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0) and Node.js 20.19 or later.

**1. Backend**

```bash
cd backend/InventoryOrderSystem.Api
dotnet run --launch-profile http
```

The API starts at `http://localhost:5256`, with Swagger at `/swagger`.

With no connection string configured, it uses an in-memory database that is emptied when it stops. If your user secrets set `ConnectionStrings:DefaultConnection`, the app uses that database instead, so check before running it locally.

**2. Frontend**

Create `frontend/.env.local`:

```
VITE_API_BASE_URL=http://localhost:5256
```

Then:

```bash
cd frontend
npm install
npm run dev
```

Open the address Vite prints and use the demo account buttons on the login page.

**3. AI features (optional)**

Get a key from [console.groq.com](https://console.groq.com/keys), then:

```bash
cd backend/InventoryOrderSystem.Api
dotnet user-secrets set "Groq:ApiKey" "<your key>"
```

## Rate limits

| Setting | Default | Applies to |
| --- | --- | --- |
| `RateLimiting:LoginPerMinute` | 5 | Login attempts per IP address |
| `RateLimiting:AiPerMinute` | 10 | AI requests per IP address |
| `RateLimiting:AiPerDay` | 200 | AI requests from all visitors, per 24 hours |

A request over a limit gets `429 Too Many Requests`. Counts are kept in memory, so they reset when the app restarts.

## Tests

```bash
cd backend
dotnet test InventoryOrderSystem.sln
```

```bash
cd frontend
npm test
```

### Stress tests

These place many orders at once against a real SQL Server, to check that stock is never oversold and valid orders aren't rejected. They are skipped unless you point them at a local server. Each test creates its own database and deletes it afterwards.

In PowerShell, on Windows with LocalDB:

```powershell
$env:SQLSERVER_TEST_CONNECTION = "Server=(localdb)\MSSQLLocalDB;Integrated Security=true;TrustServerCertificate=true"
dotnet test backend/InventoryOrderSystem.sln --filter "FullyQualifiedName~OrderStressTests"
```

## Deployment

A push to `main` runs two GitHub Actions workflows, one for the API and one for the frontend. Each runs its tests before deploying, and they deploy independently. The API applies database migrations when it starts.

## More documentation

- [Features and functions](docs/FEATURES_AND_FUNCTIONS.md)
- [Code guide](docs/CODE_GUIDE.md)
- [Fundamentals](docs/FUNDAMENTALS.md)
- [Azure deployment log](docs/AZURE_DEPLOYMENT_LOG.md)
