using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;

namespace SeaDog.Server.Common;

// RFC 6238 TOTP as authenticator apps expect it: HMAC-SHA1, 6 digits, 30 s steps, base32 secret (RFC 4648, no padding).
public static class Totp
{
    const string Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    const int SecretBytes = 20;

    public static string NewSecret() => ToBase32(RandomNumberGenerator.GetBytes(SecretBytes));

    public static string Uri(string secret, string account) =>
        $"otpauth://totp/SeaDog:{System.Uri.EscapeDataString(account)}?secret={secret}&issuer=SeaDog";

    public static bool IsValidSecret(string? secret) => FromBase32(secret) is { Length: SecretBytes };

    public static string Code(string secret, DateTimeOffset at) => Code(FromBase32(secret)!, at.ToUnixTimeSeconds() / 30);

    public static bool Verify(string secret, string? code, DateTimeOffset at) => MatchingStep(secret, code, at) is not null;

    // Accepts the previous and next step too, for clock drift. The step is what callers remember so a code can't be used twice.
    public static long? MatchingStep(string secret, string? code, DateTimeOffset at)
    {
        var key = FromBase32(secret);
        code = code?.Replace(" ", "");
        if (key is null || code is not { Length: 6 }) return null;
        var step = at.ToUnixTimeSeconds() / 30;
        long? match = null;
        for (var s = step - 1; s <= step + 1; s++)
            if (CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(Code(key, s)), Encoding.ASCII.GetBytes(code))) match = s;
        return match;
    }

    static string Code(byte[] key, long step)
    {
        Span<byte> counter = stackalloc byte[8];
        BinaryPrimitives.WriteInt64BigEndian(counter, step);
        var hash = HMACSHA1.HashData(key, counter);
        var offset = hash[^1] & 0x0f;
        var value = (BinaryPrimitives.ReadInt32BigEndian(hash.AsSpan(offset)) & 0x7fffffff) % 1_000_000;
        return value.ToString("D6");
    }

    static string ToBase32(byte[] data)
    {
        var chars = new char[(data.Length * 8 + 4) / 5];
        for (var i = 0; i < chars.Length; i++)
        {
            var bit = i * 5;
            var window = (data[bit / 8] << 8) | (bit / 8 + 1 < data.Length ? data[bit / 8 + 1] : 0);
            chars[i] = Alphabet[(window >> (11 - bit % 8)) & 31];
        }
        return new string(chars);
    }

    static byte[]? FromBase32(string? text)
    {
        if (string.IsNullOrEmpty(text)) return null;
        var bytes = new byte[text.Length * 5 / 8];
        int buffer = 0, bits = 0, n = 0;
        foreach (var c in text)
        {
            var v = Alphabet.IndexOf(c);
            if (v < 0) return null;
            buffer = ((buffer << 5) | v) & 0xFFFF;
            bits += 5;
            if (bits >= 8) bytes[n++] = (byte)(buffer >> (bits -= 8));
        }
        return bytes;
    }
}
