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
