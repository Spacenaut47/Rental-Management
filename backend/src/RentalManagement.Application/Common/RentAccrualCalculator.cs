namespace RentalManagement.Application.Common;

/// <summary>
/// Deterministic rent accrual for tenant portal display.
///
/// Rules:
/// - Rent is charged monthly on the 1st of each month, or on the lease start
///   date for a partial first month. Charges dated after the UTC "as of" date
///   are not included.
/// - A partial first or last month is prorated by occupied calendar days over
///   the number of days in that month, rounded to two decimals (away from zero).
/// - The lease end date is exclusive, matching the rest of the application.
/// - Payments dated on or before the as-of date are allocated to the oldest
///   unpaid charge first. Any remainder is reported as a credit balance.
/// - Leases with missing/invalid dates or negative rent are marked incomplete
///   instead of guessing a balance.
/// </summary>
public static class RentAccrualCalculator
{
    public static RentAccrualResult Calculate(
        DateTime leaseStartUtc,
        DateTime leaseEndUtc,
        decimal monthlyRent,
        IEnumerable<RentPaymentInput> payments,
        DateTime asOfUtc,
        DateTime? terminatedAtUtc = null)
    {
        var asOf = ToDate(asOfUtc);
        var start = ToDate(leaseStartUtc);
        var end = ToDate(leaseEndUtc);

        if (start >= end)
            return RentAccrualResult.Incomplete("Lease dates are missing or invalid.");
        if (monthlyRent < 0)
            return RentAccrualResult.Incomplete("Monthly rent is invalid.");

        var charges = new List<RentChargeResult>();
        var cursor = new DateTime(start.Year, start.Month, 1, 0, 0, 0, DateTimeKind.Utc);

        // Early termination stops accrual at the termination date. A lease
        // terminated before (or on) its start date simply accrues nothing.
        var leaseEndExclusive = terminatedAtUtc is { } terminated && ToDate(terminated) < end
            ? ToDate(terminated)
            : end;
        var leaseStart = start;

        while (cursor < leaseEndExclusive)
        {
            var monthEnd = cursor.AddMonths(1);
            var overlapStart = cursor < leaseStart ? leaseStart : cursor;
            var overlapEnd = leaseEndExclusive < monthEnd ? leaseEndExclusive : monthEnd;
            if (overlapEnd <= overlapStart) break;

            var dueDate = overlapStart;
            if (dueDate <= asOf)
            {
                var daysInMonth = DateTime.DaysInMonth(cursor.Year, cursor.Month);
                var occupiedDays = (overlapEnd - overlapStart).Days;
                var amount = Math.Round(
                    monthlyRent * occupiedDays / daysInMonth,
                    2,
                    MidpointRounding.AwayFromZero);

                charges.Add(new RentChargeResult
                {
                    PeriodStartUtc = cursor,
                    DueDateUtc = dueDate,
                    Amount = amount
                });
            }

            cursor = monthEnd;
        }

        var applicablePayments = payments
            .Where(p => p.Amount > 0 && ToDate(p.PaidOnUtc) <= asOf)
            .OrderBy(p => p.PaidOnUtc)
            .ThenBy(p => p.Id)
            .ToList();

        var credit = 0m;
        var appliedTotal = 0m;

        foreach (var payment in applicablePayments)
        {
            var remainingPayment = payment.Amount;

            foreach (var charge in charges)
            {
                if (remainingPayment <= 0) break;
                var remainingCharge = charge.Amount - charge.Paid;
                if (remainingCharge <= 0) continue;

                var applied = Math.Min(remainingPayment, remainingCharge);
                charge.Paid += applied;
                appliedTotal += applied;
                remainingPayment -= applied;
            }

            if (remainingPayment > 0)
                credit += remainingPayment;
        }

        var totalCharged = charges.Sum(c => c.Amount);
        var totalPaid = applicablePayments.Sum(p => p.Amount);

        return new RentAccrualResult
        {
            IsComplete = true,
            TotalCharged = totalCharged,
            TotalPaid = totalPaid,
            BalanceDue = Math.Max(0m, totalCharged - appliedTotal),
            CreditBalance = credit,
            Charges = charges
        };
    }

    private static DateTime ToDate(DateTime value)
        => DateTime.SpecifyKind(value.Date, DateTimeKind.Utc);
}

public sealed class RentPaymentInput
{
    public int Id { get; init; }
    public DateTime PaidOnUtc { get; init; }
    public decimal Amount { get; init; }
}

public sealed class RentChargeResult
{
    public DateTime PeriodStartUtc { get; init; }
    public DateTime DueDateUtc { get; init; }
    public decimal Amount { get; init; }
    public decimal Paid { get; set; }
    public decimal Remaining => Math.Max(0m, Amount - Paid);
}

public sealed class RentAccrualResult
{
    public bool IsComplete { get; init; }
    public string? IncompleteReason { get; init; }
    public decimal TotalCharged { get; init; }
    public decimal TotalPaid { get; init; }
    public decimal BalanceDue { get; init; }
    public decimal CreditBalance { get; init; }
    public IReadOnlyList<RentChargeResult> Charges { get; init; } = Array.Empty<RentChargeResult>();

    public static RentAccrualResult Incomplete(string reason) => new()
    {
        IsComplete = false,
        IncompleteReason = reason
    };
}
