FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /src
COPY backend/Directory.Packages.props backend/Directory.Packages.props
COPY backend/Directory.Build.props backend/Directory.Build.props
COPY backend/api/backend.csproj backend/api/backend.csproj
RUN dotnet restore backend/api/backend.csproj
COPY backend/api backend/api
RUN dotnet publish backend/api/backend.csproj -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app/publish .
ENV ASPNETCORE_URLS=http://+:80
EXPOSE 80
ENTRYPOINT ["dotnet", "backend.dll"]
