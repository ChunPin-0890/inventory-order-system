"""Tidy the demo data through the public API.

Deactivates products that aren't part of the sample set and adds sample products, suppliers,
orders and one purchase order. Nothing is deleted. It only previews unless --apply is given,
and it is safe to run again: anything already there is skipped.

    python scripts/refresh_demo_data.py                  preview against a local API
    python scripts/refresh_demo_data.py --apply          make the changes
    python scripts/refresh_demo_data.py --api URL        use another API, such as the live one

Sign in as an Admin (deactivating products needs it). The password is prompted for, or read
from the DEMO_ADMIN_PASSWORD environment variable.
"""
import argparse
import getpass
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

# sku, name, description, category, unit price, starting stock, reorder threshold
PRODUCTS = [
    ("HW-001", "Cordless Drill 18V", "Compact drill with two batteries", "Hardware", 89.90, 24, 8),
    ("HW-002", "Wood Screws 4x40mm (200)", "Zinc plated, countersunk", "Hardware", 7.50, 140, 40),
    ("EL-001", "USB-C Charging Cable 1m", "Braided, 60 W", "Electronics", 8.50, 12, 20),
    ("EL-002", "Wireless Barcode Scanner", "2.4 GHz with charging base", "Electronics", 62.00, 15, 5),
    ("OF-001", "Bamboo Desk Organizer", "5 compartments", "Office Supplies", 24.99, 40, 10),
    ("OF-002", "A4 Copy Paper (ream)", "80 gsm, 500 sheets", "Office Supplies", 5.20, 210, 60),
    ("PK-001", "Packing Tape 48mm", "Clear, 100 m roll", "Packaging", 3.20, 9, 30),
    ("PK-002", "Corrugated Box Medium", "30 x 20 x 20 cm", "Packaging", 1.10, 320, 100),
]

# name, contact, email, phone (example.* addresses and made-up numbers)
SUPPLIERS = [
    ("Northwind Tools", "Sales desk", "sales@example.com", "+60 3-0000 0001"),
    ("Sunrise Packaging", "Orders team", "orders@example.org", "+60 3-0000 0002"),
]

# customer, [(sku, quantity)], final status
ORDERS = [
    ("Acme Hardware", [("HW-001", 3), ("HW-002", 20)], "Completed"),
    ("Blue Harbor Trading", [("OF-001", 6), ("OF-002", 30)], "Shipped"),
    ("Green Leaf Studio", [("EL-001", 4), ("EL-002", 1)], "Confirmed"),
    ("Metro Office Supply", [("OF-002", 40), ("PK-002", 50)], "Pending"),
    ("Riverside Cafe", [("PK-001", 2)], "Pending"),
]

# supplier, [(sku, quantity)]; created and marked as ordered
PURCHASE_ORDER = ("Sunrise Packaging", [("PK-001", 100)])

STATUS_PATH = ["Pending", "Confirmed", "Shipped", "Completed"]


class Api:
    def __init__(self, base):
        self.base = base.rstrip("/")
        self.token = None

    def call(self, method, path, body=None):
        headers = {"Content-Type": "application/json"}
        if self.token:
            headers["Authorization"] = "Bearer " + self.token
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(self.base + path, data=data, headers=headers, method=method)
        # Only reads are retried: repeating a write could create it twice.
        attempts = 4 if method == "GET" else 1
        for attempt in range(1, attempts + 1):
            try:
                with urllib.request.urlopen(request, timeout=90) as response:
                    raw = response.read()
                    return json.loads(raw) if raw else None
            except urllib.error.HTTPError as error:
                if attempt < attempts and error.code >= 500:
                    time.sleep(10)
                    continue
                detail = error.read().decode(errors="replace")[:200]
                sys.exit(f"{method} {path} failed with {error.code}: {detail}")
            except OSError as error:
                if attempt < attempts:
                    time.sleep(10)
                    continue
                sys.exit(f"Could not reach {self.base}: {error}")


def main():
    parser = argparse.ArgumentParser(description="Tidy the demo data. Previews unless --apply is given.")
    parser.add_argument("--api", default="http://localhost:5256", help="API address (default: %(default)s)")
    parser.add_argument("--user", default="admin", help="Admin username (default: %(default)s)")
    parser.add_argument("--apply", action="store_true", help="make the changes")
    args = parser.parse_args()

    api = Api(args.api)
    host = urllib.parse.urlparse(api.base).hostname
    password = os.environ.get("DEMO_ADMIN_PASSWORD") or getpass.getpass(f"Password for {args.user} on {host}: ")
    login = api.call("POST", "/api/auth/login", {"username": args.user, "password": password})
    if login["role"] != "Admin":
        sys.exit("That account is not an Admin, so it can't deactivate products. Nothing changed.")
    api.token = login["token"]

    if args.apply and host not in ("localhost", "127.0.0.1"):
        if input(f"This changes the data on {host}. Type yes to continue: ").strip().lower() != "yes":
            sys.exit("Cancelled. Nothing changed.")

    print(("APPLYING changes to " if args.apply else "PREVIEW (nothing changes) for ") + api.base)
    changes = 0

    def step(description, action):
        nonlocal changes
        changes += 1
        print("  " + description)
        return action() if args.apply else None

    # --- products ---
    products = {p["sku"]: p for p in api.call("GET", "/api/products?includeInactive=true")}
    wanted = {row[0] for row in PRODUCTS}

    for sku, product in products.items():
        if sku not in wanted and product["isActive"]:
            step(f"Deactivate product {sku} '{product['name']}'",
                 lambda: api.call("DELETE", f"/api/products/{product['id']}"))

    categories = {c["name"]: c["id"] for c in api.call("GET", "/api/categories")}
    for sku, name, description, category, price, stock, reorder in PRODUCTS:
        if sku in products:
            if not products[sku]["isActive"]:
                step(f"Reactivate product {sku}",
                     lambda: api.call("POST", f"/api/products/{products[sku]['id']}/reactivate"))
            continue
        if category not in categories:
            created = step(f"Add category '{category}'",
                           lambda: api.call("POST", "/api/categories", {"name": category}))
            categories[category] = created["id"] if created else None
        created = step(f"Add product {sku} '{name}' ({stock} in stock)",
                       lambda: api.call("POST", "/api/products", {
                           "sku": sku, "name": name, "description": description,
                           "categoryId": categories[category], "unitPrice": price,
                           "quantityOnHand": stock, "reorderThreshold": reorder}))
        if created:
            products[sku] = created

    # --- suppliers ---
    suppliers = {s["name"]: s["id"] for s in api.call("GET", "/api/suppliers")}
    for name, contact, email, phone in SUPPLIERS:
        if name not in suppliers:
            created = step(f"Add supplier '{name}'", lambda: api.call("POST", "/api/suppliers", {
                "name": name, "contactName": contact, "email": email, "phone": phone}))
            suppliers[name] = created["id"] if created else None

    # --- sales orders ---
    existing = {o["customerName"]: o for o in api.call("GET", "/api/orders")}
    for customer, lines, target in ORDERS:
        order = existing.get(customer)
        if order is None:
            order = step(f"Place order for {customer} ({', '.join(f'{q} x {s}' for s, q in lines)})",
                         lambda: api.call("POST", "/api/orders", {"customerName": customer, "items": [
                             {"productId": products[s]["id"], "quantity": q} for s, q in lines]}))
            status = "Pending"
        else:
            status = order["status"]
        if status not in STATUS_PATH:
            continue  # cancelled: leave it alone
        for next_status in STATUS_PATH[STATUS_PATH.index(status) + 1:STATUS_PATH.index(target) + 1]:
            step(f"Mark {customer}'s order {next_status}",
                 lambda: api.call("PATCH", f"/api/orders/{order['id']}/status", {"status": next_status}))

    # --- purchase order ---
    supplier, lines = PURCHASE_ORDER
    orders = [p for p in api.call("GET", "/api/purchase-orders") if p["supplierName"] == supplier]
    purchase = next((p for p in orders if p["status"] != "Cancelled"), None)
    if purchase is None:
        purchase = step(f"Create purchase order from {supplier}",
                        lambda: api.call("POST", "/api/purchase-orders", {
                            "supplierId": suppliers[supplier], "expectedAt": None,
                            "items": [{"productId": products[s]["id"], "quantity": q} for s, q in lines]}))
    if purchase is None or purchase["status"] == "Draft":
        step("Mark that purchase order as ordered",
             lambda: api.call("POST", f"/api/purchase-orders/{purchase['id']}/mark-ordered", {}))

    if changes == 0:
        print("  Nothing to do: the demo data is already in place.")
    elif not args.apply:
        print(f"\n{changes} changes listed. Run again with --apply to make them.")
    else:
        print(f"\nDone: {changes} changes made.")


if __name__ == "__main__":
    main()
