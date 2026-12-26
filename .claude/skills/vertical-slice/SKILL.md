---
name: vertical-slice
description: Vertical Slice Architecture for the SeaDog backend (SeaDog.Server) using Wolverine HTTP + Marten event sourcing. Use when adding, changing, moving, or reviewing a backend endpoint, command, query, handler, aggregate, or event — or when the user mentions "slice", "feature folder", "VSA", "new endpoint", or "Wolverine handler". Covers folder layout, the one-static-class-per-slice pattern, aggregates, cross-feature rules, and anti-patterns.
---

# Vertical Slice Architecture (Wolverine, Pattern B)

The backend is organized **by feature, not by layer**. Every operation is one slice: a single
file holding its request, response, validation, and handler/endpoint. Wolverine discovers
endpoints by convention (`[WolverineGet/Post/Put/Delete]` on a public static method), so there
are no interfaces, no mediator registrations, and no controllers.

Based on [dotnet-claude-kit vertical-slice](https://github.com/codewithmukesh/dotnet-claude-kit/blob/main/skills/vertical-slice/SKILL.md),
Pattern B only. Do not introduce MediatR, Mediator, or hand-rolled handler classes.

## Layout

```
SeaDog.Server/
  Features/
    Users/
      User.cs            # aggregate + its events + shared UserView (feature-local shared types)
      RegisterUser.cs    # POST /api/users
      SearchUsers.cs     # GET  /api/users?q=
      AddFriend.cs       # POST /api/users/{userId}/friends
    Chats/
      Chat.cs            # aggregate + its events
      StartChat.cs       # POST /api/users/{userId}/chats
      SendMessage.cs     # POST /api/chats/{chatId}/messages
      GetChat.cs         # GET  /api/chats/{chatId}
    WeatherForecast/
      GetWeatherForecast.cs
  Common/                # cross-feature, non-feature code only (Password hashing, Aspire defaults)
  Program.cs             # wiring only: Marten, Wolverine, projections, MapWolverineEndpoints()
```

- Folder = feature (plural noun). File = operation (verb + noun). Namespace = `SeaDog.Server.Features.<Feature>`.
- Global usings for `Marten`, `JasperFx.Events`, `Wolverine.Http`, `Wolverine.Marten`,
  `Wolverine.Http.Marten` live in `SeaDog.Server.csproj`; don't repeat them in slices.

## The slice

One `public static class` named after the operation. Nest the request as `Command` (writes) or
`Query` (reads with a body/complex input) and the response as `Response` when it is slice-only.
The endpoint method is called `Handle`.

```csharp
namespace SeaDog.Server.Features.Chats;

public static class SendMessage
{
    public record Command(Guid SenderId, string Text);

    [WolverinePost("/api/chats/{chatId}/messages")]
    public static IResult Handle(Command cmd, [WriteAggregate("chatId")] IEventStream<Chat> chat)
    {
        if (!chat.Aggregate!.Participants.Contains(cmd.SenderId)) return Results.Problem("Not a participant.", statusCode: 403);
        if (string.IsNullOrWhiteSpace(cmd.Text)) return Results.Problem("Message is empty.", statusCode: 400);

        chat.AppendOne(new MessageSent(cmd.SenderId, cmd.Text, DateTimeOffset.UtcNow));
        return Results.NoContent();
    }
}
```

Simple reads take route/query args directly and need no request type:

```csharp
public static class GetChat
{
    [WolverineGet("/api/chats/{chatId}")]
    public static Chat Handle([ReadAggregate("chatId")] Chat chat) => chat;
}
```

### Handler parameters (injected by Wolverine)

| Need | Parameter |
|---|---|
| Request body | the nested `Command` record (first complex param) |
| Route / query value | `Guid userId`, `string? q` — name matches the route/query key |
| Load aggregate read-only (404 if missing) | `[ReadAggregate("routeKey")] User user` |
| Append events to an existing stream | `[WriteAggregate("routeKey")] IEventStream<Chat> chat` |
| Id taken from the body instead of the route | `[WriteAggregate(nameof(Command.FriendId))]` |
| Start a stream / query documents | `IDocumentSession session` (writes) / `IQuerySession session` (reads) |
| Services | any registered service, `TimeProvider`, `CancellationToken` |

`AutoApplyTransactions()` is on: **never call `SaveChangesAsync`** — Wolverine commits the
session (and all appended events) once, after `Handle` returns.

### Return values

- `IResult` when there are several outcomes: `Results.Created(...)`, `Results.NoContent()`,
  `Results.Problem(detail, statusCode: 400|403|409)` for validation/business failures.
- The plain response type (`Chat`, `UserView[]`, `Task<IReadOnlyList<T>>`) when it always succeeds.
- Validation lives at the top of `Handle` as guard clauses. Add a FluentValidation/Wolverine
  middleware only when the same rules repeat across many slices.

## Aggregates and events

Each feature that owns an event stream has one `<Aggregate>.cs` next to its slices containing:

- Its event records (past tense: `UserRegistered`, `FriendAdded`, `MessageSent`).
- The aggregate class with `static Create(FirstEvent)` and `Apply(Event)` methods.
- Response/view records shared by several slices **of that feature** (e.g. `UserView`).

Register a new aggregate in `Program.cs`:
`opts.Projections.Snapshot<T>(SnapshotLifecycle.Inline);` (inline snapshot = also a queryable document).

## Adding a slice (checklist)

1. Pick the feature folder (create it if it's a new noun) and name the file `<Verb><Noun>.cs`.
2. `public static class <Verb><Noun>` with nested `Command`/`Query`/`Response` as needed.
3. One `[WolverineXxx("/api/...")] public static ... Handle(...)` method.
4. New events/aggregate? Add them to the feature's `<Aggregate>.cs` and register the snapshot.
5. Add a request to `SeaDog.Server.http`.
6. Add `SeaDog.Server.Tests/Features/<Feature>/<Verb><Noun>Tests.cs` covering every guard clause and the happy path (helpers in `Fakes.cs`).
7. `dotnet test SeaDog.slnx` — Wolverine finds the endpoint; nothing else to register.

## Rules

1. **Organize by feature, not layer.** No `Services/`, `Repositories/`, `Handlers/`, `Dtos/` folders.
2. **One operation per file.** Start in one file; split only when a slice genuinely grows
   (e.g. a large saga → `Features/X/DoThing/` folder with several files, still colocated).
3. **The handler is the unit of work.** It uses `IDocumentSession`/aggregates directly.
4. **Minimize cross-feature coupling.** A slice may *read* another feature's aggregate/document
   (`StartChat` loads `User` via `[ReadAggregate]`), but must never call another slice's `Handle`.
   For reactions across features, publish an event/message and handle it in the owning feature.
5. **Shared code goes in `Common/`** only when it's not feature logic (crypto, infra, extensions).
6. **No comments unless absolutely necessary.** The slice name and route say what it does; only
   comment a non-obvious why or a known limitation (`// ponytail: ...`).
7. **Nested type names repeat** (`Command`, `Response`); `Program.cs` prefixes OpenAPI schema ids
   with the slice name so they stay unique — keep that option in place.

## Anti-patterns

- Service/repository interfaces inside a slice (`IUserService`, `IChatRepository`).
- One slice calling another slice's handler, or a shared "god" `XxxEndpoints` class with many routes.
- `session.SaveChangesAsync()` in a handler (double commit with auto transactions).
- Generic CRUD base classes or a mapper layer for one-to-one record copies.
- Putting endpoints in `Program.cs` (`app.MapGet(...)`) instead of a slice.
