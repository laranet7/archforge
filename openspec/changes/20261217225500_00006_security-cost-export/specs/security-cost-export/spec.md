## ADDED Requirements
### Requirement: Account isolation
WHEN a member accesses workspace THEN the server SHALL authenticate and constrain all data to the current account; only admins SHALL manage accounts or read legacy documents.
### Requirement: Explicit cost assumptions
WHEN cost settings change THEN estimated monthly USD SHALL be recomputed with a per-node breakdown and budget comparison without claiming actual provider prices.
### Requirement: Draft export
WHEN infrastructure is exported THEN the output SHALL include resources and topology using safe identifiers and no credentials, and draft manifests SHALL require manual completion before deployment.
