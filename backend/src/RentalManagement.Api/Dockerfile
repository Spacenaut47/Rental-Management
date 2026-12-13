FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /src
COPY backend/Directory.Packages.props backend/Directory.Packages.props
COPY backend/Directory.Build.props backend/Directory.Build.props
COPY backend/src/RentalManagement.Api/RentalManagement.Api.csproj backend/src/RentalManagement.Api/RentalManagement.Api.csproj
COPY backend/src/RentalManagement.Application/RentalManagement.Application.csproj backend/src/RentalManagement.Application/RentalManagement.Application.csproj
COPY backend/src/RentalManagement.Domain/RentalManagement.Domain.csproj backend/src/RentalManagement.Domain/RentalManagement.Domain.csproj
COPY backend/src/RentalManagement.Infrastructure/RentalManagement.Infrastructure.csproj backend/src/RentalManagement.Infrastructure/RentalManagement.Infrastructure.csproj
RUN dotnet restore backend/src/RentalManagement.Api/RentalManagement.Api.csproj
COPY backend/src backend/src
RUN dotnet publish backend/src/RentalManagement.Api/RentalManagement.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app/publish .
ENV ASPNETCORE_URLS=http://+:80
EXPOSE 80
ENTRYPOINT ["dotnet", "RentalManagement.Api.dll"]
