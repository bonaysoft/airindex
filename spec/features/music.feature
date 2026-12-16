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

  @music/search-retrievable
  Scenario: Offer only what the connected account can retrieve
    Given a connected account that cannot retrieve some recordings in full
    When a client searches for music
    Then only the recordings that account can retrieve in full are offered as releases
    And each is offered only at the qualities it can be retrieved in

  @music/retrieve
  Scenario: Retrieve music
    Given an available full track
    When a client follows its signed download link
    Then it receives the authorized audio without provider credentials
    And the file carries the recording's title, artists, album, position and cover in its tags
    And invalid grants and preview-only tracks are refused

  @music/federated
  Scenario: Search across independent catalogues
    Given NetEase, QQ Music and Kuwo share some titles and track numbers
    When a client searches for a title
    Then the results identify the provider and preserve each provider's ranking
    And a source filter narrows the feed to one provider
    And a failed provider leaves the other results available

  @music/boundary
  Scenario: Index clients can search and download only
    Given an index access key
    When a client tries to import accounts or list private playlists
    Then no such public operation is available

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

  @music/egress
  Scenario: Route a source through a chosen network
    Given an administrator and an available Cloudflare Tunnel
    When the administrator tests that exit and assigns it to an audio source
    Then the provider's login, search, authorization, file checks and download use that exit
    And simultaneous searches of other providers keep their own routes
    And replacing a login preserves the chosen network
    And a missing or failed tunnel never falls back to a direct connection
    And only the administrator can change routing or probe a configured exit
