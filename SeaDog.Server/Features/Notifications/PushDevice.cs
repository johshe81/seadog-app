namespace SeaDog.Server.Features.Notifications;

// Id is the Web Push endpoint URL, or the FCM registration token when Fcm is set.
public class PushDevice
{
    public string Id { get; set; } = "";
    public Guid UserId { get; set; }
    public string P256dh { get; set; } = "";
    public string Auth { get; set; } = "";
    public bool Fcm { get; set; }
    // The Login.Stamp of the session that registered it; null on devices from before this was stored.
    public string? Stamp { get; set; }
}
