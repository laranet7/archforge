## ADDED Requirements

### Requirement: Perfiles de recorrido
El laboratorio MUST permitir configurar cantidad de usuarios por perfil, pasos de endpoints existentes, espera, repeticiones, estado de autenticación y política de error.
#### Scenario: Escalar el ejemplo
- WHEN se escala el ejemplo de 100 a 1000 usuarios
- THEN los tres perfiles conservan la proporción 60/30/10 y se planifican 3500 solicitudes.
#### Scenario: Límites y cancelación
- WHEN se intenta aplicar una configuración inválida o fuera de los límites
- THEN se informa el problema y no se reemplaza la configuración vigente.
- WHEN se cancela el editor
- THEN no se aplican las modificaciones.

### Requirement: Sesiones secuenciales y recursos compartidos
El motor MUST ejecutar usuarios simultáneos en una agenda compartida, con orden secuencial por usuario y latencia HTTP de ida y retorno.
#### Scenario: Autenticación
- WHEN un login recibe 200
- THEN los pasos protegidos posteriores de ese usuario tienen sesión conceptual.
- WHEN se intenta una operación protegida sin sesión
- THEN la petición recibe 401, sin consumir la dependencia protegida.
#### Scenario: Fallo y política
- WHEN una petición falla y su paso está configurado para detener
- THEN sus pasos posteriores se contabilizan como omitidos, sin lanzar las peticiones.
- WHEN el paso permite continuar
- THEN la agenda avanza conforme al estado de sesión y la espera configurada.

### Requirement: Laboratorio de microservicios
La biblioteca MUST ofrecer el circuito de comercio electrónico y su información educativa, con un gateway, cuatro servicios y sus almacenes separados.
#### Scenario: Importar plantilla
- WHEN se importa y se selecciona Recorrido de usuario
- THEN se ofrecen perfiles de exploración, carrito y compra, con rutas de login, catálogo, detalle, carrito y pedidos.

### Requirement: Observación y comparación
El laboratorio MUST diferenciar métricas de petición y de recorrido, facilitar reproducir una sesión o petición y comparar escenarios con la misma carga.
#### Scenario: Comparación
- WHEN se comparan arquitecturas que exponen los endpoints del recorrido
- THEN se preservan los pasos, mezcla, semilla y carga sintética y se presentan recorridos completados/fallidos, omitidos y percentiles separados.
- WHEN falta un endpoint o su correspondencia es ambigua
- THEN la comparación informa el problema.
