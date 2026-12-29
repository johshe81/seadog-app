using Marten;
using Microsoft.AspNetCore.Http.HttpResults;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;
using Wolverine;

namespace SeaDog.Server.Tests.Features.Users;

public class ChangePasswordTests
{
    readonly IDocumentSession session = Fakes.Session();
    readonly User ann = User.Create(new UserRegistered(Guid.NewGuid(), "ann@sea.dog", Password.Hash("password1")));

    public ChangePasswordTests()
    {
        ann.Apply(new KeysSet("pk", "old-wrapped", "rw", "rh"));
        session.LoadAsync<User>(ann.Id, Arg.Any<CancellationToken>()).Returns(ann);
    }

    OutgoingMessages messages = [];

    async Task<IResult> Change(string current, string next, string wrapped = "new-wrapped", Guid? userId = null, HttpContext? context = null, bool stopPushes = true)
    {
        (var result, messages) = await ChangePassword.Handle(new(current, next, wrapped, stopPushes), Fakes.Principal(userId ?? ann.Id), session, context ?? new DefaultHttpContext());
        return result;
    }

    [Fact]
    public async Task Sets_the_new_password_and_rewrapped_key_and_voids_any_reset_link()
    {
        ann.Apply(new PasswordResetIssued("tok"));

        Assert.IsType<SignInHttpResult>(await Change("password1", "new password"));

        Assert.Same(ann, Assert.Single(session.SavedUsers()));
        Assert.True(Password.Verify("new password", ann.PasswordHash));
        Assert.Equal(("new-wrapped", "pk"), (ann.WrappedKey, ann.PublicKey));
        Assert.Null(ann.PasswordResetToken);
    }

    [Fact]
    public async Task Ends_other_sessions_but_renews_this_one_keeping_remember_me()
    {
        var before = Fakes.SignedIn(ann);
        var context = Fakes.Authenticated(before, persistent: true);

        var renewed = Assert.IsType<SignInHttpResult>(await Change("password1", "new password", context: context));

        Assert.False(Login.IsCurrent(before, ann));
        Assert.True(Login.IsCurrent(renewed.Principal, ann));
        Assert.True(renewed.Properties!.IsPersistent);
        Assert.Equal(new SignedOutEverywhere(ann.Id), Assert.Single(messages));
    }

    [Fact]
    public async Task Keeps_push_devices_for_older_apps_that_would_not_register_again()
    {
        Assert.IsType<SignInHttpResult>(await Change("password1", "new password", stopPushes: false));

        Assert.Empty(messages);
    }

    [Theory]
    [InlineData("wrong-password", "new password", "new-wrapped", "Current password is wrong.")]
    [InlineData("password1", "short", "new-wrapped", "Password must be at least 8 characters.")]
    [InlineData("password1", "new password", "", "Encryption key is missing.")]
    public async Task Validates_input(string current, string next, string wrapped, string detail)
    {
        var result = await Change(current, next, wrapped);

        Assert.Equal((400, detail), (result.Status(), result.Detail()));
        Assert.Empty(messages);
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task Unknown_user_is_unauthorized() =>
        Assert.Equal(401, (await Change("password1", "new password", userId: Guid.NewGuid())).Status());
}

public class PasswordResetTests
{
    readonly IDocumentSession session = Fakes.Session();
    readonly User ann = Fakes.User("ann@sea.dog").WithKeys();

    static readonly DateTimeOffset Now = new(2026, 12, 1, 12, 0, 0, TimeSpan.Zero);
    OutgoingMessages messages = [];

    async Task<IResult> Choose(string token, string password = "new password", string email = "ann@sea.dog", Keys? keys = null, DateTimeOffset? at = null)
    {
        (var result, messages) = await ChooseNewPassword.Handle(new(token, email, password, keys ?? Fakes.Keys()), session, new FixedTime(at ?? Now));
        return result;
    }

    string Issue()
    {
        var token = ResetPassword.Handle(ann, session, new FixedTime(Now)).Value<ResetPassword.Response>().Token;
        var stored = ann.PasswordResetToken;
        session.QueryAsync(Arg.Is<UserByResetToken>(q => q.Token == stored), Arg.Any<CancellationToken>()).Returns(ann);
        session.ClearReceivedCalls();
        return token;
    }

    sealed class FixedTime(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    [Fact]
    public void Issues_a_fresh_token_each_time_and_stores_only_its_hash()
    {
        var first = ResetPassword.Handle(ann, session, new FixedTime(Now)).Value<ResetPassword.Response>().Token;
        var second = ResetPassword.Handle(ann, session, new FixedTime(Now)).Value<ResetPassword.Response>().Token;

        Assert.NotEqual(first, second);
        Assert.Equal((Keys.HashRecovery(second), Now.AddHours(24)), (ann.PasswordResetToken, ann.PasswordResetExpiresAt));
        Assert.Equal([ann, ann], session.SavedUsers());
    }

    [Fact]
    public async Task Valid_token_sets_the_new_password_and_new_keys_is_used_up_and_alerts_the_owner()
    {
        Assert.Equal(204, (await Choose(Issue(), email: " Ann@Sea.Dog ")).Status());

        Assert.Same(ann, Assert.Single(session.SavedUsers()));
        Assert.True(Password.Verify("new password", ann.PasswordHash));
        Assert.Equal(("public-key", "wrapped-key", "recovery-wrapped-key"), (ann.PublicKey, ann.WrappedKey, ann.RecoveryWrappedKey));
        Assert.True(Keys.RecoveryMatches("recovery-auth", ann.RecoveryHash));
        Assert.Null(ann.PasswordResetToken);
        Assert.Equal(new SecurityAlert(ann.Id, "Your password was reset with a link from an admin"), messages[0]);
        var signOut = Assert.IsType<DeliveryMessage<SignedOutEverywhere>>(messages[1]);
        Assert.Equal((new SignedOutEverywhere(ann.Id), Now + SignedOutEverywhere.AfterAlert), (signOut.Message, signOut.Options!.ScheduledTime));
    }

    [Fact]
    public async Task A_link_expires_after_a_day()
    {
        var token = Issue();
        Assert.Equal(403, (await Choose(token, at: Now + ResetPassword.Lifetime)).Status());
        Assert.Empty(session.SavedUsers());
        Assert.Empty(messages);

        Assert.Equal(204, (await Choose(token, at: Now + ResetPassword.Lifetime - TimeSpan.FromSeconds(1))).Status());
    }

    [Fact]
    public async Task Links_from_before_they_expired_no_longer_work()
    {
        ann.Apply(new PasswordResetIssued("tok"));
        session.QueryAsync(Arg.Any<UserByResetToken>(), Arg.Any<CancellationToken>()).Returns(ann);

        Assert.Equal(403, (await Choose("tok")).Status());
    }

    [Theory]
    [InlineData("")]
    [InlineData("unknown")]
    public async Task Unknown_tokens_are_rejected(string token)
    {
        Assert.Equal(403, (await Choose(token)).Status());
        Assert.Empty(session.SavedUsers());
    }

    [Theory]
    [InlineData("short", "ann@sea.dog", "Password must be at least 8 characters.")]
    [InlineData("new password", "bob@sea.dog", "That isn't this account's email address.")]
    public async Task Validates_input(string password, string email, string detail)
    {
        var result = await Choose(Issue(), password, email);

        Assert.Equal((400, detail), (result.Status(), result.Detail()));
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task Needs_new_keys()
    {
        Assert.Equal(400, (await Choose(Issue(), keys: Fakes.Keys() with { RecoveryWrappedKey = "" })).Status());
        Assert.Empty(session.SavedUsers());
    }
}
