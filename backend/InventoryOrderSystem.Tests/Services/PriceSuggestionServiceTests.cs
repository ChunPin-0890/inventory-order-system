using System.Net;
using System.Text.Json;
using InventoryOrderSystem.Api.Dtos;
using InventoryOrderSystem.Api.Services;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace InventoryOrderSystem.Tests.Services;

public class PriceSuggestionServiceTests
{
    private static readonly SuggestPriceRequest Request =
        new("Desk Organizer", "Office Supplies", "Bamboo, 5 compartments");

    [Fact]
    public async Task SuggestAsync_ValidReply_ReturnsRoundedPriceAndReasoning()
    {
        var handler = new FakeGroqHandler(HttpStatusCode.OK, "12.5|Similar organizers sell for 10 to 15.");
        var service = BuildService(handler);

        var result = await service.SuggestAsync(Request);

        Assert.Equal(12.50m, result.SuggestedPrice);
        Assert.Equal("Similar organizers sell for 10 to 15.", result.Reasoning);
    }

    [Fact]
    public async Task SuggestAsync_SendsApiKeyAsBearerToken()
    {
        var handler = new FakeGroqHandler(HttpStatusCode.OK, "9.99|Fair price.");
        var service = BuildService(handler, apiKey: "test-key");

        await service.SuggestAsync(Request);

        Assert.Equal("Bearer", handler.LastRequest!.Headers.Authorization!.Scheme);
        Assert.Equal("test-key", handler.LastRequest.Headers.Authorization!.Parameter);
    }

    [Theory]
    [InlineData("12.50")]           // no separator, no reason
    [InlineData("abc|some reason")] // not a number
    [InlineData("-5|some reason")]  // negative price
    [InlineData("0|some reason")]   // zero price
    [InlineData("")]                // empty reply
    public async Task SuggestAsync_UnusableReply_Throws(string reply)
    {
        var service = BuildService(new FakeGroqHandler(HttpStatusCode.OK, reply));

        await Assert.ThrowsAsync<InvalidOperationException>(() => service.SuggestAsync(Request));
    }

    [Fact]
    public async Task SuggestAsync_GroqReturnsError_Throws()
    {
        var service = BuildService(new FakeGroqHandler(HttpStatusCode.TooManyRequests, "rate limited"));

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() => service.SuggestAsync(Request));
        Assert.Contains("429", ex.Message);
    }

    [Fact]
    public async Task SuggestAsync_MissingApiKey_ThrowsBeforeCallingGroq()
    {
        var handler = new FakeGroqHandler(HttpStatusCode.OK, "9.99|Fair price.");
        var service = BuildService(handler, apiKey: null);

        await Assert.ThrowsAsync<InvalidOperationException>(() => service.SuggestAsync(Request));
        Assert.Null(handler.LastRequest);
    }

    [Fact]
    public async Task SuggestAsync_BlankProductName_Throws()
    {
        var service = BuildService(new FakeGroqHandler(HttpStatusCode.OK, "9.99|Fair price."));

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            service.SuggestAsync(Request with { ProductName = "  " }));
    }

    // --- helpers ---

    private static PriceSuggestionService BuildService(FakeGroqHandler handler, string? apiKey = "test-key")
    {
        var values = new Dictionary<string, string?> { ["Groq:Model"] = "openai/gpt-oss-120b" };
        if (apiKey != null) values["Groq:ApiKey"] = apiKey;

        var config = new ConfigurationBuilder().AddInMemoryCollection(values).Build();
        return new PriceSuggestionService(new HttpClient(handler), config);
    }

    /// <summary>
    /// Stands in for Groq. Returns a chat-completions body with the given reply text
    /// and records the last request so tests can inspect it.
    /// </summary>
    private sealed class FakeGroqHandler : HttpMessageHandler
    {
        private readonly HttpStatusCode _status;
        private readonly string _content;

        public HttpRequestMessage? LastRequest { get; private set; }

        public FakeGroqHandler(HttpStatusCode status, string reply)
        {
            _status = status;
            _content = status == HttpStatusCode.OK
                ? JsonSerializer.Serialize(new { choices = new[] { new { message = new { content = reply } } } })
                : reply;
        }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            LastRequest = request;
            return Task.FromResult(new HttpResponseMessage(_status)
            {
                Content = new StringContent(_content),
            });
        }
    }
}
