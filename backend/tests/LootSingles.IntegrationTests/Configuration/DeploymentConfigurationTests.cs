namespace LootSingles.IntegrationTests.Configuration;

/// <summary>
/// 019 T023 / T028 / T039, research.md §16. Text assertions over the deployment workflows, following
/// the precedent set by <see cref="DatabaseConfigurationTests"/>.
///
/// These cover three concerns, deliberately narrow. An earlier plan listed nine assertions; the ones
/// dropped asserted that YAML written the same day said what it said, which is tautological when
/// written and earns its keep only on a later careless edit. What is kept guards something that
/// either sits on the no-compromise list or fails silently: a missing concurrency group is invisible
/// until two merges land a minute apart, a default on the production commit input hollows out the
/// approval gate without breaking anything a runtime test would notice, and a `0.0.0.0` rule opens
/// the database to every Azure tenant while everything still works.
/// </summary>
public sealed class DeploymentConfigurationTests
{
    [Fact]
    public void Stage_deploy_workflow_serialises_its_runs()
    {
        var workflow = ReadWorkflow("deploy-stage.yml");

        Assert.Contains("concurrency:", workflow, StringComparison.Ordinal);
        Assert.Contains("group: deploy-stage", workflow, StringComparison.Ordinal);
        Assert.Contains("cancel-in-progress: false", workflow, StringComparison.Ordinal);
    }

    [Fact]
    public void Stage_deploy_workflow_reuses_the_quality_gate()
    {
        var workflow = ReadWorkflow("deploy-stage.yml");

        // The gate runs against the merge commit, which no pull request ever tested.
        Assert.Contains(
            "./.github/workflows/pr-quality-gate.yml",
            workflow,
            StringComparison.Ordinal
        );
    }

    [Fact]
    public void Production_deploy_workflow_requires_a_named_commit()
    {
        var workflow = ReadWorkflow("deploy-production.yml");

        // The whole promotion design rests on this. A job carrying `environment:` does not start
        // until a reviewer approves, so anything resolved inside it is resolved AFTER approval —
        // meaning the approver would be agreeing to a lookup, not to an image. A required input with
        // no default is a literal value, fixed when the run starts, that a merge to main cannot
        // change while the run waits (FR-013, SC-004).
        Assert.Contains("required: true", workflow, StringComparison.Ordinal);
        Assert.DoesNotContain("default:", workflow, StringComparison.Ordinal);

        // And the approver has to be able to see it: job names render in the run's job list, which
        // is the panel the "Review deployments" button sits in.
        Assert.Contains("inputs.commit", workflow, StringComparison.Ordinal);
    }

    [Fact]
    public void Production_deploy_workflow_serialises_its_runs()
    {
        var workflow = ReadWorkflow("deploy-production.yml");

        Assert.Contains("group: deploy-production", workflow, StringComparison.Ordinal);
        Assert.Contains("cancel-in-progress: false", workflow, StringComparison.Ordinal);
    }

    [Fact]
    public void Production_deploy_workflow_is_manual_only_and_gated()
    {
        var workflow = ReadWorkflow("deploy-production.yml");

        // Merging code must never change production (FR-011, SC-003).
        Assert.DoesNotContain("push:", workflow, StringComparison.Ordinal);
        Assert.Contains("workflow_dispatch:", workflow, StringComparison.Ordinal);
        Assert.Contains("environment: production", workflow, StringComparison.Ordinal);
    }

    [Fact]
    public void Production_smoke_test_proves_the_app_reaches_its_database_and_stage_does_not_ask()
    {
        var production = ReadWorkflow("deploy-production.yml");
        var stage = ReadWorkflow("deploy-stage.yml");

        // The deliberate asymmetry, pinned. Production must prove the *application's* identity can
        // read — a successful migration does not, since the migrate job runs as a different identity
        // (FR-024). Stage must not ask, because each call on a paused free-tier database wakes it and
        // bills an hour of a ~55-hour monthly allowance. Without this test the asymmetry looks like
        // an oversight and gets "fixed" into burning the free tier.
        // Asserting the *call*, not the mention: both files discuss the asymmetry in comments, and a
        // check that trips over its own explanation is a check nobody keeps.
        Assert.Contains("check /health/database", production, StringComparison.Ordinal);
        Assert.DoesNotContain("check /health/database", stage, StringComparison.Ordinal);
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

    [Fact]
    public void Production_deploy_workflow_validates_the_commit_and_keeps_it_out_of_the_shell()
    {
        // 019 BR-002 / T053. Two problems with one fix.
        //
        // GitHub expands ${{ }} before the shell parses the line, so expanding a dispatch input
        // inside a `run:` block puts caller-supplied text into a script running in a job that holds
        // id-token: write. deploy-stage.yml already does the equivalent job correctly, passing
        // ${GITHUB_SHA} as a shell variable — production simply did not follow it.
        //
        // And nothing checked the value was a full SHA. `git log` prints short ones, so typing one
        // is the natural mistake; it yields a tag that does not exist, and the failure surfaces as
        // an image-pull error after the migrate job has already been repointed at it.
        var workflow = ReadWorkflow("deploy-production.yml");

        // Every mention of the input below `steps:` must be an `env:` mapping handing it to the
        // shell as a variable. Asserting "appears nowhere" would also forbid that mapping, which is
        // the fix itself — the point is where the expansion happens, not whether the name occurs.
        var steps = workflow[workflow.IndexOf("steps:", StringComparison.Ordinal)..];
        var mentions = steps
            .Split('\n')
            .Where(line => line.Contains("inputs.commit", StringComparison.Ordinal))
            .ToArray();

        Assert.NotEmpty(mentions);
        foreach (var line in mentions)
        {
            Assert.Equal("COMMIT: ${{ inputs.commit }}", line.Trim());
        }

        // The guard itself. Asserting the pattern rather than a step name, because a renamed step
        // should not fail this and a removed guard must.
        Assert.Contains("[0-9a-f]{40}", workflow, StringComparison.Ordinal);

        // The job name is NOT shell, and FR-013 depends on the approver seeing the commit in the
        // panel holding the "Review deployments" button. Hardening the shell must not cost that.
        Assert.Contains(
            "name: Deploy ${{ inputs.commit }} to production",
            workflow,
            StringComparison.Ordinal
        );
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
    public void Stage_build_stamps_a_version_whose_commit_survives_the_user_agent_trim()
    {
        // 020 research.md §11: the commit SHA is what makes the TCGplayer User-Agent version
        // accurate, so it must not sit after a "+", which TcgplayerUserAgent trims.
        var workflow = ReadWorkflow("deploy-stage.yml");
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
        File.ReadAllText(Path.Combine(FindRepositoryRoot(), ".github", "workflows", fileName));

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
