# Attendance device API contract

This contract gives a device adapter a stable endpoint to send attendance events. It is independent of any particular hardware vendor. Test the adapter with the hospital's device protocol before using real attendance data.

## Register the device

An HR user registers a device through `POST /api/v1/attendance/devices` using the normal authenticated API. The request body is:

```json
{
  "device_code": "WARD-A-01",
  "display_name": "Ward A attendance terminal",
  "protocol": "DEVICE_API",
  "department_code": "DEP-ICU",
  "device_mappings": {
    "terminal-person-17": "EMP-00017"
  }
}
```

The response contains a device token once. Store it in the adapter's secret storage; the server stores only its SHA-256 hash. Device registration and mappings are auditable. Map every device person code to an existing employee code before forwarding that person's events.

Update a mapping or device status with `PATCH /api/v1/attendance/devices/{id}`. Set `is_active` to `false` to revoke the current token. Set `rotate_token` to `true` to replace it; the response shows the new token once. A disabled device cannot send events.

## Send attendance events

Send `POST /api/v1/device/attendance/events` with the device token in `x-device-token` and either a single event or an `events` array of up to 500 events:

```json
{
  "events": [
    {
      "external_event_id": "WARD-A-01-2026-000042",
      "person_code": "terminal-person-17",
      "event_time": "2026-12-18 07:03:12",
      "event_type": "CLOCK_IN"
    }
  ]
}
```

`event_time` uses the hospital/device local wall-clock time in `YYYY-MM-DD HH:mm:ss` form. The adapter should submit events in order and preserve the device's original event ID. `event_type` is `CLOCK_IN` or `CLOCK_OUT`.

The endpoint returns a per-event result. `MATCHED` means it was linked to attendance. `REVIEW_REQUIRED` means HR needs to resolve a missing mapping, unmatched clock-out, or invalid event. After fixing a mapping, the adapter may resend the same unchanged event to retry it. Re-sending a matched event does not create a second attendance record.

## Adapter responsibilities

- Keep the device token private and rotate it by disabling and re-registering the device if it is exposed.
- Retry transient network failures with the same `external_event_id`; never generate a new ID for a retry.
- Preserve event order and device timestamps. Do not translate employee codes or infer a missing clock-out.
- Check the response for each event and surface `REVIEW_REQUIRED` results to the attendance operator.
- Before going live, confirm the vendor event identifiers, clock-in/out encoding, timezone behavior, retry behavior, and API reachability against the actual device model.
