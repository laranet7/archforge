## ADDED Requirements

### Requirement: Route requests by class
The simulator SHALL route synthetic traffic by method/path and distinguish admitted, rejected and completed requests.
#### Scenario: Authentication
- WHEN a simulated request requires auth and the synthetic credential is invalid
- THEN the gateway SHALL count a synthetic 401 and not forward that request.
#### Scenario: Rate limit
- WHEN a simulated rate policy rejects a request
- THEN it SHALL count a synthetic 429 without reaching the target.
#### Scenario: Endpoint route
- WHEN a matching method/path exists
- THEN only the matching route SHALL receive the request; unmatched routes SHALL be explicit.

### Requirement: Load-balancer algorithms
The simulator SHALL compare strategies with a reproducible workload and per-target state.
#### Scenario: Heterogeneous durations
- WHEN requests have different service times
- THEN least-connections and round-robin SHALL model active requests and report the resulting distribution.
#### Scenario: Health check
- WHEN a target is configured unhealthy
- THEN the active health-check policy SHALL prevent new selections for that target.
### Requirement: Visual behavior
The simulator SHALL display sampled animated traffic classes, result statuses, link and node metrics and historical graphs without presenting simulated metrics as production measurements.
#### Scenario: Comparison
- WHEN a strategy is changed and the same scenario is replayed
- THEN comparable metrics SHALL be shown for the two runs using the same workload parameters.
