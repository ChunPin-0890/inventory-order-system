using InventoryOrderSystem.Api.Data;
using InventoryOrderSystem.Api.Dtos;
using InventoryOrderSystem.Api.Models;
using InventoryOrderSystem.Api.Services;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Xunit;
using Xunit.Abstractions;

namespace InventoryOrderSystem.Tests.SqlServer;

/// <summary>Runs only when SQLSERVER_TEST_CONNECTION points at a local SQL Server.</summary>
public sealed class SqlServerFactAttribute : FactAttribute
{
    public const string Variable = "SQLSERVER_TEST_CONNECTION";

    public SqlServerFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(Variable)))
            Skip = $"Set {Variable} to run against a local SQL Server.";
    }
}

/// <summary>
/// Concurrency checks that the in-memory provider can't make: real RowVersion conflicts, locks and rollback.
/// Each test creates its own database and deletes it afterwards.
/// </summary>
public class OrderStressTests : IAsyncLifetime
{
    private readonly ITestOutputHelper _output;
    private DbContextOptions<AppDbContext>? _options;

    public OrderStressTests(ITestOutputHelper output) => _output = output;

    public async Task InitializeAsync()
    {
        var configured = Environment.GetEnvironmentVariable(SqlServerFactAttribute.Variable);
        if (string.IsNullOrWhiteSpace(configured)) return;

        var connection = new SqlConnectionStringBuilder(configured);
        var server = connection.DataSource.ToLowerInvariant();
        if (!(server.StartsWith("(localdb)") || server.StartsWith("localhost") || server.StartsWith("127.0.0.1") || server == "."))
            throw new InvalidOperationException("Stress tests only run against a local SQL Server.");

        // Always a new database, whatever the setting names, so existing data is never touched.
        connection.InitialCatalog = $"InventoryStress_{Guid.NewGuid():N}";
        _options = new DbContextOptionsBuilder<AppDbContext>().UseSqlServer(connection.ConnectionString).Options;

        await using var db = NewDb();
        await db.Database.MigrateAsync();
    }

    public async Task DisposeAsync()
    {
        if (_options is null) return;
        await using var db = NewDb();
        await db.Database.EnsureDeletedAsync();
    }

    [SqlServerFact]
    public async Task ManyOrdersForOneProduct_SellEveryUnit_AndNeverOversell()
    {
        var product = await AddProduct("HOT", stock: 20);

        var failures = await PlaceAtOnce(50, _ => new() { new OrderItemRequest(product, 1) });

        await AssertLedgerMatches(product, startingStock: 20);
        Report(50, failures);
        // All 20 units sell, and the other 30 are turned away for the right reason.
        Assert.Equal(30, failures.Count);
        Assert.All(failures, f => Assert.Contains("Insufficient stock", f.Message));
    }

    [SqlServerFact]
    public async Task OrdersListingTwoProductsInOppositeOrder_AllSucceed()
    {
        var first = await AddProduct("A", stock: 100);
        var second = await AddProduct("B", stock: 100);

        var failures = await PlaceAtOnce(30, i => i % 2 == 0
            ? new() { new OrderItemRequest(first, 1), new OrderItemRequest(second, 1) }
            : new() { new OrderItemRequest(second, 1), new OrderItemRequest(first, 1) });

        await AssertLedgerMatches(first, startingStock: 100);
        await AssertLedgerMatches(second, startingStock: 100);
        Report(30, failures);
        Assert.Empty(failures);

        await using var db = NewDb();
        var numbers = await db.Orders.Select(o => o.OrderNumber).ToListAsync();
        Assert.Equal(30, numbers.Distinct().Count());
        Assert.All(numbers, n => Assert.Matches(@"^ORD-\d{6}$", n));
    }

    [SqlServerFact]
    public async Task UpgradingADatabaseWithOldOrders_KeepsThem_AndNumbersNewOnesInSequence()
    {
        const string oldNumber = "ORD-20261214085810-239";
        var product = await AddProduct("OLD", stock: 10);

        await using (var db = NewDb())
        {
            var migrator = db.GetService<IMigrator>();
            // Back to the schema that is live today, add an order as it is numbered now, then upgrade.
            await migrator.MigrateAsync("InitialCreate");
            db.Orders.Add(new Order { OrderNumber = oldNumber, CustomerName = "Earlier customer" });
            await db.SaveChangesAsync();
            await migrator.MigrateAsync();
        }

        var failures = await PlaceAtOnce(1, _ => new() { new OrderItemRequest(product, 1) });
        Assert.Empty(failures);

        await using var check = NewDb();
        var numbers = await check.Orders.OrderBy(o => o.Id).Select(o => o.OrderNumber).ToListAsync();
        Assert.Equal(new[] { oldNumber, "ORD-000001" }, numbers);
    }

    [SqlServerFact]
    public async Task OrderThatFailsOnItsSecondLine_RollsBackTheFirst()
    {
        var plenty = await AddProduct("PLENTY", stock: 10);
        var scarce = await AddProduct("SCARCE", stock: 1);

        var failures = await PlaceAtOnce(1, _ => new()
        {
            new OrderItemRequest(plenty, 3),
            new OrderItemRequest(scarce, 2),
        });

        Assert.IsType<InvalidOperationException>(Assert.Single(failures));
        await using var db = NewDb();
        Assert.Equal(10, (await db.Products.FindAsync(plenty))!.QuantityOnHand);
        Assert.Empty(db.StockMovements);
        Assert.Empty(db.Orders);
    }

    // --- helpers ---

    private AppDbContext NewDb() => new(_options!);

    private async Task<int> AddProduct(string sku, int stock)
    {
        await using var db = NewDb();
        var product = new Product
        {
            Sku = sku, Name = sku, UnitPrice = 1m, QuantityOnHand = stock,
            Category = new Category { Name = $"Category {sku}" },
        };
        db.Products.Add(product);
        await db.SaveChangesAsync();
        return product.Id;
    }

    // One context per order, as in a web request. The gate releases them all together.
    private async Task<List<Exception>> PlaceAtOnce(int count, Func<int, List<OrderItemRequest>> items)
    {
        var gate = new TaskCompletionSource();
        var orders = Enumerable.Range(0, count).Select(i => Task.Run(async () =>
        {
            await gate.Task;
            await using var db = NewDb();
            try
            {
                await new OrderService(db).CreateAsync(new CreateOrderRequest($"Customer {i}", items(i)));
                return null;
            }
            catch (Exception ex)
            {
                return ex;
            }
        })).ToList();

        gate.SetResult();
        return (await Task.WhenAll(orders)).OfType<Exception>().ToList();
    }

    private async Task AssertLedgerMatches(int productId, int startingStock)
    {
        await using var db = NewDb();
        var stock = (await db.Products.FindAsync(productId))!.QuantityOnHand;
        var sold = await db.OrderItems.Where(i => i.ProductId == productId).SumAsync(i => i.Quantity);
        var recorded = await db.StockMovements
            .Where(m => m.ProductId == productId && m.Type == StockMovementType.StockOut)
            .SumAsync(m => m.Quantity);

        _output.WriteLine($"Product {productId}: started {startingStock}, sold {sold}, left {stock}, recorded {recorded}");
        Assert.True(stock >= 0, "Stock went negative");
        Assert.Equal(startingStock - sold, stock);
        Assert.Equal(sold, recorded);
    }

    private void Report(int attempted, List<Exception> failures)
    {
        _output.WriteLine($"Attempted {attempted}, succeeded {attempted - failures.Count}, failed {failures.Count}");
        foreach (var group in failures.GroupBy(f => $"{f.GetType().Name}: {f.GetBaseException().Message.Split('\n')[0]}"))
            _output.WriteLine($"  {group.Count()} x {group.Key}");
    }
}
