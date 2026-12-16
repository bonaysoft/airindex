Feature: Connect clients to a new or upgraded index

  @delivery/install
  Scenario: Administrators can deliver music and torrents after installation or upgrade
    Given an empty installation or an existing music installation with a client key
    When the administrator adds and edits an account and a tracker and selects an exit
    Then a client can search across both and collect the audio and torrent separately
    And removing the instances invalidates their links without changing other instances

  @delivery/catalog
  Scenario: Operators can distinguish compatible rules from tested sites
    Given the published source revisions and the music access checklist
    When an operator reviews the directory
    Then the totals distinguish parsed files from configurable sites and explain incompatible versions
    And the checklist distinguishes live results from controlled tests and missing access

  @delivery/access
  Scenario: A client key can be retired after the release check
    Given a working client and an administrator
    When the administrator revokes the test key
    Then that client loses discovery access and the administrator can still manage the index
