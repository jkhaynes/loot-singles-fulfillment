namespace LootSingles.IntegrationTests.Configuration;

/// <summary>
/// 019 T023 / T028 / T039, research.md §16. Text assertions over the deployment workflows, following
/// the precedent set by <see cref="DatabaseConfigurationTests"/>.
///
/// These cover three concerns, deliberately narrow. An earlier plan listed nine assertions; the ones
/// dropped asserted that YAML written the same day said what it said, which is tautological when
/// written and earns its keep only on a later careless edit. What is kept guards something that
/// either sits on the no-compromise list or fails silently: a missing concurrency group is invisible
/// until two merges land a minute apart, a missing branch guard lets the manual button ship unmerged
/// code without breaking anything a runtime test would notice, and a `0.0.0.0` rule opens
/// the database to every Azure tenant while everything still works.
/// </summary>
public sealed class DeploymentConfigurationTests
{
    [Fact]
    public void Production_is_the_only_deployment()
    {
        // Product Owner decision, 2026-12-23: stage is retired (019 FR-005).
        var workflows = Path.Combine(FindRepositoryRoot(), ".github", "workflows");
        var deployments = Directory
            .EnumerateFiles(workflows, "deploy-*.yml")
            .Select(Path.GetFileName);

        Assert.Equal(["deploy-production.yml"], deployments);
    }

    [Fact]
    public void Production_deploy_workflow_runs_on_a_merge_to_main_and_only_from_main()
    {
        var workflow = ReadWorkflow("deploy-production.yml");

        Assert.Contains(
            "  push:\n    branches:\n      - main\n",
            workflow,
            StringComparison.Ordinal
        );
        Assert.Contains("environment: production", workflow, StringComparison.Ordinal);

        // workflow_dispatch offers every branch. Without this guard the button could ship unmerged
        // code to the shop (FR-011).
        Assert.Contains("if: github.ref == 'refs/heads/main'", workflow, StringComparison.Ordinal);
    }

    [Fact]
    public void Only_documentation_is_exempt_from_starting_a_production_deploy()
    {
        var lines = ReadWorkflow("deploy-production.yml").Split('\n');

        var ignored = lines
            .SkipWhile(line => line != "    paths-ignore:")
            .Skip(1)
            .TakeWhile(line => line.StartsWith("      - ", StringComparison.Ordinal))
            .Select(line => line.Trim()[2..].Trim('"'));

        // The whole list, because adding a path here silently stops real changes from reaching the
        // shop: the merge succeeds, no run appears, and nothing reports a failure (FR-008).
        Assert.Equal(["**/*.md", "docs/**", "specs/**"], ignored);
    }

    [Fact]
    public void Production_deploy_workflow_passes_the_quality_gate_before_it_builds_or_deploys()
    {
        var workflow = ReadWorkflow("deploy-production.yml");

        // The gate runs against the merge commit, which no pull request ever tested. With no stage
        // and no approval it is the last thing between a bad merge and the shop (FR-010).
        Assert.Contains(
            "./.github/workflows/pr-quality-gate.yml",
            workflow,
            StringComparison.Ordinal
        );
        Assert.Contains("needs: quality-gate", workflow, StringComparison.Ordinal);
        Assert.Contains("needs: build", workflow, StringComparison.Ordinal);
    }

    [Fact]
    public void Production_deploy_workflow_serialises_its_runs()
    {
        var workflow = ReadWorkflow("deploy-production.yml");

        Assert.Contains("group: deploy-production", workflow, StringComparison.Ordinal);
        Assert.Contains("cancel-in-progress: false", workflow, StringComparison.Ordinal);
    }

    [Fact]
    public void Production_smoke_test_proves_the_app_reaches_its_database()
    {
        var workflow = ReadWorkflow("deploy-production.yml");

        // Production must prove the *application's* identity can read: a successful migration does
        // not, since the migrate job runs as a different identity (FR-024). Asserting the *call*,
        // not the mention, so a comment cannot satisfy it.
        Assert.Contains("check /health/database 200", workflow, StringComparison.Ordinal);
    }

    [Fact]
    public void No_tracked_file_permits_every_address_to_reach_the_database()
    {
        // FR-020. A `0.0.0.0` SQL firewall rule is labelled "Allow Azure services" and sounds
        // harmless; it admits every other Azure customer's resources to a database holding customer
        // names and addresses. This is a guard rather than a Red → Green pair: it passes when written
        // and exists to fail on a later careless edit.
        //
        // Committed credentials are NOT checked here. pr-quality-gate.yml already greps tracked files
        // for credential-bearing assignments, and DatabaseConfigurationTests already asserts that
        // step exists — a second check would be duplication, not defence (SC-009).
        var root = FindRepositoryRoot();
        var offenders = Directory
            .EnumerateFiles(root, "*", SearchOption.AllDirectories)
            .Where(path => !IsIgnored(path, root))
            // This file necessarily contains the pattern it searches for, so it excludes itself.
            .Where(path =>
                !Path.GetFileName(path)
                    .Equals(nameof(DeploymentConfigurationTests) + ".cs", StringComparison.Ordinal)
            )
            .Where(path => File.ReadAllText(path).Contains("0.0.0.0", StringComparison.Ordinal))
            .Select(path => Path.GetRelativePath(root, path))
            .ToArray();

        Assert.Empty(offenders);
    }

    private static bool IsIgnored(string path, string root)
    {
        var relative = Path.GetRelativePath(root, path).Replace('\\', '/');
        string[] skip =
        [
            ".git/",
            "node_modules/",
            "/bin/",
            "/obj/",
            "TestResults/",
            "playwright-report/",
            "test-results/",
        ];
        if (skip.Any(segment => ("/" + relative).Contains(segment, StringComparison.Ordinal)))
        {
            return true;
        }

        // Configuration only. Markdown is deliberately excluded: the risk this guards against is a
        // configuration file that permits every address, not a document explaining why you must not
        // write one — and this repository's runbook and research notes discuss that rule at length.
        // A check that trips over its own documentation gets deleted rather than heeded.
        string[] extensions = [".cs", ".yml", ".yaml", ".json", ".ps1", ".sh", ".csproj"];
        return !extensions.Contains(Path.GetExtension(relative), StringComparer.OrdinalIgnoreCase)
            && Path.GetFileName(relative) != "Dockerfile";
    }

    // 020 T050 / FR-023. The quality gate's credential scan must also catch the TCGplayer secrets.
    // The scan is the `credential_pattern` line in pr-quality-gate.yml; these tests read THAT line
    // (translating the two shell-only bits to .NET), so the workflow and the tests cannot drift.
    // Names and sample values are built in pieces, as in commit ff87871, so this file does not trip
    // the very scan it tests.
    [Theory]
    [InlineData("Private" + "Key", "\"{0}\": \"abc123def456ghi789jkl\"")]
    [InlineData("Private" + "Key", "{0} = \"abc123def456ghi789jkl\";")]
    [InlineData("client" + "_secret", "{0}: \"abc123def456ghi789jkl\"")]
    [InlineData("X-Tcg-" + "Access-Token", "\"{0}\", \"abc123def456ghi789jkl\"")]
    [InlineData("X-Tcg-" + "Access-Token", "{0}: \"abc123def456ghi789jkl\"")]
    [InlineData("X-Tcg-" + "Access-Token", "curl -H \"{0}: abc123def456ghi789jkl\"")]
    [InlineData("X-Tcg-" + "Access-Token", "{0}: abc123def456ghi789jkl")]
    [InlineData("client" + "_secret", "\"grant_type=x&{0}=abc123def456ghi789jkl\"")]
    [InlineData("Tcgplayer__Private" + "Key", "{0}=abc123def456ghi789jkl")]
    [InlineData("Private" + "Key", "{0}: abc123def456ghi789jkl")]
    [InlineData("Gateway" + "Key", "\"{0}\": \"abc123def456ghi789jkl\"")]
    [InlineData("Gateway" + "Key", "{0} = \"abc123def456ghi789jkl\";")]
    [InlineData("Tcgplayer__Gateway" + "Key", "{0}=abc123def456ghi789jkl")]
    [InlineData("Gateway" + "Key", "{0}: abc123def456ghi789jkl")]
    public void Credential_scan_catches_a_tcgplayer_secret_value_assignment(
        string name,
        string template
    )
    {
        var line = string.Format(template, name);

        Assert.Matches(ReadCredentialScan(), line);
    }

    [Theory]
    [InlineData("Private" + "Key", "the {0} secret is read from configuration")]
    [InlineData("Private" + "Key", "{0} = section[nameof(PrivateKey)],")]
    [InlineData("client" + "_secret", "grant_type=client_credentials&{0}={{PrivateKey}}")]
    [InlineData("Private" + "Key", "$env:Tcgplayer__{0} = $secret")]
    [InlineData("X-Tcg-" + "Access-Token", "send {0}: <token>")]
    [InlineData("Gateway" + "Key", "{0} = section[nameof(GatewayKey)],")]
    [InlineData("Gateway" + "Key", "$env:Tcgplayer__{0} = $secret")]
    public void Credential_scan_ignores_prose_and_interpolated_references(
        string name,
        string template
    )
    {
        var line = string.Format(template, name);

        Assert.DoesNotMatch(ReadCredentialScan(), line);
    }

    [Fact]
    public void No_tracked_file_contains_a_tcgplayer_secret_value_assignment()
    {
        var root = FindRepositoryRoot();
        var scan = ReadCredentialScan();
        string[] scanned = [".json", ".md", ".yml", ".yaml", ".cs"];
        var offenders = Directory
            .EnumerateFiles(root, "*", SearchOption.AllDirectories)
            .Where(path => !IsIgnored(path, root))
            .Where(path =>
                scanned.Contains(Path.GetExtension(path), StringComparer.OrdinalIgnoreCase)
                || Path.GetFileName(path) == "Dockerfile"
            )
            .Where(path => File.ReadLines(path).Any(line => scan.IsMatch(line)))
            .Select(path => Path.GetRelativePath(root, path))
            .ToArray();

        Assert.Empty(offenders);
    }

    [Fact]
    public void Production_build_stamps_a_version_whose_commit_survives_the_user_agent_trim()
    {
        // 020 research.md §11: the commit SHA is what makes the TCGplayer User-Agent version
        // accurate, so it must not sit after a "+", which TcgplayerUserAgent trims.
        var workflow = ReadWorkflow("deploy-production.yml");
        var line = workflow
            .Split('\n')
            .Single(l => l.Contains("echo \"version=", StringComparison.Ordinal));
        var start = line.IndexOf("version=", StringComparison.Ordinal) + "version=".Length;
        var version = line[start..line.IndexOf('"', start)]
            .Replace("${GITHUB_SHA::7}", "abc1234", StringComparison.Ordinal);

        Assert.Contains(
            "abc1234",
            LootSingles.Infrastructure.Tcgplayer.TcgplayerUserAgent.For(version),
            StringComparison.Ordinal
        );
    }

    // 022 T018 / FR-006. TCGplayer's own keys are retired from this app: no checked-in configuration
    // sets them, and nothing can point the app at TCGplayer around the gateway. Only the gateway's
    // address (not secret) is checked in. Setting names are built in pieces so this file does not
    // trip the credential scan it tests.
    [Fact]
    public void No_checked_in_configuration_sets_a_retired_or_secret_tcgplayer_setting()
    {
        string[] names =
        [
            "Public" + "Key",
            "Private" + "Key",
            "Access" + "Token",
            "Base" + "Url",
            "CallsPer" + "Minute",
            "Gateway" + "Key",
        ];
        var root = FindRepositoryRoot();
        var offenders = Directory
            .EnumerateFiles(root, "*", SearchOption.AllDirectories)
            .Where(path => !IsIgnored(path, root))
            .Where(path => !path.EndsWith(".cs", StringComparison.OrdinalIgnoreCase))
            // Spec history (e.g. the 020 one-time store-authorization script) is not app configuration.
            .Where(path =>
                !Path.GetRelativePath(root, path)
                    .Replace('\\', '/')
                    .StartsWith("specs/", StringComparison.Ordinal)
            )
            .Where(path =>
            {
                var text = File.ReadAllText(path);
                return names.Any(name =>
                    text.Contains("Tcgplayer:" + name, StringComparison.Ordinal)
                    || text.Contains("Tcgplayer__" + name, StringComparison.Ordinal)
                    || System.Text.RegularExpressions.Regex.IsMatch(
                        text,
                        @"""Tcgplayer""\s*:\s*\{[^}]*""" + name + @"""\s*:"
                    )
                );
            })
            .Select(path => Path.GetRelativePath(root, path))
            .ToArray();

        Assert.Empty(offenders);
    }

    [Fact]
    public void Appsettings_sets_the_gateway_address_to_an_https_url()
    {
        var path = Path.Combine(
            FindRepositoryRoot(),
            "backend",
            "src",
            "LootSingles.Api",
            "appsettings.json"
        );
        using var document = System.Text.Json.JsonDocument.Parse(File.ReadAllText(path));

        var url = document
            .RootElement.GetProperty("Tcgplayer")
            .GetProperty("GatewayUrl")
            .GetString();

        Assert.True(Uri.TryCreate(url, UriKind.Absolute, out var uri));
        Assert.Equal(Uri.UriSchemeHttps, uri!.Scheme);
    }

    private static System.Text.RegularExpressions.Regex ReadCredentialScan()
    {
        var workflow = ReadWorkflow("pr-quality-gate.yml");
        var line = workflow
            .Split('\n')
            .Single(l => l.Contains("credential_pattern='", StringComparison.Ordinal));
        var pattern = line[(line.IndexOf('\'') + 1)..line.LastIndexOf('\'')]
            .Replace("''", string.Empty, StringComparison.Ordinal)
            .Replace("[[:space:]]", @"\s", StringComparison.Ordinal);
        return new System.Text.RegularExpressions.Regex(pattern);
    }

    private static string ReadWorkflow(string fileName) =>
        File.ReadAllText(Path.Combine(FindRepositoryRoot(), ".github", "workflows", fileName))
            .ReplaceLineEndings("\n");

    private static string FindRepositoryRoot()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !Directory.Exists(Path.Combine(directory.FullName, ".git")))
        {
            directory = directory.Parent;
        }

        return directory?.FullName
            ?? throw new DirectoryNotFoundException("Repository root not found.");
    }
}
