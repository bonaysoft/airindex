Feature: Use the console in English or Simplified Chinese
  @language/english-by-default
  Scenario: The console speaks English unless the browser prefers Chinese
    Given a visitor who has not chosen a language
    When their browser does not prefer Chinese
    Then the console, including sign-in, appears in English
    And a browser that prefers Chinese sees Simplified Chinese instead

  @language/switch
  Scenario: The administrator switches language from the account menu
    Given the administrator is signed in
    When they open their account menu
    Then it shows their account, the current language and sign-out
    And choosing the other language changes the whole console at once
    And the choice holds after a reload

  @language/server-messages
  Scenario: Messages from the service follow the chosen language
    Given the administrator has chosen a language
    When the service reports a problem, names a music platform or asks to confirm a download action
    Then it does so in that language
    And media clients that send no language preference receive English
