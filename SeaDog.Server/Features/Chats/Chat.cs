namespace SeaDog.Server.Features.Chats;

// End-to-end encrypted: every text below is ciphertext made by a client with the chat key of its epoch, which only
// participants can open. Each epoch's random key is sealed to each participant's public key (KeyShare); PublicKey records
// which key it was sealed to, so a share made before a password reset can be spotted (GetChat.Response.NeedsNewKey).
public record KeyShare(string Sealed, string PublicKey);

public record ChatStarted(Guid ChatId, Guid[] Participants, Dictionary<Guid, KeyShare> Keys);
// A new epoch starts with every join or rekey, so newcomers can't read what came before. Title is the custom title
// re-encrypted with the new key ("" for none), since the old key isn't shared with newcomers.
public record ParticipantAdded(Guid UserId, Dictionary<Guid, KeyShare> Keys, string Title);
public record ChatRekeyed(Dictionary<Guid, KeyShare> Keys, string Title);
// Text is "" for file and GIF messages.
public record MessageSent(Guid SenderId, string Text, DateTimeOffset SentAt, int Epoch, Attachment? Attachment = null, Gif? Gif = null, LinkPreview? Preview = null);

// The file itself lives encrypted in object storage under Attachment.Key(chatId, Id). ContentType stays readable so the
// server can restrict what is sent and clients know how to show it; Name is encrypted. Images carry their pixel size so
// clients can size them before they load; older ones don't. Files sent together share a Group, which clients use to show
// them as one stack.
public record Attachment(Guid Id, string ContentType, string? Name = null, int? Width = null, int? Height = null, Guid? Group = null)
{
    public static string Key(Guid chatId, Guid id) => $"chats/{chatId}/{id}";
}

// A Klipy GIF loaded straight from Klipy's CDN; Url and Title are encrypted, so clients check the host before showing it.
// What the sender's client found at the first link of the text. Title is encrypted with the message's epoch key, and the image
// was uploaded encrypted (UploadLinkImage) and is stored like an attachment, under Attachment.Key(chatId, ImageId).
public record LinkPreview(string? Title, Guid? ImageId)
{
    public const int MaxEncryptedTitleLength = 2000;

    public static bool IsValid(LinkPreview? preview) => preview?.Title is not { Length: > MaxEncryptedTitleLength };

    public static LinkPreview? OrNull(LinkPreview? preview) => preview is { Title: { Length: > 0 } } or { ImageId: not null } ? preview with { Title = preview.Title is "" ? null : preview.Title } : null;
}

public record Gif(string Url, int Width, int Height, string? Title = null)
{
    static readonly HashSet<string> MediaHosts = ["static.klipy.com", "static1.klipy.com", "static2.klipy.com"];

    public static bool IsKlipyMedia(string? url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort && uri.UserInfo == "" && MediaHosts.Contains(uri.Host);
}

// The message keeps its slot (likes address messages by index) but loses its file; an attachment message has no text, so it ends up empty.
public record AttachmentDeleted(Guid AttachmentId);

// Like AttachmentDeleted, the message keeps its slot and ends up empty.
public record GifDeleted(int MessageIndex);

public record MessageLiked(int MessageIndex, Guid UserId);
public record MessageUnliked(int MessageIndex, Guid UserId);
public record MessageEdited(int MessageIndex, string Text, DateTimeOffset EditedAt, LinkPreview? Preview = null);
public record LinkPreviewAdded(int MessageIndex, LinkPreview Preview);
// Title is encrypted with Epoch's key; empty means no custom title.
public record ChatRenamed(Guid UserId, string Title, int Epoch);

public record EncryptedText(string Text, int Epoch);

public record Message(Guid SenderId, string Text, DateTimeOffset SentAt, int Epoch, Attachment? Attachment = null, Gif? Gif = null, LinkPreview? Preview = null)
{
    public List<Guid> LikedBy { get; init; } = [];
    public DateTimeOffset? EditedAt { get; init; }
}

// whole history lives in one snapshot doc; move messages to their own projection with paging when chats get long.
public class Chat
{
    public Guid Id { get; set; }
    public Guid[] Participants { get; set; } = [];
    public List<Message> Messages { get; set; } = [];
    public int Epoch { get; set; }
    public Dictionary<int, Dictionary<Guid, KeyShare>> Keys { get; set; } = [];
    public Dictionary<Guid, int> JoinedAtMessage { get; set; } = [];
    public string Title { get; set; } = "";
    public int TitleEpoch { get; set; }

    // Ciphertext of a 120-character title is about 700 characters.
    public const int MaxEncryptedTitleLength = 1000;
    // About 75,000 bytes of text: far beyond any real message, but every reader loads the whole chat.
    public const int MaxEncryptedTextLength = 100_000;
    public const string Changed = "This chat's key just changed. Try again.";

    public int FirstVisibleMessage(Guid userId) => JoinedAtMessage.GetValueOrDefault(userId);

    public EncryptedText? CustomTitle => Title == "" ? null : new(Title, TitleEpoch);

    // Clients show it as the title when there is no custom one.
    public EncryptedText? FirstText(Guid userId) =>
        Messages.Skip(FirstVisibleMessage(userId)).FirstOrDefault(m => m.Text != "") is { } m ? new(m.Text, m.Epoch) : null;

    public Dictionary<int, string> SealedKeysFor(Guid userId) =>
        Keys.Where(k => k.Value.ContainsKey(userId)).ToDictionary(k => k.Key, k => k.Value[userId].Sealed);

    // Shares may leave out participants without keys (deleted or not yet set up), but never the caller or anyone outside the chat.
    public static bool SharesAreValid(Dictionary<Guid, KeyShare>? keys, IReadOnlyCollection<Guid> participants, params Guid[] required) =>
        keys is not null
        && keys.All(k => participants.Contains(k.Key) && k.Value is { Sealed.Length: > 0 and <= Users.Keys.MaxLength, PublicKey.Length: > 0 and <= Users.Keys.MaxLength })
        && required.All(keys.ContainsKey);

    public static Chat Create(ChatStarted e) => new() { Id = e.ChatId, Participants = e.Participants, Keys = { [0] = e.Keys } };
    public void Apply(ParticipantAdded e)
    {
        Participants = [.. Participants, e.UserId];
        JoinedAtMessage[e.UserId] = Messages.Count;
        NewEpoch(e.Keys, e.Title);
    }
    public void Apply(ChatRekeyed e) => NewEpoch(e.Keys, e.Title);
    void NewEpoch(Dictionary<Guid, KeyShare> keys, string title)
    {
        Epoch++;
        Keys[Epoch] = keys;
        (Title, TitleEpoch) = (title, Epoch);
    }
    public void Apply(MessageSent e) => Messages.Add(new Message(e.SenderId, e.Text, e.SentAt, e.Epoch, e.Attachment, e.Gif, e.Preview));
    public void Apply(AttachmentDeleted e)
    {
        var i = Messages.FindIndex(m => m.Attachment?.Id == e.AttachmentId);
        if (i >= 0) Messages[i] = Messages[i] with { Attachment = null };
    }
    public void Apply(GifDeleted e) => Messages[e.MessageIndex] = Messages[e.MessageIndex] with { Gif = null };
    public void Apply(MessageLiked e) => Messages[e.MessageIndex].LikedBy.Add(e.UserId);
    public void Apply(MessageUnliked e) => Messages[e.MessageIndex].LikedBy.Remove(e.UserId);
    public void Apply(ChatRenamed e) => (Title, TitleEpoch) = (e.Title, e.Epoch);
    public void Apply(MessageEdited e) => Messages[e.MessageIndex] = Messages[e.MessageIndex] with { Text = e.Text, EditedAt = e.EditedAt, Preview = e.Preview };
    public void Apply(LinkPreviewAdded e) => Messages[e.MessageIndex] = Messages[e.MessageIndex] with { Preview = e.Preview };
}
