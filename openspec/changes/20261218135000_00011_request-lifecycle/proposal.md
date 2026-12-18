# 00011 — Laboratorio de ciclo de vida de peticiones

ArchForge distingue tráfico continuo (RPS) de experimentos finitos que siguen una petición HTTP desde el cliente hasta la dependencia y de regreso. El usuario puede ensayar una consulta aislada, una ráfaga de 100 usuarios simultáneos, cambios de capacidad y caché, y comparar escenarios reproducibles.

- 11a: motor de eventos discretos con identidad, tiempos de servicio, red y espera.
- 11b: partículas bidireccionales sobre las aristas existentes.
- 11c: traza individual, etapas y respuesta HTTP.
- 11d: ráfagas finitas, ventana de distribución, timeout, métricas y percentiles.
- 11e: routing, recursos, caché, HTTP síncrono y aceptación asíncrona de colas.
- 11f: reproducción, paso, velocidad, sonido original opcional.
- 11g: comparación de escenarios/versiones con entrada común.

No sustituye las pruebas de carga, no ejecuta llamadas, ni representa la latencia real de una tecnología. Mantiene el motor agregado y las funciones previas, incluyendo los laboratorios de resiliencia con feedback por intervalo.
