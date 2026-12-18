# SEC — alcance y revisión
- Repositorio público: código original; sin contraseñas, datos personales, ni implementación privada de PP.
- Servicio local en loopback; DB y API internas, sin exposición remota. Prevención de ejecución de código: documentos JSON, sin HTML arbitrario, rutas de endpoint descriptivas. Importación filtra campos. Servidor limita cuerpo/tamaño/estructura, persistencia parametrizada.
- Contraseñas generadas localmente con secrets, .env ignorado; no credenciales por defecto. Priorizar dependencias con lockfile y CI de PR main.
- Riesgo residual: sin autenticación/autorización, sin TLS, almacenamiento local de un único documento; no apto para red compartida. Validación del dominio en cliente y validación estructural backend. Antes de exposición exigir autenticación, CSRF según esquema, autorización y validación integral backend.
- Revisión post-implementación: inspección de rutas y configuración, pruebas explícitas de importación. Escaneo runtime e integración pendientes de entorno con Docker.
