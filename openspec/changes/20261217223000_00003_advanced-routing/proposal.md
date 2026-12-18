# 00003 — Comportamientos y routing avanzados 
Objetivo: representar la semántica de cada tecnología y no solamente capacidad agregada. Derivado de los reels de API Gateway y load balancing.
Separar balanceador y API Gateway. Permitir clases de tráfico con método, ruta, proporción, peso, duración, credencial sintética válida/inválida y cliente; múltiples fuentes lógicas. Mantener trazabilidad y reproducibilidad con ejecución determinista y estado nuevo por comparación. Rechazos sintéticos sin enviar tráfico real.
API Gateway: match método/ruta, autorización simulada, rate limit por cliente o global, 401/404/429 separados de 503 por saturación/fallo; routers a targets por ruta y política de fallback explícita.
Balanceador: round robin, weighted round robin, least connections (estado de operaciones activas), health checks y destinos deshabilitados. Comparar mismos mix de trabajo y capacidades. No usar número de peticiones como sustituto de duración.
Vista animada: color y leyenda de clase/resultado; partículas muestran flujo real modelado, bloques muestran rechazo y estado; historial de RPS, errores, conexiones activas, tiempos. Percentiles solo cuando existan muestras de latencia con método y ventana claros; no inventarlos a partir del promedio.
Configuración ilustrativa JSON conceptual de políticas y rutas, sin ejecutar ni aplicar automáticamente. Adaptadores de Nginx/Kong específicos quedan fuera de este incremento.
SEC/LOC/UX/QA/CQ/PERF: Yes; DBA/OPS según diseño final. Alcance autorizado e implementado; aceptación funcional e integración en Docker pendientes.
