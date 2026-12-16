Feature: Find and collect publicly licensed torrents
  @public-trackers/add
  Scenario: An administrator can add a tested public tracker from either catalogue
    Given a Jackett tracker with web pages and a Prowlarr tracker with structured results
    When the administrator selects each version and tests it with a public release
    Then each successful test allows saving a separate searchable instance

  @public-trackers/results
  Scenario: Clients receive available facts and a usable release
    Given public releases with different amounts of metadata
    When a client searches by keyword and category
    Then it receives titles, details, publication dates, sizes, categories and swarm counts where known
    And it can collect the release as a magnet or torrent

  @public-trackers/boundary
  Scenario: A failing or unsafe tracker cannot compromise another search
    Given multiple enabled trackers
    When one fails or points outside its permitted destinations
    Then the others still return results
    And private destinations, forwarded credentials and error pages are refused
