using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.RateLimiting;

namespace InventoryOrderSystem.Api.RateLimiting;

/// <summary>
/// Limits for the public demo. Counts live in memory, so they reset when the app restarts.
/// Numbers come from the "RateLimiting" configuration section.
/// </summary>
public static class RateLimits
{
    public const string Login = "login";
    public const string Ai = "ai";

    public static IServiceCollection AddAppRateLimiting(this IServiceCollection services)
    {
        services.AddSingleton<AiDailyCap>();
        services.AddScoped<AiDailyCapFilter>();

        return services.AddRateLimiter(options =>
        {
            options.OnRejected = async (context, ct) =>
                await Reject(context.HttpContext.Response, context.Lease,
                    "Too many requests. Please wait a moment and try again.", ct);

            options.AddPolicy(Login, http => PerAddress(http, "RateLimiting:LoginPerMinute", 5));
            options.AddPolicy(Ai, http => PerAddress(http, "RateLimiting:AiPerMinute", 10));
        });
    }

    // Counted per IP address, not per user, because every visitor shares the demo accounts.
    private static RateLimitPartition<string> PerAddress(HttpContext http, string setting, int fallback)
    {
        var limit = http.RequestServices.GetRequiredService<IConfiguration>().GetValue(setting, fallback);
        var address = http.Connection.RemoteIpAddress?.ToString() ?? "unknown";

        return RateLimitPartition.GetFixedWindowLimiter(address, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = limit,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        });
    }

    internal static async ValueTask Reject(HttpResponse response, RateLimitLease lease, string message, CancellationToken ct)
    {
        response.StatusCode = StatusCodes.Status429TooManyRequests;
        if (lease.TryGetMetadata(MetadataName.RetryAfter, out var wait))
            response.Headers.RetryAfter = ((int)Math.Ceiling(wait.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
        await response.WriteAsJsonAsync(new { message }, ct);
    }
}

/// <summary>One shared 24-hour budget for AI calls, to protect the Groq quota.</summary>
public sealed class AiDailyCap : IDisposable
{
    private readonly FixedWindowRateLimiter _limiter;

    public AiDailyCap(IConfiguration config) => _limiter = new FixedWindowRateLimiter(new FixedWindowRateLimiterOptions
    {
        PermitLimit = config.GetValue("RateLimiting:AiPerDay", 200),
        Window = TimeSpan.FromDays(1),
        QueueLimit = 0,
    });

    public RateLimitLease Acquire() => _limiter.AttemptAcquire();

    public void Dispose() => _limiter.Dispose();
}

/// <summary>
/// Spends from the daily budget. It runs as an action filter, after the per-address limit, so
/// blocked requests can't use up the budget for everyone else.
/// </summary>
public sealed class AiDailyCapFilter : IAsyncActionFilter
{
    private readonly AiDailyCap _cap;

    public AiDailyCapFilter(AiDailyCap cap) => _cap = cap;

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        using var lease = _cap.Acquire();
        if (lease.IsAcquired)
        {
            await next();
            return;
        }

        await RateLimits.Reject(context.HttpContext.Response, lease,
            "The daily AI limit has been reached. Please try again tomorrow.", context.HttpContext.RequestAborted);
        context.Result = new EmptyResult();
    }
}
