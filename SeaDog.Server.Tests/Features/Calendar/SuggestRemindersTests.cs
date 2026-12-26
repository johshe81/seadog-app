using SeaDog.Server.Features.Calendar;

namespace SeaDog.Server.Tests.Features.Calendar;

public class SuggestRemindersTests
{
    [Fact]
    public void Without_history_suggests_the_defaults() => Assert.Equal([1, 10, 60, 180, 1440], SuggestReminders.Suggest([]));

    [Fact]
    public void A_reminder_used_every_time_comes_first() => Assert.Equal([20, 60, 1, 10, 180], SuggestReminders.Suggest([[20], [20], [20, 60]]));

    [Fact]
    public void Ranks_by_use_then_by_how_recent_and_tops_up_with_defaults() =>
        Assert.Equal([60, 30, 5, 2, 1], SuggestReminders.Suggest([[30, 60], [5, 60], [2], [60, 30]]));

    [Fact]
    public void Keeps_only_five() => Assert.Equal([1, 2, 3, 4, 5], SuggestReminders.Suggest([[1, 2, 3, 4, 5, 6, 7]]));
}
