# SeaDog

A chat and calendar app with encrypted messages, for the web, Android and iOS.

- `SeaDog.Server`: ASP.NET Core backend (Wolverine, Marten, PostgreSQL, SignalR)
- `SeaDog.Server.Tests`: backend tests
- `SeaDog.AppHost`: Aspire host that runs everything locally
- `frontend`: React, TypeScript and Vite, packaged for mobile with Capacitor

## Requirements

- .NET 11 SDK
- Node.js 26 or later
- Docker Desktop

## Run locally

```sh
cd frontend
npm ci
cd ..
dotnet run --project SeaDog.AppHost
```

This starts PostgreSQL, the server, the web app and Storybook. Aspire asks for these parameters on the first run:

| Parameter | Value |
| --- | --- |
| `vapid-subject`, `vapid-public-key`, `vapid-private-key` | VAPID details for web push |
| `firebase-credentials` | Firebase service account key JSON, encoded as base64 |
| `storage-bucket`, `storage-access-key-id`, `storage-secret-access-key` | Credentials for an S3-compatible bucket |
| `klipy-api-key` | Klipy API key for GIF search |

The storage endpoint is `Storage:ServiceUrl` in `SeaDog.Server/appsettings.json`.

Never commit credentials.

## Test

```sh
dotnet test SeaDog.slnx
cd frontend
npm run lint
npm test
```

## Mobile builds

Mobile builds connect to the server in `frontend/.env.mobile`. To use your own server, change that address and the `hostname` in `frontend/capacitor.config.ts`, then run `npm run mobile` in `frontend`.

## License

[MIT](LICENSE). Bundled third-party files keep their own licenses.
