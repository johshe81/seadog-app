using FirebaseAdmin.Messaging;
using Lib.AspNetCore.WebPush;
using Lib.Net.Http.WebPush;
using Marten;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using SeaDog.Server.Features.Notifications;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Notifications;

public class AddPushSubscriptionTests
{
    readonly IDocumentSession session = Fakes.Session();
    readonly User me = Fakes.User();

    IResult Add(string endpoint, string p256dh = "key", string auth = "auth") =>
        AddPushSubscription.Handle(new(endpoint, p256dh, auth), Fakes.SignedIn(me), session);

    [Theory]
    [InlineData("https://fcm.googleapis.com/fcm/send/abc")]
    [InlineData("https://updates.push.services.mozilla.com/wpush/v2/abc")]
    [InlineData("https://wns2-par02p.notify.windows.com/w/?token=abc")]
    [InlineData("https://web.push.apple.com/abc")]
    public void Stores_subscriptions_for_known_push_services(string endpoint)
    {
        Assert.Equal(204, Add(endpoint).Status());

        var device = Assert.Single((PushDevice[])Fakes.CallArgs(session, "Store")[0]!);
        Assert.Equal((endpoint, me.Id, "key", "auth", false, Login.Stamp(me.PasswordHash)), (device.Id, device.UserId, device.P256dh, device.Auth, device.Fcm, device.Stamp));
    }

    [Theory]
    [InlineData("http://fcm.googleapis.com/fcm/send/abc")]
    [InlineData("https://evil.example/fcm.googleapis.com")]
    [InlineData("https://evilpush.apple.com/abc")]
    [InlineData("https://fcm.googleapis.com.evil.example/abc")]
    [InlineData("not a url")]
    public void Rejects_other_endpoints(string endpoint)
    {
        Assert.Equal(400, Add(endpoint).Status());
        Assert.Empty(session.ReceivedCalls());
    }

    [Fact]
    public void Requires_keys()
    {
        Assert.Equal(400, Add("https://fcm.googleapis.com/x", p256dh: "").Status());
        Assert.Equal(400, Add("https://fcm.googleapis.com/x", auth: "").Status());
    }
}

public class AddFcmTokenTests
{
    readonly IDocumentSession session = Fakes.Session();

    [Fact]
    public void Stores_the_token_as_an_fcm_device()
    {
        var me = Fakes.User();

        Assert.Equal(204, AddFcmToken.Handle(new("token"), Fakes.SignedIn(me), session).Status());

        var device = Assert.Single((PushDevice[])Fakes.CallArgs(session, "Store")[0]!);
        Assert.Equal(("token", me.Id, true, Login.Stamp(me.PasswordHash)), (device.Id, device.UserId, device.Fcm, device.Stamp));
    }

    [Theory]
    [InlineData("")]
    [InlineData("  ")]
    public void Rejects_blank_tokens(string token) => Assert.Equal(400, AddFcmToken.Handle(new(token), Fakes.Principal(Guid.NewGuid()), session).Status());

    [Fact]
    public void Rejects_oversized_tokens() =>
        Assert.Equal(400, AddFcmToken.Handle(new(new string('x', 4097)), Fakes.Principal(Guid.NewGuid()), session).Status());
}

public class GetPushKeyTests
{
    [Fact]
    public void Returns_the_vapid_public_key() =>
        Assert.Equal("public", GetPushKey.Handle(Options.Create(new PushServiceClientOptions { PublicKey = "public" })).PublicKey);
}

public class PushRequestedHandlerTests
{
    [Fact]
    public async Task Does_nothing_without_recipients()
    {
        var session = Fakes.Session();

        await PushRequestedHandler.Handle(new PushRequested(Guid.NewGuid(), Guid.NewGuid(), [], false),
            session, new PushServiceClient(new HttpClient()), null!, NullLogger<PushRequested>.Instance, default);

        Assert.Empty(session.ReceivedCalls());
    }

    [Fact]
    public void Fcm_message_uses_the_sound_channel_and_omits_the_body()
    {
        var msg = PushRequestedHandler.FcmMessage(new Push("New message from Ann", "secret", "/chat/1", "1"), "token");

        Assert.Equal(Priority.High, msg.Android.Priority);
        Assert.Equal(("messages", "notification", "1"), (msg.Android.Notification.ChannelId, msg.Android.Notification.Sound, msg.Android.Notification.Tag));
        Assert.Equal(("New message from Ann", null), (msg.Notification.Title, msg.Notification.Body));
        Assert.Equal("/chat/1", msg.Data["url"]);
    }
}

public class SecurityAlertHandlerTests
{
    [Fact]
    public void Tells_the_owner_what_changed_and_links_to_settings()
    {
        var push = SecurityAlertHandler.Notification(new SecurityAlert(Guid.NewGuid(), "Your recovery code was changed"));

        Assert.Equal("Your recovery code was changed", push.Title);
        Assert.Contains("If this wasn", push.Body);
        Assert.Equal(("/settings", "security"), (push.Url, push.Tag));
    }
}
