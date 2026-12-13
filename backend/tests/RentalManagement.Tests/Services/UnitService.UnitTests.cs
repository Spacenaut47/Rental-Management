using System.Threading.Tasks;
using AutoMapper;
using FluentAssertions;
using Moq;
using RentalManagement.Domain.Entities;
using RentalManagement.Application.Dtos.Units;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Application.Contracts;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace RentalManagement.Tests.Services.UnitTests
{
    public class UnitServiceUnitTests
    {
        private readonly Mock<IUnitOfWork> _uowMock = new();
        private readonly Mock<IGenericRepository<Unit>> _unitRepoMock = new();
        private readonly Mock<IMapper> _mapperMock = new();
        private readonly Mock<IAuditLogService> _auditMock = new();

        private const string Actor = "unittest";

        public UnitServiceUnitTests()
        {
            _uowMock.Setup(u => u.Units).Returns(_unitRepoMock.Object);

            // By default, audit log calls succeed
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
            var options = new Microsoft.EntityFrameworkCore.DbContextOptionsBuilder<RentalManagement.Infrastructure.Persistence.AppDbContext>()
                .UseInMemoryDatabase(databaseName: dbName) // each test gets its own
                .Options;

            return new RentalManagement.Infrastructure.Persistence.AppDbContext(options);
        }


        [Fact]
        public async Task CreateAsync_AddsUnit_SavesAndLogs()
        {
            // Arrange
            var dto = new UnitCreateDto
            {
                PropertyId = 1,
                UnitNumber = "101",
                Bedrooms = 2,
                Bathrooms = 1,
                Rent = 1000,
                SizeSqFt = 750,
                IsOccupied = false
            };

            var entity = new Unit
            {
                Id = 42,
                PropertyId = dto.PropertyId,
                UnitNumber = dto.UnitNumber,
                Bedrooms = dto.Bedrooms,
                Bathrooms = dto.Bathrooms,
                Rent = dto.Rent,
                SizeSqFt = dto.SizeSqFt,
                IsOccupied = dto.IsOccupied
            };

            _mapperMock.Setup(m => m.Map<Unit>(It.IsAny<UnitCreateDto>())).Returns(entity);
            _mapperMock.Setup(m => m.Map<UnitReadDto>(It.IsAny<Unit>())).Returns(new UnitReadDto { Id = 42, UnitNumber = "101" });

            _unitRepoMock.Setup(r => r.AddAsync(It.IsAny<Unit>(), It.IsAny<CancellationToken>())).Returns(Task.CompletedTask);
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            // Mock property existence check
            var dbCtx = CreateInMemoryContext(nameof(CreateAsync_AddsUnit_SavesAndLogs));
            dbCtx.Properties.Add(new RentalManagement.Domain.Entities.Property
            {
                Id = 1,
                Name = "Test Property",
                AddressLine1 = "123",
                City = "C",
                State = "S",
                Zip = "Z",
                Country = "X"
            });
            dbCtx.SaveChanges();


            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(dbCtx));
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(new GenericRepository<MaintenanceRequest>(dbCtx));
            _uowMock.Setup(u => u.Units).Returns(new GenericRepository<Unit>(dbCtx));
            _uowMock.Setup(u => u.Properties).Returns(new GenericRepository<Property>(dbCtx));
            var service = new UnitService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            // Act
            var created = await service.CreateAsync(dto, Actor, TestContext.Current.CancellationToken);

            // Assert
            created.Should().NotBeNull();
            created.Id.Should().Be(42);

            dbCtx.SaveChanges();
            dbCtx.Units.Count(u => u.UnitNumber == "101").Should().Be(1);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
            _auditMock.Verify(a => a.WriteAsync(Actor, "Created", nameof(Unit), 42, It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task UpdateAsync_ReturnsNull_WhenNotFound()
        {
            var ctx = CreateInMemoryContext(nameof(UpdateAsync_ReturnsNull_WhenNotFound));
            _uowMock.Setup(u => u.Units).Returns(new GenericRepository<Unit>(ctx));
            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(ctx));
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(new GenericRepository<MaintenanceRequest>(ctx));
            var service = new UnitService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            var dto = new UnitUpdateDto { PropertyId = 1, UnitNumber = "X" };

            // Act
            var res = await service.UpdateAsync(999, dto, Actor, TestContext.Current.CancellationToken);

            // Assert
            res.Should().BeNull();
            _auditMock.Verify(a => a.WriteAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()), Times.Never);
        }

        [Fact]
        public async Task UpdateAsync_Updates_WhenExists()
        {
            // Arrange
            var existing = new Unit { Id = 10, PropertyId = 1, UnitNumber = "10A" };
            var now = DateTime.UtcNow;
            var ctx = CreateInMemoryContext(nameof(UpdateAsync_Updates_WhenExists));
            ctx.Units.Add(existing);
            ctx.Leases.Add(new Lease
            {
                Id = 1,
                UnitId = existing.Id,
                TenantId = 1,
                IsActive = true,
                StartDateUtc = now.AddDays(-1),
                EndDateUtc = now.AddDays(1)
            });
            ctx.SaveChanges();
            _uowMock.Setup(u => u.Units).Returns(new GenericRepository<Unit>(ctx));

            _mapperMock.Setup(m => m.Map(It.IsAny<UnitUpdateDto>(), It.IsAny<Unit>()))
                .Callback((UnitUpdateDto src, Unit dest) =>
                {
                    dest.UnitNumber = src.UnitNumber;
                });

            _mapperMock.Setup(m => m.Map<UnitReadDto>(It.IsAny<Unit>()))
                .Returns((Unit u) => new UnitReadDto { Id = u.Id, UnitNumber = u.UnitNumber });

            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(ctx));
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(new GenericRepository<MaintenanceRequest>(ctx));
            var service = new UnitService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            var dto = new UnitUpdateDto { PropertyId = 1, UnitNumber = "10B" };

            // Act
            var updated = await service.UpdateAsync(existing.Id, dto, Actor, TestContext.Current.CancellationToken);

            // Assert
            updated.Should().NotBeNull();
            updated!.UnitNumber.Should().Be("10B");
            updated.IsOccupied.Should().BeTrue();

            _auditMock.Verify(a => a.AddAsync(
                Actor,
                "Updated",
                nameof(Unit),
                existing.Id,
                It.IsAny<string>(),
                It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task DeleteAsync_Removes_WhenExists()
        {
            // Arrange
            var existing = new Unit { Id = 55, PropertyId = 1, UnitNumber = "DEL" };

            _unitRepoMock.Setup(r => r.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>())).ReturnsAsync(existing);
            _unitRepoMock.Setup(r => r.Remove(It.IsAny<Unit>()));
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            var ctx = CreateInMemoryContext(nameof(DeleteAsync_Removes_WhenExists));
            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(ctx));
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(new GenericRepository<MaintenanceRequest>(ctx));
            var service = new UnitService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            // Act
            var ok = await service.DeleteAsync(existing.Id, Actor, TestContext.Current.CancellationToken);

            // Assert
            ok.Should().BeTrue();
            _auditMock.Verify(a => a.AddAsync(
                Actor,
                "Deleted",
                nameof(Unit),
                existing.Id,
                It.IsAny<string>(),
                It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task DeleteAsync_ReturnsFalse_WhenNotFound()
        {
            // Arrange
            _unitRepoMock.Setup(r => r.GetByIdAsync(999, It.IsAny<CancellationToken>())).ReturnsAsync((Unit?)null);

            var ctx = CreateInMemoryContext(nameof(DeleteAsync_ReturnsFalse_WhenNotFound));
            _uowMock.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(ctx));
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(new GenericRepository<MaintenanceRequest>(ctx));
            var service = new UnitService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            // Act
            var ok = await service.DeleteAsync(999, Actor, TestContext.Current.CancellationToken);

            // Assert
            ok.Should().BeFalse();
            _auditMock.Verify(a => a.WriteAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()), Times.Never);
        }
    }
}
