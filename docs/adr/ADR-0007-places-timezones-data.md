# ADR-0007 Places, time zones and external data

Status: accepted for the overnight run 2026-12-12 (owner review pending, see docs/MORNING_REVIEW.md).

No key-based service. Places: typed coordinates and browser geolocation. Time zone: the IANA zone from the browser (Intl.DateTimeFormat().resolvedOptions().timeZone) pre-filled and editable from Intl.supportedValuesOf('timeZone'); zone offsets and daylight-saving transitions come from the platform tzdata through ECMA-402 Intl behind a TimeZoneProvider interface injected into the kernel, and are validated against Python zoneinfo (independent tzdata copy). Leap seconds from the IANA leap-seconds.list. A city list is added only if an openly licensed gazetteer can be fetched. Maps, terrain and magnetic declination are deferred to Phase 4.
