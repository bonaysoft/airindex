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
