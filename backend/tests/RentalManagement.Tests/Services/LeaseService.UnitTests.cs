using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using AutoMapper;
using FluentAssertions;
using Moq;
using RentalManagement.Domain.Entities;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Application.Contracts;
using Microsoft.EntityFrameworkCore;
using Microsoft.Data.Sqlite;
using Xunit;

namespace RentalManagement.Tests.Services
{
    public class LeaseServiceUnitTests
    {
        private readonly Mock<IUnitOfWork> _uowMock = new();
        private readonly Mock<IGenericRepository<Lease>> _leaseRepoMock = new();
        private readonly Mock<IGenericRepository<Payment>> _paymentRepoMock = new();
        private readonly Mock<IMapper> _mapperMock = new();
        private readonly Mock<IAuditLogService> _auditMock = new();

        private const string Actor = "unittest";

        public LeaseServiceUnitTests()
        {
            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(_leaseRepoMock.Object);
            _uowMock.Setup(u => u.GetRepository<Payment>()).Returns(_paymentRepoMock.Object);

            _auditMock.Setup(a =>
                a.WriteAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>())
            ).Returns(Task.CompletedTask);
            _auditMock.Setup(a =>
                a.AddAsync(
                    It.IsAny<string>(),
                    It.IsAny<string>(),
                    It.IsAny<string>(),
                    It.IsAny<int?>(),
                    It.IsAny<string?>(),
                    It.IsAny<CancellationToken>())
            ).Returns(Task.CompletedTask);
        }

        private static RentalManagement.Infrastructure.Persistence.AppDbContext CreateInMemoryContext(string dbName)
        {
            var options = new DbContextOptionsBuilder<RentalManagement.Infrastructure.Persistence.AppDbContext>()
                .UseInMemoryDatabase(dbName)
                .Options;
            return new RentalManagement.Infrastructure.Persistence.AppDbContext(options);
        }

        [Fact]
        public async Task CreateAsync_AddsLease_WhenValid()
        {
            var dto = new LeaseCreateDto
            {
                UnitId = 1,
                TenantId = 1,
                StartDateUtc = DateTime.UtcNow,
                EndDateUtc = DateTime.UtcNow.AddMonths(6),
                MonthlyRent = 1000,
                SecurityDeposit = 500
            };

            var entity = new Lease { Id = 10, UnitId = 1, TenantId = 1 };

            var db = CreateInMemoryContext(nameof(CreateAsync_AddsLease_WhenValid));
            db.Units.Add(new Unit { Id = 1, PropertyId = 1, UnitNumber = "101", Bedrooms = 2, Bathrooms = 1, Rent = 1000, SizeSqFt = 500 });
            db.Tenants.Add(new Tenant { Id = 1, FirstName = "Test", LastName = "Tenant", Email = "t@test.com" });
            db.SaveChanges();
            _uowMock.Setup(u => u.GetRepository<Unit>()).Returns(new GenericRepository<Unit>(db));
            _uowMock.Setup(u => u.GetRepository<Tenant>()).Returns(new GenericRepository<Tenant>(db));
            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));
            _mapperMock.Setup(m => m.Map<Lease>(dto)).Returns(entity);
            _mapperMock.Setup(m => m.Map<LeaseReadDto>(entity))
                .Returns(new LeaseReadDto { Id = 10, UnitId = 1, TenantId = 1 });
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            var service = new LeaseService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);
            var result = await service.CreateAsync(dto, Actor, TestContext.Current.CancellationToken);

            result.Id.Should().Be(10);
            _auditMock.Verify(a => a.WriteAsync(Actor, "Created", nameof(Lease), 10, It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task CreateAsync_Throws_WhenUnitMissing()
        {
            var dto = new LeaseCreateDto
            {
                UnitId = 99,
                TenantId = 1,
                StartDateUtc = DateTime.UtcNow,
                EndDateUtc = DateTime.UtcNow.AddMonths(6)
            };

            var db = CreateInMemoryContext(nameof(CreateAsync_Throws_WhenUnitMissing));
            db.Tenants.Add(new Tenant { Id = 1, FirstName = "T", LastName = "T", Email = "t@test.com" });
            db.SaveChanges();
            _uowMock.Setup(u => u.GetRepository<Unit>()).Returns(new GenericRepository<Unit>(db));

            var service = new LeaseService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            Func<Task> act = () => service.CreateAsync(dto, Actor);

            await act.Should().ThrowAsync<ArgumentException>().WithMessage("Unit does not exist.");
        }

        [Fact]
        public async Task CreateAsync_Throws_WhenOverlap()
        {
            var start = DateTime.UtcNow;
            var end = start.AddMonths(6);

            var dto = new LeaseCreateDto
            {
                UnitId = 1,
                TenantId = 1,
                StartDateUtc = start,
                EndDateUtc = end
            };

            var db = CreateInMemoryContext(nameof(CreateAsync_Throws_WhenOverlap));
            db.Units.Add(new Unit { Id = 1, PropertyId = 1, UnitNumber = "U1", Bedrooms = 1, Bathrooms = 1, Rent = 100, SizeSqFt = 100 });
            db.Tenants.Add(new Tenant { Id = 1, FirstName = "T", LastName = "L", Email = "x@test.com" });
            db.Leases.Add(new Lease { Id = 1, UnitId = 1, TenantId = 1, StartDateUtc = start, EndDateUtc = end, IsActive = true });
            db.SaveChanges();

            db.SaveChanges();
            _uowMock.Setup(u => u.GetRepository<Unit>()).Returns(new GenericRepository<Unit>(db));
            _uowMock.Setup(u => u.GetRepository<Tenant>()).Returns(new GenericRepository<Tenant>(db));
            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));

            var service = new LeaseService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            Func<Task> act = () => service.CreateAsync(dto, Actor);

            await act.Should().ThrowAsync<InvalidOperationException>()
                .WithMessage("Unit already has an active overlapping lease.");
        }

        [Fact]
        public async Task CreateAsync_ConcurrentRequests_DoNotCreateOverlappingLeases()
        {
            var cancellationToken = TestContext.Current.CancellationToken;
            var databasePath = Path.Combine(Path.GetTempPath(), $"lease-concurrency-{Guid.NewGuid():N}.db");
            var connectionString = $"Data Source={databasePath};Default Timeout=30";
            try
            {
                var options = new DbContextOptionsBuilder<RentalManagement.Infrastructure.Persistence.AppDbContext>()
                    .UseSqlite(connectionString)
                    .Options;

                await using (var setup = new RentalManagement.Infrastructure.Persistence.AppDbContext(options))
                {
                    await setup.Database.EnsureCreatedAsync(cancellationToken);
                    setup.Properties.Add(new Property
                    {
                        Id = 1,
                        Name = "Property",
                        AddressLine1 = "1 Main St",
                        City = "City",
                        State = "ST",
                        Zip = "00000",
                        Country = "US"
                    });
                    setup.Units.Add(new Unit
                    {
                        Id = 1,
                        PropertyId = 1,
                        UnitNumber = "101",
                        Bedrooms = 1,
                        Bathrooms = 1,
                        Rent = 100,
                        SizeSqFt = 500
                    });
                    setup.Tenants.Add(new Tenant
                    {
                        Id = 1,
                        FirstName = "Test",
                        LastName = "Tenant",
                        Email = "tenant@test.com"
                    });
                    await setup.SaveChangesAsync(cancellationToken);
                }

                var dto = new LeaseCreateDto
                {
                    UnitId = 1,
                    TenantId = 1,
                    StartDateUtc = DateTime.UtcNow,
                    EndDateUtc = DateTime.UtcNow.AddMonths(6)
                };
                var start = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                var requests = Enumerable.Range(0, 2).Select(async _ =>
                {
                    await start.Task;
                    await using var db = new RentalManagement.Infrastructure.Persistence.AppDbContext(options);
                    var mapper = new Mock<IMapper>();
                    mapper.Setup(m => m.Map<Lease>(It.IsAny<LeaseCreateDto>()))
                        .Returns((LeaseCreateDto input) => new Lease
                        {
                            UnitId = input.UnitId,
                            TenantId = input.TenantId,
                            StartDateUtc = input.StartDateUtc,
                            EndDateUtc = input.EndDateUtc,
                            MonthlyRent = input.MonthlyRent,
                            SecurityDeposit = input.SecurityDeposit
                        });
                    mapper.Setup(m => m.Map<LeaseReadDto>(It.IsAny<Lease>()))
                        .Returns((Lease lease) => new LeaseReadDto { Id = lease.Id, UnitId = lease.UnitId, TenantId = lease.TenantId });
                    var audit = new Mock<IAuditLogService>();
                    audit.Setup(a => a.WriteAsync(
                            It.IsAny<string>(),
                            It.IsAny<string>(),
                            It.IsAny<string>(),
                            It.IsAny<int?>(),
                            It.IsAny<string?>(),
                            It.IsAny<CancellationToken>()))
                        .Returns(Task.CompletedTask);
                    var service = new LeaseService(new UnitOfWork(db), mapper.Object, audit.Object);

                    try
                    {
                        await service.CreateAsync(dto, Actor);
                        return true;
                    }
                    catch (InvalidOperationException exception)
                        when (exception.Message == "Unit already has an active overlapping lease.")
                    {
                        return false;
                    }
                }).ToArray();

                start.SetResult();
                var created = await Task.WhenAll(requests);

                created.Count(succeeded => succeeded).Should().Be(1);
                await using var verification = new RentalManagement.Infrastructure.Persistence.AppDbContext(options);
                (await verification.Leases.CountAsync(cancellationToken)).Should().Be(1);
            }
            finally
            {
                SqliteConnection.ClearAllPools();
                File.Delete(databasePath);
            }
        }

        [Fact]
        public async Task UpdateAsync_ReturnsNull_WhenNotFound()
        {
            _leaseRepoMock.Setup(r => r.GetByIdAsync(999, It.IsAny<CancellationToken>())).ReturnsAsync((Lease?)null);

            var db = CreateInMemoryContext(nameof(UpdateAsync_ReturnsNull_WhenNotFound));
            var service = new LeaseService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            var result = await service.UpdateAsync(999, new LeaseUpdateDto
            {
                UnitId = 1,
                TenantId = 1,
                StartDateUtc = DateTime.UtcNow,
                EndDateUtc = DateTime.UtcNow.AddMonths(6)
            }, Actor, TestContext.Current.CancellationToken);

            result.Should().BeNull();
        }

        [Fact]
        public async Task UpdateAsync_PersistsIsActive()
        {
            var existing = new Lease
            {
                Id = 12,
                UnitId = 1,
                TenantId = 1,
                StartDateUtc = DateTime.UtcNow,
                EndDateUtc = DateTime.UtcNow.AddMonths(6),
                IsActive = true
            };
            var dto = new LeaseUpdateDto
            {
                UnitId = 1,
                TenantId = 1,
                StartDateUtc = existing.StartDateUtc,
                EndDateUtc = existing.EndDateUtc,
                IsActive = false
            };

            var db = CreateInMemoryContext(nameof(UpdateAsync_PersistsIsActive));
            db.Units.Add(new Unit { Id = 1, PropertyId = 1, UnitNumber = "101", Bedrooms = 1, Bathrooms = 1, Rent = 100, SizeSqFt = 500 });
            db.Tenants.Add(new Tenant { Id = 1, FirstName = "Test", LastName = "Tenant", Email = "tenant@test.com" });
            db.Leases.Add(existing);
            db.SaveChanges();

            _uowMock.Setup(u => u.GetRepository<Lease>())
                .Returns(new GenericRepository<Lease>(db));
            _uowMock.Setup(u => u.GetRepository<Unit>())
                .Returns(new GenericRepository<Unit>(db));
            _uowMock.Setup(u => u.GetRepository<Tenant>())
                .Returns(new GenericRepository<Tenant>(db));
            _uowMock.Setup(u => u.GetRepository<Payment>())
                .Returns(new GenericRepository<Payment>(db));
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
            _mapperMock.Setup(m => m.Map(dto, existing)).Returns(existing);
            _mapperMock.Setup(m => m.Map<LeaseReadDto>(existing))
                .Returns(new LeaseReadDto { Id = 12, UnitId = 1, TenantId = 1, IsActive = false });

            var service = new LeaseService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            var result = await service.UpdateAsync(existing.Id, dto, Actor, TestContext.Current.CancellationToken);

            existing.IsActive.Should().BeFalse();
            existing.TerminatedAtUtc.Should().NotBeNull();
            result.Should().NotBeNull();
            result!.IsActive.Should().BeFalse();
        }

        [Fact]
        public async Task ToggleActiveAsync_DeactivatesAndStampsTermination()
        {
            var db = CreateInMemoryContext(nameof(ToggleActiveAsync_DeactivatesAndStampsTermination));
            var existing = new Lease
            {
                Id = 20,
                UnitId = 1,
                TenantId = 1,
                IsActive = true,
                StartDateUtc = DateTime.UtcNow.AddMonths(-2),
                EndDateUtc = DateTime.UtcNow.AddMonths(4)
            };
            db.Leases.Add(existing);
            db.SaveChanges();
            db.ChangeTracker.Clear();

            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()))
                .Returns((CancellationToken ct) => db.SaveChangesAsync(ct));
            _mapperMock.Setup(m => m.Map<LeaseReadDto>(It.IsAny<Lease>()))
                .Returns((Lease l) => new LeaseReadDto { Id = l.Id, IsActive = l.IsActive, StoredIsActive = l.IsActive });

            var service = new LeaseService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);
            var result = await service.ToggleActiveAsync(existing.Id, Actor, TestContext.Current.CancellationToken);

            result.Should().NotBeNull();
            result!.StoredIsActive.Should().BeFalse();
            db.Leases.AsNoTracking().Single().IsActive.Should().BeFalse();
            db.Leases.AsNoTracking().Single().TerminatedAtUtc.Should().NotBeNull();
            _auditMock.Verify(a => a.AddAsync(
                Actor, "Deactivated", nameof(Lease), existing.Id,
                It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task ToggleActiveAsync_ActivatesAndClearsTermination()
        {
            var db = CreateInMemoryContext(nameof(ToggleActiveAsync_ActivatesAndClearsTermination));
            var existing = new Lease
            {
                Id = 21,
                UnitId = 1,
                TenantId = 1,
                IsActive = false,
                StartDateUtc = DateTime.UtcNow.AddDays(30),
                EndDateUtc = DateTime.UtcNow.AddDays(395),
                TerminatedAtUtc = DateTime.UtcNow.AddDays(-5)
            };
            db.Leases.Add(existing);
            db.SaveChanges();
            db.ChangeTracker.Clear();

            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()))
                .Returns((CancellationToken ct) => db.SaveChangesAsync(ct));
            _mapperMock.Setup(m => m.Map<LeaseReadDto>(It.IsAny<Lease>()))
                .Returns((Lease l) => new LeaseReadDto { Id = l.Id, IsActive = false, StoredIsActive = l.IsActive });

            var service = new LeaseService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);
            var result = await service.ToggleActiveAsync(existing.Id, Actor, TestContext.Current.CancellationToken);

            result.Should().NotBeNull();
            result!.StoredIsActive.Should().BeTrue();
            var persisted = db.Leases.AsNoTracking().Single();
            persisted.IsActive.Should().BeTrue();
            persisted.TerminatedAtUtc.Should().BeNull();
            _auditMock.Verify(a => a.AddAsync(
                Actor, "Activated", nameof(Lease), existing.Id,
                It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task ToggleActiveAsync_Throws_WhenActivationOverlapsAnotherActiveLease()
        {
            var db = CreateInMemoryContext(nameof(ToggleActiveAsync_Throws_WhenActivationOverlapsAnotherActiveLease));
            var start = DateTime.UtcNow.AddMonths(-1);
            db.Leases.Add(new Lease
            {
                Id = 22,
                UnitId = 1,
                TenantId = 1,
                IsActive = true,
                StartDateUtc = start,
                EndDateUtc = start.AddMonths(6)
            });
            db.Leases.Add(new Lease
            {
                Id = 23,
                UnitId = 1,
                TenantId = 2,
                IsActive = false,
                StartDateUtc = start,
                EndDateUtc = start.AddMonths(6)
            });
            db.SaveChanges();
            db.ChangeTracker.Clear();

            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            var service = new LeaseService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            var act = () => service.ToggleActiveAsync(23, Actor, TestContext.Current.CancellationToken);

            await act.Should().ThrowAsync<InvalidOperationException>()
                .WithMessage("Unit already has an active overlapping lease.");
            db.Leases.AsNoTracking().Single(l => l.Id == 23).IsActive.Should().BeFalse();
        }

        [Fact]
        public async Task DeleteAsync_Removes_WhenFound()
        {
            var existing = new Lease { Id = 50, UnitId = 1, TenantId = 1 };

            _leaseRepoMock.Setup(r => r.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>())).ReturnsAsync(existing);
            _leaseRepoMock.Setup(r => r.Remove(existing));
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            var db = CreateInMemoryContext(nameof(DeleteAsync_Removes_WhenFound));
            _paymentRepoMock.Setup(r => r.Query()).Returns(db.Payments);
            var service = new LeaseService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            var ok = await service.DeleteAsync(50, Actor, TestContext.Current.CancellationToken);

            ok.Should().BeTrue();
            _auditMock.Verify(a => a.AddAsync(
                Actor,
                "Deleted",
                nameof(Lease),
                50,
                It.IsAny<string>(),
                It.IsAny<CancellationToken>()), Times.Once);
        }
    }
}
