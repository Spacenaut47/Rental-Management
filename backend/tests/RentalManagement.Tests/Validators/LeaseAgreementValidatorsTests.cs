using FluentAssertions;
using RentalManagement.Application.Dtos.Auth;
using RentalManagement.Application.Dtos.Documents;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Application.Dtos.TenantInvitations;
using RentalManagement.Application.Validators.Auth;
using RentalManagement.Application.Validators.Documents;
using RentalManagement.Application.Validators.Payments;
using RentalManagement.Application.Validators.TenantInvitations;
using Xunit;

namespace RentalManagement.Tests.Validators;

public sealed class LeaseAgreementValidatorsTests
{
    [Fact]
    public async Task TenantSignAgreementValidator_HandlesNullAndWhitespaceWithoutThrowing()
    {
        var validator = new TenantSignAgreementValidator();

        var nullResult = await validator.ValidateAsync(
            new TenantSignAgreementDto { SignerName = null!, Consent = true },
            TestContext.Current.CancellationToken);
        nullResult.IsValid.Should().BeFalse();
        nullResult.Errors.Should().Contain(e => e.PropertyName == nameof(TenantSignAgreementDto.SignerName));

        var shortResult = await validator.ValidateAsync(
            new TenantSignAgreementDto { SignerName = " A ", Consent = true },
            TestContext.Current.CancellationToken);
        shortResult.IsValid.Should().BeFalse();
        shortResult.Errors.Should().Contain(e => e.PropertyName == nameof(TenantSignAgreementDto.SignerName));

        var longResult = await validator.ValidateAsync(
            new TenantSignAgreementDto { SignerName = new string('A', 101), Consent = true },
            TestContext.Current.CancellationToken);
        longResult.IsValid.Should().BeFalse();
    }

    [Fact]
    public async Task LeaseAgreementVoidValidator_HandlesNullAndLengthLimitsWithoutThrowing()
    {
        var validator = new LeaseAgreementVoidValidator();

        var nullResult = await validator.ValidateAsync(
            new LeaseAgreementVoidDto { Reason = null! },
            TestContext.Current.CancellationToken);
        nullResult.IsValid.Should().BeFalse();
        nullResult.Errors.Should().Contain(e => e.PropertyName == nameof(LeaseAgreementVoidDto.Reason));

        var shortResult = await validator.ValidateAsync(
            new LeaseAgreementVoidDto { Reason = " ab " },
            TestContext.Current.CancellationToken);
        shortResult.IsValid.Should().BeFalse();
        shortResult.Errors.Should().Contain(e => e.PropertyName == nameof(LeaseAgreementVoidDto.Reason));
    }

    [Fact]
    public async Task LeaseAgreementIssueValidator_AllowsBlankAndRejectsOverlongSignerName()
    {
        var validator = new LeaseAgreementIssueValidator();

        (await validator.ValidateAsync(
            new LeaseAgreementIssueDto { ManagerSignerName = null },
            TestContext.Current.CancellationToken)).IsValid.Should().BeTrue();

        (await validator.ValidateAsync(
            new LeaseAgreementIssueDto { ManagerSignerName = new string('M', 101) },
            TestContext.Current.CancellationToken)).IsValid.Should().BeFalse();
    }

    [Fact]
    public async Task TenantInvitationAcceptValidator_EnforcesTrimmedUsernameAndLengthCaps()
    {
        var validator = new TenantInvitationAcceptValidator();

        var paddedUsername = await validator.ValidateAsync(
            new TenantInvitationAcceptDto
            {
                Token = "valid-token",
                Username = " a ",
                Password = SamplePassword()
            },
            TestContext.Current.CancellationToken);
        paddedUsername.IsValid.Should().BeFalse();
        paddedUsername.Errors.Should().Contain(e => e.PropertyName == nameof(TenantInvitationAcceptDto.Username));

        var overlongPassword = await validator.ValidateAsync(
            new TenantInvitationAcceptDto
            {
                Token = "valid-token",
                Username = "validuser",
                Password = SamplePassword(125)
            },
            TestContext.Current.CancellationToken);
        overlongPassword.IsValid.Should().BeFalse();

        var overlongToken = await validator.ValidateAsync(
            new TenantInvitationAcceptDto
            {
                Token = new string('t', 501),
                Username = "validuser",
                Password = SamplePassword()
            },
            TestContext.Current.CancellationToken);
        overlongToken.IsValid.Should().BeFalse();
    }

    [Fact]
    public async Task ResetPasswordRequestValidator_RejectsOverlongPassword()
    {
        var validator = new ResetPasswordRequestValidator();

        var result = await validator.ValidateAsync(
            new ResetPasswordRequest
            {
                Token = "valid-token",
                NewPassword = SamplePassword(125)
            },
            TestContext.Current.CancellationToken);

        result.IsValid.Should().BeFalse();
    }

    private static string SamplePassword(int extraPadding = 4)
        => string.Concat('A', 'a', '1', '!', new string('x', extraPadding));

    [Fact]
    public async Task PaymentCreateValidator_UsesInjectedTimeProvider()
    {
        var fixedNow = new DateTimeOffset(2026, 6, 15, 12, 0, 0, TimeSpan.Zero);
        var validator = new PaymentCreateValidator(new FixedTimeProvider(fixedNow));

        var atNow = await validator.ValidateAsync(
            new PaymentCreateDto { LeaseId = 1, Amount = 100m, PaidOnUtc = fixedNow.UtcDateTime },
            TestContext.Current.CancellationToken);
        atNow.IsValid.Should().BeTrue();

        var inFuture = await validator.ValidateAsync(
            new PaymentCreateDto { LeaseId = 1, Amount = 100m, PaidOnUtc = fixedNow.UtcDateTime.AddSeconds(1) },
            TestContext.Current.CancellationToken);
        inFuture.IsValid.Should().BeFalse();
    }
}
