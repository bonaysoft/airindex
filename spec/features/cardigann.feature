Feature: Execute pinned Cardigann definitions across tracker families
  @cardigann/templates
  Scenario: Render query and result templates
    Given the pinned Jackett and Prowlarr versions
    When a tracker uses nested conditions, categories, defaults and field filters
    Then the rendered request and extracted values match its declared semantics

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
  Scenario: Restrict special origins to configured routes
    Given HTTP, local and I2P definitions
    When a site has no matching trusted exit
    Then requests fail before credentials or traffic leave the Worker
    And a matching exit only receives the configured site origin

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

  @cardigann/upstream
  Scenario: Search a native upstream indexer
    Given a deployment-configured Jackett or Prowlarr Torznab endpoint
    When the operator tests an authenticated instance and searches
    Then valid results use signed delivery without exposing the upstream URL or its key
