using System;
using System.Linq;
using System.Threading.Tasks;
using AutoMapper;
using FluentAssertions;
using Moq;
using RentalManagement.Domain.Entities;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Application.Contracts;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace RentalManagement.Tests.Services
{
    public class PaymentServiceUnitTests
    {
        private readonly Mock<IUnitOfWork> _uowMock = new();
        private readonly Mock<IGenericRepository<Payment>> _paymentRepoMock = new();
        private readonly Mock<IMapper> _mapperMock = new();
        private readonly Mock<IAuditLogService> _auditMock = new();

        private const string Actor = "unittest";

        public PaymentServiceUnitTests()
        {
            _uowMock.Setup(u => u.GetRepository<Payment>()).Returns(_paymentRepoMock.Object);

            // default audit behavior
            _auditMock.Setup(a => a.WriteAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()))
                .Returns(Task.CompletedTask);
            _auditMock.Setup(a => a.AddAsync(
                    It.IsAny<string>(),
                    It.IsAny<string>(),
                    It.IsAny<string>(),
                    It.IsAny<int?>(),
                    It.IsAny<string?>(),
                    It.IsAny<CancellationToken>()))
                .Returns(Task.CompletedTask);
        }

        private static RentalManagement.Infrastructure.Persistence.AppDbContext CreateInMemoryContext(string dbName)
        {
            var options = new DbContextOptionsBuilder<RentalManagement.Infrastructure.Persistence.AppDbContext>()
                .UseInMemoryDatabase(dbName)
                .Options;
            return new RentalManagement.Infrastructure.Persistence.AppDbContext(options);
        }

        [Fact]
        public async Task CreateAsync_Succeeds_WhenLeaseExistsAndActive_AndAmountPositive()
        {
            // Arrange
            var dto = new PaymentCreateDto { LeaseId = 1, Amount = 500m, Method = RentalManagement.Domain.Enums.PaymentMethod.Cash };
            var paymentEntity = new Payment { Id = 11, LeaseId = dto.LeaseId, Amount = dto.Amount };

            // In-memory DB: seed an active lease
            var db = CreateInMemoryContext(nameof(CreateAsync_Succeeds_WhenLeaseExistsAndActive_AndAmountPositive));
            db.Leases.Add(new Lease { Id = 1, UnitId = 1, TenantId = 1, StartDateUtc = DateTime.UtcNow.AddMonths(-1), EndDateUtc = DateTime.UtcNow.AddMonths(11), IsActive = true });
            db.SaveChanges();
            _uowMock.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));
            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));

            // mapper behaviour
            _mapperMock.Setup(m => m.Map<Payment>(It.IsAny<PaymentCreateDto>())).Returns(paymentEntity);
            _mapperMock.Setup(m => m.Map<PaymentReadDto>(It.IsAny<Payment>())).Returns(new PaymentReadDto { Id = 11, LeaseId = 1, Amount = 500m });

            // repo/save behaviors
            _paymentRepoMock.Setup(r => r.AddAsync(It.IsAny<Payment>(), It.IsAny<CancellationToken>())).Returns(Task.CompletedTask);
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            var service = new PaymentService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            // Act
            var created = await service.CreateAsync(dto, Actor, TestContext.Current.CancellationToken);

            // Assert
            created.Should().NotBeNull();
            created.Id.Should().Be(11);
            _paymentRepoMock.Verify(r => r.AddAsync(It.Is<Payment>(p => p.Amount == dto.Amount && p.LeaseId == dto.LeaseId), It.IsAny<CancellationToken>()), Times.Never);
            db.Payments.Should().NotBeNull();
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
            _auditMock.Verify(a => a.WriteAsync(Actor, "Created", nameof(Payment), 11, It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task CreateAsync_Throws_WhenLeaseMissing()
        {
            // Arrange: empty DB (no lease)
            var dto = new PaymentCreateDto { LeaseId = 99, Amount = 100m };
            var db = CreateInMemoryContext(nameof(CreateAsync_Throws_WhenLeaseMissing));
            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));

            var service = new PaymentService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            // Act
            Func<Task> act = () => service.CreateAsync(dto, Actor);

            // Assert
            await act.Should().ThrowAsync<ArgumentException>().WithMessage("Lease does not exist.");
        }

        [Fact]
        public async Task CreateAsync_AllowsPaymentOnInactiveLeaseForBackfill()
        {
            // Arrange: an inactive lease should still accept historical payments
            var paidOn = DateTime.UtcNow.AddDays(-10);
            var dto = new PaymentCreateDto { LeaseId = 2, Amount = 100m, PaidOnUtc = paidOn };
            var db = CreateInMemoryContext(nameof(CreateAsync_AllowsPaymentOnInactiveLeaseForBackfill));
            db.Leases.Add(new Lease { Id = 2, UnitId = 1, TenantId = 1, IsActive = false, StartDateUtc = DateTime.UtcNow.AddMonths(-2), EndDateUtc = DateTime.UtcNow.AddMonths(1) });
            db.SaveChanges();
            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));
            _uowMock.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            var paymentEntity = new Payment { Id = 21, LeaseId = dto.LeaseId, Amount = dto.Amount };
            _mapperMock.Setup(m => m.Map<Payment>(It.IsAny<PaymentCreateDto>())).Returns(paymentEntity);
            _mapperMock.Setup(m => m.Map<PaymentReadDto>(It.IsAny<Payment>()))
                .Returns(new PaymentReadDto { Id = 21, LeaseId = 2, Amount = 100m, PaidOnUtc = paidOn });

            var service = new PaymentService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            // Act
            var created = await service.CreateAsync(dto, Actor, TestContext.Current.CancellationToken);

            // Assert
            created.Id.Should().Be(21);
            paymentEntity.PaidOnUtc.Should().Be(paidOn);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task CreateAsync_Throws_WhenPaymentDateIsInTheFuture()
        {
            var dto = new PaymentCreateDto
            {
                LeaseId = 4,
                Amount = 100m,
                PaidOnUtc = DateTime.UtcNow.AddDays(1)
            };
            var db = CreateInMemoryContext(nameof(CreateAsync_Throws_WhenPaymentDateIsInTheFuture));
            db.Leases.Add(new Lease { Id = 4, UnitId = 1, TenantId = 1, IsActive = true, StartDateUtc = DateTime.UtcNow.AddMonths(-1), EndDateUtc = DateTime.UtcNow.AddMonths(1) });
            db.SaveChanges();
            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));

            var service = new PaymentService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            Func<Task> act = () => service.CreateAsync(dto, Actor);

            await act.Should().ThrowAsync<ArgumentException>()
                .WithMessage("Payment date cannot be in the future.");
        }

        [Fact]
        public async Task CreateAsync_Throws_WhenAmountNotPositive()
        {
            // Arrange: active lease but zero amount
            var dto = new PaymentCreateDto { LeaseId = 3, Amount = 0m };
            var db = CreateInMemoryContext(nameof(CreateAsync_Throws_WhenAmountNotPositive));
            db.Leases.Add(new Lease { Id = 3, UnitId = 1, TenantId = 1, IsActive = true, StartDateUtc = DateTime.UtcNow.AddMonths(-1), EndDateUtc = DateTime.UtcNow.AddMonths(1) });
            db.SaveChanges();
            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));

            var service = new PaymentService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            // Act
            Func<Task> act = () => service.CreateAsync(dto, Actor);

            // Assert
            await act.Should().ThrowAsync<ArgumentException>().WithMessage("Amount must be positive.");
        }

        [Fact]
        public async Task GetByIdAsync_ReturnsPaymentWithLeaseId()
        {
            var db = CreateInMemoryContext(nameof(GetByIdAsync_ReturnsPaymentWithLeaseId));
            db.Payments.Add(new Payment { Id = 12, LeaseId = 4, Amount = 321.45m, Reference = "REF-12" });
            await db.SaveChangesAsync(TestContext.Current.CancellationToken);
            db.ChangeTracker.Clear();

            _uowMock.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));
            var mapper = new MapperConfiguration(cfg =>
            {
                cfg.CreateMap<Payment, PaymentReadDto>();
            }, Microsoft.Extensions.Logging.Abstractions.NullLoggerFactory.Instance).CreateMapper();
            var service = new PaymentService(_uowMock.Object, mapper, _auditMock.Object);

            var result = await service.GetByIdAsync(12, TestContext.Current.CancellationToken);

            result.Should().NotBeNull();
            result!.Id.Should().Be(12);
            result.LeaseId.Should().Be(4);
            result.Amount.Should().Be(321.45m);
            result.Reference.Should().Be("REF-12");
            db.ChangeTracker.Entries<Payment>().Should().BeEmpty();
        }

        [Fact]
        public async Task GetTotalPaidAsync_ReturnsSum_OfPayments()
        {
            // Arrange: seed payments
            var db = CreateInMemoryContext(nameof(GetTotalPaidAsync_ReturnsSum_OfPayments));
            db.Leases.Add(new Lease { Id = 5, UnitId = 1, TenantId = 1, StartDateUtc = DateTime.UtcNow.AddDays(-1), EndDateUtc = DateTime.UtcNow.AddDays(30), IsActive = true });
            db.Payments.Add(new Payment { Id = 1, LeaseId = 5, Amount = 100m });
            db.Payments.Add(new Payment { Id = 2, LeaseId = 5, Amount = 250.75m });
            db.Payments.Add(new Payment { Id = 3, LeaseId = 9, Amount = 50m }); // different lease
            db.SaveChanges();
            _uowMock.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));
            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));

            var service = new PaymentService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            // Act
            var total = await service.GetTotalPaidAsync(5, TestContext.Current.CancellationToken);

            // Assert
            total.Should().Be(350.75m);
        }

        [Fact]
        public async Task UpdateAsync_ChangesAmount_AndWritesAudit()
        {
            var db = CreateInMemoryContext(nameof(UpdateAsync_ChangesAmount_AndWritesAudit));
            var payment = new Payment { Id = 8, LeaseId = 5, Amount = 100m };
            db.Payments.Add(payment);
            db.SaveChanges();

            _uowMock.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));
            _mapperMock.Setup(m => m.Map(It.IsAny<PaymentUpdateDto>(), payment))
                .Callback<PaymentUpdateDto, Payment>((dto, entity) => entity.Amount = dto.Amount);
            _mapperMock.Setup(m => m.Map<PaymentReadDto>(payment))
                .Returns(new PaymentReadDto { Id = 8, LeaseId = 5, Amount = 250m });

            var service = new PaymentService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);
            var dto = new PaymentUpdateDto { Amount = 250m };

            var updated = await service.UpdateAsync(8, dto, Actor, TestContext.Current.CancellationToken);

            updated!.Amount.Should().Be(250m);
            _auditMock.Verify(a => a.AddAsync(
                Actor,
                "Updated",
                nameof(Payment),
                8,
                It.IsAny<string>(),
                It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task DeleteAsync_RemovesPayment_WhenFound()
        {
            var db = CreateInMemoryContext(nameof(DeleteAsync_RemovesPayment_WhenFound));
            db.Payments.Add(new Payment { Id = 9, LeaseId = 5, Amount = 10m });
            db.SaveChanges();

            _uowMock.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));

            var service = new PaymentService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            (await service.DeleteAsync(9, Actor, TestContext.Current.CancellationToken)).Should().BeTrue();
            _auditMock.Verify(a => a.AddAsync(
                Actor,
                "Deleted",
                nameof(Payment),
                9,
                It.IsAny<string>(),
                It.IsAny<CancellationToken>()), Times.Once);
        }
    }
}
