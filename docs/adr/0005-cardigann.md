# 0005 Execute pinned Cardigann definitions

Status: proposed

## Context

A catalogue entry gives the site name and revision. It cannot establish whether a Worker can authenticate, search or retrieve a torrent. The two upstream projects sometimes use different instructions for the same site.

## Decision

Compile each pinned definition independently. Validate instructions, templates and regular expressions before publishing the directory. Publish the required credential names and the first incompatibility for each version. Keep request and extraction rules in the Worker. A successful search with the selected instance is required before saving.

Use a single HTTPS origin per rule. Reuse the instance's encrypted session and chosen exit throughout login, search and delivery. When a form requires a captcha or an external login host, accept a manually obtained session that can be checked on the tracker. Never submit comments or thanks on a user's behalf. Keep private URLs inside the encrypted ticket.

## Consequences

A compiled definition may still fail because of site changes, a missing account or network restrictions. Keep those failures distinct from unsupported syntax. Test representative pinned rules with controlled responses and reconcile the full inventory on every build. A future revision that requires another request origin or account action needs an explicit decision before enabling it.
