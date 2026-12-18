## ADDED Requirements
### Requirement: Scheduled faults
WHEN a simulation tick falls inside a declared fault window THEN the engine SHALL alter only the modeled target and report the active fault, preserving client traffic accounting.
### Requirement: Circuit breaker
WHEN the direct protected dependency crosses the configured 503 threshold for the declared number of ticks THEN the breaker SHALL open, reject traffic, allow a bounded half-open probe after cooldown and recover or reopen based on probe outcome.
### Requirement: Replicated database routing
WHEN read/write traffic enters a replica router THEN writes SHALL go to the unique primary and reads to eligible replicas or explicit primary fallback; simulated background replay SHALL not count as a separate client response.
### Requirement: Shard isolation
WHEN a shard key maps to a partition THEN the request SHALL target that logical shard only; inaccessible/missing/ambiguous shards fail without silent reassignment.
### Requirement: Fault experiment
WHEN a fault schedule is tested THEN the tool SHALL compare matched fault-free and faulted runs over bounded time and expose loss and recovery assumptions.
