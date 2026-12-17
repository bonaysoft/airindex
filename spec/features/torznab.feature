Feature: Search enabled indexers from one client endpoint
  @torznab/capabilities
  Scenario: Clients discover only available searches
    Given enabled and disabled indexers with different categories
    When a client requests capabilities for all or one instance
    Then it sees the available categories, modes and supported parameters

  @torznab/filter
  Scenario: Clients can page through matching titles
    Given films and episodes from multiple instances
    When a client filters by category, title, season, episode or instance
    Then only matching releases appear in stable pages without querying incompatible sources

  @torznab/delivery
  Scenario: A client can collect authorized results
    Given public and controlled private trackers and music catalogues
    When an independent client searches both trackers and a music client requests a recording
    Then a BitTorrent client can parse the authorized releases without adding downloads
    And the recording remains downloadable separately

  @torznab/diagnostics
  Scenario: Administrators understand results and access failures
    Given a client key and multiple sources
    When one source times out
    Then the other results retain source, known quality, size, seeders and action alongside a failure report
    And failure of every source returns an error and a revoked key is refused

  @torznab/intent
  Scenario: Search only sources able to supply the requested release
    Given film, series, music tracker, recording, ebook and audiobook sources
    When a client asks for one kind or incompatible categories
    Then only compatible sources are contacted and an impossible search returns no items

  @torznab/reuse
  Scenario: Avoid repeated work on the same source
    Given repeated identical searches under unchanged credentials
    When searches overlap, return empty or repeatedly fail
    Then shared work and short-lived results reduce calls and a failing source gets a rest
    And changed credentials and other accounts never share results

  @torznab/batches
  Scenario: A client chooses when to ask more sources
    Given several compatible sources
    When a client requests one batch at a time
    Then it can stop before contacting later sources or continue to the end
