using System.Linq.Expressions;
using System.Security.Cryptography;
using System.Text;
using Marten.Linq;
using Microsoft.AspNetCore.DataProtection;

namespace SeaDog.Server.Features.Users;

// Changes to a User, applied with User.Apply to the plain User document. Users used to be event-sourced from these; their old
// streams are kept as history with the personal data masked, so the records must keep their shape.
// UserBlocked and UserDeleted are also sent as messages.
public record UserRegistered(Guid UserId, string Email, string PasswordHash);
public record FriendAdded(Guid FriendId);
public record NameSet(string? Name);
public record AdminGranted;
public record UserBlocked(Guid UserId);
public record UserUnblocked;
public record UserDeleted(Guid UserId);
// Secret as TotpSecrets.Protect stores it (or, from before that, the plain base32 secret).
public record TotpEnabled(string Secret);
public record TotpReset;
// The 30-second step of the last accepted authenticator code; that code and older ones are refused from then on.
public record TotpCodeUsed(long Step);
// Token is stored hashed (Keys.HashRecovery). Links from before they expired have no ExpiresAt and no longer work.
public record PasswordResetIssued(string Token, DateTimeOffset? ExpiresAt = null);
// WrappedKey is the user's private key encrypted with a key derived from the new password (see Keys).
public record PasswordChanged(string PasswordHash, string WrappedKey);
public record KeysSet(string PublicKey, string WrappedKey, string RecoveryWrappedKey, string RecoveryHash);
public record RecoveryCodeChanged(string RecoveryWrappedKey, string RecoveryHash);
public record TwoFactorTurnedOff;
public record TwoFactorTurnedOn;
public record AvatarSet(Guid AvatarId);
// A photo the user picked for a friend; only that user ever sees it.
public record FriendAvatarSet(Guid FriendId, Guid AvatarId);
public record FriendAvatarCleared(Guid FriendId);

// Message, not an event: pushed to the user's devices when something that could lock them out changes.
public record SecurityAlert(Guid UserId, string Text);
// Message, not an event: a password change ended the user's sessions, so devices signed in before it must register for pushes again.
public record SignedOutEverywhere(Guid UserId)
{
    /// <summary>How long after a reset it's sent, so those devices still get the SecurityAlert.</summary>
    public static readonly TimeSpan AfterAlert = TimeSpan.FromMinutes(1);
}

public static class Roles
{
    public const string Admin = "admin";
    public const string User = "user";
}

public class User
{
    public Guid Id { get; set; }
    public long Version { get; set; }
    public string Email { get; set; } = "";
    public string? Name { get; set; }
    public string PasswordHash { get; set; } = "";
    public List<Guid> Friends { get; set; } = [];
    public bool IsAdmin { get; set; }
    public bool Blocked { get; set; }
    public string? TotpSecret { get; set; }
    public long? TotpLastStep { get; set; }
    public string? PasswordResetToken { get; set; }
    public DateTimeOffset? PasswordResetExpiresAt { get; set; }
    public bool TwoFactorOff { get; set; }
    public Guid? AvatarId { get; set; }
    public Dictionary<Guid, Guid> FriendAvatars { get; set; } = [];
    public string? PublicKey { get; set; }
    public string? WrappedKey { get; set; }
    public string? RecoveryWrappedKey { get; set; }
    public string? RecoveryHash { get; set; }

    public string Role => IsAdmin ? Roles.Admin : Roles.User;

    public static User Create(UserRegistered e) => new() { Id = e.UserId, Email = e.Email, PasswordHash = e.PasswordHash };
    public void Apply(FriendAdded e) => Friends.Add(e.FriendId);
    public void Apply(NameSet e) => Name = e.Name;
    public void Apply(AdminGranted _) => IsAdmin = true;
    public void Apply(UserBlocked _) => Blocked = true;
    public void Apply(UserUnblocked _) => Blocked = false;
    public void Apply(TotpEnabled e) => TotpSecret = e.Secret;
    public void Apply(TotpReset _) => (TotpSecret, TotpLastStep) = (null, null);
    public void Apply(TotpCodeUsed e) => TotpLastStep = e.Step;
    public void Apply(TwoFactorTurnedOff _) => (TwoFactorOff, TotpSecret, TotpLastStep) = (true, null, null);
    public void Apply(TwoFactorTurnedOn _) => TwoFactorOff = false;
    public void Apply(PasswordResetIssued e) => (PasswordResetToken, PasswordResetExpiresAt) = (e.Token, e.ExpiresAt);
    public void Apply(PasswordChanged e) => (PasswordHash, WrappedKey, PasswordResetToken, PasswordResetExpiresAt) = (e.PasswordHash, e.WrappedKey, null, null);
    public void Apply(KeysSet e) => (PublicKey, WrappedKey, RecoveryWrappedKey, RecoveryHash) = (e.PublicKey, e.WrappedKey, e.RecoveryWrappedKey, e.RecoveryHash);
    public void Apply(RecoveryCodeChanged e) => (RecoveryWrappedKey, RecoveryHash) = (e.RecoveryWrappedKey, e.RecoveryHash);

    /// <summary>Whether logging in (and so recovering) asks this user for an authenticator code.</summary>
    public bool NeedsAuthenticatorCode(TwoFactorPolicy policy) => policy.Required && !TwoFactorOff && TotpSecret is not null;
    public void Apply(AvatarSet e) => AvatarId = e.AvatarId;
    public void Apply(FriendAvatarSet e) => FriendAvatars[e.FriendId] = e.AvatarId;
    public void Apply(FriendAvatarCleared e) => FriendAvatars.Remove(e.FriendId);
}

// Authenticator secrets are stored encrypted with Data Protection, whose key ring DataProtection:Certificate encrypts (Program.cs),
// so reading the database alone doesn't reveal them. Secrets stored before this are plain base32, which has no ':', and are still
// read; Protected re-stores one encrypted once the user next proves their code.
public static class TotpSecrets
{
    const string Prefix = "dp:";

    static IDataProtector Protector(IDataProtectionProvider protection) => protection.CreateProtector("SeaDog.TotpSecret");

    public static string Protect(IDataProtectionProvider protection, string secret) => Prefix + Protector(protection).Protect(secret);

    public static string Reveal(IDataProtectionProvider protection, string stored) =>
        IsProtected(stored) ? Protector(protection).Unprotect(stored[Prefix.Length..]) : stored;

    public static bool IsProtected(string? stored) => stored?.StartsWith(Prefix, StringComparison.Ordinal) == true;

    /// <summary>Stores `secret` (the user's own) encrypted if it isn't yet; true when that changed the user.</summary>
    public static bool Protected(User user, string secret, IDataProtectionProvider protection)
    {
        if (IsProtected(user.TotpSecret)) return false;
        user.Apply(new TotpEnabled(Protect(protection, secret)));
        return true;
    }
}

public static class UserSession
{
    /// <summary>Stores a loaded user; SaveChanges throws ConcurrencyException if someone else saved it since it was loaded.</summary>
    public static void Save(this IDocumentOperations session, User user) => session.UpdateRevision(user, user.Version + 1);
}

// CustomAvatarId: the photo the viewer picked for this user (see SetFriendAvatar), served from the viewer's own route.
public record UserView(Guid Id, string Email, string? Name, Guid? AvatarId = null, string? PublicKey = null, Guid? CustomAvatarId = null)
{
    public static UserView Of(User u, User? viewer = null) =>
        new(u.Id, u.Email, u.Name, u.AvatarId, u.PublicKey, viewer?.FriendAvatars.TryGetValue(u.Id, out var id) == true ? id : null);
}

// End-to-end encryption: the server only ever sees keys the client has already encrypted. The client derives an auth key
// (sent as the password) and a wrapping key from the password, wraps its random private key with the latter, and wraps it
// again with a key derived from a one-time recovery code. RecoveryAuth, also derived from the code, proves the code on recovery.
public record Keys(string PublicKey, string WrappedKey, string RecoveryWrappedKey, string RecoveryAuth)
{
    // Fits a hybrid P-256 + ML-KEM-768 public key or chat key share (about 1,700 base64 characters).
    public const int MaxLength = 4096;

    public static bool IsValid(string? value) => value is { Length: > 0 and <= MaxLength };

    public static bool AreValid(Keys? keys) =>
        keys is not null && IsValid(keys.PublicKey) && IsValid(keys.WrappedKey) && IsValid(keys.RecoveryWrappedKey) && IsValid(keys.RecoveryAuth);

    public KeysSet ToEvent() => new(PublicKey, WrappedKey, RecoveryWrappedKey, HashRecovery(RecoveryAuth));

    /// <summary>Null when either value is missing or too long.</summary>
    public static RecoveryCodeChanged? NewRecoveryCode(string? recoveryWrappedKey, string? recoveryAuth) =>
        IsValid(recoveryWrappedKey) && IsValid(recoveryAuth) ? new(recoveryWrappedKey!, HashRecovery(recoveryAuth!)) : null;

    // RecoveryAuth is 256 random-looking bits (and a reset link's token 192 random ones), so a plain hash is as strong as
    // PBKDF2 here and keeps the unauthenticated recovery endpoints cheap.
    public static string HashRecovery(string recoveryAuth) => Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(recoveryAuth)));

    public static bool RecoveryMatches(string? recoveryAuth, string? hash) =>
        hash is not null && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(HashRecovery(recoveryAuth ?? "")), Encoding.UTF8.GetBytes(hash));
}

public class UserByEmail : ICompiledQuery<User, User?>
{
    public string Email { get; init; } = "";
    public Expression<Func<IMartenQueryable<User>, User?>> QueryIs() => q => q.FirstOrDefault(u => u.Email == Email);
}

public class UserByResetToken : ICompiledQuery<User, User?>
{
    public string Token { get; init; } = "";
    public Expression<Func<IMartenQueryable<User>, User?>> QueryIs() => q => q.FirstOrDefault(u => u.PasswordResetToken == Token);
}

// The id is the secret token in the invite's /register/{id} link, so it's only shown to admins.
public enum InviteStatus { Pending, Approved, Used }

public class Invite
{
    public string Id { get; set; } = "";
    public string Email { get; set; } = "";
    public DateTimeOffset RequestedAt { get; set; }
    public InviteStatus Status { get; set; }
    public bool TwoFactorOff { get; set; }
}

public class OpenInviteByEmail : ICompiledQuery<Invite, Invite?>
{
    public string Email { get; init; } = "";
    public Expression<Func<IMartenQueryable<Invite>, Invite?>> QueryIs() => q => q.FirstOrDefault(i => i.Email == Email && i.Status != InviteStatus.Used);
}

public record InviteRequested(string Email);

// Off in local development (Auth:TwoFactor = false), so nobody needs an authenticator there.
public record TwoFactorPolicy(bool Required);

public class AdminSetup(string token)
{
    public bool Matches(string? candidate) =>
        token != "" && candidate is not null
        && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(token), Encoding.UTF8.GetBytes(candidate));
}
