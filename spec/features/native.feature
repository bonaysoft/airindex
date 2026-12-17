Feature: Direct search of trackers without a Cardigann definition
  @native/search
  Scenario: Search a built-in tracker
    Given an operator selects a tracker and supplies its required credentials
    When a client searches for a release
    Then NabMux queries the site directly and normalizes its results

  @native/isolation
  Scenario: Keep credentials within the selected tracker
    Given a tracker returns an unexpected destination
    When NabMux follows a search or download link
    Then external destinations are rejected and private links stay out of feeds

  @native/delivery
  Scenario: Retrieve a release from a built-in tracker
    Given a successful search
    When the client follows the download link
    Then NabMux returns a validated torrent or magnet
