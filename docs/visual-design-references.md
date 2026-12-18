# Referencias e intención de producto

## Referencias visuales compartidas por el propietario
- [Evolución de arquitectura](https://www.facebook.com/share/r/1EdLWC4DQf/): tráfico, carga, balanceo, cache y CDN.
- Imagen de análisis de impacto: nodos compactos, iconos, líneas curvas, estado crítico iluminado, minimapa, inspector y gráficos. Inspiración, no copia de interfaz propietaria ni de sus recursos.
- [API Gateway](https://www.facebook.com/share/r/1C6yK6CpEU/): enrutamiento por ruta, autenticación, rate limiting, solicitudes de distintos clientes, visualización de rechazos, configuración ilustrativa.
- [Diez conceptos de system design](https://www.facebook.com/share/r/1JbixtRcAa/): load balancer, gateway, rate limiter, queue, cache, CDN, scaling, sharding, replication, circuit breaker.
- [Load Balancing](https://www.facebook.com/share/r/1L3PkWsNtP/): round robin vs least connections, tráfico heterogéneo, instancias saludables, errores y gráficos históricos.

## Dirección visual y UX
Mantener coherencia con los patrones PP alrededor del estudio (menú compacto, tema, formularios, ES/EN). El canvas original de ArchForge tiene fondo punteado oscuro, iconos locales por tecnología, conexiones curvas, partículas muestreadas, alertas con texto/color, scroll/zoom, minimapa, inspector de flujo/nodo/enlace, anotaciones de RPS, sparklines y acciones de simulación. No depender de CDNs para iconos. Modo reducido de movimiento y responsive. Próximo: panel inferior plegable con series sincronizadas, detalle por clase de request, configuración de referencia y eventos. Los valores estimados deben distinguirse de mediciones reales.

## Producto
1. Diseño libre de arquitecturas con catálogo de componentes y recursos.
2. Simulación: carga sintética, lógica específica de cada patrón, estado visible, fallos y explicación.
3. Comparación: mismo perfil de carga sobre dos configuraciones, sin cambios automáticos.
4. Laboratorios: escenarios preconfigurados y experimentos guiados, con controles independientes y resultados reproducibles. No son benchmarks reales.
5. Exportación: diagramas y configuración técnica ilustrativa; distinguir borradores de configuración desplegable validada.
