using SeaDog.Server.Common;
using SeaDog.Server.Features.Builds;
using SeaDog.Server.Features.Calendar;
using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Users;
using Amazon.Runtime;
using Amazon.S3;
using FirebaseAdmin;
using FirebaseAdmin.Messaging;
using Google.Apis.Auth.OAuth2;
using JasperFx;
using JasperFx.Events.Projections;
using Lib.Net.Http.WebPush;
using Marten;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.AspNetCore.HttpOverrides;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Threading.RateLimiting;
using Wolverine;
using Wolverine.ErrorHandling;
using Wolverine.Http;
using Wolverine.Marten;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ConcurrencyConflict>();

// Slices nest same-named types (RegisterUser.Command, AddFriend.Command); prefix the slice so schema ids stay unique.
builder.Services.AddOpenApi(o => o.CreateSchemaReferenceId = t =>
    OpenApiOptions.CreateDefaultSchemaReferenceId(t) is { } id && t.Type.DeclaringType is { } slice
        ? slice.Name + id
        : OpenApiOptions.CreateDefaultSchemaReferenceId(t));

builder.Services.AddMarten(opts =>
{
    opts.Connection(builder.Configuration.GetConnectionString("chatdb")
        ?? throw new InvalidOperationException("Connection string 'chatdb' is missing (env var ConnectionStrings__chatdb)."));
    // Not All: that drops and recreates a table it can't change in place, losing its rows.
    opts.AutoCreateSchemaObjects = AutoCreate.CreateOrUpdate;
    opts.Projections.Snapshot<Chat>(SnapshotLifecycle.Inline);
    opts.Projections.Snapshot<CalendarEvent>(SnapshotLifecycle.Inline);
    // Numeric revisions keep the bigint mt_version column the User snapshot used to have (Postgres can't migrate it to the uuid
    // that optimistic concurrency wants); Save checks the revision instead.
    opts.Schema.For<User>().UseNumericRevisions(true).Metadata(m => m.Revision.MapTo(u => u.Version))
        .UniqueIndex(u => u.Email); // backstop for the register race
}).IntegrateWithWolverine();

// Railway's edge terminates TLS and sets X-Forwarded-*; its addresses aren't fixed, so any proxy is trusted for that one hop,
// which a client can't spoof since only the edge reaches the app. Without this the app sees plain HTTP from one address.
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.KnownIPNetworks.Clear();
    o.KnownProxies.Clear();
});

builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy(Login.RateLimit, c => RateLimitPartition.GetFixedWindowLimiter(c.Connection.RemoteIpAddress?.ToString() ?? "",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1) }));
});

var dataProtection = builder.Services.AddDataProtection().SetApplicationName("SeaDog");
// Base64 of a PFX (env var DataProtection__Certificate): the key ring is then encrypted in Postgres, so reading the database
// isn't enough to forge auth cookies.
if (builder.Configuration["DataProtection:Certificate"] is { Length: > 0 } certificate)
    dataProtection.ProtectKeysWithCertificate(X509CertificateLoader.LoadPkcs12(Convert.FromBase64String(certificate), null));
builder.Services.AddOptions<KeyManagementOptions>()
    .Configure<IDocumentStore>((o, store) => o.XmlRepository = new MartenXmlRepository(store));

builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(o =>
    {
        o.Cookie.HttpOnly = true;
        o.Cookie.SameSite = SameSiteMode.Strict;
        o.Cookie.SecurePolicy = CookieSecurePolicy.Always;
        o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = 401; return Task.CompletedTask; };
        o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = 403; return Task.CompletedTask; };
        // Signs out users who were blocked or deleted, or whose password changed, after this cookie was issued.
        o.Events.OnValidatePrincipal = async c =>
        {
            var user = await c.HttpContext.RequestServices.GetRequiredService<IQuerySession>().LoadAsync<User>(c.Principal!.UserId());
            if (!Login.IsCurrent(c.Principal!, user)) c.RejectPrincipal();
        };
    });
builder.Services.AddAuthorization();

builder.Host.UseWolverine(opts =>
{
    opts.Policies.AutoApplyTransactions();
    // Reminders are scheduled days ahead, so they're kept in Postgres to survive restarts.
    opts.LocalQueueFor<EventReminderDue>().UseDurableInbox();
    opts.LocalQueueFor<LinkImageCheckDue>().UseDurableInbox();
    opts.LocalQueueFor<StoredFileUnused>().UseDurableInbox();
    opts.Policies.OnException<AmazonS3Exception>()
        .ScheduleRetry(TimeSpan.FromMinutes(1), TimeSpan.FromMinutes(10), TimeSpan.FromHours(1));
    opts.LocalQueueFor<SecurityAlert>().UseDurableInbox();
    opts.LocalQueueFor<SignedOutEverywhere>().UseDurableInbox();
    // Typed HttpClients are built by a factory lambda, which Wolverine codegen can't inline.
    opts.CodeGeneration.AlwaysUseServiceLocationFor<PushServiceClient>();
});
var storage = builder.Configuration.GetSection("Storage").Get<Storage>() ?? new Storage();
if (storage.Bucket == "" || storage.AccessKeyId == "" || storage.SecretAccessKey == "")
    throw new InvalidOperationException("Storage is not configured (env vars Storage__Bucket, Storage__AccessKeyId, Storage__SecretAccessKey from the Railway bucket's Credentials tab).");
builder.Services.AddSingleton(storage);
builder.Services.AddSingleton<IAmazonS3>(new AmazonS3Client(new BasicAWSCredentials(storage.AccessKeyId, storage.SecretAccessKey), new AmazonS3Config
{
    ServiceURL = storage.ServiceUrl,
    AuthenticationRegion = storage.Region,
    ForcePathStyle = storage.ForcePathStyle,
    // S3-compatible stores don't all support the SDK's default flexible checksums.
    RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
    ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED,
}));
// Empty disables the admin setup link (/register/{token}).
builder.Services.AddSingleton(new AdminSetup(builder.Configuration["Admin:SetupToken"] ?? ""));
builder.Services.AddSingleton(new TwoFactorPolicy(builder.Configuration.GetValue("Auth:TwoFactor", true)));
builder.Services.AddWolverineHttp();
builder.Services.AddSignalR();
builder.Services.AddMemoryCache();
builder.Services.AddMemoryVapidTokenCache();
// Without the token the private repo answers 404, which the update endpoint reports as "no build published".
builder.Services.AddHttpClient(GetAndroidApk.GitHubClient, c =>
{
    c.BaseAddress = new Uri("https://api.github.com/repos/johshe81/SeaDog/");
    c.DefaultRequestHeaders.UserAgent.ParseAdd("SeaDog");
    if (builder.Configuration["GitHub:Token"] is { Length: > 0 } token)
        c.DefaultRequestHeaders.Authorization = new("Bearer", token);
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
// Empty disables GIF search (env var Klipy__ApiKey).
builder.Services.AddSingleton(new KlipySettings(builder.Configuration["Klipy:ApiKey"] ?? ""));
builder.Services.AddHttpClient(SearchGifs.KlipyClient, c =>
{
    c.BaseAddress = new Uri("https://api.klipy.com/");
    c.Timeout = TimeSpan.FromSeconds(10);
});
builder.Services.AddHttpClient(GetLinkPreview.Client, c =>
{
    c.Timeout = TimeSpan.FromSeconds(5);
    c.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (compatible; SeaDog link preview)");
}).ConfigurePrimaryHttpMessageHandler(GetLinkPreview.Handler);
builder.Services.AddPushServiceClient(o => builder.Configuration.GetSection("Vapid").Bind(o));
var firebaseJson = Encoding.UTF8.GetString(Convert.FromBase64String(builder.Configuration["Firebase:Credentials"]
    ?? throw new InvalidOperationException("Firebase credentials are missing (env var Firebase__Credentials, base64 of the service-account key JSON).")));
builder.Services.AddSingleton(FirebaseMessaging.GetMessaging(FirebaseApp.Create(new AppOptions
{
    Credential = CredentialFactory.FromJson<ServiceAccountCredential>(firebaseJson).ToGoogleCredential(),
})));

var app = builder.Build();

app.UseForwardedHeaders();
app.UseExceptionHandler();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.UseSwaggerUI(o => o.SwaggerEndpoint("/openapi/v1.json", "v1"));
}
else
{
    app.UseHsts();
    // Limits what a script injected into the web app could load or send. Images also come from Klipy's CDN (Gif.MediaHosts).
    app.Use((context, next) =>
    {
        context.Response.Headers.ContentSecurityPolicy = "default-src 'self'; img-src 'self' blob: data: https://static.klipy.com https://static1.klipy.com https://static2.klipy.com; "
            + "media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
        return next(context);
    });
}

app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapWolverineEndpoints();
app.MapHub<ChatsHub>("/api/hubs/chats");

app.MapDefaultEndpoints();

app.UseFileServer();
app.MapFallbackToFile("index.html");

return await app.RunJasperFxCommands(args);
