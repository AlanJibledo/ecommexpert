# E-CommExpert

Cabina de operación para dropshipping, organizada por departamentos: creativos con IA,
campañas de Meta, logística de Dropi, órdenes de Funnelish, cotizador de precios y —lo que
ninguna herramienta suelta da— **la rentabilidad que de verdad entró al banco.**

---

## El problema que resuelve

En contra entrega, Meta cuenta una compra cuando el cliente llena el checkout. El dinero
entra —si entra— entre 3 y 15 días después, al entregar. Con una efectividad del 68%, que
es lo normal en LATAM, **un ROAS reportado de 2.9 es en realidad 1.7**, y la diferencia
entre esos dos números es la diferencia entre escalar y quebrar.

E-CommExpert cruza el gasto de Meta con las órdenes del checkout y las entregas reales
para calcular dos ingresos distintos:

- **Proyectado** — el valor de las órdenes tomadas. Es lo que ve Meta.
- **Confirmado** — el dinero efectivamente cobrado. Es lo que ve tu banco.

Y a partir de ahí, la utilidad neta, el margen por producto y el **punto de equilibrio por
orden**: cuánto puedes pagar por cada orden antes de perder dinero.

---

## Los ocho módulos

| Departamento | Módulo | Qué hace |
|---|---|---|
| Dirección | **Inteligencia** | KPIs, rentabilidad por producto y campaña, punto de equilibrio |
| Marketing | **Meta Ads** | Campañas con columnas configurables; ROAS reportado vs. real |
| Marketing | **Estudio Creativo** | Foto del proveedor → imágenes y videos con IA, en los tres formatos |
| Producto | **Investigación** | Radar con score explicable, fuentes configurables y pulsos en vivo |
| Operaciones | **Cotizador** | En cuánto vender, despejado del margen objetivo |
| Operaciones | **Dropi** | Catálogo, órdenes, guías y estados de envío |
| Operaciones | **Funnelish** | Órdenes del checkout por webhook, con firma verificada |
| — | **Núcleo** | Auth, organizaciones, RBAC, bóveda cifrada, cola de trabajos |

---

## Arrancar en local

Requiere **Node 20+** y **PostgreSQL** corriendo.

```bash
createdb ecommexpert
npm install
cp .env.example .env
npx prisma migrate deploy && npx prisma generate
```

Genera los dos secretos que pide `.env`:

```bash
openssl rand -base64 32
```

Luego, en dos terminales:

```bash
npm run dev
```

```bash
npm run worker
```

Abre http://localhost:3000 y crea tu operación. **El sistema arranca vacío**: no hay
productos de ejemplo ni campañas inventadas. Se llena con datos reales en cuanto conectas
Meta, Dropi y Funnelish desde Configuración.

---

## Modo de un solo usuario

Por defecto `AUTH_MODE=single-user`: no hay inicio de sesión y entras como dueño. Está
pensado para trabajar solo en local.

Toda la autenticación y el RBAC siguen intactos. Cuando entre alguien más al equipo:

```bash
AUTH_MODE=multi-user
```

y vuelven el login y los seis roles, ya definidos. Para dar de alta a alguien:

```bash
npm run user:create -- buyer@ejemplo.com "MiContrasena2026" MEDIA_BUYER
```

Roles: `OWNER` · `ADMIN` · `MEDIA_BUYER` · `OPERATIONS` · `ANALYST` · `VIEWER`.

> **Arrancar en producción con `single-user` es un error duro.** Cualquiera que llegue a
> la URL entraría como dueño y vería la bóveda de credenciales. El propio código se niega
> a arrancar así salvo que se declare explícitamente que está detrás de una VPN.

---

## La arquitectura, en una idea

Cada módulo declara un **manifiesto**: su departamento, su navegación, sus permisos, las
credenciales que necesita (con validación y función de «probar conexión»), sus trabajos
periódicos y sus webhooks.

De ahí se generan solos el sidebar, la pantalla de Configuración, la tabla de permisos y
el calendario del worker.

**Agregar un conector nuevo —Shopify, TikTok Ads, otra pasarela de video— es crear un
`module.ts` y añadirlo a `src/modules/index.ts`.** No se toca ninguna pantalla.

```
src/core/      kernel — no conoce ningún módulo
src/modules/   los departamentos — no se importan entre sí
src/lib/       composición — une kernel y módulos
src/app/       rutas — sólo ensamblan
worker/        proceso aparte que consume la cola
```

`npm run validate:boundaries` falla el build si el kernel importa un módulo o si un módulo
lee el interior de otro. Sin ese script, las capas serían buenas intenciones.

---

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Aplicación en desarrollo |
| `npm run worker` | Procesa la cola y dispara los trabajos programados |
| `npm run ci` | typecheck + lint + fronteras + pruebas |
| `npm test` | Sólo las pruebas |
| `npm run validate:boundaries` | Verifica que las capas no se invadan |
| `npm run user:create` | Alta de usuario con rol |
| `npm run db:migrate` | Nueva migración |
| `npm run db:studio` | Explorador de la base |

---

## Cómo se guardan las llaves de API

Se cifran con **AES-256-GCM** antes de tocar la base de datos, con una llave maestra que
vive fuera de ella. Nunca vuelven al navegador: la interfaz sólo muestra los últimos cuatro
caracteres y el estado de la última verificación. Cada cambio queda en la bitácora con
quién y cuándo; el valor, nunca.

Si pierdes `CREDENTIALS_MASTER_KEY`, todas las credenciales guardadas son irrecuperables.

---

## Modo simulado

`AI_PROVIDER_MODE=mock` (el valor por defecto) hace que los proveedores de IA devuelvan
imágenes de marcador reales, del tamaño correcto y sin costo — toda la interfaz se puede
construir y demostrar sin gastar un peso. Cambia a `live` cuando quieras generar de verdad.

Hay además un tope de gasto diario por organización: ninguna generación llama al proveedor
sin verificar antes que quepa en el presupuesto.

---

## Accesibilidad

WCAG 2.1 AA. Las 38 comprobaciones de contraste pasan en tema claro y oscuro, con valores
calculados y no estimados. Campos asociados a sus errores y ayudas, regiones vivas en los
resultados asíncronos, enlace de salto, y las tablas navegables con teclado.

Detalle en [`docs/design-system.md`](docs/design-system.md).

---

## Antes de usarlo en serio

Lee la sección 8 del
[diseño del sistema](docs/superpowers/specs/2026-08-16-ecommexpert-design.md).

Hay limitaciones reales de las APIs de terceros que conviene conocer antes de prometerle
funcionalidad a un cliente. La principal: **la API oficial de la Biblioteca de Anuncios de
Meta sólo devuelve anuncios políticos y de temas sociales.** Los comerciales se ven en la
web pero no se exponen por API, así que cualquier herramienta que prometa espiarlos
automáticamente está raspando. Por eso el radar se construyó al revés: el motor de scoring
es propio, funciona con las señales que haya y cada fuente declara su limitación en la
propia interfaz.

---

## Estado

Núcleo y los ocho módulos construidos y verificados. 85 pruebas; typecheck, lint,
validación de fronteras y build de producción en verde.

Pendiente: administración de equipo desde la interfaz, y conectar credenciales reales para
validar los supuestos de rutas de Dropi, que no publica documentación abierta.
