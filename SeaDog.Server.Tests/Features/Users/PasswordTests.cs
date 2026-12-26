using Marten;
using Microsoft.AspNetCore.Http.HttpResults;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;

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

    Task<IResult> Change(string current, string next, string wrapped = "new-wrapped", Guid? userId = null, HttpContext? context = null) =>
        ChangePassword.Handle(new(current, next, wrapped), Fakes.Principal(userId ?? ann.Id), session, context ?? new DefaultHttpContext());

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
    }

    [Theory]
    [InlineData("wrong-password", "new password", "new-wrapped", "Current password is wrong.")]
    [InlineData("password1", "short", "new-wrapped", "Password must be at least 8 characters.")]
    [InlineData("password1", "new password", "", "Encryption key is missing.")]
    public async Task Validates_input(string current, string next, string wrapped, string detail)
    {
        var result = await Change(current, next, wrapped);

        Assert.Equal((400, detail), (result.Status(), result.Detail()));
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

    Task<IResult> Choose(string token, string password = "new password", string email = "ann@sea.dog", Keys? keys = null) =>
        ChooseNewPassword.Handle(new(token, email, password, keys ?? Fakes.Keys()), session);

    [Fact]
    public void Issues_a_fresh_token_each_time()
    {
        var first = ResetPassword.Handle(ann, session).Value<ResetPassword.Response>().Token;
        var second = ResetPassword.Handle(ann, session).Value<ResetPassword.Response>().Token;

        Assert.NotEqual(first, second);
        Assert.Equal(second, ann.PasswordResetToken);
        Assert.Equal([ann, ann], session.SavedUsers());
    }

    [Fact]
    public async Task Valid_token_sets_the_new_password_and_new_keys_and_is_used_up()
    {
        ann.Apply(new PasswordResetIssued("tok"));
        session.QueryAsync(Arg.Is<UserByResetToken>(q => q.Token == "tok"), Arg.Any<CancellationToken>()).Returns(ann);

        Assert.Equal(204, (await Choose("tok", email: " Ann@Sea.Dog ")).Status());

        Assert.Same(ann, Assert.Single(session.SavedUsers()));
        Assert.True(Password.Verify("new password", ann.PasswordHash));
        Assert.Equal(("public-key", "wrapped-key", "recovery-wrapped-key"), (ann.PublicKey, ann.WrappedKey, ann.RecoveryWrappedKey));
        Assert.True(Keys.RecoveryMatches("recovery-auth", ann.RecoveryHash));
        Assert.Null(ann.PasswordResetToken);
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
        session.QueryAsync(Arg.Any<UserByResetToken>(), Arg.Any<CancellationToken>()).Returns(ann);

        var result = await Choose("tok", password, email);

        Assert.Equal((400, detail), (result.Status(), result.Detail()));
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task Needs_new_keys()
    {
        session.QueryAsync(Arg.Any<UserByResetToken>(), Arg.Any<CancellationToken>()).Returns(ann);
        Assert.Equal(400, (await Choose("tok", keys: Fakes.Keys() with { RecoveryWrappedKey = "" })).Status());
        Assert.Empty(session.SavedUsers());
    }
}
