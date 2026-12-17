Feature: Execute pinned Cardigann definitions across tracker families
  @cardigann/templates
  Scenario: Render query and result templates
    Given the pinned Jackett and Prowlarr versions
    When a tracker uses nested conditions, categories, defaults and field filters
    Then the rendered request and extracted values match its declared semantics

  @cardigann/keywords
  Scenario: Search The Pirate Bay without corrupting words
    Given either pinned definition of The Pirate Bay
    When a client searches for Linux or Ubuntu
    Then the upstream query preserves the letters and normalizes case and separators

  @cardigann/empty
  Scenario: Ignore a zero-result placeholder
    Given a tracker that returns a placeholder when nothing matches
    When the response reports zero results
    Then the feed contains no releases or download links

  @cardigann/ratios
  Scenario: Interpret promotions and categories
    Given a NexusPHP style cookie tracker and a JSON API tracker
    When a release has conditional download and upload factors
    Then Torznab publishes the correct factors including freeleech without disclosing private links

  @cardigann/auth
  Scenario: Authenticate an instance with the definition's method
    Given cookie, form, GET and POST definitions with configured credentials
    When the administrator tests and saves them
    Then authorized searches and downloads stay on the selected exit and origin
    And anonymous, expired and cross-origin requests cannot reveal secrets

  @cardigann/inventory
  Scenario: Account for every pinned version
    Given both complete catalogues
    When the catalogue is rebuilt
    Then every version is classified with a supported method or a specific rejection reason
    And unsupported instructions cannot be silently enabled

  @cardigann/isolation
  Scenario: Change a single upstream definition
    Given pinned archives and a directory of individual site adapters
    When one site's adapter changes
    Then other sites compile identically and invalid or unmatched overrides fail the build

  @cardigann/routes
  Scenario: Require an explicit tunnel selection for special origins
    Given HTTP, local and I2P definitions
    When the administrator has not selected a tunnel or its binding is missing
    Then requests fail before credentials or traffic leave the Worker
    And only the selected tunnel receives requests to the configured site origin

  @cardigann/actions
  Scenario: Authorize a download prerequisite
    Given a tracker requiring an account action
    When a client requests a signed download
    Then only the explicitly authorized operation may run against the configured site
    And retries cannot repeat the same grant's account action

  @cardigann/magnets
  Scenario: Deliver a private magnet
    Given a verified session and a hash-only or magnet-only result
    When a client redeems its signed ticket
    Then only the validated info hash is returned and revoked tickets fail

  @cardigann/standalone
  Scenario: Search trackers directly
    Given a deployment with the compiled tracker catalogue
    When an administrator adds a tracker
    Then only a bundled definition can be selected
    And an external Torznab endpoint cannot receive credentials or searches

  @cardigann/sync
  Scenario: Discover changed definitions on a schedule or on demand
    Given verified upstream archives and a deployed catalogue
    When the daily or manual sync checks both default branches
    Then unchanged definitions produce no commit
    And updates share one pull request with added, changed and removed site IDs

  @cardigann/review
  Scenario: Hold sensitive updates for review
    Given a removal, credential destination change, incompatible instruction or local correction conflict
    When the candidate is evaluated
    Then the pull request identifies the risk and cannot merge automatically

  @cardigann/publish
  Scenario: Publish only a verified revision
    Given a compatible update and successful project and preview checks
    When the verified revision and its base are still current
    Then automation merges the pull request and checks the published directory
    And a failed check or a new commit prevents unattended merge
