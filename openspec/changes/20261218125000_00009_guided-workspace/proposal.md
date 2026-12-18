# 00009 — Inicio guiado, plantillas educativas y revisión de arquitectura

## Motivación
La aceptación inicial mostró que abrir un escenario de ejemplo automáticamente impide entender la construcción y configuración de la arquitectura. El estudio debe empezar en Mis proyectos, permitir diseñar desde cero y explicar cuándo y por qué se necesitan componentes y conexiones. Los ejemplos son opcionales y explicables.

## Alcance
- Espacio real vacío en una cuenta nueva; preservar proyectos y escenarios existentes.
- Creación de proyecto con nombre y perfil base, canvas vacío, guía progresiva, ayuda por componente y parámetros avanzados plegados.
- Biblioteca de siete plantillas, importación en borrador vacío o escenario nuevo si existe contenido, explicación accesible después de importar.
- Revisión de reglas estructurales del modelo y observaciones no bloqueantes. Ejemplo de balanceador delante de API Gateway único: válido, pero no distribuye hacia varias instancias.
- Cambios compatibles en validación y persistencia de borradores; no cambia el esquema PostgreSQL. UI ES/EN.

## Fuera de alcance
Certificación de arquitectura, despliegue de infraestructura, optimización automática, respaldo de datos al borrar proyectos, test de carga real. Las reglas son heurísticas del modelo.

## Refinamiento de aceptación
- Selector de proyecto en header, buscador y acceso a creación/biblioteca; selector de escenario en el contexto lateral. Conservar borradores y avisar cambios pendientes al navegar.
- Herramientas flecha y mano, selección múltiple mediante rectángulo o Ctrl/⌘ + A y eliminación individual/múltiple con Suprimir. Panning independiente de los componentes; protección del teclado de formularios y limpieza de dependencias.
