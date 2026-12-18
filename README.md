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

Abrir http://127.0.0.1:5173. El editor funciona sin API; persistencia local en el navegador.

## Docker Compose
Desde la raíz:

    python3 scripts/init-env.py
    docker compose up --build -d

Abrir http://127.0.0.1:8190. API y PostgreSQL quedan internos. Solo despliegue local: esta versión no incluye autenticación, autorización multiusuario ni TLS. No exponer el puerto a Internet. No borrar volumen ni regenerar credenciales de instalaciones existentes. docker compose down detiene los contenedores sin borrar el volumen.
En Windows: py scripts/init-env.py.

## Qué significa la simulación
Es un modelo agregado teórico, no una prueba de carga ni un emulador. No genera solicitudes reales. RPS = concurrentes × interacciones/s × llamadas ponderadas por endpoint. Los pesos de arista dividen el flujo; cada solicitud elige una ruta, no hay fan-out. En caché/CDN el hit y miss se separan; rama sin conexión termina en respuesta. La capacidad por nodo es el mínimo de CPU (vCPU × 1000 / ms CPU), memoria disponible/(memoria por operación × segundos de servicio) y límite RPS configurable. OS es descriptivo. Cada nodo tiene su propia capacidad y memoria (no máquina compartida). El excedente se descarta, salvo colas explícitas que acumulan hasta un límite y drenan a su tasa configurada. La latencia es una media del modelo, no P95/p99 ni medición real; latencia de mensajes previamente en cola es aproximada. Los puntos no representan cada solicitud. Utilizar benchmarks propios para calibrar parámetros y no usar recomendaciones como dimensionamiento final.
Grafo dirigido acíclico con un origen. Los terminales sin arista cuentan como respuestas; un origen desconectado se considera fallo. El backend inicial guarda un documento local (una arquitectura); la validación completa reside en el editor, el servidor comprueba estructura/tamaño y no ejecuta contenido.

## Trabajo y validaciones
OpenSpec obligatorio: leer AGENTS.md y openspec/WORKFLOW.md. CI se ejecuta únicamente con PR hacia main; no hay runners por push o PR a develop. Comandos de validación:

    cd src/frontend
    npm run typecheck
    npm test
    npm run build

Desde raíz, con SDK y Docker instalados:

    dotnet build src/api/ArchForge.Api.csproj
    docker compose config

Roadmap: openspec/changes/INDEX.md.
