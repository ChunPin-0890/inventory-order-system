using System.Security.Claims;
using System.Text.RegularExpressions;
using InventoryOrderSystem.Api.Data;
using InventoryOrderSystem.Api.Dtos;
using InventoryOrderSystem.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace InventoryOrderSystem.Api.Controllers;

/// <summary>The signed-in user's own details. The demo logins are shared, so only the display
/// name can change: a changed username or password would lock other visitors out.</summary>
[ApiController]
[Authorize]
[Route("api/[controller]")]
public partial class AccountController : ControllerBase
{
    // Letters (with their accent marks), numbers and spaces only, which keeps links and symbols
    // out of a name that other visitors can see.
    [GeneratedRegex(@"^[\p{L}\p{M}\p{Nd} ]*$")]
    private static partial Regex AllowedDisplayName();

    private readonly AppDbContext _db;

    public AccountController(AppDbContext db) => _db = db;

    [HttpGet]
    public async Task<ActionResult<AccountResponse>> Get()
    {
        var user = await FindSignedInUser();
        return user is null ? NotFound() : ToResponse(user);
    }

    [HttpPut]
    public async Task<ActionResult<AccountResponse>> Update(UpdateAccountRequest request)
    {
        var name = request.DisplayName?.Trim() ?? string.Empty;
        if (name.Length > Models.User.MaxDisplayNameLength)
            return BadRequest(new { message = $"Display name must be {Models.User.MaxDisplayNameLength} characters or fewer." });
        if (!AllowedDisplayName().IsMatch(name))
            return BadRequest(new { message = "Display name can only contain letters, numbers and spaces." });

        var user = await FindSignedInUser();
        if (user is null) return NotFound();

        user.DisplayName = name.Length == 0 ? null : name;
        await _db.SaveChangesAsync();
        return ToResponse(user);
    }

    private async Task<User?> FindSignedInUser() =>
        int.TryParse(HttpContext.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
            ? await _db.Users.FindAsync(id)
            : null;

    private static AccountResponse ToResponse(User user) => new(user.Username, user.Role, user.DisplayName);
}
