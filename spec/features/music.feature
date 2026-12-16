Feature: Find music and retrieve an authorized full recording
  @music/private
  Scenario: Private installation
    Given a fresh installation
    When an unauthenticated visitor asks for sources or search results
    Then no private records or media links are returned

  @music/connect
  Scenario: Connect a provider
    Given an authorized administrator
    When they connect a supported account or import a previous connection
    Then its connection state is visible without exposing credentials

  @music/search
  Scenario: Search music
    Given a configured music source
    When a client searches by title or known source track
    Then it receives Torznab results with stable identities and audio enclosures
    And each recording is offered once per quality as an HTTP release whose title names its format

  @music/retrieve
  Scenario: Retrieve music
    Given an available full track
    When a client follows its signed download link
    Then it receives the authorized audio without provider credentials
    And the file carries the recording's title, artists, album, position and cover in its tags
    And invalid grants and preview-only tracks are refused

  @music/library
  Scenario: Library integration
    Given a connected account with playlists
    When a client requests its playlists and tracks
    Then it can select and retrieve a track using the original provider identity

  @music/admin
  Scenario: Admin console
    Given an authorized administrator
    When they search the catalogue and inspect a source
    Then they can download a result and configure the client connection

  @music/reconnect
  Scenario: Continue a QR session after an intermittent upstream error
    Given a listener is waiting for scan confirmation
    When a transient upstream failure interrupts polling
    Then the same QR session can continue within a bounded number of attempts

  @music/selection
  Scenario: Resolve a recording at the selected quality
    Given a listener has found a recording
    When they choose its quality and request a download
    Then a fresh link opens for that recording or the reason it cannot be retrieved is shown
