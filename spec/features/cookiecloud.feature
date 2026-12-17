Feature: Sign in to sites through the browser with CookieCloud
  @cookiecloud/server
  Scenario: Serve the CookieCloud extension
    Given an administrator has created a sync key
    When the CookieCloud extension uploads with that key in either encryption mode
    Then the upload is accepted and another browser can download the same encrypted data with the key
    And an upload with an unknown key or the wrong password is refused and changes nothing

  @cookiecloud/auto-enable
  Scenario: Sites signed in through the browser become enabled indexers
    Given a sync carries signed-in sessions for a supported private tracker and music platforms
    When the sync arrives
    Then each site whose session passes its own check becomes an enabled indexer on the key's network exit
    And a site whose session fails its check is not added

  @cookiecloud/refresh
  Scenario: Later syncs keep indexers current
    Given indexers created or adopted by a sync key
    When a later sync carries a refreshed session, another account, or no session for a site
    Then a refreshed session of the same account keeps outstanding links working
    And another account revokes outstanding links, and a site without a session is shown as signed out
    And a matching existing indexer for the platform is adopted with its ID, name, exit and state
    And an upload no newer than the last sync, or one whose session cannot be used, signs nothing out

  @cookiecloud/manual-only
  Scenario: Only sites that cannot sync are added by hand
    Given an administrator
    When they add an indexer or connect an account in the console
    Then sites that sign in through browser sync cannot be added or connected by hand
    And public trackers, API key trackers and token-based music platforms are still added by hand

  @cookiecloud/privacy
  Scenario: Keep browser sessions private
    Given a sync key with uploaded sessions
    When the administrator lists keys and indexers
    Then the password is shown only when the key is created and no session value is revealed
    And removing the key refuses further uploads and signs out every indexer it managed

  @cookiecloud/sign-in-link
  Scenario: Send the administrator to each site's own sign-in page
    Given an administrator choosing what to add
    When they find a site or music platform that signs in through browser sync
    Then it links to that site's sign-in page instead of offering a manual form
    And an indexer whose browser session is missing links to the same page
    And a platform that needs a developer key, such as Jamendo, is added by hand

  @cookiecloud/native-session
  Scenario: Verify tracker sessions from CookieCloud
    Given a tracker that accepts browser cookies
    When CookieCloud uploads its session
    Then the tracker must pass its login check or a search probe before activation
    And the console never asks the administrator to paste cookies
