using SeaDog.Server.Common;

namespace SeaDog.Server.Tests.Common;

public class CurrentUserTests
{
    [Fact]
    public void Reads_the_user_id_from_the_name_identifier_claim()
    {
        var id = Guid.NewGuid();
        Assert.Equal(id, Fakes.Principal(id).UserId());
    }
}
