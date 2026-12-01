# Cómo correr ChatOmnicanal (PentaBot) en local

Monorepo con dos apps: `apps/api` (.NET 8) y `apps/web` (React + Vite).

## Requisitos
- Docker Desktop (para Postgres + pgvector)
- .NET SDK 8
- Node.js (v22+)

## 1. Base de datos (Postgres + pgvector)
Desde `apps/api`:

```powershell
cd "C:\JUAN RUIZ\Trabajos\ChatOmnicanal\apps\api"
docker compose up -d postgres
```

> La API usa el **puerto 5436** (definido en `appsettings.json` y `docker-compose.yml`).
> El `.env.example` dice 5435 pero está desactualizado — ignoralo.

## 2. Backend (API)
Mismo directorio (`apps/api`):

```powershell
dotnet run --project src/ChatOmnicanal.API
```

- Queda en `http://localhost:8080`
- Modo **DevBypass** activado → no hace falta Clerk para entrar
- Las migraciones EF Core se aplican automáticamente al arrancar
- Groq y `Encryption:Key` ya vienen seteadas en `appsettings.Development.json`
- Los embeddings van por Groq por defecto (el placeholder de OpenAI no afecta)

## 3. Frontend (web)
Desde `apps/web`:

```powershell
cd "C:\JUAN RUIZ\Trabajos\ChatOmnicanal\apps\web"
npm install   # solo la primera vez
npm run dev
```

- Vite levanta en `http://localhost:5173`
- `.env.local` ya tiene `VITE_DEV_BYPASS_AUTH=true` → entrás directo sin login
- Wizard de onboarding nuevo: ir a **`/setup`**

## (Opcional) Evals de RAG
Con Postgres arriba y las API keys seteadas, desde `apps/api`:

```powershell
$env:EMBEDDINGS__APIKEY = "<tu-groq-key>"
$env:GROQ__APIKEY = "<tu-groq-key>"
dotnet run --project src/ChatOmnicanal.Evals
```

## Orden rápido (resumen)
1. `docker compose up -d postgres` (en `apps/api`)
2. `dotnet run --project src/ChatOmnicanal.API` (en `apps/api`) → http://localhost:8080
3. `npm run dev` (en `apps/web`) → http://localhost:5173 → `/setup`
