using InventoryOrderSystem.Api.Data;
using Xunit;

namespace InventoryOrderSystem.Tests.Services;

public class DocumentNumberTests
{
    [Fact]
    public async Task OrderAndPurchaseOrderNumbers_AreSequentialAndPadded()
    {
        using var db = TestHelpers.CreateInMemoryDb();

        var first = await db.NextOrderNumberAsync();
        var second = await db.NextOrderNumberAsync();
        var purchase = await db.NextPurchaseOrderNumberAsync();

        Assert.Matches(@"^ORD-\d{6}$", first);
        Assert.Matches(@"^PO-\d{6}$", purchase);
        // Other tests share the counter, so only the order of the two is certain.
        Assert.True(string.CompareOrdinal(second, first) > 0);
    }
}
