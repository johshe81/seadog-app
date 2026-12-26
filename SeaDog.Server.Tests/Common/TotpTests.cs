using SeaDog.Server.Common;

namespace SeaDog.Server.Tests.Common;

public class TotpTests
{
    // RFC 6238 appendix B SHA-1 key "12345678901234567890" in base32; the expected codes are the last 6 of its 8 digits.
    const string RfcSecret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

    [Theory]
    [InlineData(59, "287082")]
    [InlineData(1111111109, "081804")]
    [InlineData(1234567890, "005924")]
    [InlineData(20000000000, "353130")]
    public void Matches_the_rfc_test_vectors(long unixSeconds, string code) =>
        Assert.Equal(code, Totp.Code(RfcSecret, DateTimeOffset.FromUnixTimeSeconds(unixSeconds)));

    [Fact]
    public void Accepts_one_step_of_drift_either_way_and_spaces()
    {
        var now = DateTimeOffset.FromUnixTimeSeconds(1234567890);
        Assert.True(Totp.Verify(RfcSecret, "005 924", now));
        Assert.True(Totp.Verify(RfcSecret, "005924", now.AddSeconds(30)));
        Assert.True(Totp.Verify(RfcSecret, "005924", now.AddSeconds(-30)));
        Assert.False(Totp.Verify(RfcSecret, "005924", now.AddSeconds(90)));
        Assert.False(Totp.Verify(RfcSecret, "", now));
    }

    [Fact]
    public void Reports_the_step_a_code_belongs_to_whichever_step_it_is_checked_in()
    {
        var now = DateTimeOffset.FromUnixTimeSeconds(1234567890);
        var step = 1234567890 / 30;
        Assert.Equal(step, Totp.MatchingStep(RfcSecret, "005924", now));
        Assert.Equal(step, Totp.MatchingStep(RfcSecret, "005924", now.AddSeconds(30)));
        Assert.Equal(step, Totp.MatchingStep(RfcSecret, "005924", now.AddSeconds(-30)));
        Assert.Null(Totp.MatchingStep(RfcSecret, "005924", now.AddSeconds(90)));
        Assert.Null(Totp.MatchingStep("not base32!", "005924", now));
    }

    [Fact]
    public void New_secrets_are_valid_160_bit_base32_and_round_trip()
    {
        var secret = Totp.NewSecret();
        Assert.Equal(32, secret.Length);
        Assert.True(Totp.IsValidSecret(secret));
        Assert.True(Totp.Verify(secret, Totp.Code(secret, DateTimeOffset.UtcNow), DateTimeOffset.UtcNow));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("GEZDGNBV")]
    [InlineData("gezdgnbvgy3tqojqgezdgnbvgy3tqojq")]
    public void Rejects_bad_secrets(string? secret) => Assert.False(Totp.IsValidSecret(secret));
}
