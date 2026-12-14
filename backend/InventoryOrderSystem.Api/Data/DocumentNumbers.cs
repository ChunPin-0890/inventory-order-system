using Microsoft.EntityFrameworkCore;

namespace InventoryOrderSystem.Api.Data;

/// <summary>
/// Sequential numbers for sales orders (ORD-000001) and purchase orders (PO-000001).
/// SQL Server hands them out from a sequence, so two requests never get the same one. A number is not
/// given back if the order then fails, so there can be gaps.
/// </summary>
public static class DocumentNumbers
{
    public const string OrderSequence = "OrderNumbers";
    public const string PurchaseOrderSequence = "PurchaseOrderNumbers";

    // The in-memory database has no sequences, so local runs and unit tests count in the process.
    private static long _memoryOrders;
    private static long _memoryPurchaseOrders;

    public static async Task<string> NextOrderNumberAsync(this AppDbContext db) =>
        $"ORD-{(db.Database.IsSqlServer()
            ? await NextAsync(db, $"SELECT NEXT VALUE FOR {OrderSequence} AS [Value]")
            : Interlocked.Increment(ref _memoryOrders)):D6}";

    public static async Task<string> NextPurchaseOrderNumberAsync(this AppDbContext db) =>
        $"PO-{(db.Database.IsSqlServer()
            ? await NextAsync(db, $"SELECT NEXT VALUE FOR {PurchaseOrderSequence} AS [Value]")
            : Interlocked.Increment(ref _memoryPurchaseOrders)):D6}";

    // Read as a list: SQL Server rejects NEXT VALUE FOR inside the subquery that Single() would add.
    private static async Task<long> NextAsync(AppDbContext db, string sql) =>
        (await db.Database.SqlQueryRaw<long>(sql).ToListAsync())[0];
}
