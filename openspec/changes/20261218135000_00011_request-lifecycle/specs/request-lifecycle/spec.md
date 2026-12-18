## ADDED Requirements

### Requirement: 11a — Experimento discreto
El sistema MUST calcular un experimento finito determinista con identidad única por solicitud, agenda por tiempo, procesamiento local, espera, red y deadline sin mutar el modelo ni el motor continuo.
#### Scenario: Petición aislada
- WHEN un cliente realiza una petición a través de API y base de datos
- THEN se calcula su latencia extremo a extremo, cada tramo y estado HTTP.

### Requirement: 11b — Recorrido visual bidireccional
El sistema MUST representar las etapas de ida y retorno mediante partículas en las aristas originales, según el reloj del experimento, diferenciando trabajos y errores.
#### Scenario: Respuesta del servicio
- WHEN el servicio termina
- THEN los puntos regresan sobre el camino invertido sin crear aristas del modelo.

### Requirement: 11c — Información de una solicitud
El sistema MUST permitir seleccionar una solicitud por ID, consultar ruta, estado, duración y spans e inspeccionar su tiempo.
#### Scenario: Seleccionar una traza
- WHEN el usuario selecciona una solicitud
- THEN la reproducción y el inspector se enfocan en sus eventos de ida, servicio, espera y vuelta.

### Requirement: 11d — Ráfaga y distribución
El sistema MUST distinguir tráfico continuo de cantidad finita con inicio simultáneo o distribuido, mostrar éxitos, errores, timeout, media y p50/p95/p99 de respuestas 2xx y rendimiento.
#### Scenario: Cien clientes
- WHEN el usuario prueba 100 peticiones con distribución cero
- THEN se crean 100 identidades al tiempo cero y se modela espera por recursos, no 100 RPS permanentes.

### Requirement: 11e — Comportamiento conceptual
El sistema MUST respetar CPU, RAM, tiempos configurados, reglas routing, caché para lectura y ACK de cola asíncrona; explicitar semánticas exclusivas del motor continuo.
#### Scenario: Caché caliente / fría
- WHEN se compara una lectura con caché caliente y fría
- THEN un hit sin rama explícita retorna sin DB y un miss utiliza su dependencia; una escritura no es hit.
#### Scenario: Asincronía
- WHEN la cola acepta la solicitud
- THEN el cliente recibe 202; el trabajo sigue su recorrido y tiene estado independiente.

### Requirement: 11f — Reproducción y sonido
El sistema MUST permitir pausar, reproducir, avanzar evento, cambiar velocidad, navegar timeline y reiniciar; sonidos opcionales apagados inicialmente.
#### Scenario: Reproducción lenta
- WHEN cambia la velocidad
- THEN el resultado del experimento permanece inalterado y el reloj muestra ms del modelo, no tiempo visual.

### Requirement: 11g — Comparación
El sistema MUST comparar dos escenarios/versiones con parámetros idénticos de experimento, endpoint lógico y semilla en worker sin modificar las arquitecturas.
#### Scenario: Optimización
- WHEN se selecciona base y alternativa con caché
- THEN se muestran métricas lado a lado y diferencias, o error explícito si falta el endpoint equivalente.
