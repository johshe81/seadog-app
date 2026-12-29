using System.Net;
using System.Text;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.DependencyInjection;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Notifications;
using Wolverine;

namespace SeaDog.Server.Tests.Features.Chats;

public class SendAttachmentTests
{
    readonly IAmazonS3 s3 = Substitute.For<IAmazonS3>();
    readonly Storage options = new() { Bucket = "bucket" };
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    readonly IMessageBus bus = Substitute.For<IMessageBus>();

    static FormFile File(string contentType, byte[] body) =>
        new(new MemoryStream(body), 0, body.Length, "file", "file") { Headers = new HeaderDictionary(), ContentType = contentType };

    async Task<(IResult Result, List<object> Appended, List<object> Outgoing)> Send(Chat chat, IFormFile file, int? epoch = 0, string? name = null, int? width = null, int? height = null, Guid? group = null)
    {
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var context = new DefaultHttpContext { RequestServices = new ServiceCollection().AddSingleton(bus).BuildServiceProvider() };
        var (result, outgoing) = await SendAttachment.Handle(file, epoch, name, width, height, group, stream, Fakes.Principal(me), s3, options, context, default);
        return (result, appended, outgoing);
    }

    [Fact]
    public async Task Schedules_a_check_apart_from_the_message_that_deletes_the_file_if_it_was_never_sent()
    {
        var chat = Fakes.Chat(me, friend);

        var (_, appended, outgoing) = await Send(chat, File("image/png", [1]));

        var id = Assert.IsType<MessageSent>(Assert.Single(appended)).Attachment!.Id;
        var args = Assert.Single(bus.ReceivedCalls()).GetArguments();
        Assert.Equal(new LinkImageCheckDue(chat.Id, id), args[0]);
        Assert.Equal(UnsentLinkImageHandler.Delay, Assert.IsType<DeliveryOptions>(args[1]).ScheduleDelay);
        Assert.Empty(outgoing.OfType<LinkImageCheckDue>());
    }

    [Fact]
    public async Task Stores_the_ciphertext_as_sent_and_appends_a_message()
    {
        var chat = Fakes.Chat(me, friend).Join(Guid.NewGuid());
        var body = Encoding.UTF8.GetBytes("encrypted png bytes");
        PutObjectRequest? put = null;
        byte[]? uploaded = null;
        await s3.PutObjectAsync(Arg.Do<PutObjectRequest>(r =>
        {
            put = r;
            using var copy = new MemoryStream();
            r.InputStream.CopyTo(copy);
            uploaded = copy.ToArray();
        }), Arg.Any<CancellationToken>());

        var (result, appended, outgoing) = await Send(chat, File("IMAGE/PNG", body), 1, "encrypted name");

        Assert.Equal(204, result.Status());
        var sent = Assert.IsType<MessageSent>(Assert.Single(appended));
        Assert.Equal(("", 1), (sent.Text, sent.Epoch));
        Assert.Equal(("image/png", "encrypted name"), (sent.Attachment!.ContentType, sent.Attachment.Name));
        Assert.Equal("bucket", put!.BucketName);
        Assert.Equal(Attachment.Key(chat.Id, sent.Attachment.Id), put.Key);
        Assert.Equal(body, uploaded);
        Assert.Equal([friend, chat.Participants[2]], Assert.Single(outgoing.OfType<PushRequested>()).Recipients);
    }

    [Fact]
    public async Task Keeps_an_images_size()
    {
        var sent = Assert.IsType<MessageSent>(Assert.Single((await Send(Fakes.Chat(me, friend), File("image/jpeg", [1]), width: 1600, height: 900)).Appended));
        Assert.Equal((1600, 900), (sent.Attachment!.Width, sent.Attachment.Height));
    }

    [Theory]
    [InlineData("application/pdf", 100, 100)]
    [InlineData("image/png", 0, 100)]
    [InlineData("image/png", 100, -1)]
    [InlineData("image/png", 100, null)]
    public async Task Drops_a_size_that_is_invalid_or_not_for_an_image(string contentType, int? width, int? height)
    {
        var sent = Assert.IsType<MessageSent>(Assert.Single((await Send(Fakes.Chat(me, friend), File(contentType, [1]), width: width, height: height)).Appended));
        Assert.Equal((null, null), (sent.Attachment!.Width, sent.Attachment.Height));
    }

    [Fact]
    public async Task Keeps_the_group_of_files_sent_together()
    {
        var group = Guid.NewGuid();
        var sent = Assert.IsType<MessageSent>(Assert.Single((await Send(Fakes.Chat(me, friend), File("image/jpeg", [1]), group: group)).Appended));
        Assert.Equal(group, sent.Attachment!.Group);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("00000000-0000-0000-0000-000000000000")]
    public async Task A_file_sent_alone_has_no_group(string? group) =>
        Assert.Null(Assert.IsType<MessageSent>(Assert.Single((await Send(Fakes.Chat(me, friend), File("image/jpeg", [1]), group: group is null ? null : Guid.Parse(group))).Appended)).Attachment!.Group);

    [Fact]
    public async Task A_missing_name_is_stored_as_none() =>
        Assert.Null(Assert.IsType<MessageSent>(Assert.Single((await Send(Fakes.Chat(me, friend), File("image/png", [1]), name: "")).Appended)).Attachment!.Name);

    [Theory]
    [InlineData("audio/mp3", "audio/mpeg")]
    [InlineData("audio/x-wav", "audio/wav")]
    [InlineData("audio/vnd.wave", "audio/wav")]
    [InlineData("text/xml", "application/xml")]
    [InlineData("text/json", "application/json")]
    [InlineData("application/csv", "text/csv")]
    [InlineData("application/x-zip-compressed", "application/zip")]
    [InlineData("application/x-rar-compressed", "application/vnd.rar")]
    [InlineData("application/x-gzip", "application/gzip")]
    [InlineData("application/x-java-archive", "application/java-archive")]
    public async Task Normalizes_types(string uploaded, string stored)
    {
        var (_, appended, _) = await Send(Fakes.Chat(me, friend), File(uploaded, [1]));
        Assert.Equal(stored, Assert.IsType<MessageSent>(Assert.Single(appended)).Attachment!.ContentType);
    }

    [Theory]
    [InlineData("image/webp")]
    [InlineData("image/gif")]
    [InlineData("application/pdf")]
    [InlineData("application/msword")]
    [InlineData("application/vnd.openxmlformats-officedocument.wordprocessingml.document")]
    [InlineData("application/vnd.ms-excel")]
    [InlineData("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")]
    [InlineData("application/vnd.ms-powerpoint")]
    [InlineData("application/vnd.openxmlformats-officedocument.presentationml.presentation")]
    [InlineData("application/json")]
    [InlineData("application/xml")]
    [InlineData("text/csv")]
    [InlineData("text/plain")]
    [InlineData("application/zip")]
    [InlineData("application/vnd.rar")]
    [InlineData("application/x-7z-compressed")]
    [InlineData("application/x-tar")]
    [InlineData("application/gzip")]
    [InlineData("application/vnd.android.package-archive")]
    [InlineData("application/java-archive")]
    public async Task Accepts_images_and_documents(string contentType)
    {
        var (result, appended, _) = await Send(Fakes.Chat(me, friend), File(contentType, [1]));

        Assert.Equal(204, result.Status());
        Assert.Equal(contentType, Assert.IsType<MessageSent>(Assert.Single(appended)).Attachment!.ContentType);
    }

    [Theory]
    [InlineData("text/html")]
    [InlineData("image/svg+xml")]
    [InlineData("application/x-msdownload")]
    [InlineData("application/octet-stream")]
    public async Task Rejects_unsafe_types(string contentType)
    {
        var (result, appended, _) = await Send(Fakes.Chat(me, friend), File(contentType, [1]));

        Assert.Equal(415, result.Status());
        Assert.Empty(appended);
        Assert.Empty(s3.ReceivedCalls());
        Assert.Empty(bus.ReceivedCalls());
    }

    [Fact]
    public async Task Rejects_empty_files() => Assert.Equal(400, (await Send(Fakes.Chat(me, friend), File("image/png", []))).Result.Status());

    [Fact]
    public async Task Allows_the_encryption_overhead_but_no_more()
    {
        var file = Substitute.For<IFormFile>();
        file.ContentType.Returns("image/png");
        file.OpenReadStream().Returns(_ => new MemoryStream());

        file.Length.Returns(SendAttachment.MaxBytes + SendAttachment.Overhead);
        Assert.Equal(204, (await Send(Fakes.Chat(me, friend), file)).Result.Status());

        file.Length.Returns(SendAttachment.MaxBytes + SendAttachment.Overhead + 1);
        Assert.Equal(413, (await Send(Fakes.Chat(me, friend), file)).Result.Status());
    }

    [Fact]
    public async Task Rejects_names_that_are_too_long() =>
        Assert.Equal(400, (await Send(Fakes.Chat(me, friend), File("image/png", [1]), name: new string('x', SendAttachment.MaxEncryptedNameLength + 1))).Result.Status());

    [Theory]
    [InlineData(null)]
    [InlineData(0)]
    public async Task Rejects_a_missing_or_old_epoch(int? epoch)
    {
        var (result, appended, _) = await Send(Fakes.Chat(me, friend).Join(Guid.NewGuid()), File("image/png", [1]), epoch);

        Assert.Equal(409, result.Status());
        Assert.Empty(appended);
        Assert.Empty(s3.ReceivedCalls());
    }

    [Fact]
    public async Task Rejects_non_participants() => Assert.Equal(403, (await Send(Fakes.Chat(friend), File("image/png", [1]))).Result.Status());
}

public class GetAttachmentTests
{
    readonly IAmazonS3 s3 = Substitute.For<IAmazonS3>();
    readonly Storage options = new() { Bucket = "bucket" };
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();
    readonly Attachment attachment = new(Guid.NewGuid(), "audio/mpeg");
    readonly Chat chat;

    public GetAttachmentTests()
    {
        chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(friend, "", DateTimeOffset.UtcNow, 0, attachment));
        s3.GetObjectAsync("bucket", Attachment.Key(chat.Id, attachment.Id), Arg.Any<CancellationToken>())
            .Returns(_ => new GetObjectResponse { ResponseStream = new MemoryStream("ciphertext"u8.ToArray()) });
    }

    Task<IResult> Get(Guid userId, Guid attachmentId, HttpResponse? response = null) =>
        GetAttachment.Handle(attachmentId, chat, Fakes.Principal(userId), s3, options, response ?? new DefaultHttpContext().Response, default);

    [Fact]
    public async Task Serves_the_ciphertext_as_opaque_bytes_with_immutable_caching()
    {
        var response = new DefaultHttpContext().Response;

        var file = Assert.IsType<FileContentHttpResult>(await Get(me, attachment.Id, response));

        Assert.Equal("ciphertext"u8.ToArray(), file.FileContents.ToArray());
        Assert.Equal("application/octet-stream", file.ContentType);
        Assert.Equal("private, max-age=31536000, immutable", response.Headers.CacheControl);
        Assert.Equal("nosniff", response.Headers.XContentTypeOptions);
    }

    [Fact]
    public async Task Serves_link_preview_images()
    {
        var imageId = Guid.NewGuid();
        chat.Apply(new MessageSent(friend, "ciphertext", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview(null, imageId)));
        s3.GetObjectAsync("bucket", Attachment.Key(chat.Id, imageId), Arg.Any<CancellationToken>())
            .Returns(_ => new GetObjectResponse { ResponseStream = new MemoryStream("image"u8.ToArray()) });

        Assert.Equal("image"u8.ToArray(), Assert.IsType<FileContentHttpResult>(await Get(me, imageId)).FileContents.ToArray());
    }

    [Fact]
    public async Task Unknown_attachment_is_not_found() => Assert.Equal(404, (await Get(me, Guid.NewGuid())).Status());

    [Fact]
    public async Task Missing_object_is_not_found()
    {
        s3.GetObjectAsync(Arg.Any<string>(), Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns<GetObjectResponse>(_ => throw new AmazonS3Exception("gone") { StatusCode = HttpStatusCode.NotFound });

        Assert.Equal(404, (await Get(me, attachment.Id)).Status());
    }

    [Fact]
    public async Task Files_from_before_joining_are_not_found()
    {
        var newcomer = Guid.NewGuid();
        chat.Join(newcomer);

        Assert.Equal(404, (await Get(newcomer, attachment.Id)).Status());
    }

    [Fact]
    public async Task Rejects_non_participants() => Assert.Equal(403, (await Get(Guid.NewGuid(), attachment.Id)).Status());
}

public class DeleteAttachmentTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();
    readonly Attachment attachment = new(Guid.NewGuid(), "image/png");

    (IResult Result, List<object> Appended, List<object> Outgoing) Delete(Guid sender, Guid attachmentId, Action<Chat>? arrange = null)
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(sender, "", DateTimeOffset.UtcNow, 0, attachment));
        arrange?.Invoke(chat);
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var (result, outgoing) = DeleteAttachment.Handle(attachmentId, stream, Fakes.Principal(me));
        return (result, appended, outgoing);
    }

    [Fact]
    public void Appends_the_delete_and_schedules_storage_cleanup()
    {
        var (result, appended, outgoing) = Delete(me, attachment.Id);

        Assert.Equal(204, result.Status());
        Assert.Equal(new AttachmentDeleted(attachment.Id), Assert.Single(appended));
        var changed = Assert.Single(outgoing.OfType<ChatChanged>());
        Assert.Equal(new StoredFileUnused(Attachment.Key(changed.ChatId, attachment.Id)), Assert.Single(outgoing.OfType<StoredFileUnused>()));
    }

    [Fact]
    public void Only_the_sender_can_delete()
    {
        var (result, appended, outgoing) = Delete(friend, attachment.Id);

        Assert.Equal(403, result.Status());
        Assert.Empty(appended);
        Assert.Empty(outgoing);
    }

    [Fact]
    public void Unknown_attachment_is_not_found()
    {
        var (result, appended, outgoing) = Delete(me, Guid.NewGuid());

        Assert.Equal(404, result.Status());
        Assert.Empty(appended);
        Assert.Empty(outgoing);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Keeps_the_object_when_another_message_references_it(bool previewReference)
    {
        var (result, appended, outgoing) = Delete(me, attachment.Id, chat => chat.Apply(previewReference
            ? new MessageSent(me, "link", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview("preview", attachment.Id))
            : new MessageSent(me, "", DateTimeOffset.UtcNow, 0, new Attachment(attachment.Id, "image/png"))));

        Assert.Equal(204, result.Status());
        Assert.Equal(new AttachmentDeleted(attachment.Id), Assert.Single(appended));
        Assert.Single(outgoing.OfType<ChatChanged>());
        Assert.Empty(outgoing.OfType<StoredFileUnused>());
    }

    [Fact]
    public void Editing_away_the_last_shared_reference_schedules_cleanup()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "", DateTimeOffset.UtcNow, 0, attachment));
        chat.Apply(new MessageSent(me, "link", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview("preview", attachment.Id)));
        var (stream, appended) = Fakes.Stream(chat, chat.Id);

        var (_, outgoing) = DeleteAttachment.Handle(attachment.Id, stream, Fakes.Principal(me));
        Assert.Empty(outgoing.OfType<StoredFileUnused>());
        chat.Apply(Assert.IsType<AttachmentDeleted>(Assert.Single(appended)));

        var (editStream, editAppended) = Fakes.Stream(chat, chat.Id);
        var (result, editOutgoing) = EditMessage.Handle(1, new EditMessage.Command("no link"), editStream, Fakes.Principal(me));

        Assert.Equal(204, result.Status());
        Assert.IsType<MessageEdited>(Assert.Single(editAppended));
        Assert.Equal(new StoredFileUnused(Attachment.Key(chat.Id, attachment.Id)), Assert.Single(editOutgoing.OfType<StoredFileUnused>()));
    }
}

public class UploadLinkImageTests
{
    readonly IAmazonS3 s3 = Substitute.For<IAmazonS3>();
    readonly Storage options = new() { Bucket = "bucket" };
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    static FormFile File(string contentType, byte[] body) =>
        new(new MemoryStream(body), 0, body.Length, "file", "file") { Headers = new HeaderDictionary(), ContentType = contentType };

    static readonly DateTimeOffset Now = new(2026, 12, 1, 12, 0, 0, TimeSpan.Zero);
    List<object> outgoing = [];

    async Task<IResult> Upload(Chat chat, IFormFile file, int? epoch = 0)
    {
        var (result, messages) = await UploadLinkImage.Handle(file, epoch, chat, Fakes.Principal(me), s3, options, new FixedTime(Now), default);
        outgoing = [.. messages];
        return result;
    }

    sealed class FixedTime(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    [Fact]
    public async Task Schedules_a_check_that_deletes_the_image_if_no_message_uses_it()
    {
        var chat = Fakes.Chat(me, friend);

        var id = (await Upload(chat, File("image/jpeg", [1]))).Value<UploadLinkImage.Response>().Id;

        var check = Assert.IsType<DeliveryMessage<LinkImageCheckDue>>(Assert.Single(outgoing));
        Assert.Equal(new LinkImageCheckDue(chat.Id, id), check.Message);
        Assert.Equal(Now + UnsentLinkImageHandler.Delay, check.Options!.ScheduledTime);
    }

    [Fact]
    public async Task A_rejected_image_schedules_nothing()
    {
        await Upload(Fakes.Chat(me, friend), File("image/png", [1]));
        Assert.Empty(outgoing);
    }

    [Fact]
    public async Task Stores_the_ciphertext_under_a_new_id_without_sending_a_message()
    {
        var chat = Fakes.Chat(me, friend);
        PutObjectRequest? put = null;
        byte[]? uploaded = null;
        await s3.PutObjectAsync(Arg.Do<PutObjectRequest>(r =>
        {
            put = r;
            using var copy = new MemoryStream();
            r.InputStream.CopyTo(copy);
            uploaded = copy.ToArray();
        }), Arg.Any<CancellationToken>());

        var result = await Upload(chat, File("image/jpeg", "encrypted jpeg"u8.ToArray()));

        var id = result.Value<UploadLinkImage.Response>().Id;
        Assert.Equal(("bucket", Attachment.Key(chat.Id, id)), (put!.BucketName, put.Key));
        Assert.Equal("encrypted jpeg"u8.ToArray(), uploaded);
        Assert.Empty(chat.Messages);
    }

    [Theory]
    [InlineData("image/png")]
    [InlineData("image/svg+xml")]
    [InlineData("text/html")]
    public async Task Accepts_only_jpeg(string contentType)
    {
        Assert.Equal(415, (await Upload(Fakes.Chat(me, friend), File(contentType, [1]))).Status());
        Assert.Empty(s3.ReceivedCalls());
    }

    [Fact]
    public async Task Rejects_empty_images() => Assert.Equal(400, (await Upload(Fakes.Chat(me, friend), File("image/jpeg", []))).Status());

    [Fact]
    public async Task Allows_the_encryption_overhead_but_no_more()
    {
        var file = Substitute.For<IFormFile>();
        file.ContentType.Returns("image/jpeg");
        file.OpenReadStream().Returns(_ => new MemoryStream());

        file.Length.Returns(UploadLinkImage.MaxBytes + SendAttachment.Overhead);
        Assert.Equal(200, (await Upload(Fakes.Chat(me, friend), file)).Status());

        file.Length.Returns(UploadLinkImage.MaxBytes + SendAttachment.Overhead + 1);
        Assert.Equal(413, (await Upload(Fakes.Chat(me, friend), file)).Status());
    }

    [Theory]
    [InlineData(null)]
    [InlineData(0)]
    public async Task Rejects_a_missing_or_old_epoch(int? epoch)
    {
        Assert.Equal(409, (await Upload(Fakes.Chat(me, friend).Join(Guid.NewGuid()), File("image/jpeg", [1]), epoch)).Status());
        Assert.Empty(s3.ReceivedCalls());
    }

    [Fact]
    public async Task Rejects_non_participants() => Assert.Equal(403, (await Upload(Fakes.Chat(friend), File("image/jpeg", [1]))).Status());
}
