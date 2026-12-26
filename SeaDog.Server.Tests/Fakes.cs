using System.Security.Claims;
using Marten;
using JasperFx.Events;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http.HttpResults;
using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests;

public static class Fakes
{
    public static ClaimsPrincipal Principal(Guid userId) =>
        new(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, userId.ToString())], "test"));

    /// <summary>A principal as Login issues it for `user`'s current password.</summary>
    public static ClaimsPrincipal SignedIn(User user) =>
        new(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()), new Claim(Login.StampClaim, Login.Stamp(user.PasswordHash))], "test"));

    /// <summary>A request the cookie middleware has already authenticated as `principal`.</summary>
    public static HttpContext Authenticated(ClaimsPrincipal principal, bool persistent)
    {
        var context = new DefaultHttpContext { User = principal };
        var ticket = new AuthenticationTicket(principal, new AuthenticationProperties { IsPersistent = persistent }, "test");
        context.Features.Set<IAuthenticateResultFeature>(new AuthenticateResultFeature { AuthenticateResult = AuthenticateResult.Success(ticket) });
        return context;
    }

    class AuthenticateResultFeature : IAuthenticateResultFeature
    {
        public AuthenticateResult? AuthenticateResult { get; set; }
    }

    public static (IEventStream<T> Stream, List<object> Appended) Stream<T>(T aggregate, Guid id) where T : class
    {
        var appended = new List<object>();
        var stream = Substitute.For<IEventStream<T>>();
        stream.Aggregate.Returns(aggregate);
        stream.Id.Returns(id);
        stream.When(s => s.AppendOne(Arg.Any<object>())).Do(c => appended.Add(c.Arg<object>()));
        return (stream, appended);
    }

    // Stand-ins for client-made key shares, sealed to the "pk-{id}" public keys WithKeys gives users.
    public static Dictionary<Guid, KeyShare> Shares(params Guid[] users) => users.ToDictionary(u => u, u => new KeyShare($"sealed-for-{u}", $"pk-{u}"));

    public static Chat Chat(params Guid[] participants) => SeaDog.Server.Features.Chats.Chat.Create(new ChatStarted(Guid.NewGuid(), participants, Shares(participants)));

    // Text stands in for ciphertext: the server never reads it.
    public static Chat Send(this Chat chat, Guid sender, string text, DateTimeOffset? sentAt = null)
    {
        chat.Apply(new MessageSent(sender, text, sentAt ?? DateTimeOffset.UtcNow, chat.Epoch));
        return chat;
    }

    public static Chat Join(this Chat chat, Guid user)
    {
        chat.Apply(new ParticipantAdded(user, Shares([.. chat.Participants, user]), ""));
        return chat;
    }

    public static Keys Keys() => new("public-key", "wrapped-key", "recovery-wrapped-key", "recovery-auth");

    public static User WithKeys(this User user)
    {
        user.Apply(new KeysSet($"pk-{user.Id}", "wrapped-key", "recovery-wrapped-key", "recovery-hash"));
        return user;
    }

    public static User User(string email = "a@b.c", string? name = null, params Guid[] friends)
    {
        var user = SeaDog.Server.Features.Users.User.Create(new UserRegistered(Guid.NewGuid(), email, ""));
        user.Apply(new NameSet(name));
        foreach (var f in friends) user.Apply(new FriendAdded(f));
        return user;
    }

    public static IDocumentSession Session() => Substitute.For<IDocumentSession>();

    /// <summary>The users a slice saved with UserSession.Save, in order.</summary>
    public static List<User> SavedUsers(this IDocumentSession session) =>
        [.. session.ReceivedCalls().Where(c => c.GetMethodInfo().Name == nameof(IDocumentSession.UpdateRevision)).Select(c => (User)c.GetArguments()[0]!)];

    public static int? Status(this IResult result) => (result as IStatusCodeHttpResult)?.StatusCode;

    public static string? Detail(this IResult result) => (result as ProblemHttpResult)?.ProblemDetails.Detail;

    public static T Value<T>(this IResult result) => (T)((IValueHttpResult)result).Value!;

    public static object?[] CallArgs(object substitute, string method) =>
        substitute.ReceivedCalls().Single(c => c.GetMethodInfo().Name == method).GetArguments();
}
