---
name: sync-openapi
description: >-
  Use this skill whenever backend controllers, routes, query parameters, or DTOs
  change and frontend/src/types/api.generated.ts must be regenerated and
  verified against the backend OpenAPI v1 specification without disturbing a
  running local dev server.
---

# Sync OpenAPI TypeScript Client Types

Regenerates `frontend/src/types/api.generated.ts` from the backend OpenAPI
document and verifies parity with `pnpm run check:api` (matching CI's `API drift`
job).

## Steps

1. **Build the backend in Release** (avoids DLL file locks if a Debug dev server
   is already running on port `5180`):

   ```powershell
   dotnet build backend/rental-management.slnx --configuration Release --no-restore
   ```

2. **Boot the Release API on an isolated port (`5189`)** with temporary SQLite
   databases in `$env:TEMP` (`ASPNETCORE_ENVIRONMENT=Development`), fetch
   `/openapi/v1.json`, regenerate `api.generated.ts`, verify `check:api`, and
   clean up:

   ```powershell
   $tmpDb = Join-Path $env:TEMP ("rm-openapi-" + [Guid]::NewGuid().ToString("N") + ".db")
   $tmpLog = Join-Path $env:TEMP ("rm-openapi-log-" + [Guid]::NewGuid().ToString("N") + ".db")
   $specPath = Join-Path $env:TEMP "rm-openapi-v1.json"
   $outDir = Join-Path $env:TEMP ("hey-api-" + [Guid]::NewGuid().ToString("N"))
   $env:ASPNETCORE_ENVIRONMENT = "Development"
   $env:ConnectionStrings__DefaultConnection = "Data Source=$tmpDb;"
   $env:Serilog__WriteTo__1__Args__sqliteDbPath = $tmpLog
   $apiProc = Start-Process -FilePath "dotnet" `
     -ArgumentList "run --project backend/src/RentalManagement.Api/RentalManagement.Api.csproj --configuration Release --no-build --urls http://127.0.0.1:5189" `
     -PassThru -WindowStyle Hidden
   try {
     $fetched = $false
     for ($i = 0; $i -lt 30; $i++) {
       try {
         Invoke-WebRequest -Uri "http://127.0.0.1:5189/openapi/v1.json" -OutFile $specPath -UseBasicParsing -ErrorAction Stop
         $fetched = $true
         break
       } catch {
         Start-Sleep -Seconds 1
       }
     }
     if (-not $fetched) { throw "Timed out waiting for OpenAPI spec on port 5189" }

     Push-Location frontend
     pnpm exec openapi-ts --input $specPath --output $outDir --silent
     Copy-Item (Join-Path $outDir "types.gen.ts") "src/types/api.generated.ts" -Force
     $env:OPENAPI_INPUT = $specPath
     pnpm run check:api
     Pop-Location
   } finally {
     if ($apiProc -and -not $apiProc.HasExited) { Stop-Process -Id $apiProc.Id -Force }
     Remove-Item "$tmpDb*", "$tmpLog*", $specPath, $outDir -Recurse -Force -ErrorAction SilentlyContinue
   }
   ```

3. **Do NOT run Prettier on `frontend/src/types/api.generated.ts`:**
   - `frontend/scripts/check-api.mjs` compares raw `openapi-ts` output against
     `src/types/api.generated.ts`. Formatting it manually can cause CI `API drift`
     to fail.

4. **CI artifact fallback:**
   - If a CI run already uploaded `openapi-v1` (e.g. after an `API drift`
     failure), download it via `gh run download <run-id> --name openapi-v1` and
     run `openapi-ts` + `OPENAPI_INPUT=... pnpm run check:api` against it for
     byte-for-byte parity with CI.
