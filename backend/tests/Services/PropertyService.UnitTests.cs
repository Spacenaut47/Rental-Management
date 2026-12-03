using System.Threading.Tasks;
using AutoMapper;
using FluentAssertions;
using Moq;
using backend.Domain.Entities;
using backend.Dtos.Properties;
using backend.Repositories.Ef;
using Microsoft.EntityFrameworkCore;
using backend.Repositories.Interfaces;
using backend.Services.Implementations;
using Xunit;

namespace backend.Tests.Services.UnitTests
{
    public class PropertyServiceUnitTests
    {
        private readonly Mock<IUnitOfWork> _uowMock = new();
        private readonly Mock<IGenericRepository<Property>> _propRepoMock = new();
        private readonly Mock<IMapper> _mapperMock = new();

        public PropertyServiceUnitTests()
        {
            _uowMock.Setup(u => u.Properties).Returns(_propRepoMock.Object);
            _uowMock.Setup(u => u.Units).Returns(new GenericRepository<Unit>(CreateUnusedContext()));
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(new GenericRepository<MaintenanceRequest>(CreateUnusedContext()));
        }

        // Create an empty in-memory context. PropertyService reads through _uow, not this ctx.
        private static backend.Data.AppDbContext CreateUnusedContext(string dbName = "property_service_tests")
        {
            var options = new Microsoft.EntityFrameworkCore.DbContextOptionsBuilder<backend.Data.AppDbContext>()
                .UseInMemoryDatabase(dbName)
                .Options;
            return new backend.Data.AppDbContext(options);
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
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object);

            // Act
            var created = await service.CreateAsync(dto, TestContext.Current.CancellationToken);

            // Assert
            created.Should().NotBeNull();
            created.Name.Should().Be(dto.Name);

            _propRepoMock.Verify(r => r.AddAsync(It.Is<Property>(p => p.Name == dto.Name), It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
            _mapperMock.Verify(m => m.Map<Property>(It.IsAny<PropertyCreateDto>()), Times.Once);
            _mapperMock.Verify(m => m.Map<PropertyReadDto>(It.IsAny<Property>()), Times.Once);
        }

        [Fact]
        public async Task UpdateAsync_ReturnsNull_WhenNotFound()
        {
            // Arrange
            const int missingId = 999;
            _propRepoMock.Setup(r => r.GetByIdAsync(missingId, It.IsAny<CancellationToken>())).ReturnsAsync((Property?)null);

            var ctx = CreateUnusedContext();
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object);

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
            var res = await service.UpdateAsync(missingId, dto, TestContext.Current.CancellationToken);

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
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object);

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
            var updated = await service.UpdateAsync(existing.Id, dto, TestContext.Current.CancellationToken);

            // Assert
            updated.Should().NotBeNull();
            updated!.Name.Should().Be("NewName");

            _propRepoMock.Verify(r => r.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
            _mapperMock.Verify(m => m.Map(dto, existing), Times.Once);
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
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object);

            // Act
            var ok = await service.DeleteAsync(existing.Id, TestContext.Current.CancellationToken);

            // Assert
            ok.Should().BeTrue();
            _propRepoMock.Verify(r => r.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>()), Times.Once);
            _propRepoMock.Verify(r => r.Remove(It.Is<Property>(p => p.Id == existing.Id)), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task DeleteAsync_ReturnsFalse_WhenMissing()
        {
            // Arrange
            _propRepoMock.Setup(r => r.GetByIdAsync(999, It.IsAny<CancellationToken>())).ReturnsAsync((Property?)null);

            var ctx = CreateUnusedContext();
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object);

            // Act
            var ok = await service.DeleteAsync(999, TestContext.Current.CancellationToken);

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
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object);

            var act = () => service.DeleteAsync(property.Id);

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
            var service = new PropertyService(_uowMock.Object, _mapperMock.Object);

            var act = () => service.DeleteAsync(property.Id);

            await act.Should().ThrowAsync<InvalidOperationException>()
                .WithMessage("Cannot delete a property with maintenance requests.");
            _propRepoMock.Verify(r => r.Remove(It.IsAny<Property>()), Times.Never);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        }
    }
}
