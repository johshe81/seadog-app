using System.Diagnostics;

var builder = DistributedApplication.CreateBuilder(args);

if (builder.ExecutionContext.IsRunMode)
    Process.Start("docker", "desktop start --timeout 120").WaitForExit();

var chatdb = builder.AddPostgres("postgres")
    // Aspire's default name depends on the folder path, so moving the repo would start an empty database.
    .WithDataVolume("seadog.apphost-1fff3b0c26-postgres-data")
    .WithHostPort(5432)
    .AddDatabase("chatdb");

var vapidSubject = builder.AddParameter("vapid-subject");
var vapidPublicKey = builder.AddParameter("vapid-public-key");
var vapidPrivateKey = builder.AddParameter("vapid-private-key", secret: true);
var firebaseCredentials = builder.AddParameter("firebase-credentials", secret: true);
var storageBucket = builder.AddParameter("storage-bucket");
var storageAccessKeyId = builder.AddParameter("storage-access-key-id");
var storageSecretAccessKey = builder.AddParameter("storage-secret-access-key", secret: true);
var klipyApiKey = builder.AddParameter("klipy-api-key", secret: true);

var server = builder.AddDotnetProject("server", "../SeaDog.Server/SeaDog.Server.csproj")
    .WithReference(chatdb)
    .WithEnvironment("Vapid__Subject", vapidSubject)
    .WithEnvironment("Vapid__PublicKey", vapidPublicKey)
    .WithEnvironment("Vapid__PrivateKey", vapidPrivateKey)
    .WithEnvironment("Firebase__Credentials", firebaseCredentials)
    .WithEnvironment("Storage__Bucket", storageBucket)
    .WithEnvironment("Storage__AccessKeyId", storageAccessKeyId)
    .WithEnvironment("Storage__SecretAccessKey", storageSecretAccessKey)
    .WithEnvironment("Klipy__ApiKey", klipyApiKey)
    .WaitFor(chatdb)
    .WithHttpHealthCheck("/health")
    .WithExternalHttpEndpoints()
    .WithUrlForEndpoint("https", u => u.Url = "/swagger/index.html");

var webfrontend = builder.AddViteApp("webfrontend", "../frontend")
    .WithEndpoint("http", e => e.Port = 50098)
    .WithReference(server)
    .WaitFor(server);

if (builder.ExecutionContext.IsRunMode)
    builder.AddJavaScriptApp("storybook", "../frontend", "storybook")
        .WithNpm(install: false)
        .WithHttpEndpoint(port: 6006, isProxied: false);

server.PublishWithContainerFiles(webfrontend, "wwwroot");

builder.Build().Run();
