using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Statistics;

namespace SeaDog.Server.Tests.Features.Statistics;

public class GetStatisticsTests
{
    static readonly DateTimeOffset Since = new(2026, 12, 1, 12, 0, 0, TimeSpan.Zero);

    static MessageSent SentAt(DateTimeOffset at) => new(Guid.NewGuid(), "x", at, 0);

    [Fact]
    public void Counts_messages_sent_from_the_start_of_the_window_on()
    {
        var counted = GetStatistics.SentSince(Since).Compile();

        Assert.True(counted(SentAt(Since)));
        Assert.True(counted(SentAt(Since.AddDays(3))));
        Assert.False(counted(SentAt(Since.AddTicks(-1))));
    }

    [Fact]
    public void The_window_is_a_week() => Assert.Equal(TimeSpan.FromDays(7), GetStatistics.Week);
}
