using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using InventoryOrderSystem.Api.Data;
using InventoryOrderSystem.Api.Models;
using InventoryOrderSystem.Api.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace InventoryOrderSystem.Tests.Api;

public class AccountTests
{
    [Fact]
    public async Task DisplayName_IsTrimmedSavedAndReturned()
    {
        using var app = CreateApp();
        var client = SignedInClient(app);

        var saved = await client.PutAsJsonAsync("/api/account", new { displayName = "  Zoë Tan 2  " });
        saved.EnsureSuccessStatusCode();

        Assert.Equal("Zoë Tan 2", await DisplayName(await client.GetAsync("/api/account")));
    }

    [Fact]
    public async Task DisplayName_Blank_ClearsIt()
    {
        using var app = CreateApp();
        var client = SignedInClient(app);
        await client.PutAsJsonAsync("/api/account", new { displayName = "Sam" });

        var cleared = await client.PutAsJsonAsync("/api/account", new { displayName = "   " });

        Assert.Null(await DisplayName(cleared));
    }

    [Theory]
    [InlineData("This name is far too long to be accepted")]
    [InlineData("<b>bold</b>")]
    [InlineData("visit example.com")]
    public async Task DisplayName_Invalid_IsRejectedAndNotSaved(string name)
    {
        using var app = CreateApp();
        var client = SignedInClient(app);

        var response = await client.PutAsJsonAsync("/api/account", new { displayName = name });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Null(await DisplayName(await client.GetAsync("/api/account")));
    }

    [Fact]
    public async Task Account_SignedOut_IsRejected()
    {
        using var app = CreateApp();

        var response = await app.CreateClient().GetAsync("/api/account");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // --- helpers ---

    private static WebApplicationFactory<Program> CreateApp() =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting("ConnectionStrings:DefaultConnection", "");
        });

    private static HttpClient SignedInClient(WebApplicationFactory<Program> app)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = new User { Username = Guid.NewGuid().ToString(), Role = UserRole.Staff };
        db.Users.Add(user);
        db.SaveChanges();

        var (token, _) = scope.ServiceProvider.GetRequiredService<ITokenService>().GenerateToken(user);
        var client = app.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static async Task<string?> DisplayName(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return body.GetProperty("displayName").GetString();
    }
}
