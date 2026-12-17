using System.Collections.Concurrent;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using MiniSSO.Data;
using MiniSSO.Domain;

namespace MiniSSO.Services;

public sealed record AutoTranslateDictionaryResult(string Lang, int Translated, int Total, int AlreadyExisted);

/// <summary>
/// Dịch tự động toàn trang & toàn từ điển đa ngôn ngữ cho MiniSSO + 39 ứng dụng VinaCore.
/// Cascade 3 tầng không phụ thuộc scraping:
/// 1) Google Cloud Translation v2 (khi có GOOGLE_TRANSLATE_API_KEY)
/// 2) Cloudflare Edge Economy AI (mặc định live, miễn phí, batch tối đa 30 chuỗi JSON)
/// 3) Official MyMemory API (backup cho từng chuỗi ngắn)
/// Cache 2 tầng: IMemoryCache (&lt;1ms) + DB I18nEntries vĩnh viễn (&lt;5ms).
/// </summary>
public sealed partial class AutoTranslateService(
    IHttpClientFactory httpFactory,
    IMemoryCache cache,
    ILogger<AutoTranslateService> logger)
{
    public const string DefaultEdgeAiUrl = "https://vinacore-edge-gateway.kientlt59.workers.dev/edge/ai/chat";
    public const string AutoNamespace = "auto";
    public const int MaxAiBatchSize = 30;
    public const int MaxParallelBatches = 4;

    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web)
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> DbWriteLocks = new(StringComparer.OrdinalIgnoreCase);

    [GeneratedRegex(@"^[a-z]{2,8}(-[a-z]{2,4})?$", RegexOptions.IgnoreCase | RegexOptions.Compiled)]
    private static partial Regex LangCodeRegex();

    [GeneratedRegex(@"^\s*```(?:json)?\s*|\s*```\s*$", RegexOptions.IgnoreCase | RegexOptions.Compiled)]
    private static partial Regex MarkdownFenceRegex();

    [GeneratedRegex(@"<think>[\s\S]*?</think>", RegexOptions.IgnoreCase | RegexOptions.Compiled)]
    private static partial Regex ThinkTagRegex();

    public static bool IsValidLangCode(string? lang) =>
        !string.IsNullOrWhiteSpace(lang) && LangCodeRegex().IsMatch(lang.Trim());

    public static string NormalizeLang(string? lang) =>
        string.IsNullOrWhiteSpace(lang) ? "vi" : lang.Trim().ToLowerInvariant();

    public static string ComputeAutoKey(string text)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(text));
        var hex = Convert.ToHexString(hash).ToLowerInvariant();
        return $"{AutoNamespace}.{hex[..12]}";
    }

    private static string MemCacheKey(string lang, string hashKey) => $"i18n:auto:{lang}:{hashKey}";

    private static string LanguageDisplayName(string code) => code.ToLowerInvariant() switch
    {
        "en" => "English",
        "ko" => "Korean",
        "ja" => "Japanese",
        "zh" or "zh-cn" => "Simplified Chinese",
        "zh-tw" => "Traditional Chinese",
        "fr" => "French",
        "de" => "German",
        "es" => "Spanish",
        "th" => "Thai",
        "lo" => "Lao",
        "km" => "Khmer",
        "id" => "Indonesian",
        "ru" => "Russian",
        "vi" => "Vietnamese",
        _ => code
    };

    /// <summary>
    /// Dịch một lô chuỗi văn bản sang <paramref name="targetLang"/> với cache IMemoryCache + DB I18nEntries (namespace="auto").
    /// </summary>
    public async Task<Dictionary<string, string>> TranslateBatchAsync(
        AppDbContext db,
        string targetLang,
        IReadOnlyList<string> texts,
        CancellationToken ct = default)
    {
        var lang = NormalizeLang(targetLang);
        var result = new Dictionary<string, string>(StringComparer.Ordinal);
        if (texts == null || texts.Count == 0) return result;

        // Giữ mapping từ chuỗi gốc (có thể có khoảng trắng đầu/cuối) sang chuỗi đã trim
        var rawToTrim = new List<(string Raw, string Lead, string Core, string Trail)>(texts.Count);
        var uniqueCores = new List<string>();
        var seenCores = new HashSet<string>(StringComparer.Ordinal);

        foreach (var raw in texts)
        {
            if (string.IsNullOrEmpty(raw)) continue;
            var core = raw.Trim();
            if (core.Length == 0)
            {
                result[raw] = raw;
                continue;
            }
            var idx = raw.IndexOf(core, StringComparison.Ordinal);
            var lead = idx > 0 ? raw[..idx] : "";
            var trail = idx + core.Length < raw.Length ? raw[(idx + core.Length)..] : "";
            rawToTrim.Add((raw, lead, core, trail));
            if (seenCores.Add(core)) uniqueCores.Add(core);
        }

        if (uniqueCores.Count == 0) return result;

        if (lang == "vi" || !IsValidLangCode(lang))
        {
            foreach (var item in rawToTrim) result[item.Raw] = item.Raw;
            return result;
        }

        var coreToKey = uniqueCores.ToDictionary(c => c, ComputeAutoKey, StringComparer.Ordinal);
        var translatedCore = new Dictionary<string, string>(StringComparer.Ordinal);
        var missingAfterMem = new List<string>();

        // 1. Tra IMemoryCache trước (<1ms)
        foreach (var core in uniqueCores)
        {
            var key = coreToKey[core];
            if (cache.TryGetValue(MemCacheKey(lang, key), out string? cachedVal) && !string.IsNullOrEmpty(cachedVal))
            {
                translatedCore[core] = cachedVal;
            }
            else
            {
                missingAfterMem.Add(core);
            }
        }

        // 2. Tra DB I18nEntries (LangCode == targetLang && Namespace == "auto") (<5ms)
        var missingAfterDb = new List<string>();
        if (missingAfterMem.Count > 0)
        {
            var missingKeys = missingAfterMem.Select(c => coreToKey[c]).Distinct(StringComparer.Ordinal).ToList();
            var dbRows = await db.I18nEntries.AsNoTracking()
                .Where(x => x.LangCode == lang && x.Namespace == AutoNamespace && missingKeys.Contains(x.Key))
                .Select(x => new { x.Key, x.Value })
                .ToListAsync(ct);

            var dbMap = dbRows.ToDictionary(x => x.Key, x => x.Value, StringComparer.Ordinal);
            foreach (var core in missingAfterMem)
            {
                var key = coreToKey[core];
                if (dbMap.TryGetValue(key, out var val) && !string.IsNullOrEmpty(val))
                {
                    translatedCore[core] = val;
                    SetMemCache(lang, key, val);
                }
                else
                {
                    missingAfterDb.Add(core);
                }
            }
        }

        // 3. Dịch phần chưa có trong DB qua Cascade 3 tầng (tối đa 30 chuỗi/lượt)
        if (missingAfterDb.Count > 0)
        {
            var toPersist = new Dictionary<string, string>(StringComparer.Ordinal); // hashKey -> translated

            for (var offset = 0; offset < missingAfterDb.Count; offset += MaxAiBatchSize)
            {
                var chunk = missingAfterDb.Skip(offset).Take(MaxAiBatchSize).ToList();
                var (translatedChunk, succeeded) = await TranslateChunkCascadeAsync(lang, chunk, ct);
                for (var i = 0; i < chunk.Count; i++)
                {
                    var src = chunk[i];
                    var val = i < translatedChunk.Count && !string.IsNullOrWhiteSpace(translatedChunk[i])
                        ? translatedChunk[i].Trim()
                        : src;
                    translatedCore[src] = val;

                    if (succeeded && !string.IsNullOrWhiteSpace(val))
                    {
                        var hashKey = coreToKey[src];
                        toPersist[hashKey] = val;
                        SetMemCache(lang, hashKey, val);
                    }
                }
            }

            // 4. Lưu vĩnh viễn vào DB I18nEntries
            if (toPersist.Count > 0)
            {
                await PersistAutoEntriesAsync(db, lang, toPersist, ct);
            }
        }

        foreach (var item in rawToTrim)
        {
            var val = translatedCore.TryGetValue(item.Core, out var tr) ? tr : item.Core;
            result[item.Raw] = $"{item.Lead}{val}{item.Trail}";
        }

        return result;
    }

    /// <summary>
    /// Dịch tự động toàn bộ từ điển gốc tiếng Việt (Namespace != "auto") chưa có bản dịch sang <paramref name="targetLang"/>.
    /// Chạy song song tối đa 4 batch đồng thời (mỗi batch 30 khóa) rồi lưu DB.
    /// </summary>
    public async Task<AutoTranslateDictionaryResult> AutoTranslateDictionaryAsync(
        AppDbContext db,
        string targetLang,
        CancellationToken ct = default)
    {
        var lang = NormalizeLang(targetLang);
        if (!IsValidLangCode(lang))
            throw new ArgumentException("Mã ngôn ngữ không hợp lệ.", nameof(targetLang));

        var viEntries = await db.I18nEntries.AsNoTracking()
            .Where(x => x.LangCode == "vi" && x.Namespace != AutoNamespace)
            .OrderBy(x => x.Namespace)
            .ThenBy(x => x.Key)
            .ToListAsync(ct);

        if (lang == "vi")
            return new AutoTranslateDictionaryResult(lang, 0, viEntries.Count, viEntries.Count);

        var existingKeys = await db.I18nEntries.AsNoTracking()
            .Where(x => x.LangCode == lang && x.Namespace != AutoNamespace)
            .Select(x => new { x.Namespace, x.Key })
            .ToListAsync(ct);

        var existingSet = new HashSet<string>(
            existingKeys.Select(x => $"{x.Namespace}\u001f{x.Key}"),
            StringComparer.OrdinalIgnoreCase);

        var missing = viEntries
            .Where(x => !existingSet.Contains($"{x.Namespace}\u001f{x.Key}") && !string.IsNullOrWhiteSpace(x.Value))
            .ToList();

        if (missing.Count == 0)
            return new AutoTranslateDictionaryResult(lang, 0, viEntries.Count, existingSet.Count);

        // Chia batch 30 khóa và dịch song song tối đa 4 batch đồng thời (KHÔNG chạm DbContext trong task song song)
        var chunks = new List<List<I18nEntry>>();
        for (var i = 0; i < missing.Count; i += MaxAiBatchSize)
            chunks.Add(missing.Skip(i).Take(MaxAiBatchSize).ToList());

        var translatedItems = new ConcurrentBag<(I18nEntry Source, string Value)>();
        using var gate = new SemaphoreSlim(MaxParallelBatches, MaxParallelBatches);

        var tasks = chunks.Select(async chunk =>
        {
            await gate.WaitAsync(ct);
            try
            {
                var texts = chunk.Select(x => x.Value).ToList();
                var (translated, succeeded) = await TranslateChunkCascadeAsync(lang, texts, ct);
                if (!succeeded) return;

                for (var i = 0; i < chunk.Count; i++)
                {
                    var val = i < translated.Count && !string.IsNullOrWhiteSpace(translated[i])
                        ? translated[i].Trim()
                        : chunk[i].Value;
                    translatedItems.Add((chunk[i], val));
                }
            }
            finally
            {
                gate.Release();
            }
        });

        await Task.WhenAll(tasks);

        // Ghi tuần tự vào DbContext sau khi hoàn tất dịch song song
        var sem = DbWriteLocks.GetOrAdd(lang, _ => new SemaphoreSlim(1, 1));
        await sem.WaitAsync(ct);
        var saved = 0;
        try
        {
            var latestExisting = await db.I18nEntries.AsNoTracking()
                .Where(x => x.LangCode == lang && x.Namespace != AutoNamespace)
                .Select(x => new { x.Namespace, x.Key })
                .ToListAsync(ct);

            var latestSet = new HashSet<string>(
                latestExisting.Select(x => $"{x.Namespace}\u001f{x.Key}"),
                StringComparer.OrdinalIgnoreCase);

            var now = DateTime.UtcNow;
            var addedSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var (src, val) in translatedItems)
            {
                var composite = $"{src.Namespace}\u001f{src.Key}";
                if (latestSet.Contains(composite) || !addedSet.Add(composite)) continue;

                db.I18nEntries.Add(new I18nEntry
                {
                    LangCode = lang,
                    Namespace = src.Namespace,
                    Key = src.Key,
                    Value = val,
                    UpdatedAtUtc = now,
                    UpdatedBy = "AutoTranslate"
                });
                saved++;
            }

            if (saved > 0)
            {
                await db.SaveChangesAsync(ct);
            }
        }
        catch (DbUpdateException ex)
        {
            logger.LogWarning(ex, "Conflict khi lưu batch từ điển tự động cho {Lang}", lang);
        }
        finally
        {
            sem.Release();
        }

        return new AutoTranslateDictionaryResult(lang, saved, viEntries.Count, existingSet.Count);
    }

    private void SetMemCache(string lang, string hashKey, string value)
    {
        cache.Set(
            MemCacheKey(lang, hashKey),
            value,
            new MemoryCacheEntryOptions
            {
                SlidingExpiration = TimeSpan.FromHours(6),
                AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(24)
            });
    }

    private async Task PersistAutoEntriesAsync(
        AppDbContext db,
        string lang,
        Dictionary<string, string> entries,
        CancellationToken ct)
    {
        var sem = DbWriteLocks.GetOrAdd($"auto:{lang}", _ => new SemaphoreSlim(1, 1));
        await sem.WaitAsync(ct);
        try
        {
            var keys = entries.Keys.ToList();
            var existingKeys = await db.I18nEntries.AsNoTracking()
                .Where(x => x.LangCode == lang && x.Namespace == AutoNamespace && keys.Contains(x.Key))
                .Select(x => x.Key)
                .ToListAsync(ct);

            var existingSet = new HashSet<string>(existingKeys, StringComparer.Ordinal);
            var now = DateTime.UtcNow;
            var hasNew = false;

            foreach (var (key, val) in entries)
            {
                if (existingSet.Contains(key)) continue;
                db.I18nEntries.Add(new I18nEntry
                {
                    LangCode = lang,
                    Namespace = AutoNamespace,
                    Key = key,
                    Value = val,
                    UpdatedAtUtc = now,
                    UpdatedBy = "AutoTranslate"
                });
                hasNew = true;
            }

            if (hasNew)
            {
                await db.SaveChangesAsync(ct);
            }
        }
        catch (DbUpdateException ex)
        {
            logger.LogWarning(ex, "Bỏ qua xung đột khóa trùng khi cache auto-translate cho {Lang}", lang);
        }
        finally
        {
            sem.Release();
        }
    }

    // ── CASCADE 3 TẦNG ───────────────────────────────────────────────────────

    private async Task<(IReadOnlyList<string> Results, bool Succeeded)> TranslateChunkCascadeAsync(
        string targetLang,
        IReadOnlyList<string> chunk,
        CancellationToken ct)
    {
        // Tầng 1: Google Cloud Translation v2 (khi có GOOGLE_TRANSLATE_API_KEY)
        var googleKey = Environment.GetEnvironmentVariable("GOOGLE_TRANSLATE_API_KEY")?.Trim();
        if (!string.IsNullOrWhiteSpace(googleKey))
        {
            var t1 = await TryGoogleCloudV2Async(googleKey, targetLang, chunk, ct);
            if (t1 != null) return (t1, true);
        }

        // Tầng 2: Cloudflare Edge Economy AI (mặc định live ~850ms, miễn phí)
        var t2 = await TryEdgeAiBatchAsync(targetLang, chunk, ct);
        if (t2 != null) return (t2, true);

        // Tầng 3: Official MyMemory API (backup cho từng chuỗi ngắn)
        var t3 = await TryMyMemoryFallbackAsync(targetLang, chunk, ct);
        if (t3 != null) return (t3, true);

        return (chunk, false);
    }

    private async Task<IReadOnlyList<string>?> TryGoogleCloudV2Async(
        string apiKey,
        string targetLang,
        IReadOnlyList<string> chunk,
        CancellationToken ct)
    {
        try
        {
            var http = httpFactory.CreateClient("AutoTranslate");
            var url = $"https://translation.googleapis.com/language/translate/v2?key={Uri.EscapeDataString(apiKey)}";
            var payload = new
            {
                q = chunk,
                target = targetLang,
                format = "text"
            };
            using var req = new HttpRequestMessage(HttpMethod.Post, url)
            {
                Content = new StringContent(JsonSerializer.Serialize(payload, JsonOpts), Encoding.UTF8, "application/json")
            };
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeoutCts.CancelAfter(TimeSpan.FromSeconds(15));

            using var resp = await http.SendAsync(req, timeoutCts.Token);
            if (!resp.IsSuccessStatusCode)
            {
                logger.LogWarning("Google Translate v2 trả về HTTP {Status}", (int)resp.StatusCode);
                return null;
            }

            var json = await resp.Content.ReadAsStringAsync(timeoutCts.Token);
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("data", out var dataEl) ||
                !dataEl.TryGetProperty("translations", out var arrEl) ||
                arrEl.ValueKind != JsonValueKind.Array ||
                arrEl.GetArrayLength() != chunk.Count)
            {
                return null;
            }

            var list = new List<string>(chunk.Count);
            foreach (var item in arrEl.EnumerateArray())
            {
                var tr = item.TryGetProperty("translatedText", out var tt) ? tt.GetString() : null;
                list.Add(WebUtility.HtmlDecode(tr ?? ""));
            }
            return list;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Tầng 1 Google Cloud Translation v2 thất bại, chuyển sang Tầng 2 Edge AI.");
            return null;
        }
    }

    private async Task<IReadOnlyList<string>?> TryEdgeAiBatchAsync(
        string targetLang,
        IReadOnlyList<string> chunk,
        CancellationToken ct)
    {
        try
        {
            var url = Environment.GetEnvironmentVariable("EDGE_AI_CHAT_URL")?.Trim();
            if (string.IsNullOrWhiteSpace(url)) url = DefaultEdgeAiUrl;

            var langName = LanguageDisplayName(targetLang);
            var inputJson = JsonSerializer.Serialize(chunk, JsonOpts);
            var prompt =
                $"Translate every string in this JSON array into {langName} (language code: {targetLang}). " +
                "Rules:\n" +
                "1. Return ONLY a valid JSON array of strings with the EXACT SAME length and order as the input.\n" +
                "2. Preserve all placeholders like {n}, {email}, {code}, {lang}, {key}, {name} verbatim.\n" +
                "3. Keep product/brand/protocol names like VinaCore, MiniSSO, OIDC, JWT, MFA, SSO, PKCE, API unchanged.\n" +
                "4. Translate naturally for enterprise web UI (concise labels, company/organization names translated accurately). Every non-brand word MUST be translated into native " + langName + " script with no leftover Vietnamese words.\n" +
                "5. Do NOT add markdown, commentary, or extra keys.\n\n" +
                $"Input JSON array ({chunk.Count} items):\n{inputJson}";

            var body = new JsonObject
            {
                ["contents"] = new JsonArray
                {
                    new JsonObject
                    {
                        ["role"] = "user",
                        ["parts"] = new JsonArray
                        {
                            new JsonObject { ["text"] = prompt }
                        }
                    }
                },
                ["generationConfig"] = new JsonObject
                {
                    ["temperature"] = 0.1,
                    ["maxOutputTokens"] = 4096
                }
            };

            var http = httpFactory.CreateClient("AutoTranslate");
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeoutCts.CancelAfter(TimeSpan.FromSeconds(25));

            for (var attempt = 0; attempt < 2; attempt++)
            {
                using var req = new HttpRequestMessage(HttpMethod.Post, url)
                {
                    Content = new StringContent(body.ToJsonString(JsonOpts), Encoding.UTF8, "application/json")
                };
                req.Headers.TryAddWithoutValidation("X-Vina-System", "MiniSSO");

                using var resp = await http.SendAsync(req, timeoutCts.Token);
                if (!resp.IsSuccessStatusCode)
                {
                    var code = (int)resp.StatusCode;
                    if (attempt == 0 && (code == 429 || code == 503 || code == 504))
                    {
                        await Task.Delay(350, timeoutCts.Token);
                        continue;
                    }
                    logger.LogWarning("Edge AI gateway trả về HTTP {Status} cho {Lang}", code, targetLang);
                    return null;
                }

                var rawResp = await resp.Content.ReadAsStringAsync(timeoutCts.Token);
                var modelText = ExtractGeminiText(rawResp);
                var parsed = ParseJsonStringArraySafe(modelText, chunk.Count);
                if (parsed != null) return parsed;

                logger.LogWarning("Edge AI trả JSON không khớp độ dài ({Expected}) cho {Lang}", chunk.Count, targetLang);
                break;
            }

            // Nếu lô lớn (> 8 chuỗi) bị lệch độ dài hoặc tràn token: tách đôi lô gọi lại Edge AI song song trước khi hạ xuống MyMemory
            if (chunk.Count > 8)
            {
                var mid = chunk.Count / 2;
                var leftTask = TryEdgeAiBatchAsync(targetLang, chunk.Take(mid).ToList(), ct);
                var rightTask = TryEdgeAiBatchAsync(targetLang, chunk.Skip(mid).ToList(), ct);
                await Task.WhenAll(leftTask, rightTask);
                if (leftTask.Result != null && rightTask.Result != null)
                {
                    var combined = new List<string>(chunk.Count);
                    combined.AddRange(leftTask.Result);
                    combined.AddRange(rightTask.Result);
                    return combined;
                }
            }

            return null;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Tầng 2 Edge AI thất bại cho {Lang}, chuyển sang Tầng 3 MyMemory.", targetLang);
            return null;
        }
    }

    private async Task<IReadOnlyList<string>?> TryMyMemoryFallbackAsync(
        string targetLang,
        IReadOnlyList<string> chunk,
        CancellationToken ct)
    {
        try
        {
            var http = httpFactory.CreateClient("AutoTranslate");
            var results = new string[chunk.Count];
            var okCount = 0;
            using var sem = new SemaphoreSlim(5, 5);

            var tasks = Enumerable.Range(0, chunk.Count).Select(async i =>
            {
                var src = chunk[i];
                results[i] = src;
                if (src.Length > 450) return;

                await sem.WaitAsync(ct);
                try
                {
                    var url = $"https://api.mymemory.translated.net/get?q={Uri.EscapeDataString(src)}&langpair=vi|{Uri.EscapeDataString(targetLang)}";
                    using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    timeoutCts.CancelAfter(TimeSpan.FromSeconds(5));

                    using var resp = await http.GetAsync(url, timeoutCts.Token);
                    if (!resp.IsSuccessStatusCode) return;

                    var json = await resp.Content.ReadAsStringAsync(timeoutCts.Token);
                    using var doc = JsonDocument.Parse(json);
                    if (doc.RootElement.TryGetProperty("responseStatus", out var st) &&
                        st.ValueKind == JsonValueKind.Number && st.GetInt32() != 200)
                    {
                        return;
                    }

                    if (doc.RootElement.TryGetProperty("responseData", out var rd) &&
                        rd.TryGetProperty("translatedText", out var tt))
                    {
                        var val = WebUtility.HtmlDecode(tt.GetString() ?? "").Trim();
                        if (!string.IsNullOrWhiteSpace(val) &&
                            !val.Contains("MYMEMORY WARNING", StringComparison.OrdinalIgnoreCase) &&
                            !val.Contains("INVALID LANGUAGE", StringComparison.OrdinalIgnoreCase))
                        {
                            results[i] = val;
                            Interlocked.Increment(ref okCount);
                        }
                    }
                }
                catch (Exception ex)
                {
                    // Bỏ qua lỗi từng câu đơn lẻ, giữ nguyên chuỗi gốc
                    logger.LogDebug("MyMemory single-item translate skipped ({ErrorType})", ex.GetType().Name);
                }
                finally
                {
                    sem.Release();
                }
            });

            await Task.WhenAll(tasks);
            return okCount > 0 ? results : null;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Tầng 3 MyMemory API thất bại cho {Lang}", targetLang);
            return null;
        }
    }

    private static string? ExtractGeminiText(string rawJson)
    {
        if (string.IsNullOrWhiteSpace(rawJson)) return null;
        try
        {
            using var doc = JsonDocument.Parse(rawJson);
            var root = doc.RootElement;

            if (root.TryGetProperty("candidates", out var cands) &&
                cands.ValueKind == JsonValueKind.Array &&
                cands.GetArrayLength() > 0)
            {
                var c0 = cands[0];
                if (c0.TryGetProperty("content", out var content) &&
                    content.TryGetProperty("parts", out var parts) &&
                    parts.ValueKind == JsonValueKind.Array)
                {
                    var sb = new StringBuilder();
                    foreach (var p in parts.EnumerateArray())
                    {
                        if (p.TryGetProperty("text", out var tEl) && tEl.ValueKind == JsonValueKind.String)
                            sb.Append(tEl.GetString());
                    }
                    if (sb.Length > 0) return sb.ToString().Trim();
                }
            }

            foreach (var prop in new[] { "text", "reply", "response", "result", "content" })
            {
                if (root.TryGetProperty(prop, out var el) && el.ValueKind == JsonValueKind.String)
                    return el.GetString()?.Trim();
            }
        }
        catch
        {
            return rawJson.Trim();
        }
        return null;
    }

    public static List<string>? ParseJsonStringArraySafe(string? rawText, int expectedCount)
    {
        if (string.IsNullOrWhiteSpace(rawText)) return null;

        var stripped = ThinkTagRegex().Replace(rawText, "").Trim();
        var cleaned = MarkdownFenceRegex().Replace(stripped, "").Trim();

        // Tìm mảng JSON hợp lệ khớp độ dài (thử từ dấu '[' đầu tiên hoặc các dấu '[' kế tiếp)
        var end = cleaned.LastIndexOf(']');
        if (end < 0) return null;

        var searchFrom = 0;
        while (searchFrom < end)
        {
            var start = cleaned.IndexOf('[', searchFrom);
            if (start < 0 || start >= end) break;
            var slice = cleaned[start..(end + 1)];
            try
            {
                using var doc = JsonDocument.Parse(slice);
                if (doc.RootElement.ValueKind == JsonValueKind.Array &&
                    doc.RootElement.GetArrayLength() == expectedCount)
                {
                    var list = new List<string>(expectedCount);
                    foreach (var el in doc.RootElement.EnumerateArray())
                    {
                        list.Add(el.ValueKind == JsonValueKind.String
                            ? el.GetString() ?? ""
                            : el.ToString());
                    }
                    return list;
                }
            }
            catch (Exception ex)
            {
                // Thử dấu '[' kế tiếp nếu có dấu '[' nằm trong lời dẫn
                Console.Error.WriteLine($"[MiniSSO] JSON array slice parse retry ({ex.GetType().Name})");
            }
            searchFrom = start + 1;
        }

        return null;
    }
}
