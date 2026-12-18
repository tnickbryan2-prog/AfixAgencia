# Registro de Vouchers · Afix Sodimac

Sistema web para que las promotoras registren vouchers (foto + datos del cliente) y el equipo de Marketing los revise.

| Vista | Archivo | Quién la usa | Acceso |
|---|---|---|---|
| Registro | `index.html` | Promotoras (celular) | Libre, sin login. Solo pueden **enviar** datos; no ven nada de lo registrado. |
| Admin | `admin.html` | Marketing Artecola | Correo y contraseña. Ve todos los registros, fotos, KPIs, filtros y exporta a Excel. |

**Stack:** GitHub Pages (hosting gratis) + Supabase (base de datos Postgres + almacenamiento privado de fotos, plan gratis: 500 MB de BD y 1 GB de fotos ≈ 3.000–5.000 vouchers).

---

## Puesta en marcha (≈ 20 minutos)

### 1. Crear la base de datos en Supabase
1. Entra a <https://supabase.com> → **Start your project** → crea una cuenta (puedes usar GitHub).
2. **New project** → nombre `vouchers-sodimac`, región **South America (São Paulo)**, guarda la contraseña de la BD.
3. Menú izquierdo → **SQL Editor** → **New query**.
4. Abre `supabase/schema.sql`, **cambia `tu-correo@artecola.com` por tu correo**, pega todo y pulsa **Run**.
5. **Authentication → Users → Add user → Create new user**: tu mismo correo + una contraseña segura (marca *Auto Confirm User*). Ese es tu acceso admin.
6. **Authentication → Sign In / Providers**: desactiva **Allow new users to sign up** (nadie más puede crearse cuenta).
7. **Project Settings → API**: copia **Project URL** y la clave **anon public**.

> Para dar acceso a otra persona del equipo: crea su usuario (paso 5) y agrega su correo en la tabla:
> `insert into admin_emails (email) values ('otra.persona@artecola.com');`

### 2. Configurar la app
Edita `config.js`:
```js
SUPABASE_URL: "https://xxxxxxxx.supabase.co",
SUPABASE_ANON_KEY: "eyJhbGciOi...",
TIENDAS: ["Sodimac San Miguel", "Sodimac Atocongo", ...]   // tus 15 tiendas
```
La clave *anon* es pública por diseño: la seguridad la ponen las políticas del paso 1 (las promotoras solo pueden insertar).

### 3. Publicar en GitHub Pages
1. En <https://github.com> → **New repository** → nombre `vouchers-sodimac` → **Public** → Create.
2. **Add file → Upload files** → arrastra todos los archivos de esta carpeta (incluida la carpeta `supabase`) → **Commit changes**.
3. **Settings → Pages** → *Source*: **Deploy from a branch** → Branch `main` / `(root)` → **Save**.
4. En 1–2 minutos tendrás:
   - Registro (para promotoras): `https://TU-USUARIO.github.io/vouchers-sodimac/`
   - Admin (para ti): `https://TU-USUARIO.github.io/vouchers-sodimac/admin.html`

> Tip: convierte el link de registro en un código QR y pégalo en el kit de cada promotora. En el celular, “Agregar a pantalla de inicio” deja la app como ícono.

---

## Modo demo
Mientras `config.js` tenga los valores `TU-PROYECTO` / `TU-ANON-KEY`, la app funciona en **modo demo**: guarda en el navegador y el admin acepta cualquier contraseña. Sirve para probar el flujo antes de conectar Supabase.

## Qué valida el registro
- Foto obligatoria (se comprime a máx. 1600 px antes de subir → rápido con datos móviles).
- Nombre y apellido (se guardan con mayúscula inicial).
- Celular peruano: 9 dígitos que empiezan con 9.
- Tienda y nombre de la promotora (se recuerdan en el celular para no reescribirlos).

## Panel admin
- KPIs: total, hoy, tiendas activas, teléfonos repetidos (alerta de posibles duplicados).
- Ranking por tienda y por promotora.
- Búsqueda por nombre/teléfono, filtros por tienda, promotora y rango de fechas.
- Foto ampliable de cada voucher; eliminación de registros.
- Exportar a CSV (separador `;`, abre directo en Excel en español).

## Estructura
```
index.html          Vista de registro (promotoras)
admin.html          Vista admin
config.js           ← lo único que se edita
api.js              Conexión a Supabase / modo demo
styles.css          Estilos (paleta Artecola)
supabase/schema.sql Tabla, bucket de fotos y seguridad
```

---

## Share of Shelf por foto (pestaña "📸 Nuevo análisis")

| Vista | Archivo | Quién | Acceso |
|---|---|---|---|
| Nuevo análisis | `sos.html` | Promotoras | Libre. Solo **envían** fotos y datos de la góndola; no ven resultados. |
| Share of Shelf (Nuevo análisis, Reporte, Historial, Configuración) | `sos-admin.html`, dentro de `admin.html` → pestaña **📸 Share of Shelf** | Administrador | Mismo usuario del panel de vouchers (`admin_emails`). |

- **Base de datos:** tablas `sos_analisis` (envíos y resultados) y `sos_config` (marcas propias/rivales, meta, catálogo POP, modelo); bucket privado `sos` para las fotos.
- **Modo actual: Analizador en claude.ai** (sin API). Cada envío guarda además una copia de las fotos en base64 (`sos_fotos`); el Analizador (artefacto en claude.ai, usa el plan de Claude y el conector de Supabase) toma la cola, analiza y guarda el resultado en `sos_analisis`.
- **IA automática (opcional):** Edge Function `sos-analizar` (código en `supabase/functions/sos-analizar/`). Lee las fotos, llama a la API de Claude y guarda el resultado. Se activa sola al agregar el secreto `ANTHROPIC_API_KEY` en Supabase → Edge Functions → Secrets; sin él, deja los envíos en cola.
- **Límites:** cada envío de promotora se analiza una sola vez; máximo de análisis por hora configurable. El admin puede reintentar o reanalizar.

---

## Ventas Sodimac por SKU y pestaña "Análisis tiendas"

- **Carga:** admin → pestaña **Análisis tiendas** → botón **📥 Cargar Excel** (o la tarjeta *Ventas Sodimac por SKU y tienda* al final). Se sube el Excel crudo mensual (hoja tipo `DATA VS PROM`: una fila por tienda × SKU).
  - Columnas reconocidas: `Tienda` (ej. `2 - Sodimac San Miguel`), `SKU`, `Descripción Producto`, `Cod. Tienda`, `Afix`, `Activo` (las filas con `No` se ignoran).
  - Meses abreviados antes de `Total general`/`Promedio` (Ene, Feb, … Sept, Oct) = venta mensual **Oatey** por SKU Sodimac. Se ordenan por calendario aunque vengan desordenados.
  - Meses con nombre completo después de `Promedio` (Octubre, Noviembre, de la hoja AVANCE AFIX) = venta **Afix** del producto equivalente (avance a la fecha de corte).
  - El último mes se marca como **parcial** si vende menos del 60% de la mediana; se puede corregir en la vista previa antes de guardar.
- **Guardado:** tabla `ventas_cargas` (Supabase, solo admins). Cada carga queda en el historial y se puede eliminar.
- **Análisis tiendas (Afix vs. Oatey):** Afix del mes como % del mes promedio Oatey y participación estimada, resumen automático, gráfico mensual de ambas marcas, activación vs. tiendas sin activación (según `TIENDAS` de `config.js`), comparativo por tienda y por producto, mapa tienda × producto, combinaciones donde Afix no vende y Oatey sí, y exportación CSV.

---

## Historiales (no se elimina nada)

- **Precios → Historial de relevamientos:** todos los relevamientos de todas las semanas, agrupados por fecha, con filtros Desde/Hasta, Tienda y Marca. Clic en una fila → precios de ese relevamiento. **Evolución de precios por fin de semana:** precio efectivo promedio por SKU y marca en los últimos 8 fines de semana.
- Los relevamientos de precios **no se pueden eliminar** (la política de borrado en `precios_competencia` está desactivada: `using (false)`). Los errores se corrigen con el lápiz ✎; quedan `editado_por`, `editado_at` y `valor_original`.
- **Share of Shelf → Historial:** vistas **📅 Por fecha** (auditorías de cada día con cambio vs. la visita anterior de esa tienda), **🏬 Por tienda** (línea de tiempo de visitas con SoS y score) y **📋 Lista**; filtro de periodo con **rango de fechas**.

## Login de promotoras (desde 16/12/2026)

- Las páginas de registro (`index.html`, `ruleta.html`, `precios.html`, `sos.html`) exigen sesión: sin sesión llevan a `login.html`.
- `sesion.js` comprueba la sesión, obliga a cambiar la contraseña inicial en el primer ingreso y fija el nombre de la promotora desde su usuario (ya no se elige).
- En la base, cada registro queda firmado con `usuario_id` y el nombre real de la promotora (trigger `firma_promotora`).
- Las promotoras **no** tienen acceso al panel: `admin.html` solo admite correos de `admin_emails` y `panel_lectores`.
- Los usuarios se crean, restablecen y desactivan en el panel → pestaña **Usuarios** (Edge Function `usuarios-admin`). La contraseña inicial la escribe el administrador; no se guarda en el código.
- SQL aplicado: `supabase/login_promotoras.sql`.

## Precios Caquetá · adhesivos de calzado (desde 16/12/2026)

- **Portal:** en 💲 Precios, el desplegable "¿Dónde estás relevando precios?" lleva a `precios-caqueta.html`. Solo lo ven quienes tienen la campaña **Caquetá** asignada (pestaña Usuarios → Editar → Acceso a campañas) y los administradores. Un usuario solo con Caquetá entra directo a esa página.
- Cada viernes se elige el lugar (Referencia general o un mercado en orden de ruta) y se llena el precio Afix y el de Tekno, Hacsa, Ultragum, Pegsa y Otros, con el nombre del producto equivalente (se recuerda para la semana siguiente). Cada precio se guarda al escribirlo. ▼ rojo = competencia ≥5% más barata que Afix, ▲ verde = más cara, ≈ = diferencia menor a 5%.
- **Panel → Precios → "Caquetá · adhesivos de calzado":** tabla del viernes, alertas, cambios entre dos viernes, historial (índice Afix = 100 y evolución por producto), registro de llenados, CSV y edición de columnas, mercados y productos.
- **Datos:** `caq_config`, `caq_precios` (un registro por viernes × lugar × producto), `caq_equiv` (nombres equivalentes con historial) y `caq_registro` (cada guardado, para auditoría). Acceso por RLS con `private.puede_caqueta()`.

## Ruta (desde 17/12/2026; en vivo para promotoras desde 17/12/2026)

- **Panel → 🗺 Ruta:** administradores y coordinadoras de ruta (tabla `ruta_gestores`; hoy Mayra Velásquez, que además es lectora del panel). La coordinadora arma y publica rutas, ve check-ins, valida fotos e historial; no ve Precios, Usuarios ni otras pestañas de administración. Para agregar otra: `insert into ruta_gestores (email, nombre) values (...)`. "Armar ruta": por semana, a cada promotora se le asigna tienda y turno por día (o descanso), se copia la semana anterior y se publica. "Check-ins": quién llegó, a qué hora, ubicación, foto (validar / no válida) y cumplimiento de la semana, con CSV.
- **Portal → `ruta.html` (Mi ruta):** la ven todas las promotoras activas de Sodimac (solo su propia ruta publicada, de la semana anterior, la actual y la siguiente; pestañas Anterior / Actual / Siguiente y la misma ventana en RLS) y los administradores (con "Vista de administrador" para elegir promotora, sin poder hacer check-in).
- **Hora del celular:** el check-in marca la hora del celular, pero solo si es la hora de Perú: zona horaria de Lima (o UTC-5) y diferencia de máximo 5 min con la hora del servidor (`hora_servidor()`). Si no, el botón queda bloqueado con instrucciones para activar "Fecha y hora automáticas". La foto es obligatoria y debe haberse tomado en ese momento (máx. 30 min antes, del mismo día); si no, no se procede. El servidor vuelve a validar todo y guarda hora del celular, hora del servidor y diferencia.
- **Check-in:** foto con la cámara (se reduce a 1280 px y se le pone sello de fecha, hora y tienda), ubicación opcional y hora del servidor. Solo el mismo día de la visita y desde 30 min antes del turno; "tarde" = más de 15 min después del inicio. Si Marketing rechaza la foto, la promotora puede repetirlo.
- **Puntualidad:** tolerancia de 15 min. Con ingreso 8:30, puntual hasta las 8:45; desde las 8:46 es tardanza (los minutos se cuentan desde las 8:30). El ingreso por defecto al armar la ruta es 8:30.
- **Control de fotos:** se guarda la fecha de la cámara (EXIF) o del archivo, una huella exacta (SHA-256) y una huella visual (dHash). Si la foto no es de hoy o ya se usó en otro check-in, el sistema rechaza el check-in y la promotora debe tomar una foto nueva; si se parece mucho a otra ya usada, queda la alerta "Posible réplica" para que Marketing la revise.
- **Historial (panel → Ruta → Historial):** desde el primer día, con filtro por promotora y fechas: acumulado (puntualidad, tardanzas, minutos, sin check-in, fotos rechazadas), todos los check-ins e intentos rechazados, y la bitácora `ruta_historial` (cambios de ruta, publicaciones, check-ins y validaciones; solo se agrega, no se edita).
- **Horario por defecto:** 8:30 a 17:00 al asignar una visita (se puede cambiar).
- **Duplicar un día:** en el editor de visita, "Duplicar este día" copia la(s) tienda(s), horario y nota de ese día a los días que marques de la misma semana ("Marcar Lun a Sáb" ayuda). Los días que ya tenían visita se reemplazan, salvo los que ya tienen check-in. Después cada día se puede editar por separado (tienda, horario o nota).
- **Dos tiendas por día:** en "Armar ruta", el botón "+ 2ª tienda" agrega una segunda visita al día (`orden` 1 o 2, sin cruce de horarios). Cada tienda tiene su propio check-in con foto.
- **Refrigerio (actualizado):** a los 60 min el refrigerio termina solo; desde ese momento corre la "demora de reingreso" (contador en rojo) hasta que la promotora marque "Reingreso a labores". Si no lo marca, al terminar su turno queda "Sin reingreso" con la demora contada hasta la hora de salida. En el panel: columnas Reingreso y Demora; en Historial: refrigerios con demora, minutos de demora y sin reingreso.
- **Menú de promotoras:** Ruta es la primera pestaña; si el menú no entra en la pantalla aparece "Desliza el menú para ver más opciones →".
- **Banner de bienvenida (`banner.js`, rpc `mi_identidad`):** para todos los que tienen acceso, en el portal y en el panel: nombre, código de identificación (12 caracteres del usuario), rol (Promotora, Administrador, Coordinadora de ruta, Acceso de lectura) con su fecha de alta, y para promotoras su visita de hoy. El nombre de administradores y lectores sale de la columna `nombre` de `admin_emails` / `panel_lectores`.
- **Refrigerio (versión anterior):** una vez al día por promotora, 60 minutos, en cualquiera de las tiendas del día y solo después de un check-in válido. Botones "Iniciar refrigerio" y "Fin de refrigerio" con contador; la hora es la del celular validada contra la de Perú. Si pasa de 60 min queda "Exceso X min". Si no marca el fin, al terminar el turno del día se cierra solo con 60 min y la marca "Fin automático". RPC: `ruta_refrigerio_iniciar`, `ruta_refrigerio_terminar`, `ruta_cerrar_refrigerios`; tabla `ruta_refrigerios`.
- **Datos:** `ruta_visitas`, `ruta_publicacion`, `ruta_checkins`, `ruta_refrigerios`, `ruta_historial` y bucket privado `ruta`. SQL en `supabase/ruta_beta.sql` y `supabase/ruta_antifraude_historial.sql`.
- **Para abrir la beta a una promotora:** `update promotoras_perfil set beta = true where email = '…';`

## Códigos de barra (desde 18/12/2026)

- **Portal → `codigos.html` (pestaña "▮▯ Códigos", segunda después de Ruta):** solo promotoras de Sodimac y administradores. La promotora elige línea y tamaño (o busca "azul 4"), ve el código EAN-13 y lo abre en **Modo caja**: pantalla completa en blanco, código grande, número en dígitos grandes, "Copiar número" y la pantalla no se apaga. Puede armar una **cola** con lo que lleva el cliente (con cantidades) y pasarla en caja con "Siguiente". Recientes y la lista quedan guardados en el celular, así funciona sin internet.
- **Panel → "▮▯ Códigos":** solo administradores. Agregar y editar productos (valida el dígito verificador y avisa si el código ya existe), ocultar/activar, ordenar (↑ ↓), color de la lata, CSV y cuántas veces se mostró cada código en los últimos 30 días.
- **Archivos:** `ean13.js` (validación y dibujo del código), `codigos.html`, `codigos-admin.js`. SQL en `supabase/codigos_barra.sql`.
