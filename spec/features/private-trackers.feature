Feature: Search private trackers with an authorized account
  @private-trackers/login
  Scenario: Save only a verified private session
    Given a form tracker and a Cookie tracker from the upstream directory
    When the administrator supplies the required fields and tests an authorized release
    Then only a successful login and search allow saving an encrypted session
    And an expired session asks the administrator to sign in again

  @private-trackers/collect
  Scenario: Collect a release with the account and exit that found it
    Given a private tracker that denies anonymous access and two instances on different exits
    When a client searches and follows a short-lived download link
    Then the matching account delivers a valid torrent through its assigned exit
    And the other instance cannot redeem the link with its credentials

  @private-trackers/privacy
  Scenario: Keep the account private and revoke outstanding access
    Given a release whose links include private credentials
    When a client searches and tries to collect the release
    Then results, client URLs, logs and errors reveal no credentials
    And redirects never send credentials to another origin
    And revoking the connection invalidates outstanding links
