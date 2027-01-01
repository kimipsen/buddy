using System.Net;
using System.Text;
using System.Text.Json;

using buddy.Features.Guardians;
using buddy.Features.Mcp;

using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

using Xunit;

namespace buddy.IntegrationTests.Features.Mcp;

// The paging of KeycloakClientRegistry over a stubbed Admin API: a real realm never holds more than one page of
// users in the tests, so the full-page-then-short-page case is driven here.
public sealed class KeycloakClientRegistryPagingTests
{
    private const int PageSize = 100;

    [Fact]
    public async Task A_full_page_is_followed_by_the_next_and_a_short_page_ends_the_list()
    {
        var requests = new List<string>();
        var registry = CreateRegistry(request => UsersPage(request, requests, total: PageSize + 1));

        var ids = await registry.ListUserIdsAsync(CancellationToken.None);

        Assert.Equal(PageSize + 1, ids.Count);
        Assert.Equal(PageSize + 1, ids.Distinct().Count());
        Assert.Equal(["users?first=0&max=100", "users?first=100&max=100"], requests);
    }

    [Fact]
    public async Task A_short_first_page_ends_the_list_without_a_second_request()
    {
        var requests = new List<string>();
        var registry = CreateRegistry(request => UsersPage(request, requests, total: 3));

        var ids = await registry.ListUserIdsAsync(CancellationToken.None);

        Assert.Equal(3, ids.Count);
        Assert.Equal(["users?first=0&max=100"], requests);
    }

    [Fact]
    public async Task Exact_multiples_of_the_page_size_end_on_an_empty_page()
    {
        var requests = new List<string>();
        var registry = CreateRegistry(request => UsersPage(request, requests, total: PageSize));

        var ids = await registry.ListUserIdsAsync(CancellationToken.None);

        Assert.Equal(PageSize, ids.Count);
        Assert.Equal(["users?first=0&max=100", "users?first=100&max=100"], requests);
    }

    private static HttpResponseMessage UsersPage(HttpRequestMessage request, List<string> requests, int total)
    {
        var path = request.RequestUri!.PathAndQuery;
        if (path.Contains("/openid-connect/token", StringComparison.Ordinal))
        {
            return Json("""{"access_token":"t"}""");
        }

        var query = path[(path.LastIndexOf('/') + 1)..];
        requests.Add(query);

        var values = System.Web.HttpUtility.ParseQueryString(request.RequestUri.Query);
        var first = int.Parse(values["first"]!, System.Globalization.CultureInfo.InvariantCulture);
        var max = int.Parse(values["max"]!, System.Globalization.CultureInfo.InvariantCulture);
        var count = Math.Clamp(total - first, 0, max);

        var page = Enumerable.Range(first, count).Select(n => new { id = $"user-{n}" });
        return Json(JsonSerializer.Serialize(page));
    }

    private static HttpResponseMessage Json(string body) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(body, Encoding.UTF8, "application/json")
    };

    private static KeycloakClientRegistry CreateRegistry(Func<HttpRequestMessage, HttpResponseMessage> respond)
    {
        var admin = new KeycloakAdminOptions
        {
            Realm = "buddy",
            TokenEndpoint = "http://keycloak.test/realms/buddy/protocol/openid-connect/token",
            AdminBaseUrl = "http://keycloak.test/admin/realms/buddy",
            ClientId = "buddy-admin-cli",
            ClientSecret = "secret"
        };

        return new KeycloakClientRegistry(new HttpClient(new StubHandler(respond)), new FixedOptions(admin), NullLogger<KeycloakClientRegistry>.Instance);
    }

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => Task.FromResult(respond(request));
    }

    private sealed class FixedOptions(KeycloakAdminOptions value) : IOptionsMonitor<KeycloakAdminOptions>
    {
        public KeycloakAdminOptions CurrentValue => value;

        public KeycloakAdminOptions Get(string? name) => value;

        public IDisposable? OnChange(Action<KeycloakAdminOptions, string?> listener) => null;
    }
}
