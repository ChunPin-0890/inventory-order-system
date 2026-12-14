using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using InventoryOrderSystem.Api.Models;
using InventoryOrderSystem.Api.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace InventoryOrderSystem.Tests.Api;

public class RateLimitTests
{
    private static readonly object BadLogin = new { username = "nobody", password = "wrong" };
    private static readonly object Product = new { productName = "Desk", categoryName = "Office" };

    [Fact]
    public async Task Login_OverTheLimit_Returns429WithMessage()
    {
        using var app = CreateApp(loginPerMinute: 2);
        var client = app.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await Login(client, "10.0.0.1")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Login(client, "10.0.0.1")).StatusCode);
        var blocked = await Login(client, "10.0.0.1");

        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.Contains("Too many requests", await blocked.Content.ReadAsStringAsync());
        Assert.True(blocked.Headers.Contains("Retry-After"));
    }

    [Fact]
    public async Task Login_CountsEachAddressSeparately_UsingTheLastForwardedEntry()
    {
        using var app = CreateApp(loginPerMinute: 1);
        var client = app.CreateClient();

        await Login(client, "10.0.0.1");

        Assert.Equal(HttpStatusCode.Unauthorized, (await Login(client, "10.0.0.2")).StatusCode);
        // A made-up first entry must not give the same visitor a fresh allowance.
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Login(client, "1.2.3.4, 10.0.0.1")).StatusCode);
    }

    [Fact]
    public async Task Ai_OverThePerMinuteLimit_Returns429()
    {
        using var app = CreateApp(aiPerMinute: 1);
        var client = SignedInClient(app);

        Assert.Equal(HttpStatusCode.BadRequest, (await SuggestPrice(client, "10.0.0.1")).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await SuggestPrice(client, "10.0.0.1")).StatusCode);
    }

    [Fact]
    public async Task Ai_DailyCapIsShared_AndBlockedCallsDoNotUseIt()
    {
        using var app = CreateApp(aiPerMinute: 1, aiPerDay: 2);
        var client = SignedInClient(app);

        await SuggestPrice(client, "10.0.0.1");
        await SuggestPrice(client, "10.0.0.1"); // blocked per address
        var secondVisitor = await SuggestPrice(client, "10.0.0.2");
        var thirdVisitor = await SuggestPrice(client, "10.0.0.3");

        Assert.Equal(HttpStatusCode.BadRequest, secondVisitor.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, thirdVisitor.StatusCode);
        Assert.Contains("daily AI limit", await thirdVisitor.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Ai_SignedOutCalls_AreRejectedAndDoNotUseTheDailyCap()
    {
        using var app = CreateApp(aiPerDay: 1);
        var anonymous = app.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await SuggestPrice(anonymous, "10.0.0.1")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await SuggestPrice(SignedInClient(app), "10.0.0.1")).StatusCode);
    }

    // --- helpers ---

    // Groq has no key here, so an allowed AI call returns 400 without leaving the machine.
    private static WebApplicationFactory<Program> CreateApp(int loginPerMinute = 100, int aiPerMinute = 100, int aiPerDay = 100) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting("ConnectionStrings:DefaultConnection", "");
            builder.UseSetting("Groq:ApiKey", "");
            builder.UseSetting("RateLimiting:LoginPerMinute", loginPerMinute.ToString());
            builder.UseSetting("RateLimiting:AiPerMinute", aiPerMinute.ToString());
            builder.UseSetting("RateLimiting:AiPerDay", aiPerDay.ToString());
        });

    private static HttpClient SignedInClient(WebApplicationFactory<Program> app)
    {
        var client = app.CreateClient();
        using var scope = app.Services.CreateScope();
        var (token, _) = scope.ServiceProvider.GetRequiredService<ITokenService>()
            .GenerateToken(new User { Id = 1, Username = "tester", Role = UserRole.Staff });
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static Task<HttpResponseMessage> Login(HttpClient client, string from) =>
        Send(client, "/api/auth/login", BadLogin, from);

    private static Task<HttpResponseMessage> SuggestPrice(HttpClient client, string from) =>
        Send(client, "/api/ai/suggest-price", Product, from);

    private static Task<HttpResponseMessage> Send(HttpClient client, string url, object body, string from)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(body) };
        request.Headers.Add("X-Forwarded-For", from);
        return client.SendAsync(request);
    }
}
