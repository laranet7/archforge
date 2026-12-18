## ADDED Requirements
### Requirement: Dependencias verificables
El modelo MUST conservar dependencia requerida al eliminar una arista y rechazar una operación sin destino requerido.
#### Scenario: API desconectada
- WHEN el balanceador reparte equitativamente y una API pierde su única conexión requerida
- THEN esa rama no emite 200; con salud profunda activada las solicitudes futuras pueden ir a la API sana.

### Requirement: Llegadas por lotes
El laboratorio MUST soportar grupos simultáneos, uniformes, fijos y aleatorios reproducibles.
#### Scenario: Cien usuarios, dos cada 500 ms
- WHEN se configura el lote fijo de dos
- THEN se lanzan dos usuarios en 0, 500, 1000 ms y así sucesivamente hasta 100 sin cambiar el número.

### Requirement: Intervención en vivo
El laboratorio MUST permitir cortar/restaurar nodos y conexiones sin reiniciar estado ni mutar diseño.
#### Scenario: Interrumpir una conexión durante tránsito
- WHEN se desactiva el enlace antes de entregar la petición
- THEN no se fabrica una respuesta exitosa; se conserva el historial y la restauración permite tráfico posterior.

### Requirement: Interfaz compacta y aprendizaje
Los parámetros MUST quedar en modal accesible y las métricas y trazas disponibles en inspector; el canvas conserva altura.
#### Scenario: Comercio completo
- WHEN se importa la plantilla ampliada y se elige recorrido de comprador
- THEN login, catálogo, carrito, stock, pedido y pago son pasos explícitos y verificables.
