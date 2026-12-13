using AutoMapper;
using FluentAssertions;
using Moq;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Application.Contracts;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace RentalManagement.Tests.Services
{
    public class MaintenanceServiceUnitTests
    {
        private readonly Mock<IUnitOfWork> _uowMock = new();
        private readonly Mock<IAuditLogService> _auditMock = new();

        private const string Actor = "unittest";

        private static AppDbContext CreateInMemoryContext(string dbName)
        {
            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseInMemoryDatabase(databaseName: dbName)
                .Options;
            return new AppDbContext(options);
        }

        /// <summary>
        /// Provides a real AutoMapper configuration so ProjectTo<> works
        /// </summary>
        private static IMapper CreateRealMapper()
        {
            var config = new MapperConfiguration(cfg =>
            {
                cfg.CreateMap<MaintenanceRequest, MaintenanceReadDto>();
                cfg.CreateMap<MaintenanceCreateDto, MaintenanceRequest>();
                cfg.CreateMap<MaintenanceUpdateDto, MaintenanceRequest>();
            }, NullLoggerFactory.Instance);
            return config.CreateMapper();
        }

        [Fact]
        public async Task CreateAsync_AddsRequest_SavesAndLogs()
        {
            var db = CreateInMemoryContext(nameof(CreateAsync_AddsRequest_SavesAndLogs));
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(new GenericRepository<MaintenanceRequest>(db));
            db.Properties.Add(new RentalManagement.Domain.Entities.Property
            {
                Id = 1,
                Name = "Test Property",
                AddressLine1 = "123",
                City = "C",
                State = "S",
                Zip = "Z",
                Country = "X"
            });
            db.SaveChanges();

            _uowMock.Setup(u => u.GetRepository<Property>()).Returns(new GenericRepository<Property>(db));

            _auditMock.Setup(a => a.WriteAsync(It.IsAny<string>(), It.IsAny<string>(),
                                               It.IsAny<string>(), It.IsAny<int?>(), It.IsAny<string?>(),
                                               It.IsAny<CancellationToken>()))
                      .Returns(Task.CompletedTask);
            _auditMock.Setup(a => a.AddAsync(
                    It.IsAny<string>(),
                    It.IsAny<string>(),
                    It.IsAny<string>(),
                    It.IsAny<int?>(),
                    It.IsAny<string?>(),
                    It.IsAny<CancellationToken>()))
                .Returns(Task.CompletedTask);

            var mapper = CreateRealMapper();
            var service = new MaintenanceService(_uowMock.Object, mapper, _auditMock.Object);

            var dto = new MaintenanceCreateDto
            {
                PropertyId = 1,
                Title = "Broken AC",
                Description = "AC not cooling"
            };

            var created = await service.CreateAsync(dto, Actor, TestContext.Current.CancellationToken);

            created.Should().NotBeNull();
            created.Title.Should().Be("Broken AC");

            db.MaintenanceRequests.Should().NotBeNull();
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
            _uowMock.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
            _auditMock.Verify(a => a.WriteAsync(Actor, "Created", nameof(MaintenanceRequest),
                                                It.IsAny<int>(), "Broken AC", It.IsAny<CancellationToken>()), Times.Once);
        }

        [Fact]
        public async Task GetAsync_ReturnsFilteredResults()
        {
            var db = CreateInMemoryContext(nameof(GetAsync_ReturnsFilteredResults));
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(new GenericRepository<MaintenanceRequest>(db));
            db.MaintenanceRequests.Add(new MaintenanceRequest { Id = 1, PropertyId = 1, Title = "Leak" });
            db.MaintenanceRequests.Add(new MaintenanceRequest { Id = 2, PropertyId = 2, Title = "AC Issue" });
            db.SaveChanges();

            var mapper = CreateRealMapper();
            var service = new MaintenanceService(_uowMock.Object, mapper, _auditMock.Object);

            var results = await service.GetAsync(new PagedQuery(), propertyId: 1, cancellationToken: TestContext.Current.CancellationToken);

            results.Items.Should().ContainSingle(r => r.Title == "Leak");
        }

        [Fact]
        public async Task GetById_ReturnsNull_WhenMissing()
        {
            var db = CreateInMemoryContext(nameof(GetById_ReturnsNull_WhenMissing));
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(new GenericRepository<MaintenanceRequest>(db));

            var mapper = CreateRealMapper();
            var service = new MaintenanceService(_uowMock.Object, mapper, _auditMock.Object);

            var result = await service.GetByIdAsync(999, TestContext.Current.CancellationToken);

            result.Should().BeNull();
        }

        [Fact]
        public async Task UpdateAsync_Updates_WhenExists()
        {
            var db = CreateInMemoryContext(nameof(UpdateAsync_Updates_WhenExists));

            var existing = new MaintenanceRequest { Id = 10, PropertyId = 1, Title = "Old" };
            db.MaintenanceRequests.Add(existing);
            db.SaveChanges();

            var repoMock = new Mock<IGenericRepository<MaintenanceRequest>>();
            repoMock.Setup(r => r.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>())).ReturnsAsync(existing);
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(repoMock.Object);
            repoMock.Setup(r => r.Query()).Returns(db.MaintenanceRequests);
            repoMock.Setup(r => r.AddAsync(It.IsAny<MaintenanceRequest>(), It.IsAny<CancellationToken>())).Returns(Task.CompletedTask);
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            var mapper = CreateRealMapper();
            var service = new MaintenanceService(_uowMock.Object, mapper, _auditMock.Object);

            var dto = new MaintenanceUpdateDto { Title = "Updated", Description = "Fixed", Priority = Domain.Enums.MaintenancePriority.Low, Status = Domain.Enums.MaintenanceStatus.InProgress };

            var updated = await service.UpdateAsync(existing.Id, dto, Actor, TestContext.Current.CancellationToken);

            updated.Should().NotBeNull();
            updated!.Title.Should().Be("Updated");
        }

        [Fact]
        public async Task DeleteAsync_Removes_WhenExists()
        {
            var db = CreateInMemoryContext(nameof(DeleteAsync_Removes_WhenExists));

            var existing = new MaintenanceRequest { Id = 20, PropertyId = 1, Title = "DeleteMe" };
            db.MaintenanceRequests.Add(existing);
            db.SaveChanges();

            var repoMock = new Mock<IGenericRepository<MaintenanceRequest>>();
            repoMock.Setup(r => r.GetByIdAsync(existing.Id, It.IsAny<CancellationToken>())).ReturnsAsync(existing);
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(repoMock.Object);
            repoMock.Setup(r => r.Query()).Returns(db.MaintenanceRequests);
            repoMock.Setup(r => r.AddAsync(It.IsAny<MaintenanceRequest>(), It.IsAny<CancellationToken>())).Returns(Task.CompletedTask);
            _uowMock.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

            var mapper = CreateRealMapper();
            var service = new MaintenanceService(_uowMock.Object, mapper, _auditMock.Object);

            var ok = await service.DeleteAsync(existing.Id, Actor, TestContext.Current.CancellationToken);

            ok.Should().BeTrue();
            repoMock.Verify(r => r.Remove(It.IsAny<MaintenanceRequest>()), Times.Once);
        }

        [Fact]
        public async Task DeleteAsync_ReturnsFalse_WhenNotFound()
        {
            var db = CreateInMemoryContext(nameof(DeleteAsync_ReturnsFalse_WhenNotFound));

            var repoMock = new Mock<IGenericRepository<MaintenanceRequest>>();
            repoMock.Setup(r => r.GetByIdAsync(999, It.IsAny<CancellationToken>())).ReturnsAsync((MaintenanceRequest?)null);
            _uowMock.Setup(u => u.GetRepository<MaintenanceRequest>()).Returns(repoMock.Object);
            repoMock.Setup(r => r.Query()).Returns(db.MaintenanceRequests);
            repoMock.Setup(r => r.AddAsync(It.IsAny<MaintenanceRequest>(), It.IsAny<CancellationToken>())).Returns(Task.CompletedTask);

            var mapper = CreateRealMapper();
            var service = new MaintenanceService(_uowMock.Object, mapper, _auditMock.Object);

            var ok = await service.DeleteAsync(999, Actor, TestContext.Current.CancellationToken);

            ok.Should().BeFalse();
        }
    }
}
