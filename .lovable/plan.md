# Fix mobile PWA layout and notification support

## Scope
- Correct safe-area spacing and prevent horizontal page overflow without changing the existing visual design.
- Make Admin/Staff navigation horizontally touch-scrollable and keep the active tab visible.
- Replace notification capability guesses with API-based support checks and accurate user-triggered states.
- Detect browser, installed PWA, and native-wrapper modes accurately for App information.
- Preserve existing foreground sound, push deduplication, notification targets, roles, and business logic.

## Implementation
1. Add shared runtime capability helpers for secure-context, notification, service-worker, push-manager, standalone, and native-wrapper detection.
2. Update push registration to use the root scope, wait for readiness, avoid automatic permission requests, and safely reuse existing subscriptions.
3. Update notification settings copy and controls for Not enabled, Permission required, Enabled, Blocked, and Unsupported, including Android WebView guidance.
4. Apply top/bottom safe-area rules to customer and operations shells; constrain widths and overflow.
5. Add an active-tab ref that scrolls the selected operations tab fully into view while hiding only its scrollbar.
6. Run TypeScript checks, inspect the generated build status, and verify key mobile views in a phone-sized browser.

## Technical details
- Keep the existing push-only service worker and notification click routing.
- Do not add offline caching or alter order/auth/pricing/inventory/SAKADA logic.
- Capability detection will use actual browser APIs rather than user-agent browser allowlists; native bridge detection is used only for the runtime label and explanatory copy.
