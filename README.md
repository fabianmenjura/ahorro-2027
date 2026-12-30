# Ahorro 2027

Planilla de ahorro diario para 2027 con meta de **$40.000.000 COP**: cuota por
día (viernes y sábado son los fuertes), lo que de verdad ahorraste, el
balance contra el plan, la racha, los trimestres y un simulador de intereses.

Todo gratis:

| Pieza | Servicio | Plan |
|---|---|---|
| La página | GitHub Pages | Gratis (repositorio público) |
| La base de datos y la entrada por correo | Supabase | Gratis (500 MB, 50.000 usuarios al mes) |
| Despliegue automático | GitHub Actions | Gratis en repositorios públicos |

Sin framework y sin paso de build: HTML, CSS y JavaScript con módulos del
navegador. La única dependencia es `supabase-js`, que se carga desde un CDN con
la versión fijada.

## Cómo está hecho

```
index.html             la página
css/styles.css         los estilos (colores solo desde variables)
js/calc.js             los cálculos: funciones puras, sin pantalla ni red
js/api.js              todo lo que habla con Supabase
js/api-demo.js         lo mismo, guardando en el navegador (?demo)
js/ui.js               lo que se pinta
js/main.js             arranque, estado y eventos
js/config.js           URL y llave pública de Supabase
js/shop.js             «Mi negocio»: vender, inventario, compras, clientes e informes
js/shop-calc.js        existencias, costo promedio, utilidad y períodos (funciones puras)
js/shop-ui.js          lo que se pinta del negocio
js/shop-api.js         el negocio en Supabase (shop-api-demo.js, en el navegador)
js/chart.js            la gráfica de barras, en SVG y sin librerías
supabase/schema.sql    la tabla y su seguridad por usuario
supabase/cajitas.sql   las cajitas de ahorro y sus movimientos
supabase/la-perla.sql  la plata que llega de La Perla (aparte del ahorro)
supabase/taxi.sql      los días del TAXI, el otro ahorro ($10.000.000)
supabase/gastos.sql    lo que se gasta y lo que entra cada día
supabase/pagos.sql     lo que hay que pagar y lo que me deben
supabase/negocio.sql   productos, clientes, compras y ventas
supabase/me-deben.sql  solo para bases que ya tenían la primera pagos.sql
tests/                 pruebas de los cálculos (node --test)
.github/workflows/     pruebas + publicación en cada push a main
```

Reglas que sigue el código:

- **Cada capa una cosa**: los cálculos no saben de la pantalla, la pantalla no
  sabe de Supabase. Cambiar de base de datos es cambiar `api.js`.
- **La seguridad la pone la base**: cada fila es de un usuario y las políticas
  de `schema.sql` no dejan leer ni escribir lo de otro. Por eso la llave de
  `config.js` puede ser pública.
- **La plata va en pesos enteros** (`bigint`), nunca en decimales.
- **Las existencias no se guardan, se calculan**: lo que entró menos lo que se
  vendió. El costo es el promedio de lo que hay y se copia en cada venta, así
  que una compra más cara no cambia la utilidad de lo ya vendido.
- **Se guarda al salir del campo**. La pantalla cambia al instante y, si la
  base falla, se deshace y avisa.
- **Nada de `innerHTML` con lo que escribe la persona** (notas): todo va por
  `textContent`.
- **La página abre siempre en Inicio**. De ahí en adelante el mes, la vista y el
  filtro van en la URL para que sirva el botón «atrás».

## Ponerlo a andar

### 1. Supabase (la base)

1. Crea una cuenta en <https://supabase.com> y un proyecto nuevo (plan Free).
2. **SQL Editor › New query**: pega el contenido de `supabase/schema.sql` y dale **Run**. Luego, igual, `supabase/cajitas.sql`, `supabase/la-perla.sql`, `supabase/taxi.sql`, `supabase/gastos.sql`, `supabase/pagos.sql` y `supabase/negocio.sql`.
3. **Project Settings › API**: copia la **Project URL** y la llave **anon / publishable**
   en `js/config.js`. La llave `service_role` / `secret` **no** va ahí.
4. **Authentication › URL Configuration**: en **Site URL** pon la dirección
   donde va a quedar la página (paso 2), por ejemplo
   `https://TU-USUARIO.github.io/ahorro-2027/`, y agrégala también en
   **Redirect URLs**. Para probar en tu PC, agrega `http://localhost:5173/`.

### 2. GitHub (la página)

1. Crea un repositorio público llamado `ahorro-2027` y sube esta carpeta a la rama `main`:

   ```bash
   git init -b main
   git add .
   git commit -m "Planilla de ahorro 2027"
   git remote add origin https://github.com/TU-USUARIO/ahorro-2027.git
   git push -u origin main
   ```

2. En el repositorio: **Settings › Pages › Source: GitHub Actions**.
3. Cada push a `main` corre las pruebas y publica. La dirección sale en
   **Actions** y en **Settings › Pages**.

## En tu PC

```bash
npm start     # sirve la carpeta en http://localhost:5173
npm test      # corre las pruebas de los cálculos
```

Sin Supabase configurado, `http://localhost:5173/?demo` abre la planilla
guardando solo en ese navegador.

## A tener en cuenta

- **Supabase pausa un proyecto gratis tras 7 días sin uso.** Los datos no se
  pierden: se reactiva desde su panel con un clic. Usándola a diario no pasa.
- El correo de entrada del plan gratis tiene un límite bajo por hora; si
  dice «espera unos minutos», es eso.
- Las cuotas están en `WEEKDAY_QUOTAS` de `js/calc.js`. Si las cambias,
  ajusta también las pruebas, que verifican que el año sume $40.200.000.
