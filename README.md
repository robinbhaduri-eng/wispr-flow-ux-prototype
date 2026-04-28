# Wispr Flow UX Prototype

Small Chrome extension prototype for demonstrating proposed floating-button UX improvements to Wispr Flow. This is a visual demo only: it does not record audio, send data, or perform real dictation.

## Load Unpacked

1. Clone or download this repository.
2. Open Chrome and go to `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked**.
5. Select the cloned repository folder.
6. Confirm the extension appears as **Wispr Flow UX Prototype**.
7. Optional: open `chrome://extensions/shortcuts` and configure **Toggle demo recording**. The default is `Alt+Space` / `Option+Space`.

## Manual QA Checklist

1. **Floating pill UI**: Open Gmail, Slack web, ChatGPT, or Notion. Confirm a small rounded pill appears in the lower-right corner with a mic icon and grip dots.
2. **Drag and click threshold**: Drag the pill. Confirm it follows smoothly, cursor changes to grabbing, and a drag does not start/stop recording. Click without moving more than roughly 5px and confirm recording toggles.
3. **Per-domain memory**: Drag the pill on one domain, reload the page, and confirm it returns to the saved spot. Visit a different domain and confirm it has its own position.
4. **Edge snap**: Drag the pill within about 20px of a viewport edge. Confirm it snaps cleanly to that edge.
5. **Magnetic-to-caret mode**: Open the pill menu, turn **Magnetic to caret** on, then focus an input, textarea, or contenteditable field. Confirm the pill animates near the field's top-right corner. Turn it off and confirm the pill stays where dragged.
6. **Keyboard recording state**: Press `Alt+Space` briefly. Confirm the pill turns red and the mic pulses; press again to stop. Hold `Alt+Space` for more than 300ms and confirm it records only while held.
7. **In-flight cursor indicator**: Start recording while a text field is focused. Confirm a pulsing red dot appears at the right edge of the locked field.
8. **Target-field lock**: Start recording in one field, click another field, and confirm the original field gets a subtle blue outline. Stop recording and confirm `[demo transcript would land here]` is inserted into the original field.
9. **Hover menu quick wins**: Open the chevron menu. Confirm the shortcut hint is visible and the buttons for magnetic mode, hide for 1 hour, reset position, paste last transcript, and mirror are present.
10. **Idle shrink and transitions**: Wait 3 seconds without interacting. Confirm the pill fades/scales down, then returns to full size on hover or focus changes. Reload and confirm the entrance fade-in.
11. **Completion toast**: Stop a recording that inserts text. Confirm a small toast slides from the pill with a label such as `✓ Pasted to Compose`, holds briefly, dismisses automatically, and can be clicked to dismiss.
12. **Multi-monitor polish**: Open the menu on a browser window placed on a secondary display. Confirm the extension requests Window Management gracefully where available. If enabled and **Mirror across displays** is on, primary-display tabs should show a small ghost pill that focuses the active pill window when clicked. If the API is unavailable, the extension should continue working and may show a one-time secondary-display hint.

## Implementation Notes

- Fully implemented: pill UI, drag persistence per domain, click-vs-drag threshold, edge snap, magnetic positioning, simulated tap/hold recording state, cursor dot, target-field lock, transcript insertion, hover menu, idle shrink, theme-aware styles, completion toast queue, and background messaging.
- Lightweight demo implementation: multi-monitor mirroring. It uses `window.getScreenDetails()` when available and falls back to a `screenX` heuristic. Because Chrome exposes monitor details only after permission/user activation, tabs that never open the menu may rely on the heuristic until they request details.
- Shortcut caveat: Chrome's `commands` API supports the configurable tap shortcut, but it does not expose keyup duration. Hold-to-talk is implemented in the content script for the default `Alt+Space` / `Option+Space` combo.
