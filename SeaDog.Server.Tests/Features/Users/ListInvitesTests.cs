using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Users;

public class ListInvitesTests
{
    static Invite Invite(InviteStatus status, bool twoFactorOff = false) =>
        new() { Id = Guid.NewGuid().ToString(), Email = $"{status}@sea.dog", RequestedAt = DateTimeOffset.UtcNow, Status = status, TwoFactorOff = twoFactorOff };

    [Fact]
    public void Lists_pending_and_approved_invites_but_not_used_ones()
    {
        Invite pending = Invite(InviteStatus.Pending), approved = Invite(InviteStatus.Approved), used = Invite(InviteStatus.Used);

        Assert.Equal([pending, approved], new[] { pending, approved, used }.AsQueryable().Where(ListInvites.Open));
    }

    [Theory]
    [InlineData(InviteStatus.Pending, false)]
    [InlineData(InviteStatus.Approved, true)]
    public void Says_whether_an_invite_is_approved(InviteStatus status, bool approved) =>
        Assert.Equal(approved, ListInvites.Response.Of(Invite(status)).Approved);

    [Fact]
    public void Shows_the_invite_as_requested()
    {
        var invite = Invite(InviteStatus.Pending, twoFactorOff: true);

        Assert.Equal(new ListInvites.Response(invite.Id, invite.Email, invite.RequestedAt, false, true), ListInvites.Response.Of(invite));
    }
}
