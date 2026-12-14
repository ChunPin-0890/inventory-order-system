# Features and Functions

This document lists what the Inventory and Order Management System does today, and which backend and frontend functions make it work.

## Roles and access

| Role | What they can do |
| --- | --- |
| Guest (no login) | Browse products, categories, and suppliers |
| Staff | Everything a guest can do, plus create and edit products, adjust stock, create and update orders, create purchase orders, mark them ordered, receive them, and use the AI description tool |
| Admin | Everything Staff can do, plus deactivate and reactivate products, cancel orders, and cancel purchase orders |

Access is enforced on the API with `[Authorize]`, `[Authorize(Roles = "Admin")]`, and `[AllowAnonymous]`. Hiding buttons in the UI is only for display.

---

## Features

### 1. Authentication

- Log in with a username and password. The server checks the password hash and returns a signed JWT.
- The token expires after 120 minutes by default.
- The frontend stores the token, adds it to every request, and clears it and redirects to login on a 401 response.
- Login is limited to 5 attempts a minute per IP address.
- Demo accounts are seeded on startup in development: `admin` and `staff`.

### 2. Products

- List products, with filters for category, low stock only, and including inactive products.
- Each product shows a low-stock flag when quantity on hand is at or below its reorder threshold.
- Create a product with an SKU, name, description, category, unit price, starting stock, and reorder threshold. Starting stock writes an "Initial stock" movement.
- Edit a product's name, description, category, price, and reorder threshold. Stock is not changed here.
- Deactivate (soft delete, Admin only) and reactivate (Admin only). Deactivated products keep their history.
- Adjust stock up or down with a reason. Each change writes a stock movement row. The count cannot go below zero.
- The product list has expandable rows that show the description, stock against the reorder point, and the last movement.

### 3. Categories

- List all categories, public to guests.
- Create a new category (Staff or Admin).
- Four categories are seeded in development: Hardware, Electronics, Office Supplies, and Packaging.

### 4. Suppliers

- List all suppliers, public to guests.
- Create a supplier (Staff or Admin).

### 5. Sales orders

- List orders, with optional search across the order.
- View one order with its line items and status.
- Create an order with multiple items. The stock for every line is deducted inside one database transaction. If any line fails, the whole order is rolled back.
- Change an order's status, following these rules:
  - Pending can go to Confirmed or Cancelled.
  - Confirmed can go to Shipped or Cancelled.
  - Shipped can go to Completed.
  - Completed and Cancelled cannot change.
- Cancelling an order (Admin only) returns the stock for each line.

### 6. Purchase orders

- List and view purchase orders.
- Create a purchase order for a supplier with one or more products and quantities.
- Mark a draft as Ordered.
- Receive an ordered purchase order. Stock for each line increases inside one transaction, and each line writes a stock movement.
- Cancel a purchase order (Admin only).
- Status rules:
  - Draft can go to Ordered or Cancelled.
  - Ordered can go to Received or Cancelled.
  - Received and Cancelled cannot change.

### 7. Stock movements (audit log)

- List every stock change: stock in, stock out, and adjustment.
- Filter by product, movement type, start date, and end date.
- Every change to stock quantity writes a row here, so the log shows where each number came from.

### 8. Dashboard

- Summary cards for totals and low-stock counts.
- A trend chart for recent activity, built from stock movements.
- Stock by category chart.
- Orders by status chart.
- Built from data the existing endpoints already return, so it needs no extra backend code.

### 9. AI product descriptions (Groq)

- Staff and Admin can generate a short product description from the product name, category, and optional keywords.
- The call goes from the backend to the Groq API. The API key stays on the server and never reaches the browser.
- Default model: `openai/gpt-oss-120b`, set in `Groq:Model`.

Both AI endpoints share a limit of 10 requests a minute per IP address, and 200 requests per 24 hours across all visitors. Requests over a limit get `429 Too Many Requests`. Counts reset when the app restarts.

### 10. Price suggestion

- On the New Product form, Staff and Admin can ask for a suggested unit price in US dollars, with a one-line reason.
- The price is filled in only when the user clicks "Use this price". The suggestion is never saved by itself.
- The suggestion is hidden once the name, category, or description changes.
- Covered by xUnit tests with a fake Groq handler and by frontend page tests.

### 11. Frontend pages

| Page | Route | Who can see it |
| --- | --- | --- |
| Landing | `/` (guest view) | Everyone |
| Login | `/login` | Everyone |
| Products | `/products` | Everyone can browse; staff can edit |
| Dashboard | `/dashboard` | Signed-in users |
| Orders | `/orders` | Signed-in users |
| Stock movements | `/stock-movements` | Signed-in users |
| Purchase orders | `/purchase-orders` | Signed-in users |
| Suppliers | `/suppliers` | Signed-in users |

Other frontend features:

- Light and dark theme, switched with a `data-theme` attribute on the HTML element.
- A shared layout with navigation.
- A route guard (`ProtectedRoute`) that sends signed-out users to login.

### 12. Health and operations

- `GET /health` returns status and a UTC timestamp, for uptime checks.
- Database migrations run automatically on startup in production (`Database.Migrate()`).
- Swagger UI is available in development.

### Settings

- Signed-in users can set a display name, which the header shows instead of the username. It is
  limited to 30 letters, numbers and spaces, and the API checks this.
- Username, role and password cannot be changed, because the demo logins are shared.
- The theme choice is kept in the browser.

---

## API endpoints

| Method | Route | Access |
| --- | --- | --- |
| POST | `/api/auth/login` | Anonymous |
| GET | `/api/account` | Signed in |
| PUT | `/api/account` (display name only) | Signed in |
| GET | `/api/products` | Anonymous |
| GET | `/api/products/{id}` | Anonymous |
| POST | `/api/products` | Signed in |
| PUT | `/api/products/{id}` | Signed in |
| DELETE | `/api/products/{id}` (deactivate) | Admin |
| POST | `/api/products/{id}/reactivate` | Admin |
| POST | `/api/products/{id}/adjust-stock` | Signed in |
| GET | `/api/categories` | Anonymous |
| POST | `/api/categories` | Signed in |
| GET | `/api/suppliers` | Anonymous |
| POST | `/api/suppliers` | Signed in |
| GET | `/api/orders` | Signed in |
| GET | `/api/orders/{id}` | Signed in |
| POST | `/api/orders` | Signed in |
| PATCH | `/api/orders/{id}/status` | Signed in (cancel is Admin only) |
| GET | `/api/purchase-orders` | Signed in |
| GET | `/api/purchase-orders/{id}` | Signed in |
| POST | `/api/purchase-orders` | Signed in |
| POST | `/api/purchase-orders/{id}/mark-ordered` | Signed in |
| POST | `/api/purchase-orders/{id}/receive` | Signed in |
| POST | `/api/purchase-orders/{id}/cancel` | Admin |
| GET | `/api/stock-movements` | Signed in |
| POST | `/api/ai/generate-description` | Signed in |
| POST | `/api/ai/suggest-price` | Signed in |
| GET | `/health` | Anonymous |

---

## Backend services and their functions

| Service | Functions |
| --- | --- |
| `ProductService` | `GetAllAsync`, `GetByIdAsync`, `CreateAsync`, `UpdateAsync`, `DeactivateAsync`, `ReactivateAsync`, `AdjustStockAsync` |
| `OrderService` | `GetAllAsync`, `GetByIdAsync`, `CreateAsync`, `UpdateStatusAsync`, plus the internal whole-order retry |
| `PurchaseOrderService` | `GetAllAsync`, `GetByIdAsync`, `CreateAsync`, `MarkOrderedAsync`, `ReceiveAsync`, `CancelAsync`, plus the internal stock increase with retry |
| `StockMovementService` | `GetAllAsync` with optional filters |
| `CategoryService` | `GetAllAsync`, `CreateAsync` |
| `SupplierService` | `GetAllAsync`, `CreateAsync` |
| `TokenService` | `GenerateToken` |
| `ProductDescriptionService` | `GenerateAsync` (Groq) |
| `PriceSuggestionService` | `SuggestAsync` (Groq) |

## Concurrency and data safety

- Stock rows use a `RowVersion` check. When two requests change the same product, one fails and retries.
- A new order that hits a conflict or a deadlock is rolled back and retried as a whole, up to 10 times. Products are updated in ID order to avoid deadlocks. Other stock changes retry up to 3 times.
- Multi-item orders and purchase orders run in one database transaction.
- Every stock change writes a stock movement row.
- Sales orders are numbered `ORD-000001` and purchase orders `PO-000001`, from database sequences. A failed order can leave a gap. Older orders keep their earlier numbers.
- Products are deactivated, not deleted, so order history stays intact.
- Order and purchase order status changes go through state machines, which block invalid moves.

## Tests

- Backend: xUnit service tests, using an in-memory database. Tests cover products, orders, purchase orders, stock movements, categories, tokens, and price suggestions.
- Backend: API tests for the rate limits.
- Backend: order stress tests against a real SQL Server, run on request.
- Frontend: Vitest and React Testing Library page tests.
- CI runs both test suites before any deploy.

## Known gaps

- The live demo data needs cleaning up.
- SQL Server stress testing is planned but not started.
