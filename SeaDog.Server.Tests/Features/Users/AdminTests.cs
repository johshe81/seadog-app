using System.Reflection;
using Marten;
using Microsoft.AspNetCore.Authorization;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Statistics;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Users;

public class ManageUserTests
{
    readonly User admin = Fakes.User("admin@sea.dog"), ann = Fakes.User("ann@sea.dog");
    readonly IDocumentSession session = Fakes.Session();

    [Fact]
    public void Blocks_and_announces_it()
    {
        var (result, messages) = BlockUser.Handle(ann, Fakes.Principal(admin.Id), session);

        Assert.Equal(204, result.Status());
        Assert.True(ann.Blocked);
        Assert.Same(ann, Assert.Single(session.SavedUsers()));
        Assert.Equal(new UserBlocked(ann.Id), Assert.Single(messages));
    }

    [Fact]
    public void Blocking_twice_does_nothing()
    {
        ann.Apply(new UserBlocked(ann.Id));

        var (result, messages) = BlockUser.Handle(ann, Fakes.Principal(admin.Id), session);

        Assert.Equal(204, result.Status());
        Assert.Empty(session.ReceivedCalls());
        Assert.Empty(messages);
    }

    [Fact]
    public void Unblocks_only_blocked_users()
    {
        Assert.Equal(204, UnblockUser.Handle(ann, session).Status());
        Assert.Empty(session.ReceivedCalls());

        ann.Apply(new UserBlocked(ann.Id));
        UnblockUser.Handle(ann, session);
        Assert.False(ann.Blocked);
        Assert.Same(ann, Assert.Single(session.SavedUsers()));
    }

    [Fact]
    public void Deletes_the_document_and_announces_it()
    {
        var (result, messages) = DeleteUser.Handle(ann, Fakes.Principal(admin.Id), session);

        Assert.Equal(204, result.Status());
        session.Received().Delete(ann);
        Assert.Equal(new UserDeleted(ann.Id), Assert.Single(messages));
    }

    [Fact]
    public void Deleting_also_deletes_the_users_photos()
    {
        Guid avatar = Guid.NewGuid(), photo = Guid.NewGuid();
        ann.Apply(new AvatarSet(avatar));
        ann.Apply(new FriendAvatarSet(admin.Id, photo));

        var (_, messages) = DeleteUser.Handle(ann, Fakes.Principal(admin.Id), session);

        Assert.Equal([new StoredFileUnused(SetAvatar.Key(ann.Id, avatar)), new StoredFileUnused(SetFriendAvatar.Key(ann.Id, photo))], messages.OfType<StoredFileUnused>());
    }

    [Fact]
    public void Admins_cannot_block_or_delete_themselves()
    {
        Assert.Equal(400, BlockUser.Handle(admin, Fakes.Principal(admin.Id), session).Item1.Status());
        Assert.Equal(400, DeleteUser.Handle(admin, Fakes.Principal(admin.Id), session).Item1.Status());
        Assert.Empty(session.ReceivedCalls());
    }

    [Theory]
    [InlineData(typeof(ListInvites))]
    [InlineData(typeof(ApproveInvite))]
    [InlineData(typeof(DenyInvite))]
    [InlineData(typeof(BlockUser))]
    [InlineData(typeof(UnblockUser))]
    [InlineData(typeof(DeleteUser))]
    [InlineData(typeof(ResetPassword))]
    [InlineData(typeof(ResetTwoFactor))]
    [InlineData(typeof(SetTwoFactor))]
    [InlineData(typeof(GetStatistics))]
    public void Is_admin_only(Type slice) =>
        Assert.Equal(Roles.Admin, slice.GetMethod("Handle")!.GetCustomAttribute<AuthorizeAttribute>()!.Roles);
}
