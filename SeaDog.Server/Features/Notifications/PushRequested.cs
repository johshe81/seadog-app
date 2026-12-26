using System.Net;
using System.Text.Json;
using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Users;
using FirebaseAdmin.Messaging;
using Lib.Net.Http.WebPush;

namespace SeaDog.Server.Features.Notifications;

// ponytail: messages are end-to-end encrypted, so pushes only say who sent one; the service worker could decrypt a preview
// with the device key in IndexedDB if that's wanted.
public record PushRequested(Guid ChatId, Guid ActorId, Guid[] Recipients, bool Liked)
{
    public static PushRequested ToOthers(Chat chat, Guid senderId) => new(chat.Id, senderId, chat.Participants.Where(p => p != senderId).ToArray(), false);
}

// Tag groups notifications (the chat id, or "invites"); the service worker also skips the push while that page is focused.
// Body only goes to Web Push: FCM payloads reach Google in plaintext.
public record Push(string Title, string Body, string Url, string Tag);

public static class PushRequestedHandler
{
    public static async Task Handle(PushRequested msg, IDocumentSession session, PushServiceClient push, FirebaseMessaging fcm, ILogger<PushRequested> log, CancellationToken ct)
    {
        if (msg.Recipients.Length == 0) return;
        var actor = await session.LoadAsync<User>(msg.ActorId, ct);
        var name = actor?.Name ?? actor?.Email ?? "Someone";
        var notification = new Push(msg.Liked ? $"{name} liked your message" : $"New message from {name}", "", $"/chat/{msg.ChatId}", msg.ChatId.ToString());
        await Send(notification, msg.Recipients, session, push, fcm, log, ct);
    }

    public static async Task Send(Push notification, Guid[] recipients, IDocumentSession session, PushServiceClient push, FirebaseMessaging fcm, ILogger log, CancellationToken ct)
    {
        var devices = await session.Query<PushDevice>().Where(d => d.UserId.IsOneOf(recipients)).ToListAsync(ct);
        if (devices.Count == 0) return;

        var payload = JsonSerializer.Serialize(new { title = notification.Title, body = notification.Body, chatId = notification.Tag, url = notification.Url });

        foreach (var device in devices)
        {
            try
            {
                if (device.Fcm)
                    await fcm.SendAsync(FcmMessage(notification, device.Id), ct);
                else
                    await push.RequestPushMessageDeliveryAsync(WebSubscription(device), new PushMessage(payload), ct);
            }
            catch (Exception e) when (e is PushServiceClientException { StatusCode: HttpStatusCode.Gone or HttpStatusCode.NotFound }
                or FirebaseMessagingException { MessagingErrorCode: MessagingErrorCode.Unregistered })
            {
                session.Delete(device);
            }
            catch (Exception e)
            {
                log.LogWarning(e, "Push to {Endpoint} failed", device.Fcm ? "FCM device" : device.Id);
            }
        }
    }

    // ChannelId must match the channel the app creates in frontend/src/notifications.ts; it carries the custom sound.
    public static FirebaseAdmin.Messaging.Message FcmMessage(Push notification, string token) => new()
    {
#pragma warning disable CS0618 // ponytail: @capacitor/push-notifications yields registration tokens, not FIDs; move to Fid when it does.
        Token = token,
#pragma warning restore CS0618
        Notification = new Notification { Title = notification.Title },
        Data = new Dictionary<string, string> { ["url"] = notification.Url },
        Android = new AndroidConfig
        {
            Priority = Priority.High,
            Notification = new AndroidNotification { Tag = notification.Tag, EventTimestamp = DateTime.UtcNow, ChannelId = "messages", Sound = "notification" },
        },
    };

    static PushSubscription WebSubscription(PushDevice device)
    {
        var subscription = new PushSubscription { Endpoint = device.Id };
        subscription.SetKey(PushEncryptionKeyName.P256DH, device.P256dh);
        subscription.SetKey(PushEncryptionKeyName.Auth, device.Auth);
        return subscription;
    }
}
