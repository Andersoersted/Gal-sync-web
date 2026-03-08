# Intune Deployment Guide

## Scope

This document covers the managed iPhone rollout path for GalSync v1.

## Required inputs

- `contacts.<domain>` public CardDAV hostname
- one CardDAV principal per user
- per-user CardDAV password issued from the GalSync customer portal
- Apple custom configuration profile support in Intune

## Recommended rollout

1. Create the tenant and complete Microsoft onboarding in the GalSync portal.
2. Provision CardDAV principals for the users or pilot group.
3. Rotate credentials once before rollout so the issued secret is fresh.
4. Generate and download the `.mobileconfig` payload for each user.
5. Deliver the profile through Intune as a managed Apple configuration profile.
6. Confirm the device can reach `contacts.<domain>` through the Cloudflare Tunnel path.

## Policy recommendations

- Keep the CardDAV account read-only on the server side.
- Disable export/share in the tenant settings if the customer requires stricter managed behavior.
- Start with a pilot group before tenant-wide deployment.
- Use conditional access and MFA on the admin portal separately from CardDAV credentials.

## Validation checklist

- The device receives the CardDAV account profile.
- The address book appears in Contacts.
- A test user from the Microsoft GAL appears with the expected phone number.
- A synced user photo renders on iPhone for at least one Microsoft user profile.
- Rotating a CardDAV credential invalidates the previous password.
