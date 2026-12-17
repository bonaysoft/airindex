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

  @definitions/facts
  Scenario: Every site says what it carries
    Given the pinned upstream definitions and the built-in sites
    When an administrator browses public or private trackers
    Then every site shows the kinds of content it carries, and its language where its definition states one
    And the administrator can narrow the list to one kind of content
    And a site's details show its home page and the upstream description where there is one
