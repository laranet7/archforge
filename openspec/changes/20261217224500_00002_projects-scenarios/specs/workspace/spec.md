## ADDED Requirements
### Requirement: Workspace isolation
The workspace SHALL contain independently editable projects and scenarios, with one active selection.
#### Scenario: Switch
- WHEN a user changes the active scenario
- THEN the current valid design SHALL be saved and the selected design loaded without carrying simulation state.
### Requirement: Versions
The workspace SHALL allow named immutable snapshots and restoring a detached copy.
#### Scenario: Save and restore
- WHEN the active design is saved as a version and subsequently edited
- THEN the saved version SHALL remain unchanged and restoration SHALL copy it after confirmation.
### Requirement: Comparisons
The system SHALL compare any two scenarios or saved versions over an identical simulated duration, with optional identical baseline workload.
#### Scenario: Compare
- WHEN a comparison is run
- THEN show offered/completed/failed rates, modeled latency, queue depth, status breakdown and synchronized series, with workload mode visible.
### Requirement: Durability
The system SHALL support validated local storage and JSON workspace import/export plus optional local server persistence.
#### Scenario: Legacy
- WHEN a saved version-1 graph exists without a workspace
- THEN migrate it non-destructively into the initial workspace.
