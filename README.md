# Dropship HQ

Cabina de operación para dropshipping, organizada por departamentos: creativos con IA,
campañas de Meta, logística de Dropi, órdenes de Funnelish y —lo que ninguna herramienta
suelta da— **la rentabilidad que de verdad entró al banco.**

Multi-tenant, con roles reales y todas las llaves de API en una sola pantalla.

---

## Arrancar en local

Requiere Node 20+ y PostgreSQL corriendo.

```bash
createdb dropship_hq
npm install
cp .env.example .env    # y rellena APP_SECRET y CREDENTIALS_MASTER_KEY
npx prisma migrate deploy && npx prisma generate
npm run db:seed
```

Genera los dos secretos con:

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

La aplicación queda en http://localhost:3000. La siembra crea una organización de
demostración con 30 días de operación simulada — incluida una efectividad de entrega del
68%, que es lo normal y no lo ideal, para que el tablero muestre desde el primer minuto el
problema que este sistema existe para resolver.

**Cambia la contraseña de demostración antes de cargar un solo dato real.**

---

## Los siete módulos

| Departamento | Módulo | Qué hace |
|---|---|---|
| Dirección | Inteligencia | KPIs, rentabilidad real, punto de equilibrio |
| Marketing | Meta Ads | Campañas, conjuntos, anuncios; historial propio |
| Marketing | Estudio Creativo | Foto del proveedor → imágenes y videos para Meta |
| Producto | Investigación | Radar de productos con score explicable |
| Operaciones | Dropi | Catálogo, órdenes, guías, estados de envío |
| Operaciones | Funnelish | Órdenes del checkout por webhook |
| — | Núcleo | Auth, organizaciones, RBAC, bóveda, cola de trabajos |

---

## Agregar un conector nuevo

Crea `src/modules/<tu-modulo>/module.ts` con su manifiesto y añádelo al arreglo de
`src/modules/index.ts`. Eso es todo:

- aparece en el sidebar, bajo su departamento;
- aparece en **Configuración** con sus campos, validación, ayuda y botón "Probar
  conexión";
- sus permisos entran al RBAC;
- sus jobs entran al calendario del worker;
- sus webhooks quedan expuestos en `/api/webhooks/<slug>/<orgId>`.

No se toca ninguna pantalla.

---

## Usuarios y roles

La siembra crea un dueño. Para ver el RBAC desde dentro —que es la única forma de
entenderlo— crea usuarios con otros roles:

```bash
npm run user:create -- buyer@ejemplo.com "MiContrasena2026" MEDIA_BUYER
```

Roles: `OWNER` · `ADMIN` · `MEDIA_BUYER` · `OPERATIONS` · `ANALYST` · `VIEWER`.

Entrando como Media Buyer verás que «Rentabilidad» desaparece del menú, que el tablero
oculta utilidad y ROAS, y que el catálogo pierde las columnas de costo y margen. Escribir
la URL a mano tampoco sirve: topa con el mismo guardia y sale una pantalla que explica
qué permiso falta.

---

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Aplicación en desarrollo |
| `npm run user:create` | Alta de usuario con rol |
| `npm run worker` | Procesa la cola y dispara los jobs programados |
| `npm run ci` | typecheck + lint + fronteras + pruebas |
| `npm test` | Sólo las pruebas |
| `npm run validate:boundaries` | Verifica que las capas no se invadan |
| `npm run db:migrate` | Nueva migración |
| `npm run db:seed` | Siembra de desarrollo |
| `npm run db:studio` | Explorador de la base |

---

## Cómo se guardan las llaves de API

Se cifran con AES-256-GCM antes de tocar la base, con una llave maestra que vive fuera de
ella. Nunca vuelven al navegador: la interfaz sólo muestra los últimos cuatro caracteres y
el estado de la última verificación. Cada cambio queda en la bitácora con quién y cuándo;
el valor, nunca.

Si pierdes `CREDENTIALS_MASTER_KEY`, todas las credenciales guardadas son irrecuperables.

---

## Modo simulado

`AI_PROVIDER_MODE=mock` (el valor por defecto) hace que los proveedores de IA devuelvan
imágenes de marcador reales, del tamaño correcto, sin gastar un peso — toda la interfaz se
puede construir y demostrar sin costo. Cambia a `live` cuando quieras generar de verdad.

Además hay un tope de gasto diario por organización: ninguna generación llama al proveedor
sin verificar primero que quepa en el presupuesto.

---

## Antes de usarlo en serio

Lee `docs/superpowers/specs/2026-08-16-dropship-hq-design.md`, sección 8. Hay
limitaciones reales de las APIs de terceros —sobre todo en investigación de mercado— que
conviene conocer antes de prometer funcionalidad a un cliente.
