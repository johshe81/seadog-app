using Marten;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Users;

public class RegisterUserTests
{
    const string SetupToken = "setup-token";
    readonly IDocumentSession session = Fakes.Session();
    readonly AdminSetup setup = new(SetupToken);

    Invite Invite(InviteStatus status, string id = "invite-token")
    {
        var invite = new Invite { Id = id, Email = "ann@sea.dog", Status = status };
        session.LoadAsync<Invite>(id, Arg.Any<CancellationToken>()).Returns(invite);
        return invite;
    }

    Task<IResult> Register(string token, string email = "Admin@Sea.Dog", string password = "password1", string name = "Ann", Keys? keys = null) =>
        RegisterUser.Handle(new(token, email, password, name, keys ?? Fakes.Keys()), session, setup, TimeProvider.System);

    User Registered() => Assert.Single((User[])Fakes.CallArgs(session, "Insert")[0]!);

    bool AnyRegistered() => session.ReceivedCalls().Any(c => c.GetMethodInfo().Name == "Insert");

    [Fact]
    public async Task Approved_invite_registers_a_user_with_their_keys_and_uses_the_invite()
    {
        var invite = Invite(InviteStatus.Approved);

        var result = await Register("invite-token", email: " Ann@Sea.Dog ");

        Assert.Equal(201, result.Status());
        Assert.Equal(("ann@sea.dog", "public-key"), (result.Value<UserView>().Email, result.Value<UserView>().PublicKey));
        var user = Registered();
        Assert.Equal((result.Value<UserView>().Id, "ann@sea.dog", "Ann"), (user.Id, user.Email, user.Name));
        Assert.Equal(("public-key", "wrapped-key", "recovery-wrapped-key"), (user.PublicKey, user.WrappedKey, user.RecoveryWrappedKey));
        Assert.True(Keys.RecoveryMatches("recovery-auth", user.RecoveryHash));
        Assert.False(user.IsAdmin || user.TwoFactorOff);
        Assert.Equal(InviteStatus.Used, invite.Status);
        Assert.Same(invite, Assert.Single((Invite[])Fakes.CallArgs(session, "Store")[0]!));
    }

    [Fact]
    public async Task Invitees_must_use_the_invited_email()
    {
        Invite(InviteStatus.Approved);

        var result = await Register("invite-token", email: "other@sea.dog");

        Assert.Equal((400, "Use the email address your invite was sent to."), (result.Status(), result.Detail()));
        Assert.False(AnyRegistered());
    }

    public static TheoryData<Keys?> BadKeys => [null, Fakes.Keys() with { PublicKey = "" }, Fakes.Keys() with { WrappedKey = null! }, Fakes.Keys() with { RecoveryAuth = new string('x', Keys.MaxLength + 1) }];

    [Theory]
    [MemberData(nameof(BadKeys))]
    public async Task Needs_valid_keys(Keys? keys)
    {
        var result = await RegisterUser.Handle(new(SetupToken, "a@b.c", "password1", "Ann", keys!), session, setup, TimeProvider.System);

        Assert.Equal((400, "Encryption keys are missing."), (result.Status(), result.Detail()));
        Assert.False(AnyRegistered());
    }

    [Fact]
    public async Task Invite_approved_without_2fa_registers_with_2fa_off()
    {
        Invite(InviteStatus.Approved).TwoFactorOff = true;
        Assert.Equal(201, (await Register("invite-token", "ann@sea.dog")).Status());
        Assert.True(Registered().TwoFactorOff);
    }

    [Fact]
    public async Task Setup_token_registers_an_admin_and_records_its_use()
    {
        var result = await Register(SetupToken);

        Assert.Equal(201, result.Status());
        Assert.True(Registered().IsAdmin);
        var used = Assert.Single((Invite[])Fakes.CallArgs(session, "Store")[0]!);
        Assert.Equal((SetupToken, "admin@sea.dog", InviteStatus.Used), (used.Id, used.Email, used.Status));
    }

    [Theory]
    [InlineData("")]
    [InlineData("unknown")]
    public async Task Unknown_tokens_are_rejected(string token)
    {
        Assert.Equal(403, (await Register(token)).Status());
        Assert.False(AnyRegistered());
    }

    [Theory]
    [InlineData(InviteStatus.Pending)]
    [InlineData(InviteStatus.Used)]
    public async Task Invites_must_be_approved(InviteStatus status)
    {
        Invite(status);
        Assert.Equal(403, (await Register("invite-token")).Status());
    }

    [Fact]
    public async Task Used_setup_token_is_rejected()
    {
        Invite(InviteStatus.Used, SetupToken);
        Assert.Equal(403, (await Register(SetupToken)).Status());
    }

    [Theory]
    [InlineData("not-an-email", "Ann", "password1", "Invalid email.")]
    [InlineData("a@b.c", "  ", "password1", "Name is required.")]
    [InlineData("a@b.c", "Ann", "short", "Password must be at least 8 characters.")]
    public async Task Validates_input(string email, string name, string password, string detail)
    {
        var result = await Register(SetupToken, email, password, name);

        Assert.Equal(400, result.Status());
        Assert.Equal(detail, result.Detail());
        Assert.False(AnyRegistered());
    }

    [Fact]
    public async Task Caps_name_length() => Assert.Equal(400, (await Register(SetupToken, name: new string('x', 101))).Status());

    [Fact]
    public async Task Registered_email_conflicts()
    {
        session.QueryAsync(Arg.Any<UserByEmail>(), Arg.Any<CancellationToken>()).Returns(Fakes.User());
        Assert.Equal(409, (await Register(SetupToken)).Status());
        Assert.False(AnyRegistered());
    }
}

public class GetInviteTests
{
    readonly IQuerySession session = Substitute.For<IQuerySession>();
    readonly AdminSetup setup = new("setup");

    Task<IResult> Get(string token) => GetInvite.Handle(token, session, setup);

    void Has(string id, InviteStatus status) =>
        session.LoadAsync<Invite>(id, Arg.Any<CancellationToken>()).Returns(new Invite { Id = id, Email = "ann@sea.dog", Status = status });

    [Fact]
    public async Task Unused_setup_link_asks_for_an_email() => Assert.True((await Get("setup")).Value<GetInvite.Response>().NeedsEmail);

    [Fact]
    public async Task Approved_invite_is_valid_without_revealing_its_email()
    {
        Has("t", InviteStatus.Approved);
        var result = await Get("t");
        Assert.Equal(new GetInvite.Response(false), result.Value<GetInvite.Response>());
        Assert.DoesNotContain("ann@sea.dog", System.Text.Json.JsonSerializer.Serialize(result.Value<GetInvite.Response>()));
    }

    [Theory]
    [InlineData("setup", InviteStatus.Used)]
    [InlineData("t", InviteStatus.Pending)]
    [InlineData("t", InviteStatus.Used)]
    public async Task Unusable_links_are_not_found(string token, InviteStatus status)
    {
        Has(token, status);
        Assert.Equal(404, (await Get(token)).Status());
    }

    [Fact]
    public async Task Unknown_token_is_not_found() => Assert.Equal(404, (await Get("nope")).Status());
}

public class RequestInviteTests
{
    readonly IDocumentSession session = Fakes.Session();

    [Theory]
    [InlineData("")]
    [InlineData("not-an-email")]
    public async Task Rejects_invalid_emails(string email)
    {
        var (result, messages) = await RequestInvite.Handle(new(email), session, TimeProvider.System);

        Assert.Equal(400, result.Status());
        Assert.Empty(messages);
        Assert.Empty(session.ReceivedCalls());
    }

    [Fact]
    public async Task Stores_a_pending_invite_and_notifies_admins()
    {
        var (result, messages) = await RequestInvite.Handle(new(" Ann@Sea.Dog "), session, TimeProvider.System);

        Assert.Equal(204, result.Status());
        var invite = Assert.Single((Invite[])Fakes.CallArgs(session, "Store")[0]!);
        Assert.Equal(("ann@sea.dog", InviteStatus.Pending), (invite.Email, invite.Status));
        Assert.True(invite.Id.Length >= 32);
        Assert.Equal(new InviteRequested("ann@sea.dog"), Assert.Single(messages));
    }

    [Fact]
    public async Task Known_emails_get_the_same_answer_without_a_new_invite()
    {
        session.QueryAsync(Arg.Any<OpenInviteByEmail>(), Arg.Any<CancellationToken>()).Returns(new Invite());
        var (open, openMessages) = await RequestInvite.Handle(new("ann@sea.dog"), session, TimeProvider.System);

        session.QueryAsync(Arg.Any<OpenInviteByEmail>(), Arg.Any<CancellationToken>()).Returns((Invite?)null);
        session.QueryAsync(Arg.Any<UserByEmail>(), Arg.Any<CancellationToken>()).Returns(Fakes.User());
        var (registered, registeredMessages) = await RequestInvite.Handle(new("ann@sea.dog"), session, TimeProvider.System);

        Assert.Equal((204, 204), (open.Status(), registered.Status()));
        Assert.Empty(openMessages);
        Assert.Empty(registeredMessages);
        Assert.DoesNotContain(session.ReceivedCalls(), c => c.GetMethodInfo().Name == "Store");
    }
}

public class ReviewInviteTests
{
    readonly IDocumentSession session = Fakes.Session();

    Invite Has(InviteStatus status)
    {
        var invite = new Invite { Id = "t", Email = "ann@sea.dog", Status = status };
        session.LoadAsync<Invite>("t", Arg.Any<CancellationToken>()).Returns(invite);
        return invite;
    }

    [Fact]
    public async Task Approving_makes_the_link_usable()
    {
        var invite = Has(InviteStatus.Pending);

        Assert.Equal(204, (await ApproveInvite.Handle(new(), "t", session)).Status());
        Assert.Equal(InviteStatus.Approved, invite.Status);
        Assert.False(invite.TwoFactorOff);
        Assert.Same(invite, Assert.Single((Invite[])Fakes.CallArgs(session, "Store")[0]!));
    }

    [Fact]
    public async Task Approving_can_turn_2fa_off_for_the_invited_user()
    {
        var invite = Has(InviteStatus.Pending);
        await ApproveInvite.Handle(new(TwoFactorOff: true), "t", session);
        Assert.True(invite.TwoFactorOff);
    }

    [Fact]
    public async Task Denying_deletes_the_invite()
    {
        var invite = Has(InviteStatus.Pending);

        Assert.Equal(204, (await DenyInvite.Handle("t", session)).Status());
        Assert.Same(invite, Fakes.CallArgs(session, "Delete")[0]);
    }

    [Theory]
    [InlineData(InviteStatus.Approved)]
    [InlineData(InviteStatus.Used)]
    public async Task Only_pending_invites_can_be_reviewed(InviteStatus status)
    {
        Has(status);
        Assert.Equal(409, (await ApproveInvite.Handle(new(), "t", session)).Status());
        Assert.Equal(409, (await DenyInvite.Handle("t", session)).Status());
    }

    [Fact]
    public async Task Unknown_invites_are_not_found()
    {
        Assert.Equal(404, (await ApproveInvite.Handle(new(), "t", session)).Status());
        Assert.Equal(404, (await DenyInvite.Handle("t", session)).Status());
    }
}

public class AdminSetupTests
{
    [Fact]
    public void Matches_only_the_configured_token()
    {
        Assert.True(new AdminSetup("abc").Matches("abc"));
        Assert.False(new AdminSetup("abc").Matches("abd"));
        Assert.False(new AdminSetup("abc").Matches(null));
    }

    [Fact]
    public void Empty_token_disables_setup() => Assert.False(new AdminSetup("").Matches(""));
}
