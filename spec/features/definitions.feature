Feature: Browse Cardigann site definitions
  @definitions/catalog
  Scenario: Inspect both complete upstream catalogues
    Given pinned releases of Jackett and Prowlarr
    When an administrator searches by name and filters by site access
    Then they find every site and music platform in one list by name and type
    And each release reports totals, duplicates, support and incompatibility reasons

  @definitions/update
  Scenario: Replace or restore a catalogue independently of saved instances
    Given multiple versions of the same site
    When a catalogue is updated
    Then one version is selected consistently and all origins remain visible
    And failed updates preserve the previous catalogue and rollback leaves saved instances intact

  @definitions/reject
  Scenario: Only implemented capabilities can be enabled
    Given definitions with unknown instructions, excessive input, recursive aliases or executable content
    When an administrator browses the directory
    Then the unsafe inputs are rejected and unsupported sites cannot be added
