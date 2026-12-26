using SeaDog.Server.Common;

namespace SeaDog.Server.Tests.Common;

public class PasswordTests
{
    [Fact]
    public void Verifies_the_right_password_only()
    {
        var hash = Password.Hash("correct horse");

        Assert.True(Password.Verify("correct horse", hash));
        Assert.False(Password.Verify("wrong horse", hash));
    }

    [Fact]
    public void Salts_each_hash() => Assert.NotEqual(Password.Hash("same"), Password.Hash("same"));

    [Theory]
    [InlineData("")]
    [InlineData("password")]
    public void The_stand_in_for_unknown_emails_matches_nothing(string password) => Assert.False(Password.Verify(password, Password.Unmatched));
}
