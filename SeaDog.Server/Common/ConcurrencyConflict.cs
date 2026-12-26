using JasperFx;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace SeaDog.Server.Common;

// A request that lost a race for a stream (two sends to one chat at once) committed nothing, so it can simply be sent again;
// Type tells clients that apart from other 409s, which need the user or a reload.
public class ConcurrencyConflict(IProblemDetailsService problems) : IExceptionHandler
{
    public const string Type = "urn:seadog:concurrency-conflict";

    public static bool IsLostRace(Exception e) => e switch
    {
        ConcurrencyException or Marten.Exceptions.StreamLockedException => true,
        AggregateException a => a.InnerExceptions.Count > 0 && a.InnerExceptions.All(IsLostRace),
        _ => e.InnerException is { } inner && IsLostRace(inner),
    };

    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken cancellationToken)
    {
        if (!IsLostRace(exception)) return false;
        context.Response.StatusCode = StatusCodes.Status409Conflict;
        return await problems.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = context,
            Exception = exception,
            ProblemDetails = new ProblemDetails { Status = 409, Type = Type, Title = "Conflict", Detail = "Someone else changed this at the same moment. Try again." },
        });
    }
}
