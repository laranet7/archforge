# ArchForge
Interactive architecture design and capacity simulation studio.

## Primera versión: Foundation Flow
Editor Vue Flow con catálogo (clientes, Nginx, APIs, Redis, PostgreSQL, RabbitMQ, workers, CDN, objetos y terminales).
- Arrastra componentes y conecta sus manejadores; selecciona los nodos y enlaces para configurarlos.
- Define usuarios concurrentes, interacciones/s, endpoints, pesos, llamadas y complejidad; configura vCPU, RAM y SO globales y sobrescribe recursos por componente.
- Simula intervalos de un segundo con partículas muestreadas sobre aristas, métricas, presión, cola acotada y recomendaciones explicables.
- Tema claro/oscuro, ES/EN, minimapa, historial, guardado local automático, importación/exportación JSON y persistencia de un diseño en API/PostgreSQL.
- UI basada en convenciones de Personal Platform, sin dependencia ni código privado copiado.

## Desarrollo local

    cd src/frontend
    npm ci
    npm run dev

Abrir http://127.0.0.1:5173. Vite en desarrollo permite funcionar sin API con persistencia local en el navegador. En modo conectado se requiere una cuenta y se guarda por propietario al pulsar Guardar.

## Docker Compose
Desde la raíz:

    python3 scripts/init-env.py
    docker compose up --build -d

Abrir http://127.0.0.1:8190. Usuario inicial: `admin`; contraseña bootstrap generada en `.env` (`ARCHFORGE_ADMIN_PASSWORD`). No compartir ni commitear ese archivo. Cambiar contraseña desde Cuenta tras el primer ingreso. API y PostgreSQL quedan internos; la aplicación incluye cuentas locales, pero Compose usa HTTP loopback, sin TLS. No exponer a Internet.
Si ya tienes una instalación previa y falta la variable de administrador, ejecuta desde la raíz:

    python3 scripts/init-env.py --add-admin
    docker compose up --build -d

Esto añade la contraseña bootstrap sin sobrescribir la contraseña de PostgreSQL ni borrar volúmenes. No es un mecanismo de reset: una cuenta existente mantiene su contraseña. `docker compose down` detiene contenedores sin borrar volumen. Nunca usar `down -v` con datos reales.
En Windows: py scripts/init-env.py.

## Qué significa la simulación
En modo Tráfico continuo, es un modelo agregado teórico, no una prueba de carga ni un emulador. No genera solicitudes reales. RPS = concurrentes × interacciones/s × llamadas ponderadas por endpoint. Los pesos de arista dividen el flujo; cada solicitud elige una ruta, no hay fan-out. En caché/CDN el hit y miss se separan; desde 00014 las escrituras no usan hits y un miss sin destino falla. La capacidad por nodo es el mínimo de CPU (vCPU × 1000 / ms CPU), memoria disponible/(memoria por operación × segundos de servicio) y límite RPS configurable. OS es descriptivo. Cada nodo tiene su propia capacidad y memoria (no máquina compartida). El excedente se descarta, salvo colas explícitas que acumulan hasta un límite y drenan a su tasa configurada. La latencia es una media del modelo, no P95/p99 ni medición real; latencia de mensajes previamente en cola es aproximada. En tráfico continuo, los puntos no representan cada solicitud. Utilizar benchmarks propios para calibrar parámetros y no usar recomendaciones como dimensionamiento final.
Grafo dirigido acíclico con un origen. Los terminales explícitos y APIs locales pueden responder sin arista; desde 00014 una dependencia obligatoria sin arista y un origen desconectado se consideran fallos. El backend inicial guarda un documento local (una arquitectura); la validación completa reside en el editor, el servidor comprueba estructura/tamaño y no ejecuta contenido.

## Trabajo y validaciones
OpenSpec obligatorio: leer AGENTS.md y openspec/WORKFLOW.md. CI se ejecuta únicamente con PR hacia main; no hay runners por push o PR a develop. Comandos de validación:

    cd src/frontend
    npm run typecheck
    npm test
    npm run build

Desde raíz, con SDK y Docker instalados:

    dotnet build src/api/ArchForge.Api.csproj
    docker compose config
    python3 scripts/test-load-test.py

Roadmap: openspec/changes/INDEX.md.

## 00002 — Proyectos, escenarios y versiones
Desde el nombre del proyecto o la barra lateral, abre el espacio de trabajo. Crea proyectos y escenarios desde el ejemplo o una copia del escenario activo; renombra, guarda versiones inmutables y restaura una copia. Compara dos escenarios/versiones durante 1–60 segundos simulados, pudiendo usar la misma carga de A en B. Tasas medias, latencia media, pico de cola, conexiones activas aproximadas y totales HTTP, gráfica sincronizada de RPS. El cálculo se ejecuta en un Web Worker. El workspace se guarda automáticamente en el navegador (el grafo legado se conserva) y puede importarse/exportarse completo. Con Compose, guardar/cargar espacio utiliza /api/workspace y una fila JSONB por cuenta desde 00006; el administrador puede recuperar explícitamente los documentos legados desde Cargar del servidor si no existe uno propio. Límite de espacio compacto 1.8 MB, 12 proyectos, 12 escenarios/proyecto, 20 versiones/escenario. Modo desarrollo local: datos del navegador. Desde 00006, Compose requiere autenticación y no almacena espacios de cuentas en localStorage. No hay colaboración simultánea ni compartición de proyectos entre cuentas.

## 00003 — Routing y comportamiento avanzado
- El Load Balancer (tipo histórico gateway) es distinto de API Gateway. Estrategias RR (distribución igual agregada), weighted RR y Least Connections. Los health checks son estados manuales, no sondas reales. Cohortes acotadas retienen operaciones activas hasta su duración; Least Connections asigna por sublotes, no petición individual.
- API Gateway enruta según método y ruta exacta o comodín; fallback solo sin coincidencia. Autenticación sintética por porcentaje de credenciales válidas, rate limiting global o por cliente lógico por intervalo. Nodo Rate Limiter independiente. Los estados 401/404/429 son rechazos y 503 es capacidad/fallo; los completados se contabilizan como 200.
- Cada endpoint tiene cliente lógico, peso, llamadas/interacción, complejidad CPU, factor de duración en API/worker y validez de credencial. El canvas colorea muestras de tráfico por clase, muestra código de rechazo, RPS y conexiones activas estimadas. El inspector y las series de comparación muestran métricas explícitas del modelo; no hay P95/P99 artificiales.
- En el inspector global, "Ejemplo API Gateway" instala (previa confirmación) un ejemplo con dos rutas. Las conexiones salientes de API Gateway se editan con método, ruta y fallback. Los recursos continúan siendo independientes por nodo; solo un origen físico, múltiples clientes lógicos y grafo acíclico. No hay URLs invocadas, tokens reales, pruebas de carga ni cambios de infraestructura. Modificar la configuración reinicia el estado/historial de la ejecución.

## 00004 — Recomendaciones y catálogo extensible
En el inspector o barra lateral abre **Recomendaciones**. El laboratorio compara alternativas individuales con una base de 10 segundos y mismo workload. Explica CPU, RAM, límites técnicos, réplicas detrás de balanceadores y caché de lecturas (hipótesis del 50% de hits, sólo GET). Los rechazos de autenticación, ruta o cuota solicitan revisión manual: nunca se desactivan políticas automáticamente. Se evalúan como máximo seis alternativas; otras recomendaciones quedan para revisión manual. El resultado muestra las diferencias de recursos, RPS, errores, latencia y costo estimado. Crear escenario alternativo conserva la arquitectura original, y puedes compararla desde el comparador A/B.
En **Mis componentes**, guarda un nodo configurado como plantilla (máximo 20 por arquitectura). Aparece también en el catálogo y puede insertarse o arrastrarse; no comparte estado ni conexiones. El tipo de tecnología debe existir en el motor, sin JavaScript de terceros.

## 00005 — Benchmarks y pruebas de carga
- **Benchmarks → Calibración** importa CSV con el encabezado fijo `label,rps,cpu_pct,cores,mean_ms,base_mb,memory_mb` (hasta 200 filas). Descarga la plantilla de ejemplo; reemplaza sus valores por mediciones reales aisladas y estables. No CSV con comas dentro de etiquetas. Al aplicar se conserva muestra, fecha y parámetros derivados en el nodo y versiones. CPU ms = cores × CPU% × 10 / RPS. Memoria/operación = (memoria observada - memoria base)/(RPS × media de servicio en segundos). Sólo válido con mezcla de trabajo normalizada a 1; no uses latencia extremo a extremo como tiempo de servicio del componente.
- **Barrido** simula 0,5×, 1×, 2×, 4×, 8× usuarios, por 1–30 s cada nivel, diferenciando completadas, fallos, cola y latencia del modelo. No emite solicitudes reales.
- **Runner real local** usa Python estándar, únicamente HTTP GET a IP loopback literal y sin redirecciones/credenciales/proxy. Exige autorización, límite de 100 RPS, 30 s de emisión y 20 solicitudes simultáneas. Mide tiempo hasta cabeceras, no descarga del cuerpo. La tasa real puede ser menor si se alcanza la concurrencia; la duración incluye el drenaje y los timeouts. Ejemplo exclusivamente contra un endpoint propio autorizado (ajusta puerto/ruta):

      python3 scripts/load-test.py --url http://127.0.0.1:8190/api/health --rps 10 --seconds 5 --concurrency 4 --confirm-authorized

  Importa `archforge-load-report.json` en Benchmarks. Se muestran conteos, RPS observadas y media/p95 de cabeceras de operaciones 2xx (sin valores inventados si no hay éxito). La comparación con el modelo sólo es referencial: valida alcance, tasa, mezcla y hardware. El reporte no graba datos automáticamente ni calibra nodos.

## 00006 — Cuentas, costos e infraestructura
- **Cuenta**: el administrador inicial crea miembros (máximo 200 cuentas), deshabilita/habilita miembros y revoca sus sesiones al deshabilitarlos. Cada usuario tiene espacio independiente; ningún ID de propietario se acepta desde el cliente. Cambio de contraseña revoca otras sesiones. No registro público ni recuperación automática de contraseña.
- Contraseñas hasheadas por PasswordHasher de ASP.NET Identity. Sesión opaca de duración máxima 12 h; cookie HttpOnly, SameSite Strict y Secure configurable para HTTPS. Peticiones mutadoras exigen cabecera propia; sin CORS; límite de intentos de autenticación. No desplegar públicamente sin TLS, auditoría y controles de producción. El backend aplica validación estructural y límites de almacenamiento; el editor valida dominio y topología completa. No guardar credenciales de sistemas simulados en etiquetas ni documentos.
- En modo conectado, el editor mantiene la arquitectura en memoria y la guarda al pulsar **Guardar** o Guardar espacio en servidor. Guarda antes de cerrar sesión. La sesión no reutiliza datos de modo desarrollo. Sin control de edición concurrente: último guardado gana; usar una sesión de edición por proyecto.
- **Costos**: tarifas ilustrativas USD/vCPU-h y USD/GiB-h, horas/mes, costo fijo por nodo, transferencia y presupuesto. El modelo incluye recursos aprovisionados aunque el componente figure deshabilitado; no factura servidores compartidos ni precios vigentes de proveedores. Cambia las tarifas por cotizaciones propias.
- **Exportar plan JSON**: inventario, recursos, topología, políticas de capacidad y supuestos de costo. **Compose borrador**: JSON válido como YAML, servicios con identificadores seguros, imágenes placeholder no válidas y perfiles `review-only`; sin puertos, credenciales, volúmenes ni dependencias de arranque inventadas. Completa y revisa antes de desplegar. ArchForge no aplica infraestructura automáticamente.

Pruebas de integración API (sólo base desechable, nunca un workspace real): el workflow de PR a main arranca Compose y ejecuta `python3 scripts/smoke-auth.py --confirm-disposable-db` con la contraseña de prueba en el entorno. No hay runners por push a develop.

## 00007 — Resiliencia y fallos programados
- Añade **Circuit breaker**, **Router de réplicas** o **Router de shards** desde el catálogo. El breaker protege una dependencia directa; abre por el porcentaje observado de 503/pérdida, espera un cooldown y permite una tasa de pruebas semiabiertas. No observa trazas distribuidas reales.
- Configura las conexiones del router de réplicas con un primario y réplicas de lectura; GET/HEAD pueden ir a réplicas con lag supuesto dentro del límite. Escrituras van al primario. El replay sintético consume capacidad de las réplicas en el siguiente tick sin contar como solicitudes de cliente. No hay replicación de datos, medición de lag ni promoción automática.
- En sharding, configura cantidad, índices únicos de enlaces a bases de datos y clave por endpoint. El hash determinista concentra una misma clave; una clave vacía reparte carga uniformemente. Un shard caído no pierde su identidad ni reasigna datos automáticamente.
- **Resiliencia y fallos → Calendario de fallos**: crea, edita y elimina hasta 32 ventanas de caída, capacidad restante, latencia adicional o pérdida de enlace. El inicio es de 0 a 119 s y la duración de 1 a 120 s; el intervalo es [inicio, fin). Guardar reinicia la ejecución. Los ensayos de 1 a 120 s comparan el mismo diseño con y sin fallos programados.

## 00008 — Laboratorios y observabilidad
- Abre **Laboratorios** en la barra lateral y crea un escenario independiente: balanceo y failover, circuit breaker, primario/réplicas o sharding/partición caliente. Cada preset incluye topología, carga e incidentes editables. El escenario original se mantiene.
- Simula, pausa, avanza 1 segundo o cambia velocidad (0,5× a 4×). Los puntos de color son muestras visuales del tráfico entregado, no paquetes; el replay se etiqueta en ops/s aparte. Las conexiones degradadas y los nodos con fallos se destacan visualmente.
- **Observabilidad**: selecciona endpoint para seguir ingreso, proceso, tránsito, rechazo, cola y respuesta del último tick (máximo 600 eventos agregados). El radio de impacto muestra dependencias estructurales y errores 503 observados, no usuarios afectados ni causalidad demostrada.
- En el inspector de nodo o conexión, expande **Configuración técnica (modelo)** para copiar o descargar JSON de parámetros, recursos, políticas y fallos asociados. No es configuración lista para producción.
- El ensayo muestra series de completadas, descartadas, ventanas de incidente, proporción completadas/ofrecidas y recuperación al nivel base tras el último fallo. Es una aproximación reproducible, no un SLA ni medición de infraestructura. El grafo continúa siendo dirigido acíclico; no simula reintentos, protocolos distribuidos, consistencia transaccional ni recuperación de datos reales.

Evidencia y pendientes: [QA 00007/00008](docs/qa-00007-00008.md).

## 00009 — Inicio guiado y plantillas
Al entrar verás **Mis proyectos**, no el ejemplo automático. Crea un proyecto con nombre, vCPU, RAM y SO de referencia; el canvas empieza sin nodos ni endpoints. La guía indica cómo añadir Clientes / tráfico, un componente de destino, conectarlos explícitamente (arrastrando manejadores o con la acción guiada) y configurar carga y endpoints. Cada nodo explica para qué sirve; los parámetros avanzados de capacidad se despliegan bajo demanda. Pulsa Simular o Avanzar 1 segundo para ver los resultados.
- **Plantillas de arquitectura**: siete circuitos (aplicación web balanceada, routing por API Gateway, balanceador + gateway + APIs + BD, failover, breaker, replicación y sharding). Cada plantilla explica su flujo, qué probar y qué observar. Importar un circuito a un borrador sin contenido ni versiones carga sus parámetros; si ya tiene contenido, crea otro escenario del mismo proyecto. La procedencia de la plantilla permite volver a abrir «Información del ejemplo». Los desarrollos existentes no se reemplazan.
- **Revisión de arquitectura**: detecta situaciones como balanceador con un destino, nodos no alcanzables, gateway sin rutas, breaker con dependencias inválidas o políticas incompletas de réplicas/shards. Las observaciones no constituyen certificación de producción ni bloquean experimentos. Las restricciones del editor y del modelo se explican por separado (origen, ciclos, conexiones y tipos admitidos).
- Workspace vacío y borradores estructuralmente válidos pueden guardarse. Modo conectado conserva guardado explícito; Guarda antes de salir o recargar. No hay migración destructiva; no se borra ningún proyecto existente al entrar. Importar workspace completo o eliminar proyecto exige confirmación.

El menú lateral global lleva a Mis proyectos o al estudio. El submenú del proyecto contiene Diseño, Plantillas y aprendizaje, Análisis y pruebas, y Gestión del proyecto. Los dos últimos grupos están plegados inicialmente; la pestaña Componentes reemplaza el menú en el mismo espacio. En móvil, el botón de menú abre el panel contextual.

### Cambio rápido y herramientas del canvas
- El selector del header permite buscar y abrir proyectos, crear uno nuevo o volver a Mis proyectos. El selector lateral permite cambiar de escenario; durante la sesión se recuerda el último escenario usado por proyecto. Cambiar de contexto pausa y reinicia las métricas, no elimina ni reemplaza el diagrama actual.
- En modo conectado, los cambios sin guardar permanecen en memoria al cambiar de proyecto. El indicador «Sin guardar» y el aviso al cambiar de contexto recuerdan guardar antes de cerrar o recargar. Guardar envía una instantánea del workspace completo; cambios posteriores siguen marcados como pendientes. El modo local conserva su persistencia automática.
- **Flecha**: selecciona nodos o conexiones y consulta sus propiedades; arrastra nodos para recolocarlos. Arrastra desde una zona vacía para seleccionar en rectángulo los componentes contenidos; Ctrl/⌘ + clic permite selección múltiple.
- **Mano**: arrastra el canvas incluso sobre componentes sin moverlos ni editar conexiones. En modo flecha también se puede desplazar con el botón derecho o central sobre el fondo. La rueda y controles de zoom se mantienen.
- **Seleccionar todo** (Ctrl/⌘ + A con foco en el canvas) y **Suprimir** para eliminar la selección. Esc deselecciona. El borrado múltiple pide confirmación; elimina conexiones incidentes y fallos programados afectados, conservando carga, recursos, versiones y otros escenarios. No se intercepta el teclado al editar inputs o fuera del canvas.

## 00010 — Biblioteca de arquitectura y pulido del editor

La biblioteca del menú **Plantillas de arquitectura** incluye 18 ejemplos educativos con búsqueda global (sin distinguir acentos ni mayúsculas), categorías y conteo. Cada ejemplo ofrece topología de ejecución, cuándo usar el patrón, explicación del flujo, experimento, resultados que observar y límites del modelo. Los patrones internos tienen una vista conceptual diferenciada de la topología de despliegue.
| Categoría | Ejemplos |
|---|---|
| Fundamentos | Monolito, capas, hexagonal, Clean Architecture y monolito modular |
| Sistemas distribuidos | Web balanceada, microservicios, API Gateway y cadena balanceador/gateway |
| Mensajería y procesos | Orientada a eventos con cola y worker |
| Datos y rendimiento | CQRS básico, caché de lectura, réplicas y sharding |
| Entrega y protección | CDN + objetos, rate limiting |
| Resiliencia | Failover y circuit breaker |

Los patrones lógicos internos comparten un nodo de aplicación: no se asignan recursos independientes a puertos, capas, casos de uso o módulos. CQRS muestra rutas separadas con almacén compartido; no implementa Event Sourcing. El cache-aside y CDN son aproximaciones para lecturas; la cola representa trabajo modelado, no garantías del protocolo. El modelo no prueba mantenibilidad o arquitectura del código ni certifica desempeño real.

El selector de proyectos se alinea a la derecha con ancho de 250 px en escritorio amplio y se adapta en pantallas pequeñas. Zoom en la esquina superior derecha con porcentaje, acercar/alejar y ajuste de vista, homologado a los controles de selección. Las confirmaciones internas se muestran con un mini modal propio y Cancelar en foco; Esc cancela. El aviso al cerrar/recargar sigue bajo control del navegador. Los 18 IDs de origen se aceptan en frontend y backend, sin cambio de esquema. Los proyectos existentes conservan IDs y escenarios.

Evidencia: [QA 00010](docs/qa-00010.md).

## 00011 — Laboratorio de peticiones (11a–11g)

En el editor, selecciona **Tráfico continuo**, **Una petición** o **Ráfaga de peticiones**. Continuo conserva los RPS y sus métricas agregadas; los otros modos calculan una ejecución finita sobre el modelo actual, sin llamadas reales. Selecciona el endpoint, timeout, estado de caché y semilla. En una ráfaga, por ejemplo 100 peticiones y distribución 0 ms, todos inician al mismo tiempo; distribución mayor a cero reparte inicios uniformemente. La carga de usuarios/RPS del modo continuo no se multiplica en este experimento.

Los puntos azules viajan hacia las dependencias; verdes regresan por las mismas aristas, rojos indican respuesta de error y ámbar trabajo de fondo. Selecciona una petición en **Traza individual** para consultar tiempos por conexión/componente, pausas, espera, caché y HTTP. Reproduce lentamente, avanza un evento, cambia velocidad, o navega la línea de tiempo; sonido opcional (apagado por defecto). Los ms son del modelo, no el tiempo visual. La ráfaga muestra una muestra de hasta 24 solicitudes, con 12 partículas por arista; una traza seleccionada conserva todos sus eventos. Los resultados se calculan completos en un worker antes de reproducirlos.

Para comparar, crea o duplica escenarios/versiones y abre **Comparar escenarios**: ambos reciben el mismo método/ruta, cantidad, distribución, timeout, semilla y parámetros sintéticos de endpoint. El resultado muestra métricas A/B y diferencia. Ejemplo: cliente → API → DB y cliente → API → caché → DB (arista miss); prueba caché caliente/fría y luego 100 peticiones. Una cola con worker retorna 202 y procesa el trabajo independientemente. Los percentiles y media corresponden a 2xx, incluido 202; los timeouts y errores se contabilizan por separado. El rendimiento es 2xx por segundo de la ventana HTTP finita, no RPS estacionario.

Supuestos y límites: CPU y RAM por nodo, tiempos configurados, latencia de red en ambos sentidos, espera FIFO local, rate limit por ventana, una ruta por petición; caché conceptual solo lectura, sin datos reales; jobs sin respuesta HTTP ficticia. Circuit breaker con feedback por ticks y replay sintético de réplicas siguen disponibles en continuo; no se inventan esas semánticas en el modelo discreto. No se simulan cascadas de colas, fan-out ni transacciones reales. Máximo 1000 peticiones/160000 eventos, timeout hasta 60 s. El experimento no persiste resultados ni altera el diseño. Calibrar con benchmarks antes de decisiones reales.

## 00012 — Velocidad de reproducción

El selector **Velocidad** está en la barra de modos y permite elegir 0,1×, 0,25×, 0,5×, 1×, 2× o 4× antes de simular. Puede modificarse durante la reproducción: no cambia las latencias calculadas ni vuelve a ejecutar el experimento. Es un ajuste visual compartido por los tres modos, no un parámetro de capacidad. Las peticiones y ráfagas evalúan un endpoint por ejecución; desde 00013 también se pueden configurar recorridos secuenciales por usuario.


## 00013 — Recorridos de usuario y comercio electrónico

1. Crea un proyecto e importa **Comercio electrónico · microservicios** desde Plantillas de arquitectura (19 ejemplos en total desde esta versión).
2. Selecciona **Recorrido de usuario**. El gateway dirige login al servicio Auth, catálogo y detalle a Catalog, carrito a Cart y pedidos a Orders. Cada servicio tiene su propio almacén; Redis representa el almacén de carrito, no una caché de escrituras.
3. En **Configurar recorridos**, define perfiles y pasos. El ejemplo trae 60 exploradores (login, catálogo y detalle), 30 visitantes con carrito (un paso adicional) y 10 compradores (también pedido): 100 usuarios y 350 solicitudes planificadas. **Escalar a 1.000** conserva proporciones: 600/300/100 con 3500 solicitudes. Puedes usar 1 usuario y un único perfil para ver el ciclo completo.
4. Elige la distribución de inicios, timeout, semilla, caché y velocidad visual (por ejemplo 0,1×). Pulsa **Reproducir**. El primer comprador se enfoca automáticamente; selecciona otra sesión o una petición en Traza individual, y avanza por eventos o por la línea de tiempo.
5. La autenticación es conceptual: un paso Login que termina HTTP 200 inicia sesión para ese usuario; los pasos Requiere sesión sin autenticación reciben 401. Público no exige sesión. Si un paso falla, el perfil puede detenerse (siguientes peticiones omitidas) o continuar. El porcentaje de credenciales válidas del endpoint controla el login de laboratorio. No hay credenciales ni tokens reales. Cada usuario espera la respuesta anterior más la espera configurada; todos los usuarios comparten capacidad y colas.
6. Duplica el escenario, cambia recursos o simula una caída y utiliza Comparar escenarios. Se comparan los mismos pasos, carga y semilla en ambos; asegúrate de conservar el mismo método/ruta por paso. Las métricas separan los HTTP y sus latencias de recorridos completos, omitidos y duración (incluye las esperas). Son resultados finales del modelo; la autenticación de una sesión en la traza refleja el instante reproducido.

El modo es un ensayo finito, no un loop de usuarios. Límites: 1000 usuarios, 6000 peticiones planificadas, 6 perfiles, 10 pasos y 10 repeticiones por paso, horizonte 300 s y 160000 eventos. Perfiles y resultados son temporales, no se almacenan en el proyecto ni representan llamadas HTTP, tokens, operaciones de base de datos, transacciones o pagos reales. Los parámetros de arquitectura se siguen guardando como antes. Calibrar con benchmarks para conclusiones de capacidad.

Evidencia: [QA 00013](docs/qa-00013.md).

## 00014 — Simulación interactiva, dependencias y controles compactos

### Dependencias y failover
Las APIs/workers pueden declarar **Obligatoria**, **Opcional** o **Local** en el inspector de nodo. Una API con aristas de salida legadas se migra a obligatoria; al conectar se registra la intención y al borrar la última arista se conserva. En el ejemplo de failover, con 100 peticiones y enlace API A → DB eliminado, la mitad devuelve 503 y la otra mitad 200 bajo reparto equitativo y recursos suficientes. La opción del balanceador **Validar dependencias del destino**, junto a health check habilitado, evita elegir una ruta requerida indisponible; 100 respuestas correctas son posibles si API B tiene capacidad. Es una comprobación instantánea estructural, no un chequeo HTTP real. Los IDs conocidos de las plantillas anteriores permiten recuperar la intención aun si un enlace ya se eliminó. En diagramas personalizados legados sin historial ni arista, la intención no se puede reconstruir: revisa si la API debe ser local o dependiente. La alternativa opcional responde localmente solo si no hay destino inicialmente disponible; no hay reintentos automáticos ni múltiples dependencias requeridas en paralelo. El modelo sigue una ruta por petición.

### Llegadas y sesión
En Ráfaga o Recorrido de usuario, abre **Parámetros**. Elige:
- Simultánea: todos en 0 ms.
- Distribución uniforme: reparte los comienzos sobre la ventana.
- Grupos fijos: por ejemplo 2 cada 500 ms (100 usuarios: última llegada 24.500 ms).
- Grupos aleatorios: por ejemplo entre 5 y 10 cada 500 ms. La semilla fija los tamaños; el último grupo puede quedar incompleto.

Para recorridos, los grupos incluyen usuarios completos, con mezcla de perfiles intercalada; el usuario espera la respuesta anterior y el tiempo de espera antes del siguiente paso. Todos compiten por la misma capacidad. Límites: 1–1000 usuarios, hasta 6000 solicitudes planificadas en recorridos, intervalo 1–60000 ms, última llegada hasta 240 s y horizonte total de 120 s (ráfaga) / 300 s (recorrido), límite de 160000 eventos. Los horizontes incluyen el timeout de la solicitud y pueden impedir una combinación de gran carga y largos intervalos.

### En vivo
**En vivo** (o Simular desde el header si aún no hay resultados) inicia una agenda discreta en worker que avanza progresivamente; métricas acumuladas y pendientes no cuentan respuestas futuras. Probar calcula un informe completo y lo reproduce en modo grabado; es útil para obtener resultados rápidamente y para comparar escenarios. Ninguna modalidad genera tráfico real. La velocidad visual ralentiza el reloj de simulación (más para sesiones pequeñas y ritmos lentos); no modifica los resultados. En vivo puedes pausar, avanzar un evento y seguir. El interruptor de la esquina del nodo o el conector sobre el enlace corta/restaura temporalmente; también está en el inspector. El rojo indica interrupción. Las pérdidas en tránsito producen timeout y el trabajo que fue interrumpido no revive por restaurar. El histórico ya completado no se reescribe. El modelo continuo aplica cambios al siguiente tick y conserva reloj/colas/historial. Los estados permanentes habilitado/sano y fallos programados siguen en vigor; restaurar el corte manual no elimina un fallo programado o una deshabilitación de diseño.

El historial de incidentes registra destino, hora modelada, corte/restauración y conteos acumulados (o RPS del último tick), no atribución causal definitiva. Selecciona Métricas y trazas para revisar el progreso; las trazas completas y selector de usuario están disponibles al finalizar. Durante ejecución se muestran muestras acotadas de eventos, no una partícula por solicitud. El modo grabado puede revisitar el historial y el estado temporal; comparar escenarios usa las configuraciones y patrón de llegada, no copia los incidentes interactivos. Hasta 256 intervenciones por ejecución. Pulsa Reiniciar métricas, cambia de modo/escenario o modifica el diseño para iniciar nuevo experimento; las intervenciones, perfiles y resultados son temporales.

### Interfaz y comercio
Barra de modos compacta; configuración en mini modal, resultados básicos arriba, métricas y trazas ampliadas en inspector y reproducción bajo el canvas. La guía se compacta una vez completada y se oculta al ejecutar. En **Comercio electrónico · inventario y pagos** (20ª plantilla), el frontend HTTP y el API Gateway enrutan a Auth, Catalog, Cart, Inventory, Orders y Payment, con almacenes independientes. Los 60 exploradores realizan 3 pasos, 30 visitantes realizan 4 y 10 compradores realizan 7, para 370 solicitudes previstas. Al apagar Payment solo se ven afectados los usuarios cuya secuencia alcanza ese paso, mientras que la sesión con un paso fallido detiene el recorrido por defecto. La reserva de stock, pedido y pago son operaciones sintéticas; no representan consistencia real, compensación, medios de pago, transacciones distribuidas ni fan-out. La plantilla de 00013 se conserva.

Evidencia: [QA 00014](docs/qa-00014.md).
