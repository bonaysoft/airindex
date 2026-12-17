Feature: Deploy a personal fork
  @fork/deploy
  Scenario: Deploy and update without editing the repository
    Given a fork connected to Workers Builds
    When its production branch is deployed for the first time and again
    Then it creates its own database, applies migrations and keeps its encryption key across updates
    And it does not inherit the upstream domain, identity provider or database IDs
    And production upgrades retain bound network exits without copying them to previews
