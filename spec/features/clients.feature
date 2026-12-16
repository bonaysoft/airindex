Feature: Connect media clients
  @clients/setup-guide
  Scenario: Give each media client what it needs
    Given an administrator connecting Lidarr, Sonarr, Radarr or Prowlarr
    When they open the client settings
    Then they see the address, the API path and the categories that client uses, next to their access keys
