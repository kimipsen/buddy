using System.Globalization;

using Npgsql;

namespace buddy.IntegrationTests.Fixtures;

// The "external infrastructure" mode of BuddyApiFixture: instead of starting Postgres, Keycloak and
// Mailpit in Testcontainers (about 44 s of a 51 s mutant, see docs/backend/analysis/mutation-testing-strategy.md),
// the fixture uses containers that mutation/infra.sh started once, and isolates itself inside them with
// its own database and its own realm. It is on only when all four variables are set; none set is the
// normal mode, a partial set is a configuration error.
public sealed record ExternalInfraSettings(
    string PostgresAdminConnectionString,
    string KeycloakBaseUrl,
    string MailpitHttpUrl,
    string MailpitSmtpHost,
    int MailpitSmtpPort,
    string DatabaseName,
    string RealmName,
    string AdminClientId)
{
    public const string PostgresVariable = "BUDDY_TEST_INFRA_POSTGRES";
    public const string KeycloakVariable = "BUDDY_TEST_INFRA_KEYCLOAK";
    public const string MailpitHttpVariable = "BUDDY_TEST_INFRA_MAILPIT_HTTP";
    public const string MailpitSmtpVariable = "BUDDY_TEST_INFRA_MAILPIT_SMTP";

    // Each test process hosts its own Marten pools; the shared Postgres has a fixed max_connections.
    public const int MaximumPoolSize = 10;

    private static readonly string[] Variables = [PostgresVariable, KeycloakVariable, MailpitHttpVariable, MailpitSmtpVariable];

    // The connection string the API host uses: the generated database, with a capped pool.
    public string DatabaseConnectionString
    {
        get
        {
            var builder = new NpgsqlConnectionStringBuilder(PostgresAdminConnectionString)
            {
                Database = DatabaseName,
                MaxPoolSize = MaximumPoolSize
            };
            return builder.ConnectionString;
        }
    }

    // Null: normal mode. Settings: external mode. Throws when only some of the variables are set.
    // `suffix` is the unique part of the generated names (12 lowercase hex characters); tests pass a fixed one.
    public static ExternalInfraSettings? Parse(Func<string, string?> getVariable, string? suffix = null)
    {
        var values = Variables.ToDictionary(name => name, name => getVariable(name));
        var missing = Variables.Where(name => string.IsNullOrWhiteSpace(values[name])).ToArray();

        if (missing.Length == Variables.Length)
        {
            return null;
        }

        if (missing.Length > 0)
        {
            throw new InvalidOperationException(
                $"External test infrastructure needs all of {string.Join(", ", Variables)}; missing: {string.Join(", ", missing)}.");
        }

        var smtp = values[MailpitSmtpVariable]!.Trim();
        var separator = smtp.LastIndexOf(':');
        if (separator <= 0 || !int.TryParse(smtp[(separator + 1)..], NumberStyles.None, CultureInfo.InvariantCulture, out var smtpPort) || smtpPort is < 1 or > 65535)
        {
            throw new InvalidOperationException($"{MailpitSmtpVariable} must be host:port, got '{smtp}'.");
        }

        suffix ??= Guid.NewGuid().ToString("N")[..12];
        if (suffix.Length == 0 || !suffix.All(c => c is (>= '0' and <= '9') or (>= 'a' and <= 'f')))
        {
            throw new ArgumentException("The suffix must be lowercase hex.", nameof(suffix));
        }

        return new ExternalInfraSettings(
            PostgresAdminConnectionString: values[PostgresVariable]!.Trim(),
            KeycloakBaseUrl: values[KeycloakVariable]!.Trim().TrimEnd('/'),
            MailpitHttpUrl: values[MailpitHttpVariable]!.Trim().TrimEnd('/'),
            MailpitSmtpHost: smtp[..separator],
            MailpitSmtpPort: smtpPort,
            DatabaseName: $"buddy_test_{suffix}",
            RealmName: $"buddy-test-{suffix}",
            AdminClientId: $"buddy-admin-cli-{suffix}");
    }
}
