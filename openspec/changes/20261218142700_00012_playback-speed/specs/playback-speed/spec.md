## ADDED Requirements

### Requirement: Velocidad de reproducción configurable antes de ejecutar
El editor MUST ofrecer un único selector de velocidad visible antes, durante y después de ejecutar cualquiera de los tres modos.

#### Scenario: Petición con reproducción muy lenta
- WHEN el usuario selecciona 0,1× o 0,25× antes de probar una petición
- THEN la animación utiliza el ritmo seleccionado desde su inicio.

#### Scenario: Cambio durante la reproducción
- WHEN el usuario cambia el ritmo visual
- THEN se conserva el resultado discreto, el tiempo modelado y el progreso sin repetir el experimento.

#### Scenario: Dispositivo móvil
- WHEN se calcula un experimento y se colapsan sus parámetros
- THEN el control de velocidad permanece visible y accesible.
