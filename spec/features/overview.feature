Feature: See what the index needs at a glance
  @overview/setup
  Scenario: Follow the setup to its end
    Given an administrator opens the console
    When some of adding an indexer, issuing a client key and entering the address in a client are still undone
    Then the console opens on an overview that shows each step as done or not and leads to where it is done
    And the steps step aside once indexers and a client key exist

  @overview/attention
  Scenario: Find indexers that need attention
    Given enabled indexers where one lost its browser session, one needs an account and one uses an exit that is no longer bound
    When the administrator opens the overview
    Then each of them is listed with what to do about it, and healthy or disabled indexers are not
