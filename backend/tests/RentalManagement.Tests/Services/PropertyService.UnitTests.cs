using System.Threading.Tasks;
using AutoMapper;
using FluentAssertions;
using Moq;
using RentalManagement.Domain.Entities;
using RentalManagement.Application.Dtos.Properties;
using RentalManagement.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using Microsoft.Data.Sqlite;
using Xunit;

namespace RentalManagement.Tests.Services.UnitTests
{
    public class PropertyServiceUnitTests
    {
        private readonly Mock<IUnitOfWork> _uowMock = new();
        private readonly Mock<IGenericRepository<Property>> _propRepoMock = new();
        private readonly Mock<IMapper> _mapperMock = new();
        private readonly Mock<RentalManagement.Application.Contracts.IAuditLogService> _auditMock = new();

        private const string Actor = "unittest";

        public PropertyServiceUnitTests()
        {
            _auditMock.Setup(a => a.WriteAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()
            )).Returns(Task.CompletedTask);
            _auditMock.Setup(a => a.AddAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()
            )).Returns(Task.CompletedTask);
            _uowMock.Setup(u => u.Properties).Returns(_propRepoMock.Object);
            _uowMock.Setup(u => u.Units).Returns(new GenericRepository<Unit>(CreateUnusedContext()));
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(new GenericRepository<MaintenanceRequest>(CreateUnusedContext()));
        }

        // Create an empty in-memory context. PropertyService reads through _uow, not this ctx.
        private static RentalManagement.Infrastructure.Persistence.AppDbContext CreateUnusedContext(string dbName = "property_service_tests")
        {
            var options = new Microsoft.EntityFrameworkCore.DbContextOptionsBuilder<RentalManagement.Infrastructure.Persistence.AppDbContext>()
                .UseInMemoryDatabase(dbName)
                .Options;
            return new RentalManagement.Infrastructure.Persistence.AppDbContext(options);
        }

        [Fact]
        public async Task CreateAsync_Maps_AddsAndSaves_ReturnsReadDto()
        {
            // Arrange
            var dto = new PropertyCreateDto
            {
                Name = "UnitTestProp",
                AddressLine1 = "Addr",
                City = "C",
                State = "S",
                Zip = "Z",
                Country = "X"
            };

            _mapperMock.Setup(m => m.Map<Property>(It.IsAny<PropertyCreateDto>()))
                .Returns((PropertyCreateDto c) => new Property
                {
                    Name = c.Name,
                    AddressLine1 = c.AddressLine1,
                    City = c.City,
                    State = c.State,
                    Zip = c.Zip,
                    Country = c.Country
                });

            _mapperMock.Setup(m => m.Map<PropertyReadDto>(It.IsAny<Property>()))
                .Returns((Property p) => new PropertyReadDto
                {
                    Id = p.Id,
                    Name = p.Name,
                    AddressLine1 = p.AddressLine1,
                    City = p.City,
                    State = p.State,
                    Zip = p.Zip,
                    Country = p.Country
                });

            _propRepoMock.Setup(r => r.AddAsync(It.IsAny<Property>(), It.IsAny<CancellationToken>())).Returns(Task.CompletedTask);
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            var ctx = CreateUnusedContext();
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            // Act
            var created = await service.CreateAsync(dto, Actor, TestContext.Current.CancellationToken);

            // Assert
            created.Should().NotBeNull();
            created.Name.Should().Be(dto.Name);

            _propRepoMock.Verify(r => r.AddAsync(It.Is<Property>(p => p.Name == dto.Name), It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
            _mapperMock.Verify(m => m.Map<Property>(It.IsAny<PropertyCreateDto>()), Times.Once);
            _mapperMock.Verify(m => m.Map<PropertyReadDto>(It.IsAny<Property>()), Times.Once);
            _auditMock.Verify(a => a.WriteAsync(Actor, "Created", nameof(Property), It.IsAny<int?>(),
                It.Is<string?>(d => d != null && d.Contains(dto.Name)), It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task UpdateAsync_ReturnsNull_WhenNotFound()
        {
            // Arrange
            const int missingId = 999;
            _propRepoMock.Setup(r => r.GetByIdAsync(missingId, It.IsAny<CancellationToken>())).ReturnsAsync((Property?)null);

            var ctx = CreateUnusedContext();
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            var dto = new PropertyUpdateDto
            {
                Name = "Nope",
                AddressLine1 = "A",
                City = "C",
                State = "S",
                Zip = "Z",
                Country = "X"
            };

            // Act
            var res = await service.UpdateAsync(missingId, dto, Actor, TestContext.Current.CancellationToken);

            // Assert
            res.Should().BeNull();
            _propRepoMock.Verify(r => r.GetByIdAsync(missingId, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        [Fact]
        public async Task UpdateAsync_Updates_WhenExists()
        {
            // Arrange
            var existing = new Property
            {
                Id = 10,
                Name = "OldName",
                AddressLine1 = "OldAddr",
                City = "OldCity",
                State = "OS",
                Zip = "OZ",
                Country = "OX"
            };

            _propRepoMock.Setup(r => r.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>())).ReturnsAsync(existing);

            _mapperMock.Setup(m => m.Map(It.IsAny<PropertyUpdateDto>(), It.IsAny<Property>()))
                .Callback((PropertyUpdateDto src, Property dest) =>
                {
                    dest.Name = src.Name;
                    dest.AddressLine1 = src.AddressLine1;
                    dest.City = src.City;
                    dest.State = src.State;
                    dest.Zip = src.Zip;
                    dest.Country = src.Country;
                });

            _mapperMock.Setup(m => m.Map<PropertyReadDto>(It.IsAny<Property>()))
                .Returns((Property p) => new PropertyReadDto
                {
                    Id = p.Id,
                    Name = p.Name,
                    AddressLine1 = p.AddressLine1,
                    City = p.City,
                    State = p.State,
                    Zip = p.Zip,
                    Country = p.Country
                });

            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            var ctx = CreateUnusedContext();
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            var dto = new PropertyUpdateDto
            {
                Name = "NewName",
                AddressLine1 = existing.AddressLine1,
                City = existing.City,
                State = existing.State,
                Zip = existing.Zip,
                Country = existing.Country
            };

            // Act
            var updated = await service.UpdateAsync(existing.Id, dto, Actor, TestContext.Current.CancellationToken);

            // Assert
            updated.Should().NotBeNull();
            updated!.Name.Should().Be("NewName");

            _propRepoMock.Verify(r => r.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
            _mapperMock.Verify(m => m.Map(dto, existing), Times.Once);
            _auditMock.Verify(a => a.AddAsync(Actor, "Updated", nameof(Property), existing.Id,
                It.Is<string?>(d => d != null && d.Contains("NewName")), It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task DeleteAsync_RemovesAndSaves_WhenExists()
        {
            // Arrange
            var existing = new Property
            {
                Id = 55,
                Name = "ToDelete",
                AddressLine1 = "Addr",
                City = "C",
                State = "S",
                Zip = "Z",
                Country = "X"
            };

            _propRepoMock.Setup(r => r.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>())).ReturnsAsync(existing);
            _propRepoMock.Setup(r => r.Remove(It.IsAny<Property>()));
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            var ctx = CreateUnusedContext();
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            // Act
            var ok = await service.DeleteAsync(existing.Id, Actor, TestContext.Current.CancellationToken);

            // Assert
            ok.Should().BeTrue();
            _propRepoMock.Verify(r => r.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>()), Times.Once);
            _propRepoMock.Verify(r => r.Remove(It.Is<Property>(p => p.Id == existing.Id)), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
            _auditMock.Verify(a => a.AddAsync(Actor, "Deleted", nameof(Property), existing.Id,
                It.Is<string?>(d => d != null && d.Contains(existing.Name)), It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task DeleteAsync_ReturnsFalse_WhenMissing()
        {
            // Arrange
            _propRepoMock.Setup(r => r.GetByIdAsync(999, It.IsAny<CancellationToken>())).ReturnsAsync((Property?)null);

            var ctx = CreateUnusedContext();
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            // Act
            var ok = await service.DeleteAsync(999, Actor, TestContext.Current.CancellationToken);

            // Assert
            ok.Should().BeFalse();
            _propRepoMock.Verify(r => r.GetByIdAsync(999, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        [Fact]
        public async Task DeleteAsync_Throws_WhenPropertyHasUnits()
        {
            var property = new Property
            {
                Id = 71,
                Name = "Occupied Property",
                AddressLine1 = "1 Main Street",
                City = "Springfield",
                State = "IL",
                Zip = "62701",
                Country = "USA"
            };
            var db = CreateUnusedContext(nameof(DeleteAsync_Throws_WhenPropertyHasUnits));
            db.Properties.Add(property);
            db.Units.Add(new Unit
            {
                Id = 1,
                PropertyId = property.Id,
                UnitNumber = "1A",
                Bedrooms = 1,
                Bathrooms = 1,
                Rent = 1000,
                SizeSqFt = 500
            });
            await db.SaveChangesAsync(TestContext.Current.CancellationToken);

            _propRepoMock.Setup(r => r.GetByIdAsync(property.Id, It.IsAny<CancellationToken>())).ReturnsAsync(property);
            _uowMock.Setup(u => u.Units).Returns(new GenericRepository<Unit>(db));
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            var act = () => service.DeleteAsync(property.Id, Actor);

            await act.Should().ThrowAsync<InvalidOperationException>()
                .WithMessage("Cannot delete a property that still has units.");
            _propRepoMock.Verify(r => r.Remove(It.IsAny<Property>()), Times.Never);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        [Fact]
        public async Task DeleteAsync_Throws_WhenPropertyHasMaintenanceRequests()
        {
            var property = new Property
            {
                Id = 72,
                Name = "Property With Maintenance",
                AddressLine1 = "2 Main Street",
                City = "Springfield",
                State = "IL",
                Zip = "62701",
                Country = "USA"
            };
            var db = CreateUnusedContext(nameof(DeleteAsync_Throws_WhenPropertyHasMaintenanceRequests));
            db.Properties.Add(property);
            db.MaintenanceRequests.Add(new MaintenanceRequest
            {
                Id = 1,
                PropertyId = property.Id,
                Title = "Repair request"
            });
            await db.SaveChangesAsync(TestContext.Current.CancellationToken);

            _propRepoMock.Setup(r => r.GetByIdAsync(property.Id, It.IsAny<CancellationToken>())).ReturnsAsync(property);
            _uowMock.Setup(u => u.Units).Returns(new GenericRepository<Unit>(db));
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>())
                .Returns(new GenericRepository<MaintenanceRequest>(db));
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object, _auditMock.Object);

            var act = () => service.DeleteAsync(property.Id, Actor);

            await act.Should().ThrowAsync<InvalidOperationException>()
                .WithMessage("Cannot delete a property with maintenance requests.");
            _propRepoMock.Verify(r => r.Remove(It.IsAny<Property>()), Times.Never);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }

        private static RentalManagement.Infrastructure.Persistence.AppDbContext CreateSqliteContext(SqliteConnection connection)
            => new(new DbContextOptionsBuilder<RentalManagement.Infrastructure.Persistence.AppDbContext>().UseSqlite(connection).Options);

        [Fact]
        public async Task CreateAsync_RollsBackProperty_WhenAuditWriteFails()
        {
            var cancellationToken = TestContext.Current.CancellationToken;
            await using var connection = new SqliteConnection("Data Source=:memory:");
            await connection.OpenAsync(cancellationToken);
            await using var db = CreateSqliteContext(connection);
            await db.Database.EnsureCreatedAsync(cancellationToken);

            var dto = new PropertyCreateDto
            {
                Name = "Rollback Towers",
                AddressLine1 = "1 Main St",
                City = "Springfield",
                State = "IL",
                Zip = "62701",
                Country = "USA"
            };
            _mapperMock.Setup(m => m.Map<Property>(dto)).Returns(new Property
            {
                Name = dto.Name,
                AddressLine1 = dto.AddressLine1,
                City = dto.City,
                State = dto.State,
                Zip = dto.Zip,
                Country = dto.Country
            });
            var failingAudit = new Mock<RentalManagement.Application.Contracts.IAuditLogService>();
            failingAudit.Setup(a => a.WriteAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("audit unavailable"));

            var service = new PropertyService(new UnitOfWork(db), _mapperMock.Object, failingAudit.Object);

            var act = () => service.CreateAsync(dto, Actor);

            await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("audit unavailable");
            (await db.Properties.AsNoTracking().CountAsync(cancellationToken)).Should().Be(0);
        }

        [Fact]
        public async Task CreateAsync_WritesAuditEntry_OnSuccess()
        {
            var cancellationToken = TestContext.Current.CancellationToken;
            await using var connection = new SqliteConnection("Data Source=:memory:");
            await connection.OpenAsync(cancellationToken);
            await using var db = CreateSqliteContext(connection);
            await db.Database.EnsureCreatedAsync(cancellationToken);

            var dto = new PropertyCreateDto
            {
                Name = "Audited Heights",
                AddressLine1 = "2 Main St",
                City = "Springfield",
                State = "IL",
                Zip = "62701",
                Country = "USA"
            };
            _mapperMock.Setup(m => m.Map<Property>(dto)).Returns(new Property
            {
                Name = dto.Name,
                AddressLine1 = dto.AddressLine1,
                City = dto.City,
                State = dto.State,
                Zip = dto.Zip,
                Country = dto.Country
            });
            _mapperMock.Setup(m => m.Map<PropertyReadDto>(It.IsAny<Property>()))
                .Returns((Property p) => new PropertyReadDto { Id = p.Id, Name = p.Name, AddressLine1 = p.AddressLine1, City = p.City, State = p.State, Zip = p.Zip, Country = p.Country });

            var uow = new UnitOfWork(db);
            var service = new PropertyService(uow, _mapperMock.Object, new AuditLogService(uow, _mapperMock.Object));

            var created = await service.CreateAsync(dto, Actor, cancellationToken);

            var audit = await db.AuditLogs.AsNoTracking().SingleAsync(cancellationToken);
            audit.Actor.Should().Be(Actor);
            audit.Action.Should().Be("Created");
            audit.EntityName.Should().Be(nameof(Property));
            audit.EntityId.Should().Be(created.Id);
            audit.Details.Should().Contain(dto.Name);
        }

        [Fact]
        public async Task UpdateAsync_RollsBack_WhenAuditFails()
        {
            var cancellationToken = TestContext.Current.CancellationToken;
            await using var connection = new SqliteConnection("Data Source=:memory:");
            await connection.OpenAsync(cancellationToken);
            await using var db = CreateSqliteContext(connection);
            await db.Database.EnsureCreatedAsync(cancellationToken);
            db.Properties.Add(new Property
            {
                Id = 5,
                Name = "Original Name",
                AddressLine1 = "1 Main St",
                City = "Springfield",
                State = "IL",
                Zip = "62701",
                Country = "USA"
            });
            await db.SaveChangesAsync(cancellationToken);
            db.ChangeTracker.Clear();

            var dto = new PropertyUpdateDto
            {
                Name = "Changed Name",
                AddressLine1 = "1 Main St",
                City = "Springfield",
                State = "IL",
                Zip = "62701",
                Country = "USA"
            };
            _mapperMock.Setup(m => m.Map(It.IsAny<PropertyUpdateDto>(), It.IsAny<Property>()))
                .Callback((PropertyUpdateDto src, Property dest) => dest.Name = src.Name);
            var failingAudit = new Mock<RentalManagement.Application.Contracts.IAuditLogService>();
            failingAudit.Setup(a => a.AddAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("audit unavailable"));

            var service = new PropertyService(new UnitOfWork(db), _mapperMock.Object, failingAudit.Object);

            var act = () => service.UpdateAsync(5, dto, Actor);

            await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("audit unavailable");
            var persisted = await db.Properties.AsNoTracking().SingleAsync(cancellationToken);
            persisted.Name.Should().Be("Original Name");
        }

        [Fact]
        public async Task DeleteAsync_RollsBack_WhenAuditFails()
        {
            var cancellationToken = TestContext.Current.CancellationToken;
            await using var connection = new SqliteConnection("Data Source=:memory:");
            await connection.OpenAsync(cancellationToken);
            await using var db = CreateSqliteContext(connection);
            await db.Database.EnsureCreatedAsync(cancellationToken);
            db.Properties.Add(new Property
            {
                Id = 6,
                Name = "Keep Me",
                AddressLine1 = "1 Main St",
                City = "Springfield",
                State = "IL",
                Zip = "62701",
                Country = "USA"
            });
            await db.SaveChangesAsync(cancellationToken);
            db.ChangeTracker.Clear();

            var failingAudit = new Mock<RentalManagement.Application.Contracts.IAuditLogService>();
            failingAudit.Setup(a => a.AddAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<int?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException("audit unavailable"));

            var service = new PropertyService(new UnitOfWork(db), _mapperMock.Object, failingAudit.Object);

            var act = () => service.DeleteAsync(6, Actor);

            await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("audit unavailable");
            (await db.Properties.AsNoTracking().CountAsync(cancellationToken)).Should().Be(1);
        }
    }
}
