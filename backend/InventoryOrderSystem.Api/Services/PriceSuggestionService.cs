using System.Globalization;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using InventoryOrderSystem.Api.Dtos;

namespace InventoryOrderSystem.Api.Services;

public interface IPriceSuggestionService
{
    Task<SuggestPriceResponse> SuggestAsync(SuggestPriceRequest request, CancellationToken ct = default);
}

/// <summary>
/// Suggests a unit price via Groq's Chat Completions API. Suggests only; it never writes a price.
/// </summary>
public class PriceSuggestionService : IPriceSuggestionService
{
    private const string Endpoint = "https://api.groq.com/openai/v1/chat/completions";

    private readonly HttpClient _httpClient;
    private readonly IConfiguration _config;

    public PriceSuggestionService(HttpClient httpClient, IConfiguration config)
    {
        _httpClient = httpClient;
        _config = config;
    }

    public async Task<SuggestPriceResponse> SuggestAsync(SuggestPriceRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.ProductName))
            throw new InvalidOperationException("Product name is required to suggest a price.");

        var section = _config.GetSection("Groq");
        var apiKey = section["ApiKey"];
        var model = section["Model"] ?? "openai/gpt-oss-120b";

        if (string.IsNullOrWhiteSpace(apiKey))
            throw new InvalidOperationException("Groq is not configured. Set Groq:ApiKey.");

        var prompt = $"Suggest a retail unit price in US dollars for a product named \"{request.ProductName}\" " +
            $"in the category \"{request.CategoryName}\"." +
            (string.IsNullOrWhiteSpace(request.Description) ? "" : $" Description: {request.Description}.") +
            " Reply in exactly this format: PRICE|one short sentence why. Example: 12.50|Similar organizers sell for 10 to 15.";

        var payload = new
        {
            model,
            messages = new object[]
            {
                new { role = "system", content = "You suggest realistic retail prices for an inventory system. Be brief." },
                new { role = "user", content = prompt },
            },
            // gpt-oss is a reasoning model: its thinking counts against max_tokens, so a tight
            // limit can leave the visible reply empty. Keep effort low and leave headroom.
            reasoning_effort = "low",
            max_tokens = 500,
            temperature = 0.3,
        };

        using var httpRequest = new HttpRequestMessage(HttpMethod.Post, Endpoint)
        {
            Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json"),
        };
        httpRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);

        using var response = await _httpClient.SendAsync(httpRequest, ct);
        var body = await response.Content.ReadAsStringAsync(ct);

        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException($"Groq request failed ({(int)response.StatusCode}): {body}");

        using var doc = JsonDocument.Parse(body);
        var text = doc.RootElement
            .GetProperty("choices")[0]
            .GetProperty("message")
            .GetProperty("content")
            .GetString() ?? string.Empty;

        // Expect "PRICE|reason". Check the number before trusting it, since the model can drift.
        var parts = text.Split('|', 2);
        if (parts.Length != 2 ||
            !decimal.TryParse(parts[0].Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out var price) ||
            price <= 0)
        {
            throw new InvalidOperationException("Could not read a price from the AI response. Enter one manually.");
        }

        return new SuggestPriceResponse(Math.Round(price, 2), parts[1].Trim());
    }
}
