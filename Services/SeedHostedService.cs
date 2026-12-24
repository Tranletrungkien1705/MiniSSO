using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;

namespace MiniSSO.Services;

/// <summary>
/// Chạy khởi tạo &amp; seed DB dưới nền để Kestrel lắng nghe ngay và /healthz trả 200 OK tức thì.
/// </summary>
public sealed class SeedHostedService(IServiceScopeFactory scopeFactory, ILogger<SeedHostedService> log) : BackgroundService
{
    private readonly TaskCompletionSource _ready = new(TaskCreationOptions.RunContinuationsAsynchronously);
    public Task ReadyTask => _ready.Task;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await using var startupLock = await VinaCore.Core.Data.VinaSafeMigrator.LockStartupAsync(db.Database.GetConnectionString() ?? string.Empty, "minisso", stoppingToken);
            await Seeder.SeedAsync(db, stoppingToken);
            var keys = scope.ServiceProvider.GetRequiredService<SigningKeyStore>();
            await keys.EnsureLoadedAsync(db, stoppingToken);
            _ready.TrySetResult();
            log.LogInformation("MiniSSO background database seeding & signing key initialization completed.");
        }
        catch (Exception ex)
        {
            _ready.TrySetException(ex);
            log.LogError(ex, "MiniSSO background seeding failed.");
        }
    }
}
