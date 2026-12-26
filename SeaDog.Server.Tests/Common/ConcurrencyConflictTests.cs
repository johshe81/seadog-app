using JasperFx;
using SeaDog.Server.Common;

namespace SeaDog.Server.Tests.Common;

public class ConcurrencyConflictTests
{
    static readonly ConcurrencyException Race = new("Unexpected stream version", null);

    public static TheoryData<Exception, bool> Exceptions => new()
    {
        { Race, true },
        { new AggregateException(Race, new ConcurrencyException("another", null)), true },
        { new InvalidOperationException("commit failed", Race), true },
        { new AggregateException(Race, new InvalidOperationException("boom")), false },
        { new AggregateException(), false },
        { new InvalidOperationException("boom"), false },
    };

    [Theory]
    [MemberData(nameof(Exceptions))]
    public void Recognizes_a_lost_race(Exception e, bool expected) => Assert.Equal(expected, ConcurrencyConflict.IsLostRace(e));

    [Fact]
    public async Task Answers_a_lost_race_with_a_typed_409()
    {
        var problems = Substitute.For<IProblemDetailsService>();
        problems.TryWriteAsync(Arg.Any<ProblemDetailsContext>()).Returns(true);
        var context = new DefaultHttpContext();

        Assert.True(await new ConcurrencyConflict(problems).TryHandleAsync(context, Race, default));

        Assert.Equal(409, context.Response.StatusCode);
        var written = (ProblemDetailsContext)Fakes.CallArgs(problems, nameof(IProblemDetailsService.TryWriteAsync))[0]!;
        Assert.Equal((409, ConcurrencyConflict.Type), (written.ProblemDetails.Status, written.ProblemDetails.Type));
    }

    [Fact]
    public async Task Leaves_other_errors_to_the_default_handler()
    {
        var problems = Substitute.For<IProblemDetailsService>();
        var context = new DefaultHttpContext();

        Assert.False(await new ConcurrencyConflict(problems).TryHandleAsync(context, new InvalidOperationException("boom"), default));

        Assert.Equal(200, context.Response.StatusCode);
        Assert.Empty(problems.ReceivedCalls());
    }
}
