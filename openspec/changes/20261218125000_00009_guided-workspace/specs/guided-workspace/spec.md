## ADDED Requirements
### Requirement: Project-first workspace
The application SHALL open a project library before the graph.
#### Scenario: Fresh workspace
WHEN an account or local profile has no workspace THEN the home SHALL contain no projects or prebuilt diagram, and creation SHALL require explicit action.
#### Scenario: Existing workspace
WHEN a previously saved workspace is opened THEN projects and scenarios SHALL remain available without replacing the selected architecture.
### Requirement: Progressive construction
WHEN a blank project is created THEN its graph SHALL have no components or endpoints; the UI SHALL guide users through source, connection, workload and explicit simulation, with contextual component help.
### Requirement: Draft persistence
WHEN an incomplete but structurally valid model is saved THEN it SHALL persist without manufacturing a source or endpoint; runnable validation SHALL remain strict.
### Requirement: Educational templates
WHEN a template is selected THEN the application SHALL explain its purpose, flow, experiment and expected modeled behavior. Import into an occupied architecture SHALL preserve it in a separate scenario; imported template provenance SHALL remain available to reopen its explanation.
### Requirement: Explainable architecture review
WHEN a diagram is reviewed THEN the application SHALL distinguish engine constraints from heuristic structural findings, identifying affected nodes without preventing intentionally degraded simulations.
### Requirement: Contextual project navigation
WHEN entering a project THEN the application SHALL show context-scoped design, catalog, configuration, learning, analysis and management navigation alongside the global project access. Advanced groups SHALL be collapsed initially and the component catalog SHALL share the contextual panel.
