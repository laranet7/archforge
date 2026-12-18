## ADDED Requirements
### Requirement: Editor visual
The system SHALL permit adding, moving, connecting and removing catalog nodes and editing global, node and link parameters.
#### Scenario: Configure resources
- WHEN the user modifies global cores, OS, RAM or node override
- THEN the model SHALL recalculate capacities and display effective resource values.
### Requirement: Simulation
The system SHALL simulate aggregate traffic without sending actual network requests.
#### Scenario: Workload
- WHEN users, interactions/s, endpoints, calls or routing weights change
- THEN the next tick SHALL recalculate traffic and metrics; active edges SHALL animate sampled dots.
#### Scenario: Saturation
- WHEN incoming traffic exceeds capacity
- THEN the node SHALL exhibit overload metrics and a reasoned recommendation.
#### Scenario: Invalid graph
- WHEN a cycle, invalid connection or invalid configuration is present
- THEN simulation SHALL not run and SHALL show the issue.
### Requirement: Portability
The system SHALL support local save, validated JSON import/export and local API save/load if configured.
#### Scenario: Reload
- WHEN a valid saved flow exists
- THEN it SHALL restore without requiring a network request.
