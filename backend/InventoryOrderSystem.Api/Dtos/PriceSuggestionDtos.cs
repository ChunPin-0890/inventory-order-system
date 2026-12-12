namespace InventoryOrderSystem.Api.Dtos;

public record SuggestPriceRequest(string ProductName, string CategoryName, string? Description);

public record SuggestPriceResponse(decimal SuggestedPrice, string Reasoning);
