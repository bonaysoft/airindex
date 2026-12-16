Feature: Independent accounts and exits on one platform
  @instance-isolation/selection
  Scenario: Find the same recording through two named accounts
    Given two named indexers on one platform with different accounts and exits
    When a listener searches one indexer or searches both together
    Then only the selected accounts participate and each result keeps a distinct stable identifier

  @instance-isolation/routing
  Scenario: Use the assigned exit throughout a session
    Given a direct indexer and a tunnel indexer on one platform
    When a sync signs an indexer in or refreshes it, the administrator tests it and a listener searches and downloads
    Then each operation uses its assigned exit and an offline tunnel reports a failure without switching to direct

  @instance-isolation/revocation
  Scenario: Revoke only the changed account's access
    Given two indexers with outstanding authorizations
    When one is disconnected, synced with another account, moved to another exit or deleted
    Then its previous authorizations cannot be reused and the other indexer remains usable
