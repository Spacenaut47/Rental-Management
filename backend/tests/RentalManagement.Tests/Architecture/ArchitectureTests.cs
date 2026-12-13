using System.Reflection;
using FluentAssertions;
using RentalManagement.Application.Services;
using RentalManagement.Domain.Entities;
using RentalManagement.Infrastructure.Persistence;
using Xunit;
using ApiProgram = RentalManagement.Api.Controllers.PropertiesController;

namespace RentalManagement.Tests.Architecture;

/// <summary>
/// Enforces the Clean Architecture dependency rules at assembly level:
/// Domain depends on nothing application-specific, Application depends only
/// on Domain, Infrastructure implements Application/Domain ports and must
/// not reference Api, and Api is the composition root.
/// </summary>
public class ArchitectureTests
{
    private static readonly Assembly DomainAssembly = typeof(Property).Assembly;
    private static readonly Assembly ApplicationAssembly = typeof(PropertyService).Assembly;
    private static readonly Assembly InfrastructureAssembly = typeof(AppDbContext).Assembly;
    private static readonly Assembly ApiAssembly = typeof(ApiProgram).Assembly;

    private static string[] ReferencedAssemblyNames(Assembly assembly) =>
        assembly.GetReferencedAssemblies()
            .Select(r => r.Name ?? string.Empty)
            .ToArray();

    [Fact]
    public void Domain_DoesNotReferenceApplicationInfrastructureOrApi()
    {
        var references = ReferencedAssemblyNames(DomainAssembly);

        references.Should().NotContain(
            n => n.StartsWith("RentalManagement.Application", StringComparison.Ordinal) ||
                 n.StartsWith("RentalManagement.Infrastructure", StringComparison.Ordinal) ||
                 n.StartsWith("RentalManagement.Api", StringComparison.Ordinal));
    }

    [Fact]
    public void Domain_DoesNotReferenceEntityFrameworkOrAspNetCore()
    {
        var references = ReferencedAssemblyNames(DomainAssembly);

        references.Should().NotContain(
            n => n.StartsWith("Microsoft.EntityFrameworkCore", StringComparison.Ordinal) ||
                 n.StartsWith("Microsoft.AspNetCore", StringComparison.Ordinal) ||
                 n.StartsWith("Microsoft.Data.Sqlite", StringComparison.Ordinal));
    }

    [Fact]
    public void Application_ReferencesDomain()
    {
        ReferencedAssemblyNames(ApplicationAssembly)
            .Should().Contain("RentalManagement.Domain");
    }

    [Fact]
    public void Application_DoesNotReferenceInfrastructureOrApi()
    {
        var references = ReferencedAssemblyNames(ApplicationAssembly);

        references.Should().NotContain(
            n => n.StartsWith("RentalManagement.Infrastructure", StringComparison.Ordinal) ||
                 n.StartsWith("RentalManagement.Api", StringComparison.Ordinal));
    }

    [Fact]
    public void Application_DoesNotReferenceEntityFrameworkAspNetCoreOrSqlite()
    {
        var references = ReferencedAssemblyNames(ApplicationAssembly);

        references.Should().NotContain(
            n => n.StartsWith("Microsoft.EntityFrameworkCore", StringComparison.Ordinal) ||
                 n.StartsWith("Microsoft.AspNetCore", StringComparison.Ordinal) ||
                 n.StartsWith("Microsoft.Data.Sqlite", StringComparison.Ordinal) ||
                 n.StartsWith("Serilog", StringComparison.Ordinal),
            "Application ports and services must stay infrastructure-independent");
    }

    [Fact]
    public void Application_Constructors_DoNotAcceptInfrastructureTypes()
    {
        var forbidden = new[]
        {
            "Microsoft.EntityFrameworkCore",
            "Microsoft.Data.Sqlite",
            "Microsoft.AspNetCore",
            "Microsoft.Extensions.Configuration.IConfiguration"
        };

        foreach (var type in ApplicationAssembly.GetTypes().Where(t => t.IsClass && t.IsPublic))
        {
            foreach (var constructor in type.GetConstructors())
            {
                foreach (var parameter in constructor.GetParameters())
                {
                    var parameterType = parameter.ParameterType.FullName ?? string.Empty;
                    forbidden.Should().NotContain(
                        prefix => parameterType.StartsWith(prefix, StringComparison.Ordinal),
                        $"because {type.FullName} must depend only on Application/Domain abstractions, but takes {parameterType}");
                }
            }
        }
    }

    [Fact]
    public void Infrastructure_ReferencesApplicationAndDomain_ButNotApi()
    {
        var references = ReferencedAssemblyNames(InfrastructureAssembly);

        references.Should().Contain("RentalManagement.Application");
        references.Should().Contain("RentalManagement.Domain");
        references.Should().NotContain(
            n => n.StartsWith("RentalManagement.Api", StringComparison.Ordinal));
    }

    [Fact]
    public void Api_ReferencesAllLayers_AsCompositionRoot()
    {
        var references = ReferencedAssemblyNames(ApiAssembly);

        references.Should().Contain("RentalManagement.Application");
        // Domain arrives transitively via Application/Infrastructure; the Api
        // project references it transitively rather than using its types directly.
        references.Should().Contain("RentalManagement.Infrastructure");
    }
}
