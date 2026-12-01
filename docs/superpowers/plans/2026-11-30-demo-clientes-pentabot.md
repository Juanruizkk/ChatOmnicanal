# Demo para clientes PentaBot — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir una demo client-facing de PentaBot, hosteada como sitio estático en Vercel (frontend-only, sin backend/DB/keys), reutilizando las pantallas reales del producto alimentadas por una capa mock con estado en memoria (MSW).

**Architecture:** Todo vive en `apps/web`. Una "demo DB" en memoria (módulo `src/demo/`) mantiene 3 perfiles: uno en blanco para el onboarding + dos pre-cargados (concesionaria de autos, indumentaria). Un `activeProfileId` (persistido en localStorage) decide qué perfil sirven los handlers MSW. El onboarding escribe sobre su perfil (persistido en localStorage); la memoria del bot se **proyecta** desde los datos estructurados; el bot del simulador responde con un motor de intenciones guionado (match por palabras clave + fallback a handoff). Una Home de demo con 3 tarjetas y una barra superior permiten cambiar de perfil. El dev-bypass ya saltea Clerk, así que no hay login.

**Tech Stack:** React 18 + Vite + TypeScript, TanStack Query, MSW 2.15 (service worker, ya instalado), Tailwind (tema PentaBot ya existente), Vitest (a instalar, solo para la lógica pura), Vercel (hosting estático).

---

## File Structure

**Nuevos (todos en `apps/web/`):**
- `src/demo/types.ts` — tipo `DemoProfile` (agrupa todos los datos estructurados + conversaciones de un perfil) y `ProfileId`.
- `src/demo/demoData.ts` — seed: perfil `autos`, perfil `indumentaria`, y plantilla en blanco `onboarding`.
- `src/demo/memoryProjection.ts` — función pura `projectMemory(profile): MemoryChunk[]` (espeja las categorías del `ConfigChunkProjector` del backend). Con tests.
- `src/demo/botBrain.ts` — función pura `runBot(profile, userMessage, history): BotSimulateResponse` (intenciones + handoff). Con tests.
- `src/demo/memoryProjection.test.ts`, `src/demo/botBrain.test.ts` — unit tests (Vitest).
- `src/demo/demoStore.ts` — store con estado: perfiles en memoria, `activeProfileId` + persistencia del perfil de onboarding en localStorage, getters/setters que usan los handlers.
- `src/pages/DemoHomePage.tsx` — launcher con 3 tarjetas.
- `src/components/demo/DemoTopBar.tsx` — barra superior: switcher de perfil + botón "Reiniciar demo" + badge "Demo".
- `vitest.config.ts` — config de test (entorno node, solo lógica pura).
- `.env.production` — flags de build para el deploy estático.
- `vercel.json` — rewrites SPA.

**Modificados:**
- `src/mocks/handlers.ts` — reescritura: handlers profile-aware respaldados por `demoStore` + `projectMemory` + `runBot`; cubre TODOS los endpoints que la app llama (incluye catalog/faq/bot-persona/commercial-policy/onboarding-memory/channels).
- `src/router.tsx` — agrega `/` → `DemoHomePage` (bajo `ProtectedRoute`, fuera de `TenantRoute`); monta `DemoTopBar` en `AppLayout`.
- `src/components/layout/AppLayout.tsx` — render de `DemoTopBar`.
- `package.json` — devDeps de Vitest + script `test`.

**Sin tocar:** `apps/api` (la demo no usa backend). `src/main.tsx` ya activa mocks según `VITE_ENABLE_MOCKS` — no requiere cambios de código, solo env de build.

---

## Convenciones de datos (válidas para todo el plan)

Estas son las formas reales de los DTO (de `src/types/api.types.ts`). Respetarlas al pie:

- `businessHoursJson`: **string** con JSON de claves día en inglés minúscula: `{"monday":{"open":"09:00","close":"18:00"}, ..., "sunday":null}`.
- `CommercialPolicy.paymentMethods`: **string** con JSON array, ej. `'["Efectivo","Transferencia","Mercado Pago"]'`. `deliveryMode` ∈ `"retiro" | "envio" | "ambos" | "ninguno"`.
- `CatalogItem`: `{ id, name, description|null, price|null, order }` (price es string).
- `Faq`: `{ id, question, answer|null, order }`.
- `BotPersona`: `{ name, tone, greeting, neverRules, handoffOnComplaint, handoffOnRequest, handoffOnSpecial, handoffOnPayment, handoffNotifyTo, handoffHours, handoffMessage }`.
- `MemoryChunk`: `{ category, title, content, tags: string[] }`.
- `BotSimulateResponse`: `{ replyText, shouldHandoff, handoffReason|null, inputTokens, outputTokens, retrievedChunks: KnowledgeChunk[] }`.
- `KnowledgeChunk`: `{ chunkId, docId, content, similarity }`.

---

## Task 0: Rama, entorno de build, Vercel y Vitest

**Files:**
- Create: `apps/web/.env.production`, `apps/web/vercel.json`, `apps/web/vitest.config.ts`
- Modify: `apps/web/package.json`

- [ ] **Step 1: Crear la rama en el repo `apps/web`**

```bash
cd "C:/JUAN RUIZ/Trabajos/ChatOmnicanal/apps/web"
git checkout -b feat/demo-clientes
```

- [ ] **Step 2: Crear `.env.production`** (flags para el build estático; mocks + dev-bypass ON)

```
VITE_API_URL=/
VITE_CLERK_PUBLISHABLE_KEY=pk_test_placeholder
VITE_ENABLE_MOCKS=true
VITE_DEV_BYPASS_AUTH=true
VITE_DEV_ROLE=tenant
```

- [ ] **Step 3: Crear `vercel.json`** (SPA: todo a `index.html`, excepto assets reales como el service worker)

```json
{
  "rewrites": [
    { "source": "/((?!mockServiceWorker.js|assets/|icons.svg|favicon.svg|pentabot-favicon.png|pentabot-isotipo.png).*)", "destination": "/index.html" }
  ]
}
```

- [ ] **Step 4: Instalar Vitest** (solo para la lógica pura; sin jsdom)

```bash
npm install -D vitest@^2.1.0
```

- [ ] **Step 5: Agregar el script `test` en `package.json`**

En el bloque `"scripts"`, agregar la línea:

```json
"test": "vitest run",
```

- [ ] **Step 6: Crear `vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
})
```

- [ ] **Step 7: Verificar que Vitest corre (sin tests todavía)**

Run: `npx vitest run`
Expected: termina sin error, "No test files found" o similar (exit 0).

- [ ] **Step 8: Commit**

```bash
git add .env.production vercel.json vitest.config.ts package.json package-lock.json
git commit -m "chore(demo): scaffold build estatico + vitest para demo de clientes"
```

---

## Task 1: Tipos y datos de los perfiles de demo

**Files:**
- Create: `apps/web/src/demo/types.ts`
- Create: `apps/web/src/demo/demoData.ts`

- [ ] **Step 1: Crear `src/demo/types.ts`**

```ts
import type {
  TenantProfile,
  CommercialPolicy,
  BotPersona,
  CatalogItem,
  Faq,
  ConversationDto,
  MessageDto,
} from "../types/api.types"

export type ProfileId = "onboarding" | "autos" | "indumentaria"

export interface DemoProfile {
  id: ProfileId
  tenantName: string
  profile: TenantProfile
  policy: CommercialPolicy
  persona: BotPersona
  catalog: CatalogItem[]
  faqs: Faq[]
  conversations: ConversationDto[]
  messages: Record<string, MessageDto[]>
}
```

- [ ] **Step 2: Crear `src/demo/demoData.ts` con helpers y el perfil en blanco**

```ts
import type { DemoProfile } from "./types"
import type { TenantProfile } from "../types/api.types"

const AR_TZ = "America/Argentina/Buenos_Aires"

const HOURS_LUNVIE_9_18 = JSON.stringify({
  monday: { open: "09:00", close: "18:00" },
  tuesday: { open: "09:00", close: "18:00" },
  wednesday: { open: "09:00", close: "18:00" },
  thursday: { open: "09:00", close: "18:00" },
  friday: { open: "09:00", close: "18:00" },
  saturday: { open: "09:00", close: "13:00" },
  sunday: null,
})

const HOURS_LUNSAB_10_20 = JSON.stringify({
  monday: { open: "10:00", close: "20:00" },
  tuesday: { open: "10:00", close: "20:00" },
  wednesday: { open: "10:00", close: "20:00" },
  thursday: { open: "10:00", close: "20:00" },
  friday: { open: "10:00", close: "20:00" },
  saturday: { open: "10:00", close: "20:00" },
  sunday: null,
})

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()

const emptyProfile: TenantProfile = {
  id: "prof-onboarding",
  tenantId: "tenant-onboarding",
  rubro: null,
  description: null,
  zone: null,
  socialHandle: null,
  address: null,
  directionsNote: null,
  holidaysNote: null,
  timezone: AR_TZ,
  contactPhone: null,
  contactEmail: null,
  tone: null,
  businessHoursJson: "{}",
  shippingInfo: null,
  paymentMethods: null,
}

export const onboardingBlank: DemoProfile = {
  id: "onboarding",
  tenantName: "Mi negocio (demo)",
  profile: emptyProfile,
  policy: {
    paymentMethods: null, installments: null, promo: null,
    deliveryMode: null, deliveryZones: null, deliveryCost: null,
    deliveryTime: null, pickupInfo: null,
  },
  persona: {
    name: null, tone: null, greeting: null, neverRules: null,
    handoffOnComplaint: true, handoffOnRequest: true,
    handoffOnSpecial: false, handoffOnPayment: false,
    handoffNotifyTo: null, handoffHours: null, handoffMessage: null,
  },
  catalog: [],
  faqs: [],
  conversations: [],
  messages: {},
}

export { AR_TZ, HOURS_LUNVIE_9_18, HOURS_LUNSAB_10_20, minutesAgo }
```

- [ ] **Step 3: Agregar el perfil `autos` (concesionaria) al final de `src/demo/demoData.ts`**

```ts
export const autos: DemoProfile = {
  id: "autos",
  tenantName: "Córdoba Motors",
  profile: {
    id: "prof-autos",
    tenantId: "tenant-autos",
    rubro: "Concesionaria de autos",
    description:
      "Compra y venta de autos usados y 0km. Tomamos tu usado y financiamos en cuotas.",
    zone: "Córdoba Capital",
    socialHandle: "@cordobamotors",
    address: "Av. Rafael Núñez 4820, Córdoba",
    directionsNote: "Sobre la Av. principal, playón techado para 40 vehículos.",
    holidaysNote: "Feriados cerrado. Horario especial se avisa por Instagram.",
    timezone: AR_TZ,
    contactPhone: "+54 9 351 555 1200",
    contactEmail: "ventas@cordobamotors.com.ar",
    tone: "cordial y directo",
    businessHoursJson: HOURS_LUNVIE_9_18,
    shippingInfo: null,
    paymentMethods: "Contado, transferencia, financiación propia y prendaria.",
  },
  policy: {
    paymentMethods: JSON.stringify(["Contado", "Transferencia", "Financiación propia", "Crédito prendario"]),
    installments: "Hasta 48 cuotas con crédito prendario (sujeto a aprobación).",
    promo: "Bonificamos el flete en 0km patentados en el mes.",
    deliveryMode: "retiro",
    deliveryZones: "Entrega en concesionaria. Gestionamos patentamiento.",
    deliveryCost: "Sin costo el retiro en concesionaria.",
    deliveryTime: "0km según disponibilidad de fábrica; usados entrega inmediata.",
    pickupInfo: "Retiro en Av. Rafael Núñez 4820, con turno previo.",
  },
  persona: {
    name: "Nacho",
    tone: "cordial y directo",
    greeting: "¡Hola! Soy Nacho, de Córdoba Motors. ¿Buscás un 0km, un usado o querés cotizar tu auto?",
    neverRules: "No inventar precios ni tasas. No confirmar disponibilidad de una unidad puntual sin un vendedor.",
    handoffOnComplaint: true,
    handoffOnRequest: true,
    handoffOnSpecial: true,
    handoffOnPayment: true,
    handoffNotifyTo: "+54 9 351 555 1200",
    handoffHours: "Lunes a viernes de 9 a 18, sábados de 9 a 13.",
    handoffMessage: "Te paso con un vendedor para avanzar. Te responde en el horario de atención.",
  },
  catalog: [
    { id: "a1", name: "Toyota Corolla XEI 2021 (usado)", description: "Nafta, 48.000 km, service oficial al día.", price: "26500000", order: 0 },
    { id: "a2", name: "VW Taos Comfortline 0km", description: "SUV, caja automática. Patentamiento incluido.", price: "41800000", order: 1 },
    { id: "a3", name: "Fiat Cronos Drive 1.3 0km", description: "Ideal primer auto. Financiación en cuotas.", price: "23900000", order: 2 },
  ],
  faqs: [
    { id: "af1", question: "¿Toman mi usado como parte de pago?", answer: "Sí. Lo tasamos y lo tomamos como parte de pago. Un vendedor coordina la inspección.", order: 0 },
    { id: "af2", question: "¿Qué financiación tienen?", answer: "Financiación propia y crédito prendario, hasta 48 cuotas, sujeto a aprobación crediticia.", order: 1 },
    { id: "af3", question: "¿Hacen transferencia a otra provincia?", answer: "Sí, gestionamos el patentamiento y la transferencia en todo el país.", order: 2 },
  ],
  conversations: [
    {
      id: "autos-conv-1",
      tenantId: "tenant-autos",
      channelType: "WhatsApp",
      contactName: "Diego Fernández",
      contactExternalId: "5493515550101",
      status: "InQueue",
      assignedAgentId: null,
      assignedAgentName: null,
      lastUserMessageAt: minutesAgo(4),
      lastMessageSnippet: "Quiero coordinar para ver el Corolla",
      lastMessageAt: minutesAgo(4),
      messagingWindow: { isWithin24Hours: true, remainingMinutes: 1430, expiresAt: minutesAgo(-1430), canSendFreeForm: true, canSendHumanAgentTag: false },
      referralJson: null,
      createdAt: minutesAgo(25),
    },
    {
      id: "autos-conv-2",
      tenantId: "tenant-autos",
      channelType: "Instagram",
      contactName: "Romina Paz",
      contactExternalId: "igsid-autos-02",
      status: "Bot",
      assignedAgentId: null,
      assignedAgentName: null,
      lastUserMessageAt: minutesAgo(12),
      lastMessageSnippet: "¿El Taos es automático?",
      lastMessageAt: minutesAgo(11),
      messagingWindow: { isWithin24Hours: true, remainingMinutes: 1400, expiresAt: minutesAgo(-1400), canSendFreeForm: true, canSendHumanAgentTag: false },
      referralJson: JSON.stringify({ headline: "SUV en cuotas", source_id: "ad-taos" }),
      createdAt: minutesAgo(40),
    },
  ],
  messages: {
    "autos-conv-1": [
      { id: "am1", direction: "Inbound", author: "User", content: "Hola, vi el Corolla usado", deliveryStatus: "delivered", createdAt: minutesAgo(25) },
      { id: "am2", direction: "Outbound", author: "Bot", content: "¡Hola! Soy Nacho, de Córdoba Motors. El Corolla XEI 2021 está a $26.500.000, con 48.000 km y service al día. ¿Querés coordinar una visita?", deliveryStatus: "read", createdAt: minutesAgo(24) },
      { id: "am3", direction: "Inbound", author: "User", content: "Sí, y lo quiero financiar. Quiero coordinar para ver el Corolla", deliveryStatus: "delivered", createdAt: minutesAgo(4) },
      { id: "am4", direction: "Outbound", author: "Bot", content: "Perfecto, la financiación la arma un vendedor. Te paso con una persona del equipo para coordinar la visita y las cuotas.", deliveryStatus: "delivered", createdAt: minutesAgo(4) },
    ],
    "autos-conv-2": [
      { id: "am5", direction: "Inbound", author: "User", content: "Vi la promo del SUV en cuotas", deliveryStatus: "delivered", createdAt: minutesAgo(40) },
      { id: "am6", direction: "Outbound", author: "Bot", content: "¡Hola Romina! El VW Taos Comfortline 0km está a $41.800.000 e incluye patentamiento. ¿Te cuento la financiación?", deliveryStatus: "read", createdAt: minutesAgo(39) },
      { id: "am7", direction: "Inbound", author: "User", content: "¿El Taos es automático?", deliveryStatus: "delivered", createdAt: minutesAgo(12) },
      { id: "am8", direction: "Outbound", author: "Bot", content: "Sí, el Taos Comfortline viene con caja automática.", deliveryStatus: "read", createdAt: minutesAgo(11) },
    ],
  },
}
```

- [ ] **Step 4: Agregar el perfil `indumentaria` al final de `src/demo/demoData.ts`**

```ts
export const indumentaria: DemoProfile = {
  id: "indumentaria",
  tenantName: "Luna Indumentaria",
  profile: {
    id: "prof-indu",
    tenantId: "tenant-indu",
    rubro: "Indumentaria / retail",
    description:
      "Ropa de mujer: vestidos, jeans y abrigos. Local en Palermo y envíos a todo el país.",
    zone: "Palermo, CABA",
    socialHandle: "@luna.indumentaria",
    address: "Thames 1680, Palermo, CABA",
    directionsNote: "A dos cuadras de Plaza Serrano.",
    holidaysNote: "Feriados cerramos el local; la tienda online sigue activa.",
    timezone: AR_TZ,
    contactPhone: "+54 9 11 5555 2200",
    contactEmail: "hola@lunaindumentaria.com",
    tone: "amigable y canchero",
    businessHoursJson: HOURS_LUNSAB_10_20,
    shippingInfo: "Envíos a todo el país por Andreani en 48-72 hs.",
    paymentMethods: "Efectivo, transferencia, Mercado Pago y tarjetas.",
  },
  policy: {
    paymentMethods: JSON.stringify(["Efectivo", "Transferencia", "Mercado Pago", "Tarjeta de crédito"]),
    installments: "3 y 6 cuotas sin interés con bancos seleccionados.",
    promo: "15% off pagando con transferencia.",
    deliveryMode: "ambos",
    deliveryZones: "Envíos a todo el país; retiro en local de Palermo.",
    deliveryCost: "$4.500 CABA y GBA, $6.500 interior. Gratis desde $80.000.",
    deliveryTime: "48 a 72 hs hábiles por Andreani.",
    pickupInfo: "Retiro gratis en Thames 1680, en horario de local.",
  },
  persona: {
    name: "Pini",
    tone: "amigable y canchero",
    greeting: "¡Hola! Soy Pini, de Luna 💜 ¿Buscás algo en particular o querés que te recomiende?",
    neverRules: "No inventar stock ni talles. No prometer fechas de entrega fuera de lo informado.",
    handoffOnComplaint: true,
    handoffOnRequest: true,
    handoffOnSpecial: false,
    handoffOnPayment: false,
    handoffNotifyTo: "+54 9 11 5555 2200",
    handoffHours: "Lunes a sábado de 10 a 20.",
    handoffMessage: "Te paso con alguien del equipo para ayudarte mejor. Te responde en el horario de atención.",
  },
  catalog: [
    { id: "i1", name: "Vestido midi floral", description: "Talles S al XL. Viscosa.", price: "38900", order: 0 },
    { id: "i2", name: "Jean mom tiro alto", description: "Talles 36 al 46. Azul y negro.", price: "42500", order: 1 },
    { id: "i3", name: "Tapado de paño", description: "Talle único oversize. Camel y gris.", price: "74900", order: 2 },
  ],
  faqs: [
    { id: "if1", question: "¿Tienen todos los talles?", answer: "Trabajamos del S al XL (36 al 46 en jeans). Si un talle está sin stock, te avisamos apenas repone.", order: 0 },
    { id: "if2", question: "¿Puedo cambiar si no me queda?", answer: "Sí, tenés 30 días para cambios. La prenda debe estar sin uso y con etiqueta.", order: 1 },
    { id: "if3", question: "¿Hacen envíos?", answer: "Sí, a todo el país por Andreani en 48-72 hs. Envío gratis desde $80.000.", order: 2 },
  ],
  conversations: [
    {
      id: "indu-conv-1",
      tenantId: "tenant-indu",
      channelType: "Instagram",
      contactName: "Carla Méndez",
      contactExternalId: "igsid-indu-01",
      status: "InQueue",
      assignedAgentId: null,
      assignedAgentName: null,
      lastUserMessageAt: minutesAgo(6),
      lastMessageSnippet: "Me llegó fallado el vestido",
      lastMessageAt: minutesAgo(6),
      messagingWindow: { isWithin24Hours: true, remainingMinutes: 1410, expiresAt: minutesAgo(-1410), canSendFreeForm: true, canSendHumanAgentTag: true },
      referralJson: null,
      createdAt: minutesAgo(50),
    },
    {
      id: "indu-conv-2",
      tenantId: "tenant-indu",
      channelType: "WhatsApp",
      contactName: "Juliana Ríos",
      contactExternalId: "5491155550202",
      status: "Bot",
      assignedAgentId: null,
      assignedAgentName: null,
      lastUserMessageAt: minutesAgo(15),
      lastMessageSnippet: "¿El jean viene en 44?",
      lastMessageAt: minutesAgo(14),
      messagingWindow: { isWithin24Hours: true, remainingMinutes: 1390, expiresAt: minutesAgo(-1390), canSendFreeForm: true, canSendHumanAgentTag: false },
      referralJson: null,
      createdAt: minutesAgo(30),
    },
  ],
  messages: {
    "indu-conv-1": [
      { id: "im1", direction: "Inbound", author: "User", content: "Hola, me llegó el pedido", deliveryStatus: "delivered", createdAt: minutesAgo(50) },
      { id: "im2", direction: "Outbound", author: "Bot", content: "¡Hola Carla! Qué bueno 💜 ¿Está todo bien con tu compra?", deliveryStatus: "read", createdAt: minutesAgo(49) },
      { id: "im3", direction: "Inbound", author: "User", content: "No, me llegó fallado el vestido", deliveryStatus: "delivered", createdAt: minutesAgo(6) },
      { id: "im4", direction: "Outbound", author: "Bot", content: "Uy, lamento eso. Te paso con alguien del equipo para resolver el cambio enseguida.", deliveryStatus: "delivered", createdAt: minutesAgo(6) },
    ],
    "indu-conv-2": [
      { id: "im5", direction: "Inbound", author: "User", content: "Hola! ¿El jean mom viene en 44?", deliveryStatus: "delivered", createdAt: minutesAgo(15) },
      { id: "im6", direction: "Outbound", author: "Bot", content: "¡Hola! El jean mom tiro alto va del 36 al 46, así que sí, hay 44 en azul y negro. Sale $42.500.", deliveryStatus: "read", createdAt: minutesAgo(14) },
    ],
  },
}
```

- [ ] **Step 5: Exportar el registro de perfiles al final de `src/demo/demoData.ts`**

```ts
import type { ProfileId } from "./types"

export const seedProfiles: Record<ProfileId, DemoProfile> = {
  onboarding: onboardingBlank,
  autos,
  indumentaria,
}
```

- [ ] **Step 6: Verificar typecheck**

Run: `npx tsc -p tsconfig.app.json --noEmit`
Expected: sin errores nuevos en `src/demo/`. (Pueden persistir los 3 errores pre-existentes en páginas admin con `<Th></Th>` — ignorarlos.)

- [ ] **Step 7: Commit**

```bash
git add src/demo/types.ts src/demo/demoData.ts
git commit -m "feat(demo): datos seed de perfiles autos e indumentaria + plantilla onboarding"
```

---

## Task 2: Proyección de memoria (lógica pura + tests)

**Files:**
- Create: `apps/web/src/demo/memoryProjection.ts`
- Test: `apps/web/src/demo/memoryProjection.test.ts`

- [ ] **Step 1: Escribir el test que falla**

```ts
// src/demo/memoryProjection.test.ts
import { describe, it, expect } from "vitest"
import { projectMemory } from "./memoryProjection"
import { autos, onboardingBlank } from "./demoData"

describe("projectMemory", () => {
  it("proyecta negocio, catálogo, pagos y FAQ para un perfil completo", () => {
    const chunks = projectMemory(autos)
    const categories = chunks.map((c) => c.category)
    expect(categories).toContain("Negocio")
    expect(categories).toContain("Catálogo")
    expect(categories).toContain("Pagos y entregas")
    expect(categories).toContain("Preguntas frecuentes")
    // un chunk por item de catálogo
    expect(chunks.filter((c) => c.category === "Catálogo")).toHaveLength(autos.catalog.length)
  })

  it("devuelve vacío para un perfil en blanco", () => {
    expect(projectMemory(onboardingBlank)).toEqual([])
  })

  it("solo arma el chunk Negocio si hay rubro y descripción", () => {
    const chunks = projectMemory(autos)
    const negocio = chunks.find((c) => c.category === "Negocio")
    expect(negocio?.content).toContain("Concesionaria")
  })
})
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/demo/memoryProjection.test.ts`
Expected: FAIL — "Cannot find module './memoryProjection'".

- [ ] **Step 3: Implementar `src/demo/memoryProjection.ts`**

```ts
import type { MemoryChunk } from "../types/api.types"
import type { DemoProfile } from "./types"

/**
 * Espeja (de forma simplificada) el ConfigChunkProjector del backend:
 * convierte los datos estructurados de un perfil en los "chunks" de memoria
 * que el bot va a conocer. Solo emite un chunk si hay datos reales.
 */
export function projectMemory(p: DemoProfile): MemoryChunk[] {
  const chunks: MemoryChunk[] = []
  const prof = p.profile

  // Negocio: requiere rubro Y descripción (igual que el backend)
  if (prof.rubro && prof.description) {
    chunks.push({
      category: "Negocio",
      title: prof.rubro,
      content: [prof.description, prof.zone ? `Zona: ${prof.zone}.` : ""].filter(Boolean).join(" "),
      tags: ["identidad", "rubro"],
    })
  }

  // Contacto y dirección
  if (prof.address || prof.contactPhone) {
    chunks.push({
      category: "Contacto",
      title: "Dónde encontrarnos",
      content: [prof.address, prof.directionsNote, prof.contactPhone ? `Tel: ${prof.contactPhone}.` : ""].filter(Boolean).join(" "),
      tags: ["dirección", "contacto"],
    })
  }

  // Horarios
  if (prof.businessHoursJson && prof.businessHoursJson !== "{}") {
    chunks.push({
      category: "Horarios",
      title: "Horarios de atención",
      content: summarizeHours(prof.businessHoursJson, prof.holidaysNote),
      tags: ["horarios"],
    })
  }

  // Catálogo: un chunk por item
  p.catalog.forEach((item) => {
    chunks.push({
      category: "Catálogo",
      title: item.name,
      content: [item.description, item.price ? `Precio: $${formatPrice(item.price)}.` : ""].filter(Boolean).join(" "),
      tags: ["producto", "precio"],
    })
  })

  // Pagos y entregas
  const pay = p.policy
  if (pay.paymentMethods || pay.deliveryMode) {
    chunks.push({
      category: "Pagos y entregas",
      title: "Cómo se paga y se entrega",
      content: [
        pay.paymentMethods ? `Medios de pago: ${safeJoin(pay.paymentMethods)}.` : "",
        pay.installments ?? "",
        pay.promo ?? "",
        pay.deliveryZones ?? "",
        pay.deliveryCost ?? "",
        pay.deliveryTime ?? "",
        pay.pickupInfo ?? "",
      ].filter(Boolean).join(" "),
      tags: ["pagos", "envíos", "retiro"],
    })
  }

  // FAQ: un chunk por pregunta
  p.faqs.forEach((f) => {
    chunks.push({
      category: "Preguntas frecuentes",
      title: f.question,
      content: f.answer ?? "",
      tags: ["faq"],
    })
  })

  return chunks
}

function formatPrice(price: string): string {
  const n = Number(price)
  if (Number.isNaN(n)) return price
  return n.toLocaleString("es-AR")
}

function safeJoin(jsonArray: string): string {
  try {
    const arr = JSON.parse(jsonArray) as string[]
    return Array.isArray(arr) ? arr.join(", ") : jsonArray
  } catch {
    return jsonArray
  }
}

const DAY_ES: Record<string, string> = {
  monday: "Lun", tuesday: "Mar", wednesday: "Mié", thursday: "Jue",
  friday: "Vie", saturday: "Sáb", sunday: "Dom",
}

function summarizeHours(json: string, holidays: string | null | undefined): string {
  try {
    const hours = JSON.parse(json) as Record<string, { open: string; close: string } | null>
    const parts = Object.entries(hours)
      .filter(([, v]) => v)
      .map(([day, v]) => `${DAY_ES[day] ?? day} ${v!.open}-${v!.close}`)
    const base = parts.length ? parts.join(", ") : "Sin horarios cargados"
    return holidays ? `${base}. ${holidays}` : base
  } catch {
    return "Sin horarios cargados"
  }
}
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npx vitest run src/demo/memoryProjection.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/demo/memoryProjection.ts src/demo/memoryProjection.test.ts
git commit -m "feat(demo): proyeccion de memoria del bot desde datos estructurados"
```

---

## Task 3: Motor del bot guionado (lógica pura + tests)

**Files:**
- Create: `apps/web/src/demo/botBrain.ts`
- Test: `apps/web/src/demo/botBrain.test.ts`

- [ ] **Step 1: Escribir el test que falla**

```ts
// src/demo/botBrain.test.ts
import { describe, it, expect } from "vitest"
import { runBot } from "./botBrain"
import { autos, onboardingBlank } from "./demoData"

describe("runBot", () => {
  it("responde precios citando el catálogo", () => {
    const r = runBot(autos, "¿cuánto sale el corolla?", [])
    expect(r.shouldHandoff).toBe(false)
    expect(r.replyText.toLowerCase()).toContain("corolla")
    expect(r.retrievedChunks.length).toBeGreaterThan(0)
  })

  it("escala a persona ante pedido explícito de humano", () => {
    const r = runBot(autos, "quiero hablar con una persona", [])
    expect(r.shouldHandoff).toBe(true)
    expect(r.handoffReason).toBe("ExplicitHumanRequest")
  })

  it("escala ante un reclamo", () => {
    const r = runBot(autos, "tengo un reclamo con mi compra", [])
    expect(r.shouldHandoff).toBe(true)
    expect(r.handoffReason).toBe("Complaint")
  })

  it("si no entiende, ofrece pasar a una persona (fallback)", () => {
    const r = runBot(autos, "asdfqwer zxcv", [])
    expect(r.shouldHandoff).toBe(true)
    expect(r.handoffReason).toBe("Fallback")
  })

  it("en un perfil en blanco pide cargar datos primero", () => {
    const r = runBot(onboardingBlank, "¿qué venden?", [])
    expect(r.replyText.toLowerCase()).toContain("todavía")
  })
})
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/demo/botBrain.test.ts`
Expected: FAIL — "Cannot find module './botBrain'".

- [ ] **Step 3: Implementar `src/demo/botBrain.ts`**

```ts
import type { BotChatMessage, BotSimulateResponse, KnowledgeChunk } from "../types/api.types"
import type { DemoProfile } from "./types"

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")

const has = (text: string, words: string[]) => words.some((w) => text.includes(w))

function reply(
  replyText: string,
  chunks: KnowledgeChunk[],
  handoff: { reason: string } | null
): BotSimulateResponse {
  return {
    replyText,
    shouldHandoff: handoff !== null,
    handoffReason: handoff?.reason ?? null,
    inputTokens: 160,
    outputTokens: Math.max(16, Math.round(replyText.length / 4)),
    retrievedChunks: chunks,
  }
}

function chunk(content: string, similarity: number, i: number): KnowledgeChunk {
  return { chunkId: `demo-chunk-${i}`, docId: "config", content, similarity }
}

/** Motor guionado: match por palabras clave sobre los datos del perfil; fallback a handoff. */
export function runBot(p: DemoProfile, userMessage: string, _history: BotChatMessage[] = []): BotSimulateResponse {
  const text = norm(userMessage)
  const persona = p.persona
  const handoffMsg = persona.handoffMessage ?? "Te paso con una persona del equipo."

  // Perfil sin datos (onboarding recién empezado)
  const hasData = !!(p.profile.rubro && p.profile.description) || p.catalog.length > 0
  if (!hasData) {
    return reply(
      "Todavía no cargaste información de tu negocio. A medida que completás los pasos, voy a poder responder como tu bot real.",
      [],
      null
    )
  }

  // Handoff por reclamo
  if (persona.handoffOnComplaint && has(text, ["reclamo", "queja", "fallado", "roto", "defecto", "estafa", "mal"])) {
    return reply(handoffMsg, [], { reason: "Complaint" })
  }

  // Handoff por pedido explícito de humano
  if (persona.handoffOnRequest && has(text, ["humano", "persona", "asesor", "vendedor", "alguien", "operador", "atencion al cliente"])) {
    return reply(handoffMsg, [], { reason: "ExplicitHumanRequest" })
  }

  // Saludo
  if (has(text, ["hola", "buenas", "buen dia", "buenos dias", "buenas tardes", "que tal"])) {
    return reply(persona.greeting ?? "¡Hola! ¿En qué te puedo ayudar?", [], null)
  }

  // Precios / catálogo (incluye match por nombre de producto)
  if (has(text, ["precio", "cuanto", "sale", "cuesta", "vale", "catalogo", "productos", "modelos", "tienen", "venden"])) {
    const matched = p.catalog.find((c) => text.includes(norm(c.name).split(" ")[0]))
    if (matched) {
      const price = matched.price ? ` Sale $${Number(matched.price).toLocaleString("es-AR")}.` : ""
      return reply(
        `${matched.name}: ${matched.description ?? ""}${price}`.trim(),
        [chunk(`${matched.name}. ${matched.description ?? ""} ${matched.price ?? ""}`, 0.91, 0)],
        null
      )
    }
    const list = p.catalog.slice(0, 3).map((c) => `• ${c.name}${c.price ? ` ($${Number(c.price).toLocaleString("es-AR")})` : ""}`).join("\n")
    return reply(`Esto es parte de lo que tenemos:\n${list}\n¿Querés que te cuente de alguno?`, p.catalog.slice(0, 3).map((c, i) => chunk(c.name, 0.8 - i * 0.05, i)), null)
  }

  // Horarios
  if (has(text, ["horario", "abren", "abierto", "cierran", "atienden", "hora"])) {
    return reply(resumenHorarios(p), [chunk(p.profile.businessHoursJson, 0.85, 0)], null)
  }

  // Pagos
  if (has(text, ["pago", "pagar", "tarjeta", "efectivo", "transferencia", "cuotas", "financ", "mercado pago"])) {
    const pol = p.policy
    const medios = joinJson(pol.paymentMethods)
    const cuotas = pol.installments ? ` ${pol.installments}` : ""
    if (persona.handoffOnPayment && has(text, ["financ", "cuotas", "credito", "prendario"])) {
      return reply(`${medios ? `Aceptamos: ${medios}.` : ""}${cuotas} Para armar la financiación te paso con un vendedor.`.trim(), [chunk(medios, 0.83, 0)], { reason: "PaymentFlow" })
    }
    return reply(`${medios ? `Aceptamos: ${medios}.` : "Consultá los medios de pago con el equipo."}${cuotas}${pol.promo ? ` ${pol.promo}` : ""}`.trim(), [chunk(`${medios} ${pol.installments ?? ""}`, 0.82, 0)], null)
  }

  // Envíos / entregas / dirección
  if (has(text, ["envio", "envios", "mandan", "entrega", "retiro", "retirar", "direccion", "donde estan", "ubicados", "local"])) {
    const pol = p.policy
    const dir = p.profile.address ? ` Estamos en ${p.profile.address}.` : ""
    const envio = pol.deliveryZones || pol.deliveryCost || pol.deliveryTime
      ? ` ${[pol.deliveryZones, pol.deliveryCost, pol.deliveryTime].filter(Boolean).join(" ")}`
      : ""
    const retiro = pol.pickupInfo ? ` ${pol.pickupInfo}` : ""
    return reply(`${envio}${retiro}${dir}`.trim() || "Consultá envíos y retiro con el equipo.", [chunk(`${pol.deliveryZones ?? ""} ${pol.pickupInfo ?? ""}`, 0.8, 0)], null)
  }

  // FAQ (match por palabra clave contra las preguntas)
  const faq = p.faqs.find((f) => {
    const q = norm(f.question)
    return q.split(" ").filter((w) => w.length > 4).some((w) => text.includes(w))
  })
  if (faq && faq.answer) {
    return reply(faq.answer, [chunk(`${faq.question} ${faq.answer}`, 0.87, 0)], null)
  }

  // Fallback → handoff
  return reply(
    `No estoy seguro de eso. ${handoffMsg}`,
    [],
    { reason: "Fallback" }
  )
}

function joinJson(json: string | null): string {
  if (!json) return ""
  try {
    const arr = JSON.parse(json) as string[]
    return Array.isArray(arr) ? arr.join(", ") : json
  } catch {
    return json
  }
}

const DAY_ES: Record<string, string> = {
  monday: "lunes", tuesday: "martes", wednesday: "miércoles", thursday: "jueves",
  friday: "viernes", saturday: "sábados", sunday: "domingos",
}

function resumenHorarios(p: DemoProfile): string {
  try {
    const hours = JSON.parse(p.profile.businessHoursJson) as Record<string, { open: string; close: string } | null>
    const parts = Object.entries(hours)
      .filter(([, v]) => v)
      .map(([day, v]) => `${DAY_ES[day] ?? day} de ${v!.open} a ${v!.close}`)
    if (!parts.length) return "Todavía no tengo horarios cargados."
    return `Atendemos: ${parts.join(", ")}.`
  } catch {
    return "Todavía no tengo horarios cargados."
  }
}
```

- [ ] **Step 4: Correr los tests y verificar que pasan**

Run: `npx vitest run src/demo/botBrain.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/demo/botBrain.ts src/demo/botBrain.test.ts
git commit -m "feat(demo): motor del bot guionado por intenciones con fallback a handoff"
```

---

## Task 4: Store con estado (perfiles + perfil activo + persistencia)

**Files:**
- Create: `apps/web/src/demo/demoStore.ts`

- [ ] **Step 1: Implementar `src/demo/demoStore.ts`**

```ts
import type { DemoProfile, ProfileId } from "./types"
import { seedProfiles } from "./demoData"

const ACTIVE_KEY = "pentabot-demo-active"
const ONBOARDING_KEY = "pentabot-demo-onboarding"
const VALID: ProfileId[] = ["onboarding", "autos", "indumentaria"]

// Clon profundo simple para no mutar el seed original.
function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

// Estado en memoria (se reinicia al recargar, salvo el de onboarding que se hidrata de localStorage).
const profiles: Record<ProfileId, DemoProfile> = {
  onboarding: clone(seedProfiles.onboarding),
  autos: clone(seedProfiles.autos),
  indumentaria: clone(seedProfiles.indumentaria),
}

// Hidratar el perfil de onboarding desde localStorage si existe.
function hydrateOnboarding() {
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY)
    if (raw) profiles.onboarding = JSON.parse(raw) as DemoProfile
  } catch {
    /* ignorar */
  }
}
hydrateOnboarding()

function persistOnboarding() {
  try {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify(profiles.onboarding))
  } catch {
    /* ignorar */
  }
}

let activeId: ProfileId = readActive()

function readActive(): ProfileId {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY) as ProfileId | null
    return raw && VALID.includes(raw) ? raw : "autos"
  } catch {
    return "autos"
  }
}

export const demoStore = {
  getActiveId(): ProfileId {
    return activeId
  },
  setActive(id: ProfileId) {
    activeId = id
    try {
      localStorage.setItem(ACTIVE_KEY, id)
    } catch {
      /* ignorar */
    }
  },
  active(): DemoProfile {
    return profiles[activeId]
  },
  get(id: ProfileId): DemoProfile {
    return profiles[id]
  },
  /** Marca cambios en el perfil activo; si es onboarding, lo persiste. */
  touch() {
    if (activeId === "onboarding") persistOnboarding()
  },
  /** Reinicia TODO (perfiles + onboarding + perfil activo). */
  resetAll() {
    profiles.onboarding = clone(seedProfiles.onboarding)
    profiles.autos = clone(seedProfiles.autos)
    profiles.indumentaria = clone(seedProfiles.indumentaria)
    try {
      localStorage.removeItem(ONBOARDING_KEY)
      localStorage.removeItem(ACTIVE_KEY)
    } catch {
      /* ignorar */
    }
    activeId = "autos"
  },
}
```

- [ ] **Step 2: Verificar typecheck**

Run: `npx tsc -p tsconfig.app.json --noEmit`
Expected: sin errores nuevos en `src/demo/`.

- [ ] **Step 3: Commit**

```bash
git add src/demo/demoStore.ts
git commit -m "feat(demo): store en memoria con perfil activo y persistencia de onboarding"
```

---

## Task 5: Reescritura de los handlers MSW (profile-aware, todos los endpoints)

**Files:**
- Modify: `apps/web/src/mocks/handlers.ts` (reemplazo completo)

**Contexto:** los handlers actuales son single-tenant y no cubren catalog/faq/bot-persona/commercial-policy/onboarding-memory/channels. Reemplazar el archivo entero por una versión que lee/escribe en `demoStore.active()`, proyecta memoria con `projectMemory` y responde el bot con `runBot`.

- [ ] **Step 1: Reemplazar TODO el contenido de `src/mocks/handlers.ts`**

```ts
import { http, HttpResponse } from "msw"
import type {
  ConversationDetailDto,
  MessageDto,
  TenantProfile,
  CommercialPolicy,
  BotPersona,
  CatalogItem,
  CatalogItemInput,
  Faq,
  FaqInput,
  MeDto,
  BotSimulateRequest,
  ChannelsOverviewResponse,
} from "../types/api.types"
import { demoStore } from "../demo/demoStore"
import { projectMemory } from "../demo/memoryProjection"
import { runBot } from "../demo/botBrain"

const ok = <T>(data: T, status = 200) => HttpResponse.json(data, { status })

export const handlers = [
  // ── /api/me (refleja el perfil activo) ──────────────────────────────
  http.get("/api/me", () => {
    const p = demoStore.active()
    const me: MeDto = {
      user: { id: "user-demo", email: "dueño@demo.com", name: "Dueño (demo)" },
      tenant: { id: p.profile.tenantId ?? "tenant-demo", name: p.tenantName, plan: "Basic", status: "Active" },
      role: "Owner",
    }
    return ok(me)
  }),
  http.post("/api/tenants", async ({ request }) => {
    const body = (await request.json()) as { name: string }
    const p = demoStore.active()
    p.tenantName = body.name
    demoStore.touch()
    return ok({ id: p.profile.tenantId, name: body.name, plan: "Basic", status: "Active" }, 201)
  }),

  // ── Conversaciones (bandeja del dueño) ──────────────────────────────
  http.get("/api/conversations", ({ request }) => {
    const url = new URL(request.url)
    const status = url.searchParams.get("status")
    const channelType = url.searchParams.get("channelType")
    const search = url.searchParams.get("searchQuery")?.toLowerCase()
    let result = [...demoStore.active().conversations]
    if (status) result = result.filter((c) => c.status === status)
    if (channelType) result = result.filter((c) => c.channelType === channelType)
    if (search) {
      result = result.filter(
        (c) =>
          c.contactName.toLowerCase().includes(search) ||
          c.contactExternalId.includes(search) ||
          (c.lastMessageSnippet?.toLowerCase().includes(search) ?? false)
      )
    }
    return ok(result)
  }),
  http.get("/api/conversations/:id", ({ params }) => {
    const p = demoStore.active()
    const conv = p.conversations.find((c) => c.id === params.id)
    if (!conv) return new HttpResponse(null, { status: 404 })
    const detail: ConversationDetailDto = {
      id: conv.id, tenantId: conv.tenantId, channelType: conv.channelType,
      contactName: conv.contactName, contactExternalId: conv.contactExternalId,
      status: conv.status, assignedAgentId: conv.assignedAgentId, assignedAgentName: conv.assignedAgentName,
      messagingWindow: conv.messagingWindow, referralJson: conv.referralJson,
      messages: p.messages[conv.id] ?? [], createdAt: conv.createdAt,
    }
    return ok(detail)
  }),
  http.post("/api/conversations/:id/take-control", ({ params }) => {
    const conv = demoStore.active().conversations.find((c) => c.id === params.id)
    if (!conv) return new HttpResponse(null, { status: 404 })
    conv.status = "Human"
    conv.assignedAgentId = "user-demo"
    conv.assignedAgentName = "Dueño (demo)"
    return ok(conv)
  }),
  http.post("/api/conversations/:id/resolve", ({ params }) => {
    const conv = demoStore.active().conversations.find((c) => c.id === params.id)
    if (!conv) return new HttpResponse(null, { status: 404 })
    conv.status = "Closed"
    conv.assignedAgentId = null
    conv.assignedAgentName = null
    return ok(conv)
  }),
  http.post("/api/conversations/:id/reopen", ({ params }) => {
    const conv = demoStore.active().conversations.find((c) => c.id === params.id)
    if (!conv) return new HttpResponse(null, { status: 404 })
    conv.status = "Bot"
    return ok(conv)
  }),
  http.post("/api/conversations/:id/messages", async ({ params, request }) => {
    const body = (await request.json()) as { content: string }
    const p = demoStore.active()
    const id = params.id as string
    const newMsg: MessageDto = {
      id: `msg-${Date.now()}`, direction: "Outbound", author: "Agent",
      content: body.content, deliveryStatus: "sent", createdAt: new Date().toISOString(),
    }
    ;(p.messages[id] ??= []).push(newMsg)
    const conv = p.conversations.find((c) => c.id === id)
    if (conv) {
      conv.lastMessageSnippet = body.content
      conv.lastMessageAt = newMsg.createdAt
    }
    return ok(newMsg, 201)
  }),

  // ── Perfil del negocio ──────────────────────────────────────────────
  http.get("/api/tenant-profile", () => ok(demoStore.active().profile)),
  http.put("/api/tenant-profile", async ({ request }) => {
    const body = (await request.json()) as TenantProfile
    Object.assign(demoStore.active().profile, body)
    demoStore.touch()
    return ok(demoStore.active().profile)
  }),

  // ── Política comercial ──────────────────────────────────────────────
  http.get("/api/commercial-policy", () => ok(demoStore.active().policy)),
  http.put("/api/commercial-policy", async ({ request }) => {
    const body = (await request.json()) as CommercialPolicy
    Object.assign(demoStore.active().policy, body)
    demoStore.touch()
    return ok(demoStore.active().policy)
  }),

  // ── Persona del bot ─────────────────────────────────────────────────
  http.get("/api/bot-persona", () => ok(demoStore.active().persona)),
  http.put("/api/bot-persona", async ({ request }) => {
    const body = (await request.json()) as BotPersona
    Object.assign(demoStore.active().persona, body)
    demoStore.touch()
    return ok(demoStore.active().persona)
  }),

  // ── Catálogo ────────────────────────────────────────────────────────
  http.get("/api/catalog", () => ok(demoStore.active().catalog)),
  http.post("/api/catalog", async ({ request }) => {
    const body = (await request.json()) as CatalogItemInput
    const item: CatalogItem = { id: `cat-${Date.now()}`, ...body }
    demoStore.active().catalog.push(item)
    demoStore.touch()
    return ok(item, 201)
  }),
  http.put("/api/catalog/:id", async ({ params, request }) => {
    const body = (await request.json()) as CatalogItemInput
    const list = demoStore.active().catalog
    const idx = list.findIndex((c) => c.id === params.id)
    if (idx === -1) return new HttpResponse(null, { status: 404 })
    list[idx] = { id: list[idx].id, ...body }
    demoStore.touch()
    return ok(list[idx])
  }),
  http.delete("/api/catalog/:id", ({ params }) => {
    const list = demoStore.active().catalog
    const idx = list.findIndex((c) => c.id === params.id)
    if (idx !== -1) list.splice(idx, 1)
    demoStore.touch()
    return new HttpResponse(null, { status: 204 })
  }),
  http.post("/api/catalog/parse-list", async ({ request }) => {
    const body = (await request.json()) as { text: string }
    const items: CatalogItem[] = body.text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => {
        const [name, price] = line.split("-").map((s) => s.trim())
        return { id: `cat-${Date.now()}-${i}`, name: name ?? line, description: null, price: price ?? null, order: i }
      })
    return ok(items)
  }),

  // ── FAQ ─────────────────────────────────────────────────────────────
  http.get("/api/faq", () => ok(demoStore.active().faqs)),
  http.post("/api/faq", async ({ request }) => {
    const body = (await request.json()) as FaqInput
    const faq: Faq = { id: `faq-${Date.now()}`, ...body }
    demoStore.active().faqs.push(faq)
    demoStore.touch()
    return ok(faq, 201)
  }),
  http.put("/api/faq/:id", async ({ params, request }) => {
    const body = (await request.json()) as FaqInput
    const list = demoStore.active().faqs
    const idx = list.findIndex((f) => f.id === params.id)
    if (idx === -1) return new HttpResponse(null, { status: 404 })
    list[idx] = { id: list[idx].id, ...body }
    demoStore.touch()
    return ok(list[idx])
  }),
  http.delete("/api/faq/:id", ({ params }) => {
    const list = demoStore.active().faqs
    const idx = list.findIndex((f) => f.id === params.id)
    if (idx !== -1) list.splice(idx, 1)
    demoStore.touch()
    return new HttpResponse(null, { status: 204 })
  }),

  // ── Memoria del bot (proyectada) ────────────────────────────────────
  http.get("/api/onboarding/memory", () => ok(projectMemory(demoStore.active()))),

  // ── Documentos (knowledge) — vacío en demo ──────────────────────────
  http.get("/api/knowledge", () => ok([])),
  http.get("/api/documents", () => ok([])),

  // ── Canales — muestra conectados para los perfiles pre-cargados ─────
  http.get("/api/channels", () => {
    const id = demoStore.getActiveId()
    const now = new Date().toISOString()
    const base = { tenantId: demoStore.active().profile.tenantId ?? "tenant-demo", createdAt: now, updatedAt: now }
    const overview: ChannelsOverviewResponse = {
      channels: id === "onboarding" ? [] : [
        { id: "ch-wa", type: "WhatsApp", status: "Active", phoneNumberId: "1099...", wabaId: "2033...", igUserId: null, pageId: null, hasAccessToken: true, ...base },
        { id: "ch-ig", type: "Instagram", status: "Active", phoneNumberId: null, wabaId: null, igUserId: "1784...", pageId: null, hasAccessToken: true, ...base },
      ],
      webhookInfo: {
        whatsAppCallbackUrl: "https://api.pentabot.app/webhooks/whatsapp",
        instagramCallbackUrl: "https://api.pentabot.app/webhooks/instagram",
        messengerCallbackUrl: "https://api.pentabot.app/webhooks/messenger",
        verifyToken: "pentabot_demo_token",
      },
    }
    return ok(overview)
  }),

  // ── Membresías (agentes) ────────────────────────────────────────────
  http.get("/api/memberships", () =>
    ok([{ id: "mem-1", userId: "user-demo", role: "Owner", user: { id: "user-demo", email: "dueño@demo.com", name: "Dueño (demo)" } }])
  ),
  http.get("/api/memberships/invitations", () => ok([])),

  // ── Simulador del bot ───────────────────────────────────────────────
  http.post("/api/bot/simulate", async ({ request }) => {
    const body = (await request.json()) as BotSimulateRequest
    await new Promise((r) => setTimeout(r, 500))
    return ok(runBot(demoStore.active(), body.userMessage, body.history ?? []))
  }),
]
```

- [ ] **Step 2: Verificar typecheck**

Run: `npx tsc -p tsconfig.app.json --noEmit`
Expected: sin errores nuevos. Si algún handler referencia un campo que no existe en el DTO, corregir el handler contra `src/types/api.types.ts`.

- [ ] **Step 3: Verificar que la suite de lógica pura sigue verde**

Run: `npx vitest run`
Expected: PASS (8 tests de las tasks 2 y 3).

- [ ] **Step 4: Commit**

```bash
git add src/mocks/handlers.ts
git commit -m "feat(demo): handlers MSW profile-aware con memoria proyectada y bot guionado"
```

---

## Task 6: Home de demo, barra superior y wiring del router

**Files:**
- Create: `apps/web/src/pages/DemoHomePage.tsx`
- Create: `apps/web/src/components/demo/DemoTopBar.tsx`
- Modify: `apps/web/src/router.tsx`
- Modify: `apps/web/src/components/layout/AppLayout.tsx`

- [ ] **Step 1: Crear `src/components/demo/DemoTopBar.tsx`** (switcher + reset + badge)

```tsx
import { useNavigate } from "react-router-dom"
import { queryClient } from "../../lib/queryClient"
import { demoStore } from "../../demo/demoStore"
import type { ProfileId } from "../../demo/types"

const LABELS: Record<ProfileId, string> = {
  onboarding: "Onboarding (tu negocio)",
  autos: "Córdoba Motors",
  indumentaria: "Luna Indumentaria",
}

export function DemoTopBar() {
  const navigate = useNavigate()
  const active = demoStore.getActiveId()

  function switchProfile(id: ProfileId) {
    demoStore.setActive(id)
    queryClient.clear()
    navigate(id === "onboarding" ? "/setup" : "/conversations")
  }

  function resetDemo() {
    demoStore.resetAll()
    queryClient.clear()
    window.location.href = "/"
  }

  return (
    <div className="flex items-center justify-between gap-3 bg-brand-tinta text-white px-4 py-2 text-sm">
      <div className="flex items-center gap-2">
        <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide">Demo</span>
        <button onClick={() => navigate("/")} className="opacity-80 hover:opacity-100 underline-offset-2 hover:underline">
          Inicio
        </button>
      </div>
      <div className="flex items-center gap-2">
        <label className="opacity-80">Perfil:</label>
        <select
          value={active}
          onChange={(e) => switchProfile(e.target.value as ProfileId)}
          className="rounded-md bg-white/10 px-2 py-1 text-white outline-none"
        >
          {(Object.keys(LABELS) as ProfileId[]).map((id) => (
            <option key={id} value={id} className="text-brand-tinta">
              {LABELS[id]}
            </option>
          ))}
        </select>
        <button onClick={resetDemo} className="rounded-md bg-white/10 px-2 py-1 hover:bg-white/20">
          Reiniciar demo
        </button>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Crear `src/pages/DemoHomePage.tsx`** (3 tarjetas)

```tsx
import { useNavigate } from "react-router-dom"
import { queryClient } from "../lib/queryClient"
import { demoStore } from "../demo/demoStore"
import type { ProfileId } from "../demo/types"

const CARDS: { id: ProfileId; titulo: string; sub: string; cta: string; to: string }[] = [
  { id: "onboarding", titulo: "1. Hacé el onboarding", sub: "Cargá tu negocio en 10 pasos y mirá cómo el bot aprende en vivo.", cta: "Empezar onboarding", to: "/setup" },
  { id: "autos", titulo: "2. Córdoba Motors", sub: "Concesionaria funcionando: mirá al bot responder y el traspaso a un vendedor.", cta: "Ver la bandeja", to: "/conversations" },
  { id: "indumentaria", titulo: "3. Luna Indumentaria", sub: "Tienda de ropa funcionando: consultas de talles, envíos y cambios.", cta: "Ver la bandeja", to: "/conversations" },
]

export function DemoHomePage() {
  const navigate = useNavigate()

  function go(id: ProfileId, to: string) {
    demoStore.setActive(id)
    queryClient.clear()
    navigate(to)
  }

  return (
    <div className="min-h-screen bg-brand-cielo flex flex-col items-center px-6 py-16">
      <img src="/pentabot-isotipo.png" alt="PentaBot" className="h-14 w-14 mb-4" />
      <h1 className="font-display text-4xl font-extrabold text-brand-tinta tracking-tight text-center">
        Conocé PentaBot
      </h1>
      <p className="text-muted-foreground text-lg mt-2 max-w-[60ch] text-center">
        Primero armá tu bot en el onboarding. Después mirá dos negocios reales ya funcionando.
      </p>
      <div className="grid gap-5 md:grid-cols-3 mt-10 w-full max-w-5xl">
        {CARDS.map((c) => (
          <button
            key={c.id}
            onClick={() => go(c.id, c.to)}
            className="text-left bg-white rounded-2xl p-6 shadow-card border border-brand-cielo2 hover:shadow-lg transition-shadow"
          >
            <h2 className="font-display text-xl font-bold text-brand-tinta">{c.titulo}</h2>
            <p className="text-sm text-muted-foreground mt-2 min-h-[3.5rem]">{c.sub}</p>
            <span className="inline-block mt-4 rounded-full bg-primary text-white px-4 py-2 text-sm font-semibold">
              {c.cta}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Montar la barra superior en `AppLayout`**

Leer `src/components/layout/AppLayout.tsx`. Importar `DemoTopBar` y renderizarla como primer elemento dentro del contenedor raíz del layout (arriba de todo, antes del sidebar/contenido):

```tsx
import { DemoTopBar } from "../demo/DemoTopBar"
```

Y envolver el return existente para que `DemoTopBar` quede arriba, por ejemplo:

```tsx
return (
  <div className="flex flex-col h-screen">
    <DemoTopBar />
    <div className="flex flex-1 overflow-hidden">
      {/* ...contenido original del layout (sidebar + Outlet)... */}
    </div>
  </div>
)
```

> Ajustar las clases al layout real existente; el objetivo es que `DemoTopBar` sea visible en todas las pantallas del AppLayout sin romper el scroll.

- [ ] **Step 4: Agregar la ruta `/` → `DemoHomePage` en `src/router.tsx`**

Importar al tope:

```tsx
import { DemoHomePage } from "./pages/DemoHomePage"
```

Dentro del bloque `ProtectedRoute` (el que tiene `children`), agregar como primera ruta hija (hermana de `onboarding`, FUERA de `TenantRoute`):

```tsx
{ index: true, element: <DemoHomePage /> },
```

Y **eliminar** el redirect index que hoy vive dentro de `AppLayout`:

```tsx
// QUITAR esta línea de los children de AppLayout:
{ index: true, element: <Navigate to="/conversations" replace /> },
```

> El `/` ahora muestra la Home de demo. Las tarjetas/switcher navegan a `/setup` o `/conversations` explícitamente. Si queda sin usar el import `Navigate`, quitarlo para evitar warning de lint.

- [ ] **Step 5: Verificar typecheck**

Run: `npx tsc -p tsconfig.app.json --noEmit`
Expected: sin errores nuevos (salvo los 3 pre-existentes de admin `<Th></Th>`).

- [ ] **Step 6: Commit**

```bash
git add src/pages/DemoHomePage.tsx src/components/demo/DemoTopBar.tsx src/router.tsx src/components/layout/AppLayout.tsx
git commit -m "feat(demo): home con 3 accesos + barra de switcher de perfil + reset"
```

---

## Task 7: Verificación end-to-end, build y deploy a Vercel

**Files:** ninguno nuevo (verificación).

- [ ] **Step 1: Correr la suite de lógica pura**

Run: `npx vitest run`
Expected: PASS (8 tests).

- [ ] **Step 2: Levantar en modo preview con flags de producción**

```bash
npm run build
npm run preview
```
Expected: build sin errores; preview sirve en `http://localhost:4173`.

- [ ] **Step 3: Checklist manual en el navegador** (en el preview)

Verificar, abriendo la consola del navegador (no deben verse requests 500/404 de la app):
- [ ] `/` muestra la Home con 3 tarjetas y logo PentaBot.
- [ ] Tarjeta 1 → `/setup`: el wizard abre; al completar "Tu negocio" (rubro + descripción) y "Catálogo", el panel "La memoria de tu bot" se actualiza (aparecen chunks Negocio/Catálogo).
- [ ] Paso 9 "Probá tu bot": escribir "¿qué precios tienen?" → responde con lo cargado; escribir "quiero hablar con una persona" → escala a handoff.
- [ ] Recargar la página en `/setup`: lo cargado en onboarding persiste (localStorage).
- [ ] Switcher (barra superior) → "Córdoba Motors": `/conversations` muestra 2 conversaciones; abrir la que está "En cola" (InQueue), tocar "Tomar control", enviar un mensaje → aparece en el hilo.
- [ ] En "Córdoba Motors" → `/simulation` (o paso de prueba): "¿toman usado?" responde desde FAQ; "asdf" → fallback a handoff.
- [ ] Switcher → "Luna Indumentaria": la bandeja y el catálogo muestran datos de indumentaria (perfiles aislados entre sí).
- [ ] Botón "Reiniciar demo": vuelve a `/` y el onboarding queda en blanco de nuevo.

- [ ] **Step 4: Push de la rama**

```bash
git push -u origin feat/demo-clientes
```

- [ ] **Step 5: Deploy a Vercel** (desde `apps/web`)

Opción CLI (si hay Vercel CLI y sesión):

```bash
npx vercel --prod
```

Config del proyecto en Vercel (si se crea por dashboard): Root Directory = `apps/web`, Framework = Vite, Build Command = `npm run build`, Output = `dist`. Las variables de `.env.production` ya quedan embebidas en el build (son `VITE_*`), así que no hace falta cargarlas en Vercel.

- [ ] **Step 6: Verificar el deploy**

Abrir la URL que devuelve Vercel y repetir 2-3 puntos clave del checklist del Step 3 (Home carga, onboarding actualiza memoria, bot responde). Confirmar que `mockServiceWorker.js` se sirve con 200 (el service worker de MSW tiene que registrarse).

- [ ] **Step 7: Commit final / nota**

No hay cambios de código en esta task. Si en el Step 6 aparece un problema de ruteo (404 al refrescar en rutas profundas), revisar `vercel.json` (rewrites SPA) y re-deployar.

---

## Self-Review (cobertura del spec)

- **Sitio estático en Vercel, frontend-only:** Task 0 (.env.production, vercel.json), Task 7 (build/deploy). ✅
- **Reutiliza pantallas reales via mocks con estado:** Task 5 (handlers sobre `demoStore`). ✅
- **Home con 3 accesos + barra superior:** Task 6. ✅
- **Onboarding interactivo, memoria en vivo, bot del paso 9 usa lo cargado:** Task 2 (projectMemory) + Task 3 (runBot) + Task 5 (handlers tenant-profile/catalog/faq/bot-persona/commercial-policy/onboarding-memory/bot-simulate) + Task 7 checklist. ✅
- **Persistencia del onboarding en localStorage + reset:** Task 4 (demoStore). ✅
- **2 perfiles pre-cargados (autos + indumentaria):** Task 1. ✅
- **Cliente ↔ bot con chips + match + fallback a handoff:** Task 3 (runBot con fallback) + el `Step9Test` ya trae chips sugeridos. ✅
- **Bandeja del dueño + handoff (toma de control + respuesta):** Task 1 (conversaciones InQueue seed) + Task 5 (take-control/messages). ✅
- **Omnicanal (badges de canal mezclados):** Task 1 (conversaciones WhatsApp + Instagram). ✅
- **Badge "Demo":** Task 6 (DemoTopBar). ✅
- **Sin tocar apps/api:** todo en apps/web. ✅

**Notas de ejecución:**
- Vitest cubre solo la lógica pura (projectMemory, runBot); el wiring de handlers/UI se verifica con typecheck + build + checklist manual (Task 7), porque testear MSW+React acá requeriría infra de jsdom/testing-library desproporcionada para una demo.
- Si los hooks de `catalog`/`faq`/`bot-persona`/`commercial-policy` no invalidan `["onboarding-memory"]` tras guardar (los de catalog y bot-persona SÍ lo hacen), agregar `qc.invalidateQueries({ queryKey: ["onboarding-memory"] })` en el `onSuccess` del hook correspondiente para que el panel de memoria se actualice en vivo.

---
```

