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

### Requirement: Quick project and scenario switching
WHEN a user switches projects or scenarios THEN the editor SHALL preserve the previous design in the workspace, stop and reset simulation, clear transient selection and restore the last valid scenario of the selected project during the session.
WHEN connected content differs from the last successful save THEN the editor SHALL expose unsaved state and warn before switching or reloading. Saving an earlier snapshot SHALL NOT overwrite subsequent changes.
### Requirement: Canvas manipulation modes and scoped deletion
WHEN selection mode is active THEN the user SHALL be able to inspect or move individual nodes, select edges, marquee-select nodes, select all graph elements and clear selection.
WHEN pan mode is active THEN dragging SHALL move only the viewport, without selecting, connecting or relocating graph elements.
WHEN Delete is pressed within the canvas in selection mode THEN the editor SHALL remove the selected elements (after confirmation for multiple elements), incident edges and affected scheduled faults, while preserving the remaining model and other scenarios. Editable inputs SHALL NOT trigger graph deletion.
