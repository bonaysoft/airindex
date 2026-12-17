Feature: Sign in to the console
  @sign-in/other-account
  Scenario: An account that is not the administrator can switch
    Given someone signs in with an account that does not administer this index
    When the sign-in returns
    Then the console says that account cannot manage this index and offers to sign in with another account
    And no session is created for it

  @sign-in/owner-key
  Scenario: Only the operator can unlock a fork
    Given a fork with an administrator key and no identity provider
    When the operator signs in with that key
    Then the console admits the operator for up to twelve hours
    And replacing the key revokes that session without changing client access

  @sign-in/locked
  Scenario: A deployment cannot be claimed by its first visitor
    Given missing or incomplete administrator settings
    When a visitor opens the console
    Then setup instructions are visible but administration remains locked

  @sign-in/oidc-only
  Scenario: A configured provider is the only sign-in method
    Given the operator has selected an OIDC administrator
    When someone submits an administrator key
    Then no administrator session is issued
