using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Users;

public class SearchUsersTests
{
    readonly User ann = Fakes.User("ann@sea.dog", "Ann Bonny");
    readonly User mary = Fakes.User("mary@sea.dog");
    readonly User blocked = Fakes.User("jack@sea.dog", "Calico Jack");

    public SearchUsersTests() => blocked.Apply(new UserBlocked(blocked.Id));

    User[] Search(string? q, bool admin = false) => [.. new[] { ann, mary, blocked }.AsQueryable().Where(SearchUsers.Matches(q, admin))];

    [Fact]
    public void Matches_email_or_name_ignoring_case_and_surrounding_spaces()
    {
        Assert.Equal([ann], Search("  BONNY "));
        Assert.Equal([mary], Search("MARY@"));
    }

    [Fact]
    public void Users_without_a_name_match_by_email_only() => Assert.DoesNotContain(mary, Search("Bonny"));

    [Fact]
    public void An_empty_query_matches_everyone_visible() => Assert.Equal([ann, mary], Search(null));

    [Fact]
    public void Only_admins_find_blocked_users()
    {
        Assert.Empty(Search("jack"));
        Assert.Equal([blocked], Search("jack", admin: true));
    }

    [Fact]
    public void Only_admins_see_whether_2fa_is_off()
    {
        ann.Apply(new TwoFactorTurnedOff());

        Assert.False(SearchUsers.Response.Of(ann, admin: false).TwoFactorOff);
        Assert.True(SearchUsers.Response.Of(ann, admin: true).TwoFactorOff);
    }

    [Fact]
    public void Shows_blocked_state_and_avatar()
    {
        var avatar = Guid.NewGuid();
        blocked.Apply(new AvatarSet(avatar));

        Assert.Equal(new SearchUsers.Response(blocked.Id, "jack@sea.dog", "Calico Jack", true, false, avatar), SearchUsers.Response.Of(blocked, admin: true));
    }
}
