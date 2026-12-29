using Npgsql;

using Xunit;

namespace buddy.IntegrationTests.Fixtures;

// No Docker: the configuration step of the external-infrastructure mode is a pure function.
public sealed class ExternalInfraSettingsTests
{
    private const string Suffix = "0123456789ab";

    private static readonly Dictionary<string, string?> All = new()
    {
        [ExternalInfraSettings.PostgresVariable] = "Host=localhost;Port=5432;Username=postgres;Password=pw;Database=postgres",
        [ExternalInfraSettings.KeycloakVariable] = "http://localhost:18080/",
        [ExternalInfraSettings.MailpitHttpVariable] = "http://localhost:18025/",
        [ExternalInfraSettings.MailpitSmtpVariable] = "localhost:11025"
    };

    private static ExternalInfraSettings? Parse(Dictionary<string, string?> env, string? suffix = Suffix) =>
        ExternalInfraSettings.Parse(name => env.GetValueOrDefault(name), suffix);

    [Fact]
    public void No_variables_means_the_normal_container_mode()
    {
        Assert.Null(Parse([]));
    }

    [Fact]
    public void Blank_variables_count_as_unset()
    {
        Assert.Null(Parse(All.ToDictionary(pair => pair.Key, _ => (string?)"  ")));
    }

    [Fact]
    public void All_four_variables_give_external_mode_with_names_from_the_suffix()
    {
        var settings = Parse(All);

        Assert.NotNull(settings);
        Assert.Equal("http://localhost:18080", settings.KeycloakBaseUrl);
        Assert.Equal("http://localhost:18025", settings.MailpitHttpUrl);
        Assert.Equal("localhost", settings.MailpitSmtpHost);
        Assert.Equal(11025, settings.MailpitSmtpPort);
        Assert.Equal("buddy_test_0123456789ab", settings.DatabaseName);
        Assert.Equal("buddy-test-0123456789ab", settings.RealmName);
        Assert.Equal("buddy-admin-cli-0123456789ab", settings.AdminClientId);
    }

    [Theory]
    [InlineData(ExternalInfraSettings.PostgresVariable)]
    [InlineData(ExternalInfraSettings.KeycloakVariable)]
    [InlineData(ExternalInfraSettings.MailpitHttpVariable)]
    [InlineData(ExternalInfraSettings.MailpitSmtpVariable)]
    public void A_partial_set_throws_and_names_what_is_missing(string left)
    {
        var env = new Dictionary<string, string?>(All);
        env.Remove(left);

        var error = Assert.Throws<InvalidOperationException>(() => Parse(env));

        Assert.Contains($"missing: {left}", error.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("localhost")]
    [InlineData("localhost:")]
    [InlineData(":1025")]
    [InlineData("localhost:abc")]
    [InlineData("localhost:0")]
    [InlineData("localhost:70000")]
    public void A_bad_smtp_address_throws(string smtp)
    {
        var env = new Dictionary<string, string?>(All) { [ExternalInfraSettings.MailpitSmtpVariable] = smtp };

        Assert.Throws<InvalidOperationException>(() => Parse(env));
    }

    [Fact]
    public void Generated_names_are_unique_and_valid_identifiers()
    {
        var names = Enumerable.Range(0, 50)
            .Select(_ => Parse(All, suffix: null)!)
            .ToArray();

        Assert.Equal(50, names.Select(n => n.DatabaseName).Distinct().Count());
        Assert.Equal(50, names.Select(n => n.RealmName).Distinct().Count());
        Assert.All(names, n =>
        {
            Assert.Matches("^buddy_test_[0-9a-f]{12}$", n.DatabaseName);
            Assert.Matches("^buddy-test-[0-9a-f]{12}$", n.RealmName);
            Assert.Matches("^buddy-admin-cli-[0-9a-f]{12}$", n.AdminClientId);
        });
    }

    [Fact]
    public void A_suffix_that_is_not_lowercase_hex_is_refused()
    {
        Assert.Throws<ArgumentException>(() => Parse(All, "x; DROP"));
    }

    [Fact]
    public void The_database_connection_string_targets_the_generated_database_with_a_capped_pool()
    {
        var builder = new NpgsqlConnectionStringBuilder(Parse(All)!.DatabaseConnectionString);

        Assert.Equal("buddy_test_0123456789ab", builder.Database);
        Assert.Equal(ExternalInfraSettings.MaximumPoolSize, builder.MaxPoolSize);
        Assert.Equal("postgres", builder.Username);
    }
}
