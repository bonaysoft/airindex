Feature: Sign in to the console
  @sign-in/other-account
  Scenario: An account that is not the administrator can switch
    Given someone signs in with an account that does not administer this index
    When the sign-in returns
    Then the console says that account cannot manage this index and offers to sign in with another account
    And no session is created for it
