# Sistema visual — E-CommExpert

Documento corto y normativo. Si algo no está aquí, no forma parte del sistema.

---

## 1. Las tres reglas

**1. La jerarquía la hace el espacio, no la caja.**
Casi nada lleva borde ni fondo. Los grupos se separan con aire, una regla de 1px y
un rótulo en versalitas. Se encajona sólo lo que de verdad es un contenedor: un
formulario, un diálogo, algo que se puede cerrar.

*Por qué:* encerrar cada bloque en un rectángulo con borde y fondo gris es la marca
más reconocible de una interfaz generada sin criterio. Un tablero se lee como un
documento, no como una pila de tarjetas.

Auditoría previa a este sistema: **20 cajas genéricas** y **36 tamaños de letra
arbitrarios**. Hoy quedan 4 usos de `Panel`, todos justificados.

**2. Claro por defecto, sobre papel cálido.**
`#FCFCFB`, no blanco puro. El blanco puro con cajas grises es plano; un papel
ligeramente cálido con reglas finas se lee como instrumento. El tema oscuro existe
y tiene **pasos propios**, no una inversión automática.

**3. Las cifras van en monoespaciada tabular.**
En una cabina de operación los números se comparan en columna. `font-variant-numeric:
tabular-nums` evita que una columna baile al actualizarse, y de paso le da al
producto una voz que no es la de todos los paneles.

---

## 2. Tokens

### Superficies

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `paper` | `#FCFCFB` | `#121316` | Fondo de la aplicación |
| `raised` | `#FFFFFF` | `#191B1F` | Lo que de verdad flota: paneles |
| `sunken` | `#F5F4F1` | `#1E2126` | Cabeceras de tabla, código, hover |
| `rule` | `#E6E3DD` | `#2A2E35` | Regla estándar de 1px |
| `rule-soft` | `#EFEDE8` | `#23262C` | Separadores internos |

### Tinta

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `ink` | `#191A1C` | `#ECEEF1` | Texto principal y cifras |
| `ink-2` | `#5A5E66` | `#9EA5AF` | Etiquetas, descripciones |
| `ink-3` | `#6B7078` | `#848B95` | Metadatos, unidades, rótulos |
| `field` | `#949086` | `#5E6570` | Contorno de controles (≥3:1, WCAG 1.4.11) |

### Acento y semántica

| Token | Claro | Oscuro | Reservado para |
|---|---|---|---|
| `accent` | `#2557C7` | `#7BA2FF` | Enlaces, foco, estado activo |
| `positive` | `#0D7F5F` | `#3FBF90` | Utilidad, entrega sana, verificado |
| `caution` | `#A65D08` | `#E0A44A` | Requiere atención |
| `negative` | `#C2410C` | `#F08055` | Pérdida, error, devolución |

**Los colores semánticos no se usan como serie de gráfica.** Reutilizar el verde de
«positivo» para una línea rompe la convención: en el tablero, verde significa que
algo va bien, no «esta es la serie 2».

### Tipografía

- **Instrument Sans** — interfaz. Caja alta compacta, rinde en etiquetas densas.
- **IBM Plex Mono** — cifras, códigos y rótulos en versalitas (`.figure`, `.eyebrow`).

Escala en uso: 11 · 12 · 13 · 14 · 19 · 26 px. No hay más. Si necesitas otro tamaño,
probablemente el problema es la jerarquía, no la tipografía.

### Contraste

Las 38 comprobaciones de la auditoría pasan en claro y en oscuro. Tres valores se
corrigieron con números calculados, no a ojo: `ink-3` daba 3.13:1 sobre papel cuando el
mínimo es 4.5, `caution` daba 4.12:1, y el borde de los campos daba 1.25:1 contra el 3:1
que exige WCAG 1.4.11. De ahí nace el token `field`, separado de `rule`: el contorno de
un control necesita contraste, un divisor decorativo no.

### Radios

`xs 3px` · `sm 5px` · `md 8px`. Nada más redondo: las esquinas muy suaves
infantilizan un panel de datos.

### Movimiento

| Token | Valor |
|---|---|
| `--dur-fast` | 130ms — cambios de color, hover |
| `--dur-base` | 220ms — apariciones cortas |
| `--dur-slow` | 380ms — entradas escalonadas |
| `--ease-out-soft` | `cubic-bezier(0.22, 1, 0.36, 1)` |

---

## 3. Animación

**Todo por CSS, cero librerías, cero JavaScript en el cliente.** Las entradas se
escalonan con una variable en línea:

```tsx
<Section index={2}>   // → style={{ '--i': 2 }} → animation-delay: 90ms
```

Clases: `.animate-rise` (opacidad + 6px de desplazamiento), `.animate-fade`,
`.animate-sweep` (barras que se dibujan de izquierda a derecha).

**`prefers-reduced-motion: reduce` desactiva el desplazamiento**, no las
transiciones de color: eso es retroalimentación, no decoración.

**La gráfica no anima por JavaScript.** Recharts dibuja con `requestAnimationFrame`
y una máscara de recorte; en una pestaña de baja prioridad la animación se queda en
el primer fotograma y la gráfica aparece vacía. Se comprobó en este proyecto. La
entrada la hace el CSS del contenedor: fiabilidad sobre adorno.

---

## 4. Componentes

| Componente | Cuándo | Cuándo NO |
|---|---|---|
| `Section` | Agrupar cualquier cosa. Es el 90% de los casos. | — |
| `Panel` | Formularios y diálogos. | Envolver una tabla o una lista |
| `Metric` + `MetricRow` | Cifras destacadas, separadas por reglas verticales | Más de 4 por fila |
| `Tag` | Estado. Punto de color + texto. | Como botón |
| `Note` | Aviso en línea, con barra lateral | Cuando basta texto gris |
| `Button` | `primary` (tinta sólida), `default`, `quiet`, `danger` | Más de un `primary` por vista |
| `Table` | Datos tabulares. Sin caja exterior. | Maquetar |
| `Empty` | Estado vacío que dice qué hacer | — |

### Iconos

**Phosphor**, importado desde `@phosphor-icons/react/dist/ssr` para que sean
componentes de servidor. Tamaño 16–17px, peso `regular`.

El estado activo de la navegación se comunica **con el peso del icono** —de contorno
a `fill`— más una barra de 2px a la izquierda. Nada de rectángulo de color de fondo:
en un menú de doce entradas, doce fondos posibles es ruido.

Los iconos se declaran por nombre en el manifiesto de cada módulo y se resuelven
contra un mapa explícito en `src/ui/icon.tsx`. Importar por nombre en tiempo de
ejecución arrastraría toda la librería al bundle.

---

## 5. Gráficas

Paletas categóricas validadas con el validador de seis comprobaciones (banda de
luminosidad, croma, separación para daltonismo, visión normal, contraste):

| | Claro sobre `#FCFCFB` | Oscuro sobre `#14171D` |
|---|---|---|
| Serie 1 | `#2557C7` | `#4F7CFF` |
| Serie 2 | `#0D7F5F` | `#1AA86C` |
| Serie 3 | `#C2410C` | `#BB8028` |

Peor par adyacente en claro: ΔE 10.9 (deutan), 22.4 (visión normal). Ambas pasan.

**Las variables de serie van fuera de `@theme`.** Tailwind 4 elimina las variables
de `@theme` que ningún utilitario referencia, y estas sólo se usan desde JavaScript.
Declaradas en un bloque `:root` normal siempre se emiten. (Este fallo costó una
gráfica en blanco.)

Reglas heredadas del método de visualización que se siguen aquí:

- Un solo eje. Nunca dos escalas en la misma gráfica.
- Leyenda siempre presente con dos o más series.
- Vista de tabla disponible: la identidad de la serie nunca depende sólo del color.
- **El trazo comunica la naturaleza del dato.** La línea de «ingreso proyectado» es
  discontinua y gris porque es una estimación de Meta, no una medición.

---

## 6. Color y verdad

Un caso concreto que fija el criterio: en la tabla de rentabilidad, el ROAS **no se
colorea contra un umbral fijo, sino contra la utilidad**. Un ROAS de 2.44 que pierde
dinero se muestra en rojo.

Pintar de verde una métrica «buena» mientras la utilidad está en rojo es exactamente
lo que hace que alguien escale una campaña que no da. El color de una cifra debe
responder a la pregunta que el usuario tiene, no a la que la métrica contesta.
