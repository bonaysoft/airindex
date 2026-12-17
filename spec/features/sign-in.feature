Feature: Sign in to the console
  @sign-in/other-account
  Scenario: An account that is not the administrator can switch
    Given someone signs in with an account that does not administer this index
    When the sign-in returns
    Then the console says that account cannot manage this index and offers to sign in with another account
    And no session is created for it

  @sign-in/password
  Scenario: Only the operator can sign in with a password
    Given the operator has configured a username and password
    When both match
    Then the console admits the operator for up to twelve hours
    And changing either credential revokes that session without changing client access

  @sign-in/locked
  Scenario: A deployment cannot be claimed by its first visitor
    Given no administrator username or no complete sign-in method
    When a visitor opens the console
    Then setup instructions are visible but administration remains locked

  @sign-in/methods
  Scenario: Password and OIDC can be enabled independently
    Given an administrator username that equals the operator's OIDC subject
    When the operator adds a password alongside OIDC
    Then both methods allow access to the same console
