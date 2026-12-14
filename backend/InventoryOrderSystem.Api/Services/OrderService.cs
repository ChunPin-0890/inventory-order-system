using InventoryOrderSystem.Api.Data;
using InventoryOrderSystem.Api.Dtos;
using InventoryOrderSystem.Api.Models;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace InventoryOrderSystem.Api.Services;

public class OrderService : IOrderService
{
    private readonly AppDbContext _db;

    public OrderService(AppDbContext db) => _db = db;

    private static OrderDto ToDto(Order o) => new(
        o.Id, o.OrderNumber, o.CustomerName, o.Status, o.TotalAmount, o.CreatedAt,
        o.Items.Select(i => new OrderItemDto(
            i.ProductId, i.Product?.Name ?? string.Empty, i.Quantity, i.UnitPrice, i.Quantity * i.UnitPrice
        )).ToList());

    public async Task<List<OrderDto>> GetAllAsync(string? search = null)
    {
        var orders = await _db.Orders
            .Include(o => o.Items).ThenInclude(i => i.Product)
            .OrderByDescending(o => o.CreatedAt)
            .ToListAsync();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            orders = orders.Where(o =>
                o.CustomerName.Contains(term, StringComparison.OrdinalIgnoreCase) ||
                o.OrderNumber.Contains(term, StringComparison.OrdinalIgnoreCase)).ToList();
        }

        return orders.Select(ToDto).ToList();
    }

    public async Task<OrderDto?> GetByIdAsync(int id)
    {
        var order = await _db.Orders
            .Include(o => o.Items).ThenInclude(i => i.Product)
            .FirstOrDefaultAsync(o => o.Id == id);
        return order is null ? null : ToDto(order);
    }

    private const int MaxAttempts = 10;

    /// <summary>
    /// Creates an order and atomically deducts stock for every line item.
    /// Each attempt is one transaction. If it loses a race with another order (a RowVersion conflict,
    /// a deadlock, or a clashing order number), it is rolled back and the whole order is tried again,
    /// so stock is re-read and two customers can never both get the last unit.
    /// </summary>
    public async Task<OrderDto> CreateAsync(CreateOrderRequest request)
    {
        if (request.Items is null || request.Items.Count == 0)
            throw new InvalidOperationException("Order must contain at least one item.");

        for (var attempt = 1; ; attempt++)
        {
            int orderId;
            try
            {
                orderId = await TryCreateAsync(request);
            }
            catch (Exception ex) when (IsLostRace(ex))
            {
                if (attempt == MaxAttempts)
                    throw new InvalidOperationException(
                        "Could not reserve stock due to concurrent updates. Please retry the order.", ex);

                // Forget everything this attempt read, and wait a random moment so competing
                // orders don't all collide again.
                _db.ChangeTracker.Clear();
                await Task.Delay(Random.Shared.Next(10, 40 * attempt));
                continue;
            }

            // Outside the try: the order is committed, so it must never be retried from here.
            return (await GetByIdAsync(orderId))!;
        }
    }

    private async Task<int> TryCreateAsync(CreateOrderRequest request)
    {
        // Disposing without a commit rolls back.
        await using var transaction = await _db.Database.BeginTransactionAsync();

        var order = new Order
        {
            OrderNumber = $"ORD-{DateTime.UtcNow:yyyyMMddHHmmss}-{Random.Shared.Next(100, 999)}",
            CustomerName = request.CustomerName,
            Status = OrderStatus.Pending,
        };

        // Every order locks products in the same order, so two orders can't each hold the
        // product the other one is waiting for.
        foreach (var item in request.Items.OrderBy(i => i.ProductId))
        {
            var product = await DeductStockAsync(item.ProductId, item.Quantity, order.OrderNumber);

            order.TotalAmount += product.UnitPrice * item.Quantity;
            order.Items.Add(new OrderItem
            {
                ProductId = product.Id,
                Quantity = item.Quantity,
                UnitPrice = product.UnitPrice,
            });
        }

        _db.Orders.Add(order);
        await _db.SaveChangesAsync();
        await transaction.CommitAsync();

        return order.Id;
    }

    private async Task<Product> DeductStockAsync(int productId, int quantity, string orderNumber)
    {
        var product = await _db.Products.FindAsync(productId)
            ?? throw new InvalidOperationException($"Product {productId} not found.");

        if (product.QuantityOnHand < quantity)
            throw new InvalidOperationException(
                $"Insufficient stock for '{product.Name}'. Available: {product.QuantityOnHand}, requested: {quantity}.");

        product.QuantityOnHand -= quantity;
        product.UpdatedAt = DateTime.UtcNow;

        _db.StockMovements.Add(new StockMovement
        {
            ProductId = product.Id,
            Type = StockMovementType.StockOut,
            Quantity = quantity,
            Reason = $"Order {orderNumber}",
        });

        await _db.SaveChangesAsync();
        return product;
    }

    // EF wraps database errors in one or two outer exceptions, so look down the whole chain.
    private static bool IsLostRace(Exception? ex)
    {
        for (; ex is not null; ex = ex.InnerException)
        {
            // 1205: deadlock victim. 2601 and 2627: duplicate value in a unique index (the order number).
            if (ex is DbUpdateConcurrencyException || ex is SqlException { Number: 1205 or 2601 or 2627 })
                return true;
        }
        return false;
    }

    public async Task<OrderDto?> UpdateStatusAsync(int id, UpdateOrderStatusRequest request)
    {
        var order = await _db.Orders
            .Include(o => o.Items).ThenInclude(i => i.Product)
            .FirstOrDefaultAsync(o => o.Id == id);

        if (order is null) return null;

        if (!OrderStatusMachine.CanTransition(order.Status, request.Status))
            throw new InvalidOperationException(
                $"Cannot transition order from '{order.Status}' to '{request.Status}'.");

        // Restock items if the order is cancelled before shipping.
        if (request.Status == OrderStatus.Cancelled)
        {
            foreach (var item in order.Items)
            {
                var product = await _db.Products.FindAsync(item.ProductId);
                if (product is not null)
                {
                    product.QuantityOnHand += item.Quantity;
                    _db.StockMovements.Add(new StockMovement
                    {
                        ProductId = product.Id,
                        Type = StockMovementType.StockIn,
                        Quantity = item.Quantity,
                        Reason = $"Order {order.OrderNumber} cancelled",
                        OrderId = order.Id,
                    });
                }
            }
        }

        order.Status = request.Status;
        order.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();
        return ToDto(order);
    }
}
