Feature: Search public Telegram channels from NabMux

  @telegram/configure
  Scenario: Configure channels
    Given an administrator enters a public channel username and a test title
    When a search finds a usable result
    Then the administrator can save, test, disable, enable and remove that channel independently
    And an invalid name or a probe without a usable result cannot be saved

  @telegram/clients
  Scenario: Client delivery choices
    Given the administrator creates a key with a selection of torrent, HTTP audio and cloud share results
    Then capabilities and searches respect that selection, including explicit indexer searches
    And existing keys and default new keys receive torrents and audio only

  @telegram/videos
  Scenario: Find videos
    When the administrator or a compatible client searches for a movie or series by title
    Then matching public posts yield separate results for distinct shares and magnets
    And Torznab reports the share provider, link, optional passcode and stable identity without a torrent enclosure
    And the console offers the share link and identifies its provider

  @telegram/reliability
  Scenario: Reliable results
    Given several selected channels publish the same link or one channel fails
    When a client searches
    Then duplicate links appear once in the response and healthy results survive a channel failure
    And a failed channel is reported separately from an empty search
