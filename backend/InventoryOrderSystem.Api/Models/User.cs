using System.ComponentModel.DataAnnotations;

namespace InventoryOrderSystem.Api.Models;

public enum UserRole
{
    Admin,
    Staff
}

public class User
{
    public int Id { get; set; }
    public string Username { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public UserRole Role { get; set; }

    /// <summary>Optional name shown in the app. Signing in still uses <see cref="Username"/>.</summary>
    [MaxLength(MaxDisplayNameLength)]
    public string? DisplayName { get; set; }

    public const int MaxDisplayNameLength = 30;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
