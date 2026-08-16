# E-CommExpert — diseño del sistema

**Fecha:** 16 de agosto de 2026
**Estado:** núcleo y MVP construidos y verificados; módulos restantes con andamiaje listo

---

## 1. Qué es esto

Una plataforma modular multi-tenant para operaciones de dropshipping, organizada por
departamentos. Un solo lugar donde el dueño ve la rentabilidad real, el media buyer ve
sus campañas y genera creativos, operaciones ve los envíos, y el analista busca el
próximo producto.

La pieza que justifica que exista, y que ninguna herramienta suelta da: **cruzar el gasto
de Meta con las órdenes de Funnelish y las entregas de Dropi para calcular la utilidad
que de verdad entró al banco.**

---

## 2. Decisiones tomadas

| Decisión | Elección | Consecuencia |
|---|---|---|
| Alcance | SaaS multi-tenant desde el día 1 | `orgId` en toda tabla de negocio; RBAC real |
| Departamentos | Navegación **y** permisos (RBAC completo) | 6 roles con visibilidad financiera diferenciada |
| Modelo de cobro | COD y prepago, configurable por organización | Dos definiciones de ingreso conviviendo |
| MVP | Estudio Creativo (producto → imágenes y videos) | Arrastra el núcleo + una rebanada de Dropi |
| Arquitectura | Monolito modular + manifiestos declarativos | Un conector nuevo = un archivo |
| Infraestructura | Local por ahora | Puertos y adaptadores en cada frontera |
| Fuentes de research | Ad Library, TikTok CC, Trends, Dropi, spy tools | Ver §8: la mitad no es viable por API |

---

## 3. Arquitectura

### 3.1 Stack

Next.js 16 (App Router) · TypeScript · Prisma 7 + PostgreSQL · Tailwind 4 · Recharts ·
Zod · sharp · worker en proceso Node aparte.

Sesión con cookie firmada (JWT HS256 vía `jose`) en lugar de Auth.js: no se necesita
OAuth todavía, y una dependencia menos en la ruta crítica del login vale más que los
proveedores sociales que nadie pidió. El resto del sistema sólo consume
`requireSession()`, así que migrar después es contenido, no arquitectura.

### 3.2 Capas y la regla que las sostiene

```
src/core/      kernel — NO conoce ningún módulo
src/modules/   los departamentos — no se importan entre sí
src/lib/       composición — une kernel y módulos
src/app/       rutas — sólo ensamblan
worker/        proceso aparte que consume la cola
```

`npm run validate:boundaries` falla el build si `core/` importa de `modules/`, o si un
módulo lee el interior de otro. Sin ese script las capas serían buenas intenciones.

Durante la construcción el validador ya cazó una violación real: `core/auth/context.ts`
importaba el registro de módulos para calcular permisos. Se resolvió moviendo esa unión
a `src/lib/session.ts`, no haciéndole una excepción al validador.

### 3.3 Puertos y adaptadores

| Puerto | Hoy | Después, sin tocar módulos |
|---|---|---|
| `StoragePort` | filesystem `./storage` | S3 / R2 / Supabase Storage |
| `QueuePort` | tabla `Job` + `FOR UPDATE SKIP LOCKED` | Inngest, Trigger.dev, SQS |
| `SecretsPort` | AES-256-GCM, llave maestra en `.env` | KMS / Vault |
| `ClockPort` | reloj real | reloj falso en tests |

### 3.4 El manifiesto de módulo

Cada módulo declara un objeto con: `id`, `department`, `nav`, `permissions`,
`credentials` (con schema Zod y función `verify()`), `settings`, `jobs` (con cron) y
`webhooks` (con verificación de firma).

De ahí se generan **solos**: el sidebar agrupado por departamento, la pantalla de
Configuración con sus campos y botón "Probar conexión", la tabla de permisos RBAC, y el
calendario de trabajos periódicos del worker.

**Agregar un conector nuevo (Shopify, TikTok Ads, otra pasarela de video) es crear un
`module.ts` y añadirlo al arreglo de `src/modules/index.ts`. No se toca la UI de
configuración, ni el RBAC, ni el worker, ni el enrutador de webhooks.**

El registro valida al arrancar y revienta si dos módulos declaran el mismo permiso,
credencial, job o slug de webhook, o si un permiso no lleva el prefijo de su módulo.

---

## 4. Modelo de datos

Cuatro invariantes:

1. Toda tabla de negocio lleva `orgId`.
2. Los datos externos se guardan crudos (`raw`) además de normalizados: cuando un
   proveedor cambia su payload, se reprocesa sin volver a pedir nada.
3. Toda entidad importada lleva `unique(orgId, source, externalId)` → los syncs son
   idempotentes y reintentar nunca duplica.
4. El dinero es `Int` en centavos con su `currency`. Nunca `Float`.

**Núcleo:** `User`, `Organization`, `Membership`, `Credential`, `OrgSetting`,
`AuditLog`, `Job`.
**Producto:** `Product`.
**Creativo:** `CreativeBrief`, `Generation`, `Asset`, `UsageRecord`.
**Ventas y logística:** `Order`, `OrderLine`, `Shipment`, `ShipmentEvent`,
`WebhookEvent`.
**Marketing:** `AdAccount`, `Campaign`, `AdSet`, `Ad`, `AdInsightDaily`.
**Research:** `ResearchProduct`, `ResearchSignal`.
**Inteligencia:** `DailyPnl`.

Dos detalles que costaron un error y conviene no perder:

- `DailyPnl` lleva una columna `scope` (`"ALL:ALL"` o `"<productId>:<campaignId>"`)
  porque en Postgres un `UNIQUE` con columnas NULL **no** deduplica (NULL nunca es igual
  a NULL). Sin ella, el upsert del total diario habría creado filas duplicadas en
  silencio.
- `OrderLine.unitCostCents` congela el costo del proveedor al momento de la venta: el
  P&L histórico no debe moverse cuando el proveedor cambie precios mañana.

---

## 5. Roles y visibilidad financiera

| Rol | Ve | No ve |
|---|---|---|
| OWNER | todo, incluida la bóveda | — |
| ADMIN | todo salvo facturación | eliminar la organización |
| MEDIA_BUYER | Meta, Estudio Creativo, gasto publicitario | costo de proveedor, margen |
| OPERATIONS | Dropi, órdenes, envíos, costo de proveedor | gasto publicitario |
| ANALYST | research, tableros, gasto | costos de proveedor |
| VIEWER | tableros operativos | toda cifra financiera |

El ocultamiento es **por permiso, no por rol**: un permiso marcado `financial` esconde
columnas, no sólo páginas. Un permiso desconocido se deniega; nunca se concede por
omisión.

Hay dos guardias distintos y la diferencia importa:

- `requirePermission` — para **acciones**. Lanza. Es la barrera real.
- `requirePageAccess` — para **páginas**. Redirige a `/sin-acceso`, que nombra el permiso
  que falta, el rol que traes y quién puede dártelo. Un 500 genérico ante una falta de
  permiso es un error de producto: el usuario cree que algo se rompió y pide soporte por
  algo que funcionó bien.

Ocultar la entrada del menú es comodidad, no seguridad: escribir la URL a mano topa con
el mismo guardia.

---

## 6. La lógica de negocio que da valor

### 6.1 Los dos ingresos (`src/modules/intelligence/domain/pnl.ts`)

En COD, Meta cuenta una compra cuando el cliente llena el formulario; el dinero entra
—si entra— entre 3 y 15 días después, al entregar. Con 65-70% de efectividad, que es lo
normal en LATAM, un ROAS reportado de 2.9 es en realidad 1.7.

- `revenueProjected` — valor de las órdenes tomadas. Es lo que ve Meta.
- `revenueConfirmed` — dinero cobrado de verdad. Es lo que ve el banco.

El costo de mercancía se cuenta cuando se incurre: en prepago al ordenar, en COD sólo al
entregar. Una devolución cobra los dos fletes pero no la mercancía, porque el producto
vuelve al proveedor.

También se calcula el **punto de equilibrio por orden**: cuánto puedes pagar por una
orden tomada antes de perder dinero, dada tu efectividad actual. Es el número que un
media buyer necesita antes de subir presupuesto y que casi ningún panel muestra.

**Cómo se reparte el gasto publicitario por producto.** Meta reporta gasto por anuncio,
nunca por producto, así que la cifra por producto es una asignación. No se hace a ojo:
baja por el camino que sí conocemos —campaña → órdenes → producto—, repartiendo el gasto
*medido* de cada campaña entre los productos que esa campaña vendió, en proporción al
ingreso proyectado. Cuando una campaña vende un solo producto —lo normal en
dropshipping— la asignación coincide exactamente con la medición y las dos tablas de la
pantalla de rentabilidad cuadran al peso. Se reparte por ingreso proyectado y no por
confirmado a propósito: el confirmado castigaría dos veces al producto con mala entrega.

El reparto usa el método del resto mayor (`allocate`), de modo que la suma de las partes
siempre da el total exacto. Sin eso, la utilidad de los productos sumada no cuadraría con
la del periodo y el usuario dejaría de creerle a la pantalla —con razón.

### 6.2 Fidelidad del producto (`src/modules/creative/domain/prompt.ts`)

Tres reglas que se aplican siempre, aunque el usuario escriba otra cosa:

1. **El producto de la foto no se modifica.** Un creativo que muestra algo distinto de lo
   que llega en la caja destruye la tasa de entrega en COD y provoca rechazos de Meta.
2. **Guarda de composición:** sujeto y texto dentro del 70% central, para que los
   recortes a 1:1, 4:5 y 9:16 no corten nada.
3. **Claims prohibidos filtrados** antes de mandar el prompt ("cura", "resultados
   garantizados", "100% efectivo"), con aviso al usuario de qué se quitó.

Una maestra 2:3 → tres formatos de Meta. Los recortes no cuestan IA; el 9:16 usa
outpainting si el proveedor soporta máscara, y si falla cae a fondo desenfocado: feo,
pero nunca inventa un producto distinto ni bloquea el anuncio.

### 6.3 Scoring de productos (`src/modules/research/domain/scoring.ts`)

Un anuncio que lleva semanas corriendo es la única prueba pública de que un producto gana
dinero: nadie paga 30 días de anuncios de algo que no vende. Por eso la antigüedad del
anuncio pesa 32% y la tendencia de búsqueda apenas 4% — Trends sube *después* de que el
producto explotó, cuando entrar ya es tarde.

El score se reescala sobre el peso de las señales disponibles y reporta una
**confianza** (alta/media/baja). Un producto con dos señales no sale con 20/100 por falta
de datos: sale con el score de lo que se sabe y una confianza que lo advierte.

### 6.4 Control de gasto

En un SaaS donde el cliente pone su propia llave de OpenAI, un bug en un lote puede
quemarle cientos de dólares en minutos y la culpa es nuestra. Todo generador pide permiso
**antes** de llamar al proveedor (`assertBudget`) y registra el costo **inmediatamente
después** (`recordUsage`). En video el costo se registra al encolar, no al recibir: las
pasarelas cobran el trabajo aunque no descargues el resultado.

`AI_PROVIDER_MODE=mock` fuerza proveedores simulados sin importar qué credenciales estén
cargadas — salvaguarda deliberada para que nadie queme dinero real por olvidar una
variable de entorno.

---

## 7. Estado: qué está construido

**Funcionando y verificado de punta a punta:**

- Núcleo completo: auth, organizaciones, RBAC derivado de manifiestos, bóveda cifrada,
  cola de trabajos con reintentos y rescate de workers caídos, bitácora, tope de gasto.
- Estudio Creativo: encargo → cola → worker → maestra → 3 formatos → biblioteca.
  Proveedores: OpenAI, Gemini y simulado (imagen); Seedance y simulado (video, con
  patrón start/poll asíncrono).
- Pantalla de Configuración autogenerada, con 7 conexiones y botón de probar cada una.
- Tablero de KPIs con la comparación ROAS reportado vs. real y el punto de equilibrio.
- Worker con cron propio y encolado por organización sólo si la credencial existe.
- Endpoint único de webhooks con verificación de firma, guardado crudo e idempotencia.
- 62 pruebas; `npm run ci` (typecheck + lint + fronteras + tests) en verde.

Todas las pantallas de los siete módulos están construidas: tablero, rentabilidad por
producto y campaña, campañas de Meta, estudio creativo, biblioteca, radar de productos,
catálogo, órdenes y envíos, órdenes entrantes y configuración.

**Pendiente:** administración de equipo desde la interfaz (hoy los usuarios se dan de
alta con `npm run user:create`), y conectar credenciales reales para validar los
supuestos de rutas de Dropi.

---

## 8. Riesgos y limitaciones — leer antes de vender esto

1. **La API de la Biblioteca de Anuncios de Meta (`ads_archive`) sólo devuelve anuncios
   políticos y de temas sociales.** Los anuncios comerciales se ven en la web pero no se
   exponen por API. Cualquier herramienta que prometa espiar anuncios de Meta por API
   está raspando la web. Por eso el módulo de research se construyó al revés: el motor de
   scoring es nuestro y funciona con las señales legítimas que haya (rotación del
   catálogo de Dropi, candidatos cargados a mano), y los conectores de descubrimiento
   externo son opcionales.
2. **Los spy tools de pago (Minea, PiPiAds, Dropispy) están declarados como conector
   experimental y deshabilitado.** No tienen API pública estable, se rompen sin aviso y
   su raspado autenticado suele ir contra sus términos. El radar funciona sin ellos.
3. **Dropi no publica documentación abierta.** El cliente es defensivo: URL base, esquema
   de autenticación y rutas son configurables, los campos se prueban con varios nombres
   posibles, y lo que no se reconoce queda en `raw`. Verificar contra la cuenta real
   antes de confiar en el sync.
4. **Los ids de modelo y precios de IA cambian seguido.** La tabla de costos de OpenAI y
   el costo por segundo de la pasarela de video son estimaciones para el tope de gasto,
   no una factura. Verificar antes de activar `AI_PROVIDER_MODE=live`; subestimar ahí
   significa que el tope protege menos de lo que promete.
5. **La versión de la API de Meta es configurable** porque Meta deprecia versiones cada
   ~2 años y una ruta fija se rompe sola.
6. **La contraseña sembrada es de demostración** y está en el repositorio. Cambiarla antes
   de cargar un solo dato real.

---

## 9. Siguientes pasos, en orden

1. Conectar las credenciales reales (Meta, Dropi, Funnelish) y verificar cada `verify()`
   contra la cuenta de verdad; ajustar rutas y nombres de campo de Dropi.
2. Administración de equipo en la interfaz: invitar usuarios y cambiar roles sin
   terminal.
3. Marcar en el tablero la ventana "aún liquidando" (los últimos días de COD todavía en
   tránsito), para que la caída de la línea verde no se lea como derrumbe de ventas.
4. Acciones sobre las órdenes con novedad: hoy la pantalla las señala, pero resolverlas
   sigue siendo trabajo en el panel de Dropi.
5. Bajar de campaña a conjunto y anuncio en la pantalla de Meta (los datos ya se guardan
   en los tres niveles).
6. Conector de descubrimiento para el radar, con las fuentes que sí son viables.
7. Decidir infraestructura y cambiar tres adaptadores.

---

## 10. Cómo correrlo

```bash
createdb dropship_hq
npm install
npx prisma migrate deploy && npx prisma generate
npm run db:seed
npm run dev      # aplicación
npm run worker   # en otra terminal: procesa la cola
```

`npm run ci` corre typecheck, lint, validación de fronteras y pruebas.
