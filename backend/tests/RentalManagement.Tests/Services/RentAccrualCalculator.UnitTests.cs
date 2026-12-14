using RentalManagement.Application.Common;
using FluentAssertions;

namespace RentalManagement.Tests.Services;

public class RentAccrualCalculatorUnitTests
{
    private static readonly DateTime AsOf = new(2026, 3, 15, 0, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void DoesNotAccrueFutureMonths()
    {
        var result = RentAccrualCalculator.Calculate(
            new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc),
            new DateTime(2026, 12, 31, 0, 0, 0, DateTimeKind.Utc),
            1000m,
            Array.Empty<RentPaymentInput>(),
            AsOf);

        result.IsComplete.Should().BeTrue();
        result.Charges.Should().HaveCount(3);
        result.TotalCharged.Should().Be(3000m);
    }

    [Fact]
    public void ProratesPartialFirstMonth()
    {
        var result = RentAccrualCalculator.Calculate(
            new DateTime(2026, 1, 16, 0, 0, 0, DateTimeKind.Utc),
            new DateTime(2026, 4, 1, 0, 0, 0, DateTimeKind.Utc),
            3100m,
            Array.Empty<RentPaymentInput>(),
            new DateTime(2026, 3, 31, 0, 0, 0, DateTimeKind.Utc));

        result.Charges.Should().HaveCount(3);
        result.Charges[0].Amount.Should().Be(1600m);
        result.TotalCharged.Should().Be(7800m);
    }

    [Fact]
    public void ProratesPartialLastMonth()
    {
        var result = RentAccrualCalculator.Calculate(
            new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc),
            new DateTime(2026, 3, 16, 0, 0, 0, DateTimeKind.Utc),
            3100m,
            Array.Empty<RentPaymentInput>(),
            new DateTime(2026, 3, 31, 0, 0, 0, DateTimeKind.Utc));

        result.Charges.Should().HaveCount(3);
        result.Charges[2].Amount.Should().Be(1500m);
        result.TotalCharged.Should().Be(7700m);
    }

    [Fact]
    public void AllocatesPaymentsOldestFirstAndReportsCredit()
    {
        var payments = new[]
        {
            new RentPaymentInput
            {
                Id = 1,
                PaidOnUtc = new DateTime(2026, 1, 15, 0, 0, 0, DateTimeKind.Utc),
                Amount = 1500m
            },
            new RentPaymentInput
            {
                Id = 2,
                PaidOnUtc = new DateTime(2026, 2, 15, 0, 0, 0, DateTimeKind.Utc),
                Amount = 2000m
            }
        };

        var result = RentAccrualCalculator.Calculate(
            new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc),
            new DateTime(2026, 12, 31, 0, 0, 0, DateTimeKind.Utc),
            1000m,
            payments,
            AsOf);

        result.TotalPaid.Should().Be(3500m);
        result.BalanceDue.Should().Be(0m);
        result.CreditBalance.Should().Be(500m);
        result.Charges[0].Paid.Should().Be(1000m);
        result.Charges[1].Paid.Should().Be(1000m);
        result.Charges[2].Paid.Should().Be(1000m);
    }

    [Fact]
    public void IgnoresPaymentsDatedAfterAsOf()
    {
        var payments = new[]
        {
            new RentPaymentInput
            {
                Id = 1,
                PaidOnUtc = new DateTime(2026, 3, 16, 0, 0, 0, DateTimeKind.Utc),
                Amount = 1000m
            }
        };

        var result = RentAccrualCalculator.Calculate(
            new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc),
            new DateTime(2026, 12, 31, 0, 0, 0, DateTimeKind.Utc),
            1000m,
            payments,
            AsOf);

        result.TotalPaid.Should().Be(0m);
        result.BalanceDue.Should().Be(3000m);
    }

    [Fact]
    public void IncludesChargeOnItsDueDate()
    {
        var result = RentAccrualCalculator.Calculate(
            new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc),
            new DateTime(2026, 12, 31, 0, 0, 0, DateTimeKind.Utc),
            1000m,
            Array.Empty<RentPaymentInput>(),
            new DateTime(2026, 3, 1, 0, 0, 0, DateTimeKind.Utc));

        result.Charges.Should().HaveCount(3);
        result.Charges[^1].DueDateUtc.Should().Be(new DateTime(2026, 3, 1, 0, 0, 0, DateTimeKind.Utc));
    }

    [Fact]
    public void MarksInvalidLeaseIncomplete()
    {
        var result = RentAccrualCalculator.Calculate(
            new DateTime(2026, 3, 1, 0, 0, 0, DateTimeKind.Utc),
            new DateTime(2026, 2, 1, 0, 0, 0, DateTimeKind.Utc),
            1000m,
            Array.Empty<RentPaymentInput>(),
            AsOf);

        result.IsComplete.Should().BeFalse();
        result.IncompleteReason.Should().NotBeNullOrWhiteSpace();
        result.TotalCharged.Should().Be(0m);
    }

    [Fact]
    public void TerminatedFutureLease_ReturnsZeroCompleteWithPrepaymentCredit()
    {
        var payments = new[]
        {
            new RentPaymentInput
            {
                Id = 1,
                PaidOnUtc = new DateTime(2026, 2, 10, 0, 0, 0, DateTimeKind.Utc),
                Amount = 500m
            }
        };

        var result = RentAccrualCalculator.Calculate(
            new DateTime(2026, 4, 1, 0, 0, 0, DateTimeKind.Utc),
            new DateTime(2027, 4, 1, 0, 0, 0, DateTimeKind.Utc),
            1200m,
            payments,
            AsOf,
            terminatedAtUtc: new DateTime(2026, 3, 1, 0, 0, 0, DateTimeKind.Utc));

        result.IsComplete.Should().BeTrue();
        result.TotalCharged.Should().Be(0m);
        result.BalanceDue.Should().Be(0m);
        result.TotalPaid.Should().Be(500m);
        result.CreditBalance.Should().Be(500m);
        result.Charges.Should().BeEmpty();
    }

    [Fact]
    public void TerminatedSameDayLease_ReturnsZeroComplete()
    {
        var start = new DateTime(2026, 3, 10, 0, 0, 0, DateTimeKind.Utc);
        var result = RentAccrualCalculator.Calculate(
            start,
            start.AddMonths(6),
            1200m,
            Array.Empty<RentPaymentInput>(),
            AsOf,
            terminatedAtUtc: start.AddHours(3));

        result.IsComplete.Should().BeTrue();
        result.TotalCharged.Should().Be(0m);
        result.BalanceDue.Should().Be(0m);
        result.Charges.Should().BeEmpty();
    }
}
