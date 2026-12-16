Feature: Recording identity
  @identity/distinct
  Scenario: Preserve source identity
    Given two providers that assign the same number to a track
    When the tracks are indexed
    Then their identifiers differ
