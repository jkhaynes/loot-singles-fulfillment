using System.Net;
using System.Net.Http.Headers;
using System.Runtime.CompilerServices;
using LootSingles.Api.Controllers;
using LootSingles.Application.Import;
using LootSingles.Domain.Orders;
using LootSingles.Infrastructure.Persistence;
using LootSingles.IntegrationTests.Auth;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace LootSingles.IntegrationTests.ImportUi;

public sealed class ImportsControllerValidationTests
{
    [Fact]
    public async Task MissingMultipleWrongNamedAndMalformedFilesReturn400WithoutProcessing()
    {
        await using var rootFactory = new AuthWebApplicationFactory();
        await using var factory = rootFactory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(ConfigureSpy)
        );
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        var spy = factory.Services.GetRequiredService<CountingImportService>();

        using var emptyForm = new MultipartFormDataContent();
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.PostAsync("/api/imports", emptyForm)).StatusCode
        );

        using var multipleForm = ImportUiTestSupport.FileForm([1]);
        var secondFile = new ByteArrayContent([2]);
        secondFile.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        multipleForm.Add(secondFile, "file", "second.pdf");
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.PostAsync("/api/imports", multipleForm)).StatusCode
        );

        using var wrongNameForm = ImportUiTestSupport.FileForm([1], name: "document");
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.PostAsync("/api/imports", wrongNameForm)).StatusCode
        );

        using var malformedRequest = new HttpRequestMessage(HttpMethod.Post, "/api/imports");
        malformedRequest.Content = new ByteArrayContent("not multipart framing"u8.ToArray());
        malformedRequest.Content.Headers.ContentType = MediaTypeHeaderValue.Parse(
            "multipart/form-data; boundary=broken"
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.SendAsync(malformedRequest)).StatusCode
        );

        Assert.Equal(0, spy.InvocationCount);
        await AssertNoOrdersAsync(factory.Services);
    }

    [Fact]
    public async Task NonPdfAndFileOver25MiBAreRejectedWithoutProcessing()
    {
        await using var rootFactory = new AuthWebApplicationFactory();
        await using var factory = rootFactory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(ConfigureSpy)
        );
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        var spy = factory.Services.GetRequiredService<CountingImportService>();

        using var textFileForm = ImportUiTestSupport.FileForm([1], "text/plain");
        Assert.Equal(
            HttpStatusCode.UnsupportedMediaType,
            (await client.PostAsync("/api/imports", textFileForm)).StatusCode
        );

        using var oversizedForm = ImportUiTestSupport.FileForm(
            new byte[ImportsController.MaximumFileBytes + 1]
        );
        Assert.Equal(
            HttpStatusCode.RequestEntityTooLarge,
            (await client.PostAsync("/api/imports", oversizedForm)).StatusCode
        );

        Assert.Equal(0, spy.InvocationCount);
        await AssertNoOrdersAsync(factory.Services);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("unknown")]
    [InlineData("0")]
    public async Task AnUploadWithoutOneOfTheTwoTypesIsRefusedAndCreatesNothing(string? type)
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        using var form = ImportUiTestSupport.FileForm(
            await ReadFixtureAsync("valid-multi-order-batch.pdf"),
            fulfillmentType: type
        );

        var response = await client.PostAsync("/api/imports", form);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(
            "in-store pickups or shipping orders",
            await response.Content.ReadAsStringAsync()
        );
        await AssertNoOrdersAsync(factory.Services);
    }

    [Theory]
    [InlineData("inStorePickup", FulfillmentType.InStorePickup)]
    [InlineData("shipping", FulfillmentType.Shipping)]
    public async Task EveryOrderInAnUploadGetsTheChosenTypeAndNoOrderTime(
        string type,
        FulfillmentType expected
    )
    {
        await using var factory = new AuthWebApplicationFactory();
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        using var form = ImportUiTestSupport.FileForm(
            await ReadFixtureAsync("valid-multi-order-batch.pdf"),
            fulfillmentType: type
        );

        var response = await client.PostAsync("/api/imports", form);
        await response.Content.ReadAsStringAsync();

        using var scope = factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        var orders = await context.Orders.ToListAsync();
        Assert.NotEmpty(orders);
        Assert.All(
            orders,
            order =>
            {
                Assert.Equal(expected, order.FulfillmentType);
                Assert.Null(order.OrderedAt);
            }
        );
    }

    private static Task<byte[]> ReadFixtureAsync(string name) =>
        File.ReadAllBytesAsync(
            Path.Combine(AppContext.BaseDirectory, "Fixtures", "PackingSlips", name)
        );

    [Fact]
    public async Task FileExactlyAt25MiBBoundaryReachesImportProcessing()
    {
        await using var rootFactory = new AuthWebApplicationFactory();
        await using var factory = rootFactory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(ConfigureSpy)
        );
        using var client = await ImportUiTestSupport.LoginAsync(factory);
        var spy = factory.Services.GetRequiredService<CountingImportService>();
        using var boundaryForm = ImportUiTestSupport.FileForm(
            new byte[ImportsController.MaximumFileBytes]
        );

        var response = await client.PostAsync("/api/imports", boundaryForm);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(1, spy.InvocationCount);
    }

    private static void ConfigureSpy(IServiceCollection services)
    {
        services.RemoveAll<IPackingSlipImportService>();
        services.AddSingleton<CountingImportService>();
        services.AddSingleton<IPackingSlipImportService>(provider =>
            provider.GetRequiredService<CountingImportService>()
        );
    }

    private static async Task AssertNoOrdersAsync(IServiceProvider services)
    {
        using var scope = services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LootSinglesDbContext>();
        Assert.False(await context.Orders.AnyAsync());
    }

    private sealed class CountingImportService : IPackingSlipImportService
    {
        private int _invocationCount;

        public int InvocationCount => _invocationCount;

        public async IAsyncEnumerable<ImportProgressUpdate> ImportAsync(
            Stream packingSlipPdf,
            FulfillmentType fulfillmentType,
            [EnumeratorCancellation] CancellationToken cancellationToken = default
        )
        {
            Interlocked.Increment(ref _invocationCount);
            await Task.Yield();
            yield return new ImportProgressUpdate(
                0,
                0,
                0,
                0,
                true,
                new ImportAttempt { StartedAt = DateTimeOffset.UtcNow }
            );
        }
    }
}
