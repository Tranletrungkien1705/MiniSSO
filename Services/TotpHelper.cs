using System.Security.Cryptography;
using System.Text;

namespace MiniSSO.Services;

/// <summary>
/// RFC 6238 TOTP (HMAC-SHA1, 6 chữ số, bước 30 giây, dung sai ±1 bước) &amp; parser thiết bị/vị trí phiên.
/// </summary>
public static class TotpHelper
{
    private const string Base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    public static string GenerateBase32Secret(int numBytes = 20)
    {
        var bytes = RandomNumberGenerator.GetBytes(numBytes);
        return ToBase32(bytes);
    }

    public static string BuildOtpAuthUri(string issuer, string email, string secretBase32)
    {
        var encIssuer = Uri.EscapeDataString(issuer);
        var encLabel = Uri.EscapeDataString($"{issuer}:{email}");
        return $"otpauth://totp/{encLabel}?secret={secretBase32}&issuer={encIssuer}&algorithm=SHA1&digits=6&period=30";
    }

    public static string ComputeCode(string secretBase32, DateTimeOffset utcNow, int stepOffset = 0)
    {
        var key = FromBase32(secretBase32);
        long counter = (utcNow.ToUnixTimeSeconds() / 30L) + stepOffset;
        var counterBytes = BitConverter.GetBytes(counter);
        if (BitConverter.IsLittleEndian) Array.Reverse(counterBytes);

        using var hmac = new HMACSHA1(key);
        var hash = hmac.ComputeHash(counterBytes);
        int offset = hash[^1] & 0x0F;
        int binary = ((hash[offset] & 0x7F) << 24)
                   | ((hash[offset + 1] & 0xFF) << 16)
                   | ((hash[offset + 2] & 0xFF) << 8)
                   | (hash[offset + 3] & 0xFF);
        int otp = binary % 1_000_000;
        return otp.ToString("D6");
    }

    public static bool VerifyCode(string secretBase32, string? code, DateTimeOffset? now = null)
    {
        if (string.IsNullOrWhiteSpace(secretBase32) || string.IsNullOrWhiteSpace(code)) return false;
        var cleaned = new string(code.Where(char.IsDigit).ToArray());
        if (cleaned.Length != 6) return false;

        var utc = now ?? DateTimeOffset.UtcNow;
        for (int offset = -1; offset <= 1; offset++)
        {
            var expected = ComputeCode(secretBase32, utc, offset);
            if (CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(cleaned)))
                return true;
        }
        return false;
    }

    public static List<string> GenerateRecoveryCodes(int count = 8)
    {
        var list = new List<string>(count);
        for (int i = 0; i < count; i++)
        {
            var raw = Convert.ToHexString(RandomNumberGenerator.GetBytes(4)).ToUpperInvariant();
            list.Add($"{raw[..4]}-{raw[4..8]}");
        }
        return list;
    }

    public static string DescribeDevice(string? userAgent)
    {
        if (string.IsNullOrWhiteSpace(userAgent)) return "Unknown Client";
        var ua = userAgent;
        var browser = ua.Contains("Edg/", StringComparison.OrdinalIgnoreCase) ? "Edge"
            : ua.Contains("Chrome/", StringComparison.OrdinalIgnoreCase) ? "Chrome"
            : ua.Contains("Firefox/", StringComparison.OrdinalIgnoreCase) ? "Firefox"
            : ua.Contains("Safari/", StringComparison.OrdinalIgnoreCase) ? "Safari"
            : ua.Contains("HttpClient", StringComparison.OrdinalIgnoreCase) || ua.Contains("curl", StringComparison.OrdinalIgnoreCase) ? "API Client"
            : "Browser";

        var os = ua.Contains("iPhone", StringComparison.OrdinalIgnoreCase) || ua.Contains("iPad", StringComparison.OrdinalIgnoreCase) ? "iOS"
            : ua.Contains("Android", StringComparison.OrdinalIgnoreCase) ? "Android"
            : ua.Contains("Windows", StringComparison.OrdinalIgnoreCase) ? "Windows"
            : ua.Contains("Mac OS", StringComparison.OrdinalIgnoreCase) ? "macOS"
            : ua.Contains("Linux", StringComparison.OrdinalIgnoreCase) ? "Linux"
            : "Server/CLI";

        return $"{browser} · {os}";
    }

    public static string InferGeo(string? ip, string? countryHeader = null)
    {
        if (!string.IsNullOrWhiteSpace(countryHeader)) return $"{countryHeader.Trim()} (Edge)";
        if (string.IsNullOrWhiteSpace(ip)) return "Local / Testing";
        var v = ip.Trim();
        if (v is "::1" or "127.0.0.1" || v.StartsWith("10.") || v.StartsWith("192.168.") || v.StartsWith("172."))
            return "Mạng nội bộ / Localhost";
        return "Việt Nam / Cloud Edge";
    }

    private static string ToBase32(byte[] data)
    {
        var sb = new StringBuilder((data.Length * 8 + 4) / 5);
        int buffer = data[0], next = 1, bitsLeft = 8;
        while (bitsLeft > 0 || next < data.Length)
        {
            if (bitsLeft < 5)
            {
                if (next < data.Length) { buffer <<= 8; buffer |= data[next++] & 0xFF; bitsLeft += 8; }
                else { int pad = 5 - bitsLeft; buffer <<= pad; bitsLeft += pad; }
            }
            int idx = 0x1F & (buffer >> (bitsLeft - 5));
            bitsLeft -= 5;
            sb.Append(Base32Alphabet[idx]);
        }
        return sb.ToString();
    }

    private static byte[] FromBase32(string input)
    {
        var clean = input.Trim().TrimEnd('=').ToUpperInvariant();
        var bytes = new List<byte>(clean.Length * 5 / 8);
        int buffer = 0, bitsLeft = 0;
        foreach (char c in clean)
        {
            int val = Base32Alphabet.IndexOf(c);
            if (val < 0) continue;
            buffer = (buffer << 5) | val;
            bitsLeft += 5;
            if (bitsLeft >= 8)
            {
                bytes.Add((byte)((buffer >> (bitsLeft - 8)) & 0xFF));
                bitsLeft -= 8;
            }
        }
        return bytes.ToArray();
    }
}
