## ADDED Requirements
### Requirement: Calibration
WHEN a valid isolated measurement is selected and explicitly applied THEN the node SHALL retain provenance and derived parameters; invalid samples SHALL be rejected without modifying the model.
### Requirement: Load sweep
WHEN a load sweep is requested THEN results SHALL distinguish theoretical offered, handled, failed and queued traffic at each workload level.
### Requirement: Measured reports
WHEN a local load report is imported THEN measured values SHALL be differentiated from simulated values; percentiles SHALL only come from measured samples.
