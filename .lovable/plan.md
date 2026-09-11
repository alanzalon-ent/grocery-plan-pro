# Update installed PWA app name

## Scope
- Set the manifest `name` and `short_name` to exactly `De Silva Mini Mart - Online Ordering`.
- Update install-related document metadata, including the application title and Apple home-screen title.
- Update project-controlled default notification labels to the same exact name.
- Keep the existing logo, icons, colors, routes, data, permissions, and behavior unchanged.

## Cache refresh
- Advance the manifest, icon, and messaging-worker asset versions so installed browsers fetch the new metadata.
- Keep the existing push-only service worker behavior and notification click routing intact.

## Verification
- Confirm there is no Vite PWA configuration overriding the manifest.
- Validate the manifest and metadata, run type checking, and confirm the preview build succeeds.

## Technical note
The operating system may visually truncate the long label, but both manifest name fields will retain the exact requested value. Existing installations may need to be removed and installed again because Android and iOS cache app names at installation time.
