Feature: Manage saved indexers
  @indexers/add
  Scenario: Start with an empty catalogue
    Given a new installation with no indexers
    When an administrator filters the directory by name or type and chooses a platform that cannot sign in through browser sync
    Then they can name it, select an exit, optionally supply its key or token, test and save it across reloads
    And no search runs before configuration and neither cancellation nor a failed test creates an indexer

  @indexers/search
  Scenario: Retrieve from one selected indexer
    Given a tested music indexer
    When a listener selects it in the console or a client selects it in Torznab
    Then only that indexer participates and its signed link delivers authorized full audio

  @indexers/manage
  Scenario: Manage an independent instance
    Given two indexers on one platform
    When an administrator renames, disables, enables or confirms removal of one
    Then disabling or removing it stops its searches and revokes old links without affecting the other

  @indexers/upgrade
  Scenario: Preserve an existing installation
    Given an installation with implicit catalogues, accounts, client keys and exits
    When the upgrade runs more than once
    Then all three platforms retain their old query semantics and private settings without revealing secrets
    And removed indexers stay removed
