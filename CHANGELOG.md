# Changelog

All notable changes to Zync are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.42.0] - 2027-01-02

### Added

- **Google backup encryption controls.** Setup and unlock dialogs
  now offer remembered or session-only unlock, and Forget this device clears
  both local unlock caches. The existing unlock expiry still applies.
  Passphrase changes and recovery-key regeneration check Drive for conflicting
  settings and offer Refresh from Drive, Cancel, or an explicit Override and
  continue. Confirmed retries preserve the latest unrelated key settings.
  Avoid changing encryption settings on two devices at once. Leaving the screen
  releases pending conflict prompts.
  ([0669f121](https://github.com/zync-sh/zync/commit/0669f121),
  [a3cf904c](https://github.com/zync-sh/zync/commit/a3cf904c),
  [50100246](https://github.com/zync-sh/zync/commit/50100246),
  [5cc9f27e](https://github.com/zync-sh/zync/commit/5cc9f27e))
- **Post-quantum SSH authentication.** Zync now supports hybrid
  `ssh-mldsa44-ed25519` and `ssh-mldsa87-p384` keys through `russh` 0.66.2.
  The SSH server must also accept the selected key algorithm.
  ([f8d25511](https://github.com/zync-sh/zync/commit/f8d25511))
- **Large-list performance tests.** Browser tests now measure Vault and
  File Manager searches and check keyboard navigation in large dropdowns.
  ([88898f30](https://github.com/zync-sh/zync/commit/88898f30))

### Changed

- **Large text and narrow layouts.** Settings navigation scrolls independently
  with its scrollbar beside the divider. Export actions remain visible, and
  port-forward wizard content can scroll.
  Terminal search and the default-editor setting fit narrow panes. AI messages
  and the composer follow the interface font-size setting while retaining their
  existing sizes at the default setting. The Ask/Agent highlight follows the
  selected button as text size changes.
  ([772113f1](https://github.com/zync-sh/zync/commit/772113f1))
- **Backup recovery and completeness.** Remote host inventory automatically
  refreshes after background verification restores readiness. Grouped uploads
  report incomplete backups when an acknowledged host disappears before its
  related records upload. Host backup options offer independent tunnel and
  host-snippet actions, including restore for local-only hosts, even with host
  backup disabled.
  ([50100246](https://github.com/zync-sh/zync/commit/50100246),
  [5cc9f27e](https://github.com/zync-sh/zync/commit/5cc9f27e))
- **Grouped host backups.** Upload backs up hosts, referenced credentials and
  enabled related tunnels and host snippets together. Global snippets upload
  separately. Host backup options retain category settings and restore choices;
  full credential re-upload is available in Vault backup options.
  ([bce5a2e8](https://github.com/zync-sh/zync/commit/bce5a2e8),
  [f7e00385](https://github.com/zync-sh/zync/commit/f7e00385))
- **Sync & Backup layout.** Compact backup rows share consistent action sizes
  across themes. Info buttons explain each backup and encryption setting;
  encryption management stays collapsed until needed, with duplicate domain
  rows removed.
  Connection, verification and backup errors remain visible.
  ([29387020](https://github.com/zync-sh/zync/commit/29387020),
  [f7e00385](https://github.com/zync-sh/zync/commit/f7e00385))
- **Google backup unlock verification.** Unlock checks the current encryption
  settings on Drive. Remembered unlock is rechecked at startup, on return to
  the app and periodically while visible. A changed passphrase clears stale
  device unlock keys. Backup actions require a fresh online check after the
  verification period expires; encrypted backups and the local Vault stay intact.
  Verification errors show the underlying Drive-read failure instead of a
  generic connection message.
  Expired or revoked Google authorization offers **Reconnect Google Drive**
  without disconnecting first; valid sessions keep refreshing automatically.
  Disconnect remains available after authorization expires, and account changes
  invalidate verification before replacement credentials are published. Failed
  credential saves retain the reconnect requirement.
  Queued status refreshes preserve newer reconnect warnings. Successful
  disconnect clears device unlock keys after pending unlock changes finish.
  ([bce5a2e8](https://github.com/zync-sh/zync/commit/bce5a2e8),
  [ac8e3c51](https://github.com/zync-sh/zync/commit/ac8e3c51),
  [f7e00385](https://github.com/zync-sh/zync/commit/f7e00385))
- **Shared controls across screens.** More actions, icon buttons and compact
  fields now share theme-aware focus and disabled states. Compact controls
  retain their dimensions, and additional icon actions have accessible names.
  Marketplace updates now use the selected accent color. About update actions
  and AI Send keep matching foreground and background colors on hover.
  ([7d83edd8](https://github.com/zync-sh/zync/commit/7d83edd8),
  [9f7eedca](https://github.com/zync-sh/zync/commit/9f7eedca))
- **Theme contrast.** Primary buttons keep their labels readable when you
  hover, even with a custom accent. Focus rings, selected text and switch
  thumbs also adapt to the active theme. Disabled fields stay distinct
  when you customize control colors.
  ([f26ba765](https://github.com/zync-sh/zync/commit/f26ba765))
- **Status colors.** Warnings, errors and success messages now use consistent
  theme-aware colors across host forms, the workspace, Settings, Vault,
  File Manager, AI chat and notifications.
  ([1c7ba742](https://github.com/zync-sh/zync/commit/1c7ba742),
  [31d49c07](https://github.com/zync-sh/zync/commit/31d49c07),
  [cf7fbf0a](https://github.com/zync-sh/zync/commit/cf7fbf0a))
- **SSH authentication errors.** When authentication fails during **Test
  connection**, Zync now suggests what to check based on whether you used
  a password, an SSH key, or a local SSH agent. For saved credentials, the
  guidance follows the credential type.
  ([712a8679](https://github.com/zync-sh/zync/commit/712a8679))
- **Toggle switches.** Switches now have a rounder track that uses the theme's
  accent color when on and a neutral fill when off. The thumb stays centered
  at fractional display scales, and the click area stays the same size.
  ([5ed63f87](https://github.com/zync-sh/zync/commit/5ed63f87))
- **Appearance settings.** Opening Appearance now loads installed themes
  without requesting the plugin marketplace catalog.
  ([a1cceba3](https://github.com/zync-sh/zync/commit/a1cceba3))
- **Hosts sidebar.** Searching and scrolling through large host lists is
  faster. Zync keeps the focused host and any host you're dragging available
  as you scroll.
  ([5bcb0a64](https://github.com/zync-sh/zync/commit/5bcb0a64))
- **Command palette.** The palette opens faster and responds more quickly
  as you type, even with thousands of saved connections. You can still use
  the keyboard to navigate all matching hosts.
  ([5511e36e](https://github.com/zync-sh/zync/commit/5511e36e))
- **Terminal workspaces.** Switching hosts and resizing the sidebar now
  take less work when several sessions are open. Inactive terminals skip
  unnecessary updates, and tab bars reuse their lists of visible tabs.
  ([6dcec2af](https://github.com/zync-sh/zync/commit/6dcec2af))
- **Connection and Vault dialogs.** Adding or editing a host is more responsive
  with large host lists. The Vault assignment dialog opens faster, and you can
  tab through it without Zync checking the layout of every host row.
  ([51dbbd9f](https://github.com/zync-sh/zync/commit/51dbbd9f))
- **Form controls and confirmations.** Text fields and dropdowns now share
  the same spacing, focus indicators, and error colors. Disabled switches
  no longer highlight on hover, and confirmation dialogs use consistent
  buttons and icons that follow your theme.
  ([ad10bf85](https://github.com/zync-sh/zync/commit/ad10bf85))
- **Startup and workspace restore.** Zync loads the terminal renderer and
  AI chat Markdown formatting only when needed. Restoring saved tabs now
  checks the host list once, even with many tabs open.
  ([d87e5b8a](https://github.com/zync-sh/zync/commit/d87e5b8a))
- **Vault credentials.** Searching and scrolling through large vaults is
  faster. Zync renders a small set of rows around the visible credentials
  and keeps the focused credential available for keyboard navigation.
  ([e7c76e8d](https://github.com/zync-sh/zync/commit/e7c76e8d))
- **Dropdowns.** Long menus open faster while search and keyboard navigation
  still cover the full list of options.
  ([71509e4c](https://github.com/zync-sh/zync/commit/71509e4c))
- **File Manager search.** Filtering a large folder now reuses its sort order
  and filename index as you type. Clearing the search restores the full list
  in the same order.
  ([be775ffd](https://github.com/zync-sh/zync/commit/be775ffd))
- **Settings editor.** Zync pauses file checks while the `settings.json` tab
  or window is hidden. Returning checks for external changes without replacing
  unsaved edits. A pending Reload waits until the editor is visible again.
  ([2fad8877](https://github.com/zync-sh/zync/commit/2fad8877))
- **Terminal switching.** Visible panes now resize and regain keyboard focus
  as soon as their size is available. Switching away cancels pending focus
  changes, and terminal search keeps focus while open.
  ([7196c03d](https://github.com/zync-sh/zync/commit/7196c03d))

### Fixed

- **Terminal password prompts.** Suggestions and command-history recording now
  stay paused for common translated `su` and `sudo` password prompts, including
  Simplified and Traditional Chinese. Protection covers fragmented output,
  password retries and delayed suggestion replies.
  ([2bef95cc](https://github.com/zync-sh/zync/commit/2bef95cc))
- **AI panels at larger text sizes.** Provider/model controls and command
  actions stay visible in narrow panels. Picker labels and menus scale with
  interface text, and model names truncate at the minimum panel width. Plan
  summaries, checkpoint questions, tool output and setup errors follow the
  interface font size. Plan actions wrap, and long tool names keep their status
  badges visible. Answered plan badges wrap without crowding the title or summary.
  ([7b2ce74a](https://github.com/zync-sh/zync/commit/7b2ce74a),
  [4f721efa](https://github.com/zync-sh/zync/commit/4f721efa),
  [046703d9](https://github.com/zync-sh/zync/commit/046703d9))
- **Terminal search in short panes.** Search actions stay on one row while
  the input shrinks to the available width.
  ([7b2ce74a](https://github.com/zync-sh/zync/commit/7b2ce74a))
- **Terminal and AI links.** HTTP(S) links in terminal sessions, including
  serial and plugin terminals, and AI responses now open in your default browser.
  ([a2599f61](https://github.com/zync-sh/zync/commit/a2599f61),
  [ee92f20e](https://github.com/zync-sh/zync/commit/ee92f20e))
- **AI response formatting.** ASK answers and explanations preserve single
  line breaks. Highlighting technical terms keeps quoted commands, code blocks,
  link labels and URLs intact. Markdown images display their descriptions
  without loading image sources.
  ([35102068](https://github.com/zync-sh/zync/commit/35102068),
  [e3ee088b](https://github.com/zync-sh/zync/commit/e3ee088b))
- **Google backup encryption recovery.** Recovery-key regeneration preserves
  the current Drive passphrase. Failed metadata saves reconcile local and
  remote state before rollback, and device unlock storage follows the saved
  policy. If rotation cannot be confirmed, Zync shows an explicit warning and
  keeps the generated recovery key available to save.
  ([9c1f11d2](https://github.com/zync-sh/zync/commit/9c1f11d2),
  [139bad7a](https://github.com/zync-sh/zync/commit/139bad7a))
- **Google backup action state.** Upload and Restore stay disabled while
  Forget this device is pending. Failed passphrase changes, setup and unlock
  refresh unlock availability while preserving the original error. An unavailable
  status refresh preserves the last backup timestamp after a successful change.
  ([139bad7a](https://github.com/zync-sh/zync/commit/139bad7a),
  [655f8485](https://github.com/zync-sh/zync/commit/655f8485))
- **Transfer recovery.** If another process briefly locks the transfer
  history at startup, Zync retries up to three times. Once the lock clears,
  Zync can load interrupted transfers without a restart and keeps any live
  transfer progress.
  ([caad4633](https://github.com/zync-sh/zync/commit/caad4633),
  [0ca710e3](https://github.com/zync-sh/zync/commit/0ca710e3))
- **Settings navigation.** Sections now switch immediately. When you
  switch quickly between sections, your last selection stays active.
  ([a1cceba3](https://github.com/zync-sh/zync/commit/a1cceba3))
- **Panel resizing.** Pane dividers no longer jump when you grab them
  off-center. The sidebar and AI panel also stop redrawing when you drag
  past their minimum or maximum width.
  ([d55f8d3d](https://github.com/zync-sh/zync/commit/d55f8d3d))
- **Pane dividers.** Quickly reversing a drag now leaves the divider where
  you release it, even when a previous resize is still being drawn.
  ([8b06e09a](https://github.com/zync-sh/zync/commit/8b06e09a))
- **AI conversation scrolling.** The latest message stays in view when
  Markdown formatting expands live reasoning or a completed summary.
  Scrolling up to read earlier messages pauses this behavior.
  ([8b06e09a](https://github.com/zync-sh/zync/commit/8b06e09a),
  [e8619b7f](https://github.com/zync-sh/zync/commit/e8619b7f))
- **Startup theme.** The splash screen now uses your saved theme and accent
  color without flashing the default purple. When you follow the system
  theme, Zync checks the current light or dark mode at launch.
  ([d87e5b8a](https://github.com/zync-sh/zync/commit/d87e5b8a))
- **File Manager selection.** In large folders, **Select all** now selects
  only files matching your current filter, even while results are updating.
  It stays available during the update even if the previous search found
  no matches. Changing the filter afterward keeps your selection.
  ([29d88c34](https://github.com/zync-sh/zync/commit/29d88c34),
  [21027130](https://github.com/zync-sh/zync/commit/21027130))
- **AI tool output.** Expanding a tool's output keeps your reading position.
  Scroll back to the bottom to follow new output automatically.
  ([bd04785c](https://github.com/zync-sh/zync/commit/bd04785c))
- **Dropdown shortcuts on macOS.** In long dropdowns, Command + Up Arrow
  now moves to the first enabled option and Command + Down Arrow to the last.
  ([221d76c8](https://github.com/zync-sh/zync/commit/221d76c8))
- **Vault sync.** When one credential is syncing, the other Sync buttons
  stay disabled and their tooltips now explain that a sync is in progress.
  ([12011d0a](https://github.com/zync-sh/zync/commit/12011d0a))

## [2.41.6] - 2026-12-09

### Fixed

- **Linux AppImage commands.** Local shells no longer inherit the AppImage's
  executable-name override, so command errors and missing-command helpers show
  the correct command name.
  ([4786cc72](https://github.com/zync-sh/zync/commit/4786cc72))
- **Linux AppImage color emoji.** Bundle the FreeType runtime matching WebKit
  to prevent color-font rendering crashes on newer distributions while keeping
  emoji support and the Ubuntu 22.04 build baseline.
  ([3375be68](https://github.com/zync-sh/zync/commit/3375be68))

## [2.41.5] - 2026-12-09

### Added

- **Anonymous feature usage.** When usage sharing is enabled, daily counters
  include explicit Serial, VNC and security audit opens, including reopening
  an existing tab. Saved-session restoration and passive tab focus add no counts.
  Automatic security-pane promotion after shell exit adds no audit opens.
  ([40a20d10](https://github.com/zync-sh/zync/commit/40a20d10),
  [7e848f5c](https://github.com/zync-sh/zync/commit/7e848f5c))

### Fixed

- **SSH policy detection.** Read SSH policy correctly when OpenSSH emits
  mixed-case directive names.
  ([8f6ff117](https://github.com/zync-sh/zync/commit/8f6ff117))
- **Local Terminal startup.** Opening Local Terminal creates a shell when the
  workspace is empty and reuses existing shells on subsequent opens.
  ([4e1f23bd](https://github.com/zync-sh/zync/commit/4e1f23bd))
- **Linux shell picker.** Other shells collapse same-named aliases that resolve
  to the same executable, retaining the default shell path. Different invocation
  names such as bash and sh remain available. Distinct same-named installations
  remain selectable with their paths shown in the labels.
  ([3fdff6aa](https://github.com/zync-sh/zync/commit/3fdff6aa))

## [2.41.4] - 2026-12-05

### Fixed

- **Terminal resize diagnostics.** Report input waiting for resize only while
  awaiting geometry acknowledgment, excluding concurrent native write delivery.
  ([1c4428da](https://github.com/zync-sh/zync/commit/1c4428da))
- **Split terminal text.** Opening another terminal pane no longer clears the
  shared WebGL font atlas and corrupts an existing pane's prompt. Typography
  changes retain xterm's own atlas selection and preserve sibling panes.
  ([23f2f7ee](https://github.com/zync-sh/zync/commit/23f2f7ee))
- **Windows pane resizing.** Local terminal cell resizing waits until a split
  animation or divider drag ends, keeping it aligned with the deferred PTY
  resize and avoiding prompt loss at intermediate pane widths. ([896e11b0](https://github.com/zync-sh/zync/commit/896e11b0))
- **PowerShell prompts.** Updated ConPTY and added session-local input-boundary
  tracking, right-margin handling and recovery after Ctrl+L prompt redraws.
  Repeated resizing between keystrokes preserves prompt and input alignment,
  including when typing overlaps resizing. ([896e11b0](https://github.com/zync-sh/zync/commit/896e11b0))

### Changed

- **Terminal diagnostics.** Opt-in I/O diagnostics now report queued input,
  resize waits and outstanding parser bytes without recording terminal contents.
  Completed parser work releases its counted bytes even after a PTY/channel
  replacement, without adding stale latency samples. ([7ba5c504](https://github.com/zync-sh/zync/commit/7ba5c504))

## [2.41.3] - 2026-11-29

### Added

- **Per-host SSH algorithms.** The host editor's searchable **SSH algorithms**
  dialog offers supported key exchange, server host key, cipher, MAC and
  compression choices from the compiled SSH backend. Settings apply to the
  selected host on this device; application defaults remain unchanged.
  ([10f6d399], [f2ec7db3])

### Fixed

- **Legacy SSH approvals.** Clearing or replacing approvals removes stale
  legacy names from saved custom lists while preserving retained approvals and
  modern choices. Custom selections survive host-key and legacy retries and
  remain scoped to the appropriate jump host. ([f2ec7db3])
- **Concurrent SSH settings edits.** A connection finishing after algorithm
  settings were edited no longer restores removed approvals or overwrites the
  newer settings. Unchanged hosts and jump hosts still remember successful
  approvals normally. ([73b530bc])

## [2.41.2] - 2026-11-23

### Added

- **Legacy SSH key exchange (issue #154).** When a host or jump host requires a
  supported legacy key exchange algorithm, Zync names the algorithm and offers
  **Allow & retry**. Modern algorithms stay preferred and host-key verification
  still applies. Saved exceptions are scoped to the profile and endpoint on
  this device and can be removed in **Edit host → Advanced**.
  ([88cd7825], [d1b18e8f])

### Changed

- **Host Appearance.** Add and Edit host show a live preview of the host name,
  icon and color label. The searchable icon picker includes **Automatic**,
  which uses the OS detected when you connect. The Host and Port fields fit
  better in narrow windows. ([dc45c276])

### Fixed

- **Automatic host icons.** Automatic icons update when Zync detects a different
  OS, and manually chosen icons stay selected. Host imports keep the detected
  OS when the endpoint and resolved jump route match the saved host. ([dc45c276])
- **Host sync restore.** Clears the cached OS when a host's address, port or
  jump route changes and preserves the selected icon. ([5f765fc7])
- **SSH agent build warnings.** Provider variants are compiled on the platforms
  that use them. ([72ef282c])

## [2.41.1] - 2026-11-22

### Added

- **SSH agent authentication** lets connections sign in with keys held by the
  local SSH agent instead of stored key files, including Bitwarden desktop
  (with compatible Vaultwarden accounts, issue #132), 1Password, the Windows
  OpenSSH agent pipe, Pageant and Unix `SSH_AUTH_SOCK` agents. The **Local SSH agent**
  auth mode in the connection editor lists the identities the agent currently
  serves and lets you pin one key or use the agent's first key. Private keys
  never leave the agent; Zync only asks it to sign. The Quick Connect bar offers
  the same option.
- **Agent provider icons** identify recognized Bitwarden and 1Password agents
  using their original application artwork. Tooltips distinguish Windows
  process-signature checks from Unix socket-path hints; unknown agents retain a
  generic key icon.

### Changed

- **VNC profile defaults.** New profiles open with **Direct TLS** selected.
  Existing profiles use their saved connection route.
- **SSH agent key selection** uses a searchable, scrollable picker. Setup and
  authentication help are available through info buttons, and local agent login
  is labeled separately from SSH agent forwarding.

### Fixed

- **Agent discovery** bounds connection and key-list requests without shortening
  signing approval time. Late refresh results cannot replace newer results,
  and Windows retains pipe permission errors and timeouts when Pageant is also
  unavailable.
- **Agent authentication** keeps missing saved key selections, distinguishes
  certificates with matching labels and key fingerprints, and excludes unrelated
  certificate files from agent login. Existing private-key certificate flows
  remain available.
- **Connection form controls** disable password and key-file inputs during Quick
  Connect agent login, preserve their drafts when toggled off, and align provider
  icons in the key picker. Escape closes open help before the host editor.

## [2.40.0] - 2026-11-11

### Added

- **VNC over Direct TLS:** Connect to servers that offer VeNCrypt X509Plain.
  Zync verifies the server certificate before sending a saved Vault password or
  prompting for one. ([a51083a9], [51255c35])

### Changed

- The **Host Dashboard** uses compact cards that adapt to pane width, themed
  Quick Actions and readable command output. Readings show their collection time
  and indicate pending, unavailable or stale data. ([d2bd24f7])
- **Host diagnostics** include CPU context, available and cached memory, swap or
  page-file usage, and network rates per interface. Expand Processes to sort by
  CPU or memory, or Filesystems to inspect local storage and inode usage. Detail
  scans refresh less often, share results across panes and pause when collapsed
  or hidden. ([d2bd24f7])
- **Dashboard history charts** show a percentage scale, actual observation times
  and the latest reading. Inspect samples with the pointer or keyboard. Labels
  identify steady readings and gaps in collection. ([d2bd24f7])

### Fixed

- **Linux CPU utilization** comes from successive system CPU counters. Host and
  process readings use the same interval checks when I/O wait decreases, and
  cached samples retain their original timestamps. ([d2bd24f7], [be5a6e46])
- **Linux process counts** exclude the process-list header. ([d2bd24f7])
- **Linux dashboard collection** works with Fish SSH accounts, keeps summary fields
  aligned when a reading is missing, and handles non-UTF-8 names in detail scans.
  Filesystem probes skip covered mounts. ([d2bd24f7], [be5a6e46])
- **Dashboard reading states** distinguish initial collection from a failed sample.
  Retained process rows show the sort that produced them while a new sort loads.
  ([d2bd24f7])

### Security

- **Updater TLS** uses `rustls 0.23.46` and `rustls-webpki 0.103.16` to pick up
  TLS and certificate validation fixes.
- **Gemini authentication** sends API keys in a sensitive request header, blocks
  redirects, and redacts keys echoed in error responses.
- **Linux and macOS updates** use `tar 0.4.46` for patched archive extraction.
- **ARM64 cryptography** uses `cmov 0.5.4` to correct conditional moves and
  equality checks on that architecture.
- **Tauri serialization** uses `serde_with 3.21.0` to fix a panic when
  serializing empty entries through `KeyValueMap`.
- **Terminal test runner** loads its environment from a static module and passes
  test paths as command-line arguments.

## [2.39.0] - 2026-11-07

### Added

- **Oxide theme:** A built-in dark theme with bright green text, mustard gold
  secondary text and soft red accents, contributed by Michael Hart
  ([@ThrownWolfCon](https://github.com/ThrownWolfCon)). ([#148](https://github.com/zync-sh/zync/pull/148), [ce0f4d5f])
- **Serial connections:** Save device-local serial profiles with configurable baud,
  framing, flow control and Enter behavior. Open independent terminal tabs with
  bounded input/output and explicit hardware connection after restore. ([31d18732], [e351f453])
- **VNC connections:** Open remote desktops through an existing SSH connection or
  a saved direct endpoint. Configure remote resolution and viewer scale, use a
  saved Vault password, and manage the viewer from its tab menu. ([0387ecff], [ccef7d87])
- **SSH verification:** Respond to server-required keyboard-interactive prompts
  during Connect and Test Connection, with masked input, cancellation and support
  for multiple rounds. Background reconnects leave verification for an explicit
  connection attempt. ([8cc6df81])

### Changed

- **Test runner:** Register typed suites by their source paths and compile them
  automatically before execution, resolving generated files from the TypeScript
  configuration. ([6353993d])
- **Connection workflows:** Choose SSH, VNC or Serial from the shared connection
  form. Saved transport profiles support Save & Connect, Back, independent tabs,
  and idle session restore. VNC and Serial sidebar sections start collapsed and
  appear only when profiles exist. ([c7ca739e], [6be8d0de], [7000de7c], [17253d4d])
- **Vault passwords:** Reuse a saved Password entry across explicitly linked SSH
  and VNC connections, including inline creation from the VNC form. Existing
  password identities and history remain usable. ([2de227e8], [6c37ca69])
- **VNC rendering:** Load the viewer on demand, pause desktop updates while hidden,
  refresh on return, and discard stale image content after a desktop resize. ([0e1cad47])
- **Transport regression coverage:** Organize the updated connection, Vault and
  workspace suites by feature and add typed Serial/VNC lifecycle, profile and UI
  regressions. ([0fdcf068])

### Fixed

- **Theme switching:** Applying a theme removes the previous theme's global color
  overrides, including active tab backgrounds. Selecting the saved custom theme
  restores its own colors while preserving individual tab appearance and layout. ([822354de])
- **VNC cancellation and cleanup:** Cancelling Vault unlock stops the connection
  attempt. SSH channel confirmations arriving after timeout or cancellation are
  closed safely, with pending cleanup bounded without holding the shared SSH
  operation lock. ([cd7d4f00], [0387ecff], [ccef7d87])

## [2.38.2] - 2026-11-06

### Added

- **Files column controls:** Resize list columns by dragging or keyboard, and
  restore widths, visible columns and sorting for each workspace/pane. Layout
  choices are saved locally after completed changes. ([7850716a])

### Changed

- **Port Forwarding feedback:** A forward's border pulses while it starts in
  list or grid view, and its Start button shows **Starting…** until the attempt
  finishes. Running forwards have a steady green highlight. With reduced
  motion enabled, the starting border also stays steady. ([3ed7e190])

- **AI conversation rendering:** Show long conversations in pages, with access
  to older messages and complete tool output. Live updates reuse finished
  message rendering, and auto-scroll resumes when the conversation fits on one
  page again. AI requests also reuse HTTP connections. ([64739d08])
- **Vault and Drive sync performance:** Reuse HTTP connections, process sync
  records in bounded groups, and skip repeat credential uploads when Drive
  verifies the existing backup. **Upload all again** is available for a full
  backup. Vault refreshes also reuse counts and unchanged credential metadata. ([c1f57934])
- **Editor and app responsiveness:** Avoid repeated full scans in the plain
  editor and skip oversized CodeMirror cache snapshots before serialization.
  Release Notes highlighting loads when opened, and updater progress no longer
  rerenders the application root. ([64739d08])
- **Plugin and tunnel performance:** Startup verifies the selected plugin
  package without loading unrelated payloads. Forwarding listeners on the same
  SSH transport share a background liveness check. ([1f9712ca], [08defa69])

- **Vault restore performance:** Batch local credential writes while preserving
  conflict decisions, remote revisions, history, and per-record failure results.
  Aborted batches retry individually; uncertain commits report failure without
  replay. Oversized records remain supported. ([10b76fc2])

- **Vault list rendering:** Isolate credential row painting to reduce offscreen
  rendering work while retaining native scrolling and all row actions. ([718dc895])

- **Vault refresh performance:** Coalesce overlapping status and item refreshes
  while preserving a fresh follow-up for later requests. Lock, reset and vault
  changes fence obsolete responses without retaining additional decrypted data.
  Item reads invalidated by mutations wait for completion and retry before
  callers settle, preserving fresh read errors when the vault is unavailable. ([abb99367])

- **Ghost performance for large input:** Bound suggestion tracking and Ghost
  history to 8 KiB per command, skip oversized inference before IPC and parsing,
  and reuse unchanged line measurements. Complete pasted text still reaches the
  terminal; ordinary suggestions resume after a line reset. ([4b097fb5])

- **Terminal input flow control:** Send complete pastes in ordered, acknowledged
  packets and bound native delivery buffers. Queued input cannot reach a
  replacement shell; interrupted delivery reports uncertainty without replaying
  commands. No paste-size limit is added. ([93a8245f])

- **Terminal paste and resize correctness:** Preserve leading Unicode BOM
  characters, coalesce resize requests until acknowledged, and bind them to the
  current shell. Input synchronizes pending terminal geometry, including during
  divider dragging; SSH resize stalls no longer block output or discard the
  final requested size. SSH sender shutdown preserves queued final output and
  exit status, avoiding false connection-loss events when only one pane closes. ([93a8245f])

- **Ghost cache memory:** Release expired directory listings during idle and bound
  retained cache payloads. Oversized listings still return complete suggestions
  and share acquisition between callers already waiting for the same directory. ([4d79ba0f])

- **Development memory:** Update React and React DOM to 19.3.1, which clears
  retained performance-track property snapshots during repeated UI updates,
  including folder navigation. No application memory limits were increased. ([15e0fd2b])

- **Files memory use:** Reuse native listing metadata, avoid retaining old
  application snapshots during navigation, and release closed Properties data
  when its listing changes. Unchanged Properties summaries avoid repeated scans. ([7efc0536])

- **Ghost request performance:** Keep one active suggestion resolver and the
  latest debounced request. Share immutable directory listings for matching
  backend/path/transport identities, with cancellation-safe retry and deadlines.
  Choose the best inline path match in one pass and prepare recent-command
  evidence once, preserving existing ranking and suffix behavior. ([fafa1575])

- **Files refresh performance:** Share directory acquisition for identical live
  paths and coalesce overlapping refreshes into one queued follow-up. Explicit
  Refresh still reads fresh data, and closed panes cannot start queued work. ([7efc0536])

- **Dashboard sampling performance:** Share active and briefly fresh samples
  between panes. Windows gathers metrics in one PowerShell process using the
  system drive; local command waits no longer block an async worker.
  Automatic icon detection fills missing metadata once and preserves current
  manual edits instead of repeatedly saving stale connection objects. ([148e52c7], [7efc0536])

- **Files Properties performance:** Resolve selected entries in one listing pass
  and skip inspector selection work while Properties is closed. ([7efc0536])

- **Terminal typography performance:** Apply settings once per terminal, skip
  unchanged options and atlas resets, and discard stale delayed redraws. ([1bc5cf06])

- **AI streaming responsiveness:** Batch live text updates and keep transient
  thinking, output and diffs out of per-chunk storage writes. Completed history
  still saves immediately with existing sanitization. ([8ed5d09d])

- **Bounded AI tool output:** Limit command/file capture before IPC, retain capped
  diagnostic artifacts, and show the final preview with tail errors and artifact
  links. Oversized diff previews and files with invalid text encoding show an
  omission explanation. ([8ed5d09d])

- **Vault responsiveness:** Run expensive vault operations on a blocking boundary
  while preserving existing serialization, encryption settings and lock behavior. ([caa4fe00])

- **Local filesystem responsiveness:** Move local listings, editor reads and file
  operations onto bounded blocking workers. Bulk copies, deletes and upload
  preparation use a separate queue to preserve admission for interactive reads.
  Local path completion uses lighter listings. ([fafa1575])

- **Faster archive preparation:** Start remote archive downloads without a
  duplicate directory-size scan. Show bytes received with indeterminate progress
  until the archive completes. ([fafa1575])

- **Drive sync token reuse:** Reuse unexpired access tokens in memory and share
  concurrent refreshes, with disconnect/reconnect fencing and token-specific
  invalidation. Access tokens remain excluded from disk metadata. ([caa4fe00])

- **Files list layout:** Keep Name, Date modified, Type and Size in fixed columns
  with horizontal scrolling in narrow panes. Left/Right scroll without changing
  selection; Files scrollbars have larger targets. ([7850716a])
- **Responsive Files grid:** Balance spacing across pane sizes, reserve room for
  icons and wrapped filenames, and keep drag selection aligned in large folders.
  Grid items wrap immediately without added animation. ([3a0eb5da])

- **Feature-based tests:** Grouped Files suites, browser helpers, fixtures and
  native harnesses under `tests/files/`, converted JavaScript test logic to strict
  TypeScript and removed redundant launchers. Added focused Files commands and a
  test-folder guide for future changes. ([fcc5d546])

- **Consistent contribution checks:** Added staged JavaScript/TypeScript formatting,
  organized imports and a TypeScript test policy, preserving existing hooks and
  partially staged edits. Hook installation supports shell options and safely
  skips checkouts without the project runner; committed checks use a merge base. ([148a5d26])

### Fixed

- **Linux AppImage packaging:** Set readable file and traversable directory
  permissions before repacking the AppImage for Wayland compatibility.

- **Background resource cleanup:** Release terminal and file-drop listeners
  when their panes close during registration, discard failed plugin requests,
  and remove staging files after failed atomic saves while preserving recovery
  backups. ([64739d08], [1f9712ca], [08defa69])

- **Ghost reconnect behavior:** Keep captured autocomplete requests on their
  current SSH transport instead of starting a reconnect they cannot adopt. ([8c71793c])
- **Dashboard Quick Actions:** Route background commands with the selected
  connection ID for both local and remote dashboards. ([de076f65])

- **Windows path-completion crash:** Prevent oversized async state from exhausting
  native debug IPC stack frames. Filesystem and reconnect work remain lazy, with
  unchanged stack limits, timeouts and cancellation behavior. ([fafa1575])

- **AI command cancellation:** Stop and timeout clean up local commands and the
  processes they launch. Normal command completion preserves intentionally
  detached background services. ([8ed5d09d])

- **SOCKS connection lifetime:** Apply the five-second timeout to negotiation and
  SSH channel setup, allowing established connections to continue relaying until
  they close or the tunnel stops. ([984adfe8])

- **Public URL backpressure:** Bound outgoing buffering and pause response producers
  on slow relay connections. Preserve the relay's existing 256-stream capacity and
  coalesce heartbeat replies during stalls. Excess requests receive 503 without
  starting another local proxy connection. ([093f96cc])

- **Public URL cleanup:** Stopping a share or ending its relay session cancels
  pending requests and active local proxy connections, preventing them from
  accumulating across reconnects. Stopped agents cannot publish late Online updates.
  Overlapping Start, Stop and Stop All actions preserve replacement agent status. ([6e19291c])

- **Files keyboard focus:** Remove the large listing outline and use a thinner
  row indicator. Resize handles own their keyboard shortcuts while preserving
  Escape, and list headings realign when zoom changes the scrollbar gutter. ([7850716a])

- **Accurate test-language checks:** Ordinary regular-expression `.test()` calls
  no longer count as new JavaScript test cases. Recognized registrations and
  registration-shaped callbacks remain checked. ([ab4820be])

- **Single Vite configuration:** Removed stale generated config and TypeScript
  cache files that shadowed `vite.config.ts`. Builds now check the config without
  emitting duplicate files, and obsolete Monaco settings have been removed. ([5d65c1f8])

- **Closed Files pane cleanup:** Permanently closed Files panes release their
  browsing state and stop receiving refreshes. Late results cannot restore closed
  pane state; retained panes keep their existing resources. ([c24a24ab])
- **Reliable pane navigation:** Keyboard navigation stays within the selected
  layout when pane IDs collide or the remembered owner is stale, including
  focus repair after hiding a pane. ([c24a24ab])

- **Remote command responsiveness:** Improved responsiveness across hosts while
  remote commands or AI file writes are running. Remote command requests now
  have a 30-second timeout, and cancelling or timing out a request keeps the shared
  SSH connection available. ([acc34dc1])
- **Reliable AI remote writes:** Failed directory creation and failed or
  unconfirmed writes now return errors with available server diagnostics.
  Streamed writes also report early server failures without waiting to send the
  remaining file input. ([acc34dc1])

## [2.38.0] - 2026-10-26

### Added

- **File Manager Up button:** Go to the parent folder beside Back and Forward.
  The shortcut hint follows your keybinding, and the button is disabled at filesystem
  roots and while the folder is loading or the host is offline. ([484ca1c])
  Unresolved or relative locations also keep the button disabled. ([c96d801])

- **Global security hardening audit library:** Browse saved reports from all hosts
  from global navigation, the **+** menu or command palette. Search, filter by host,
  open reports offline, export or delete saved copies. Removed hosts' reports remain
  available. The feature is now named **Security hardening audit**. **New audit**
  selects a host and opens the existing setup, with explicit connection and run
  approval. Back preserves the current in-memory draft through **Resume audit**.
  Browse labels respect host-address privacy, removed host filters clear after
  confirmed changes, and deleting a draft's host leaves Back available.
  ([9272802], [a9c29d6], [e6b3bbc])
- **Actionable hardening guidance:** Attention findings show a concise recommended
  next step, with expandable change, impact, verification and recovery guidance
  where available. Unavailable checks retain collection next steps. Saved reports
  and JSON, CSV and Excel exports preserve the recorded guidance. Expanded findings
  use larger text and roomier line, label and section spacing for easier reading.
  Observations appear once, technical metadata adapts to pane width, and concise
  scope notes retain full scope details. Change and verification guidance uses
  ordered steps that survive saving and importing reports.
  Readable audit-rule, OS-profile and preset labels replace internal identifiers in
  report metadata and accepted-risk details.
  ([2dc52de], [a5a7894], [cc27338])
- **Simpler audit navigation:** Keep Reports and Accepted risks in the library,
  with a separate New assessment view and one Back control for setup/report review.
  Back retains list filters, pages and the latest unsaved report. Saved report rows
  open by click, Enter or Space; Compare, Export and Delete remain separate actions.
  Leaving setup retains scope choices while clearing one-run credentials and sudo consent.
  Delete preparation uses row-local progress, and background refresh preserves the
  visible list instead of replacing it with a loading placeholder.
  ([cc27338])
- **Independent accepted risks:** Keep host-scoped acceptances separately from
  reports, with search, reason/expiry details and confirmed removal. Report deletion
  keeps them by default; an optional checkbox atomically removes matching unchanged
  acceptances too. Existing saved notes migrate once; revoked entries cannot be
  restored by browsing old snapshots. Historical notes remain recorded and read-only.
  Report exports support up to 1,000 notes within a 1 MiB annotation budget.
  Stale actions remain blocked after deletion and reacceptance, and spreadsheet
  exports honor the newest matching decision before checking its expiry.
  ([2dc52de], [a5a7894], [cc27338])
- **Saved hardening reports:** Explicitly save a new report or replace a selected
  saved copy, including accepted-risk reasons and expiry. Open, compare and delete
  dated reports locally across app restarts. Saved summaries appear inline by default,
  with row exports and pagination; browsing requires no history modal and starts no assessment.
  Bounded transactional storage detects conflicting replacements. The report toolbar
  adds JSON, CSV and formatted Excel exports with all retained findings; JSON keeps
  risk notes and spreadsheet exports treat evidence as text. Excel keeps Baseline
  and Preset in Summary and Area in Findings; CSV retains all three columns.
  JSON roundtrips preserve the report/import size budget near its limit.
  ([2dc52de], [a5a7894], [cc27338])
- **Focused hardening workflow:** Compact role presets and an areas editor replace
  the text-heavy setup. The catalog now contains 183 checks across 15 areas,
  including a bounded sample of running Docker containers, a current-file SSH
  connection-policy preview and optional PostgreSQL, MySQL, Redis and Jenkins
  runtime observations. Application access is explicit and memory-only per run;
  credentials are never saved, synced or exported. Source labels and review priorities
  explain evidence without claiming complete application coverage or live SSH policy.
  Complete sampled workload outcomes bind comparisons and risk decisions, including
  matches beyond the displayed ID list. Setup controls adapt to narrow split panes.
  ([2dc52de], [a5a7894], [cc27338])
- **Local hardening review:** Explicit report comparison binds host-key, account,
  policy, target and rule identity; missing or unavailable checks never appear
  resolved. Standard/sudo comparisons show newly assessed and no-longer-assessed
  checks separately, with before/after evidence and clear unchanged/skipped counts.
  Expiring accepted-risk annotations require a reason, bind to exact
  evidence and preserve native status/counts. Reports/notes can be explicitly saved
  locally or exported, with no automatic saving or upload.
  ([2dc52de], [a5a7894], [cc27338])
- **Selectable hardening areas:** Run the original 38-check host baseline or
  choose additional host protections and optional Nginx, Apache, Docker Engine,
  PostgreSQL, MySQL, Redis and Jenkins modules, with selected areas captured in approval,
  results, filters, JSON export and sudo retries. Unselected modules run no commands.
  Application results distinguish named service-unit/file checks from local daemon
  observations; they do not claim complete application or database policy coverage.
  ([2dc52de], [a5a7894], [cc27338])
- **Security hardening audit:** Open an on-demand Security hardening audit pane with scan corners,
  an OS icon and a magnifier in a Linux SSH workspace for a first-party, read-only baseline
  of 38 host checks and observations.
  ([b81abbd], [50978eb], [9ca8e2b])
  Covers kernel, SSH, account, file, network, mount, update and service settings,
  with evidence, contextual recommendations, searchable/paginated results,
  cancellation and local JSON export. No scanner/agent installation, account,
  external assessment lookup or automatic remediation.
  Optional per-run sudo uses fixed protected commands and a memory-only password
  prompt when needed, without a root shell or sudoers changes. Reports distinguish
  Standard access, Root session and Sudo allowed, with separate evaluated,
  elevated-access and unavailable counts. Confirmed denials offer **Retry with sudo**;
  eligible uncertain protected-read failures offer **Try with sudo**. Both require
  approval and rerun the full assessment, without guaranteeing successful access.
  Focused idle setup keeps scope/access details expandable; compact findings retain
  complete evidence under **Technical details**, with contextual guidance alongside results.
  Results separate **Needs attention**, **Informational**, **Passed**,
  **Not applicable** and unavailable evidence, with matching counts and filters.
  Contextual observations no longer
  inflate the attention count; SSH defaults retain their connection-policy limits.
  File permission checks include group ownership and support empty regular files;
  a shared evidence-size limit applies before every rule's interpretation.
  Listener observations handle scoped IPv6 addresses and preserve loopback counts.
  OS-specific and limited generic profiles identify assessment scope. A versioned
  rule catalog supplies observed values, conditions, rationale and evidence scope;
  essential findings appear before expandable technical details.
  Plain-language results explain settings and next steps while retaining exact
  technical evidence for inspection and export.
  ([c1fb5bd], [36327af])
  SSH policy prefers config-only OpenSSH `-G` when supported, with a bounded probe
  and legacy `-T` fallback. Linux collection requires GNU coreutils `timeout`.

### Fixed

- **Current global audit history:** Returning to the saved-report library refreshes
  its list, while report previews and audit drafts skip background list refreshes.
  ([1fa69c8])

- **Disconnected workspace actions:** Audit setup, Dashboard and per-host Port
  Forwarding share explicit Connect/Reconnect/Retry controls. Saved reports,
  accepted risks and tunnel configurations remain usable offline; audit scope
  and in-memory completed reports survive reconnect without starting a scan.
  Offline audit setup shows only the connection card; assessment controls return
  after connecting.
  Connection cards offer Cancel during connection and concise failure reasons;
  audit reconnect restores keyboard focus without interrupting another control.
  ([87e62bb], [9ee6ba5])
- **Consistent tunnel starts:** Per-host and global single/group starts connect
  through the existing host flow, respect cancellation and avoid duplicate starts
  after automatic tunnel restoration. Browsing no longer reconciles by stopping
  tunnels, and stopping a forward no longer disconnects other host panes. ([fa7ad8c])
  Connection failures surface as errors and count as failures in group starts;
  errors arriving after Cancel still count as cancellations. ([b534c07])
- **Focused reconnect shortcuts:** Only the focused restored terminal or Files
  pane owns reconnect autofocus and the Enter shortcut. Offline dashboards hide
  live metrics and remote actions until the host is connected. ([9ee6ba5])
- **Reconnect state:** Visible but unfocused Files panes no longer take keyboard
  focus. Sudo retry stays unavailable while an assessment runs or stops. Tunnel
  group starts recheck runtime status after connecting, and disconnect cleanup
  clears stale active flags while retaining reconnect restoration choices.
  Feature connections preserve shell inventory and canvas selection. Fresh tunnel
  starts after cancellation wait for cleanup, and keyboard pane navigation cancels
  pending reconnect focus recovery. ([87e62bb], [fa7ad8c], [9ee6ba5], [2fa623e])
- **Docker workload checks:** Fixed jq 1.6 compatibility so inventory parsing,
  bounded inspection and transfer-status handling work on hosts using that version. ([94d4f06])

## [2.37.0] - 2026-10-22

### Added

- **SSH user certificates:** Select an optional OpenSSH user certificate for a
  private key or vault-backed key, or import `CertificateFile` from SSH config.
  Validate the key pairing, signature and validity period without changing
  server host-key verification. ([91a0a73], [38628ac])
- **Vault SSH certificates:** Store a matching OpenSSH user certificate with
  an encrypted Vault SSH key. Paste or import key/certificate files, and attach,
  replace or remove certificates from credential details without re-entering
  the private key. Attachments follow existing credential sync and history;
  a host-specific certificate file takes precedence. Certificate validity is
  enforced when connecting. ([bcfe6f4], [387ddc7])
- **SSH network interface:** On Windows, Linux and macOS, choose System default,
  a specific adapter, or Ask every time under a host's Advanced settings.
  Preferences stay on this device; automatic transport recovery retains the
  selected adapter. Missing adapters or denied OS binding permissions fail
  explicitly. DNS continues to use system settings. ([91a0a73], [38628ac])

### Changed

- **Host onboarding:** Refresh the initial new-host/import selector, group
  optional naming and folder placement, and simplify credential choices.
  Expand certificates only when needed, improve adapter identification and
  error details, and prevent stale connection-test results after editing.
  ([38628ac])

### Fixed

- **Vault certificate editing:** Reject stale certificate changes after key
  rotation or sync restores, including restores that retain the same revision.
  Preserve the current key, passphrase and credential identity. ([bcfe6f4])
- **Vault file imports:** Block saving while key or certificate imports are
  pending, including overlapping imports. Preserve draft text on cancellation
  or failure and ignore late results after edits or closing the editor.
  ([387ddc7], [354db7d])
- **Folder-size cancellation:** Keep cancelled or failed inspections stopped
  across listing refreshes until Retry, a new target, or reopening Properties.
  ([a676f06])
- **Connection tests:** Ignore unrelated host status updates without losing
  pending results; run the browser-test entrypoint as compiled JavaScript.
  ([38628ac])
- **Large adapter lists:** Keep saved adapters connectable beyond the picker's
  256-entry limit, and show available adapters first. ([91a0a73])
- **Certificate selection:** Report file-picker failures without clearing the
  current certificate path. ([38628ac])

## [2.36.0] - 2026-10-20

### Added

- **Terminal mouse controls:** Choose Context menu or Pass to terminal / Paste
  from Settings or the terminal sidebar. Add optional copy-on-selection with a
  brief Copied indicator. Keep Shift + right-click and keyboard menu access.
  ([7ce3773])

### Fixed

- **Folder-size Properties:** Keep loading accessible to screen readers, remove
  redundant detail instructions and unavailable-size selection text, and prevent
  obsolete scan results or retries after closing Properties or changing folders.
  ([e12821c])

- **Terminal settings:** Separate keyboard and mouse preferences from GPU
  rendering, and remove the redundant keyboard-settings hover tooltip.
  ([7ce3773])

- **Transfer progress memory:** Reuse workspace Split/Find projections when layout
  inputs are unchanged, avoiding repeated layout allocations during transfer
  progress updates. Keep action-time targeting and capacity checks fresh.
  ([0177174])

- **Terminal output and lifecycle:** Bound queued output until the renderer has
  parsed it, preserve final output before shell completion, and ignore obsolete
  startup, metadata and output callbacks after a terminal is replaced. Keep
  cancellation responsive and prevent an input-writer failure after a recorded
  shell exit from disconnecting the whole host. ([22b5ed1])

- **Local terminal responsiveness:** Move blocking PTY writes, resize and
  teardown off async workers without holding the shared session lock during
  slow platform calls. Preserve input ordering after cancellation and prevent
  old natural-exit cleanup from removing a replacement session. ([5a0ce24])

- **Terminal tab switching:** Cancel obsolete deferred renderer work when tab
  visibility or terminal ownership changes, preventing an older background task
  from releasing the active tab's GPU renderer. Ignore stale setup completions.
  ([2b54a0d])

- **Terminal path suggestions:** Distinguish existing matches, confirmed misses
  and unavailable directory checks without reviving expired filename listings.
  Preserve POSIX casing, isolate native Windows/WSL/SSH lookup behavior and keep
  ordinary command history separate from filesystem evidence. ([f7bb076])

- **Terminal password prompts and context:** Prevent old prompt output from
  clearing hidden-input protection or resetting typed commands. Keep password
  submissions and retries out of suggestion/history inference, and recover custom
  prompts through current OSC 7 reports only after submission and password checks.
  Use observed current-session directories instead of speculative `cd` targets;
  reject stale output, CWD replies and shell-plugin probes after context changes.
  Disabled or native-suppressed suggestions bypass input inference. ([43d59da])

- **Paste collisions:** Keep existing-item collision choices available after an
  immediate same-connection paste fails. Refresh the destination listing without
  clearing the failed selection. ([d98c359])

- **File access and Copy:** Share known-access guards across menus, shortcuts,
  uploads and editors without guessing effective access from permission bits.
  Check explicitly selected SSH sources before updating the Copy clipboard;
  retain the previous clipboard after denied or inconclusive checks and ignore
  stale results. Distinguish clipboard readiness from completed transfers, keep
  Cut independent of content-read rights, and avoid recursive preflight scans.
  ([e4febfe], [70168e8])

- **Batch delete safety:** Do not replay deletions after partial or uncertain SSH
  execution or failed SFTP responses. Use the existing SFTP fallback before
  execution when a quoted delete command exceeds the exec byte budget.
  ([e4febfe])

- **SSH reconnects:** Let waiting requests reuse a completed reconnect for the
  same connection owner. Reject replaced connections and missing-session results,
  and prevent stale SFTP requests from installing or invalidating another
  connection's transport. ([65fd388])

- **Read-only editing:** Open regular POSIX files without write permission bits
  in read-only mode, disable Save and block Ctrl/Cmd+S across built-in and plugin
  editors. Explain the state in a shared access menu, retain drafts after denied
  saves and permission refreshes, and report each failed save only once. Offer
  an explicit, open-file-only **Allow save attempts** option for accounts with
  additional access; it does not change permissions or use sudo. ([d652434])

- **File deletion:** Update local Windows listings immediately after deletion and
  refresh other open panes without interrupting folder navigation. Prevent failed
  deletions from restoring stale folder contents. ([d8d6586], [69a16cb])

### Changed

- **Folder-size calculation:** Calculate only when inspecting one folder in
  Properties, with cancellation and retry controls. Remove automatic listing
  scans and their settings. Use a bounded server-side metadata scan on supported
  Linux SSH hosts, with the existing local/SFTP traversal as fallback; no file
  contents are read or server helper installed. Reuse memoized Files controls
  while results arrive. ([e12821c])

- **File transfer throughput:** Upgrade to published `russh-sftp 3.0.1` and use
  bounded read/write pipelining through the existing transfer service. Preserve
  staging, cancellation, recovery and acknowledged completion, with offline
  protocol regressions and expanded native CI coverage. ([2b17a85])

- **SSH transport:** Upgrade to the published `russh 0.64.1` package, with no
  local fork or vendored SSH source. Adapt password/encrypted-key authentication,
  RSA SHA-2 negotiation, SFTP and forwarding while preserving explicit host-key
  approval and agent-forwarding consent. Raise the `bytes` minimum to `1.11.1`
  for the upstream security fix. ([67c532b])

- **Maintenance:** Clarify shortcut, settings and terminal code comments without
  changing runtime behavior. ([ac067a6])

- **File operations and feedback:** Close accepted collision dialogs without
  blocking browsing, continue Keep Both batches after individual failures, and
  preserve dotfile names and dotted parent paths. Keep partial cut selections
  accurate and refresh open destination panes at their current paths. Consolidate
  batch errors and remove routine start, success and cancellation toasts; automatic
  focus restoration stays quiet while keyboard navigation remains visible.
  ([822c8c9], [1842b93], [d4469ff])

- **Files interface:** Use compact navigation and folder-summary rows, separate New
  and Upload menus, one View menu, and direct List/Grid controls. Keep selection
  feedback in place and distinguish empty, hidden-only, filtered and failed
  listings with Clear filter or Retry. Preserve existing file operations, editor
  ownership, virtualized listings and saved preferences. ([6f0bf22], [90d9ea5])

- **Responsive Files layout:** Align list headings, rows, grid and actions to
  shared gutters. Give filenames more room while keeping Size and Modified
  compact; optional Type/Owner columns remain sortable when hidden. Preserve
  short extensions and icon zoom preferences, use readable list/Places artwork,
  and place Pins before Recent. Show wide Places by default only when no explicit
  visibility preference exists. ([a356400], [6f0bf22])

- **Folder navigation:** Keep breadcrumbs visible while filtering, fold parent
  folders into a keyboard-accessible menu, and offer on-demand sibling choices.
  Add debounced folder suggestions during path editing, click/Tab completion,
  arrow selection and Enter navigation, with bounded results, retry and stale-reply
  protection. Preserve literal folder-name spaces, manual entry, history and
  cancellation without changing native path identity. ([1bcfd30], [28ae8ee])

- **Files selection and focus:** Share checkbox-style selection across list and
  grid, with modifier-free toggles that never navigate. Use the theme accent and
  contrasting ticks, retaining forced-colors support and distinct keyboard focus.
  Total loaded regular-file sizes without implying recursive folder sizes.
  Keep same-host panes isolated and rubber-band selection separate from browser
  text selection, while preserving native Properties text copy. Automatic Files
  activation stays visually quiet without losing keyboard shortcuts.
  ([6ab62e4], [a356400], [6f0bf22])

- **Sidebars and Properties:** Share native width-transition coordination across
  main/tools sidebars and nested Files drawers. Keep drawer contents stable and
  scrolling independent, wrap fixed grid tracks directly without per-file
  animations, and preserve the viewed file during reflow. Retain direct pointer
  resizing, reduced motion and pane-local ownership. Use inline Properties when
  space permits and shared dialogs otherwise; dismiss transient dialogs when
  Files becomes inactive without stealing focus or losing inline inspector state.
  ([5bed17b], [6f0bf22])

- **Shared popups:** Keep menu trigger clicks within their dismissal boundary,
  expose submenu semantics in context menus, and prevent noninteractive tooltip
  wrappers from blocking controls. Allow inactive owners to suppress modal focus
  restoration; existing callers retain the default behavior. ([c44431b])

### Added

- **Folder sizes:** Calculate logical regular-file bytes for one local or SSH
  folder when opened in Properties, with cancellation and explicit retry after
  failure or cancellation. Bound work by concurrency, entry, depth, time and
  memory budgets; label incomplete totals and explain limits through the info
  control. Browsing does not start scans; automatic folder-size settings and
  recursive selection totals are not included. No file contents are read; links
  are skipped and results are not allocated disk usage or a snapshot.
  ([99856dd], [2b1d77d], [e12821c])

- **Extended permission controls:** Edit ordinary modes for supported local Linux
  files and folders using qualified Linux 6.6+ filesystem support. On Windows,
  open OS-owned Properties/Security from Files Properties or the editor access
  menu. Keep drafts intact and require a fresh check after the Windows handoff;
  opening settings does not change permissions or save content.
  ([e4febfe], [70168e8])

- **SSH administrator permission review:** Offer explicit, single-item sudo
  permission edits on compatible Linux 6.6+ servers with existing
  `/usr/bin/python3` and authorized sudo policy, without installing a server
  helper. Review the SSH host filesystem path separately from any SFTP path
  mapping. Passwords remain transient; no root SFTP session, automatic elevation
  or recursive permission changes are introduced. ([e4febfe], [70168e8])

- **File permissions:** View full modes and numeric owner/group IDs in Properties
  and edit a selected POSIX SFTP item's ordinary read/write/execute permissions
  with explicit Apply and Discard controls. Check fresh metadata and connection
  identity, preserve special bits, and verify the resulting mode without automatic
  write retries or elevation. Support detected Unix and distro identifiers without
  a fixed allowlist; missing OS metadata stays unknown. Windows exposes read-only
  attributes, not a POSIX permission editor. ([65fd388], [d652434])

- **Safer regular-file copies:** Copy into a separate temporary file before
  publishing the result, keeping an existing destination unchanged during copying.
  Bound concurrent transfers and attempt temporary-file cleanup after confirmed
  cancellation. Retain recovery details when the outcome is uncertain. These
  staging guarantees do not cover moves or archives.
  ([bfb9231], [822c8c9], [d4469ff])

- **Staged folder copies:** Extend the same transfer service to copy complete
  folders into temporary siblings before replacing an existing folder. Keep the
  original available during copying, check nested contents before publication,
  and clean owned temporary trees after confirmed cancellation. Reuse existing
  progress, recovery and history controls; folder replacement is not merging.
  ([241b0d4], [5bdc13e])

- **Combine folders:** Offer a separate folder-conflict choice that adds incoming
  items and replaces matching files while keeping destination-only items. Reuse
  staged publication and one transfer/recovery owner, report partial completion
  on interruption, and share the same conflict choices with Copy to Server.
  Keep whole-folder replacement explicitly labelled **Replace folder**.
  ([aee7155], [2e7e674], [11d005e])

- **Transfer recovery:** Restore active transfers after a UI reload and unresolved
  recovery details after an app restart, without automatically resuming interrupted
  copies. Offer read-only inspection and guarded temporary-copy cleanup. Every
  finished entry retains the existing × clear action; cleared history stays hidden
  without deleting recovery files. ([bfb9231], [822c8c9], [d32d8bc], [d4469ff])

- **Bundled Material icons:** Add an optional offline Material Icon Theme choice
  with 65 unchanged, attributed MIT-licensed assets and programming-language and
  special-folder mappings. Reuse one renderer for Files, Places and Properties
  without replacing existing defaults or saved icon selections.
  ([de93c92], [a8e470a])

- **Declarative icon packs:** Register built-in choices through the existing plugin
  lifecycle and derive enabled picker choices from that registry. Add versioned
  community mappings, bounded static-SVG validation and plugin API 2.2 compatibility
  gates through normal review, activation and rollback paths. Preserve legacy
  packs and saved selections on fallback. Bound unused renderer cache entries and
  ignore late results from released requests. Packaged-host release testing and
  SDK publication remain separate steps. ([7c7c5db], [a8e470a])

## [2.35.1] - 2026-10-14

This release combines the unpublished 2.35.0 draft with the activity-bar default change.

### Added

- **Global navigation:** Use the configurable left/right activity bar for Hosts,
  Host workspace, Public URLs, global Port Forwarding, Snippets, Command Palette,
  Vaults and plugin management. Reorder items with shared pointer dragging or
  contextual/keyboard actions and hide/reveal entries. Icon-only navigation uses
  themed tooltips with configured shortcut hints.
  Settings and Profile stay at the bottom, moving to the title bar when hidden.
  Host-bound plugin panes stay in their host workspace; global plugin views are
  deferred rather than granting host plugins global authority. ([c06c5f9])

- **Opt-in workspace navigation:** Move the pane tab strip into the existing,
  resizable left/right sidebar using its grip, context menu or Layout & Navigation settings.
  Show a workspace icon with the selected host's badge only while docked. Hosts,
  Plugins and workspace tabs share one panel; returning to Current position restores
  the horizontal strip without duplicating tabs or restarting pane resources.
  ([c06c5f9], [2963282])

- **Theme JSON import/export:** Export the current app palette and supported global
  element-color overrides from Appearance. Edit the versioned JSON file, validate it,
  and preview a sample workspace before explicitly applying. Invalid files never alter
  the app; low text contrast shows a warning. Apply saves the imported palette and
  element overrides together, preserving host themes, typography, transparency,
  layout and connections. Keep one reusable imported palette without editing built-ins.
  Version 1 accepts opaque six-digit hex colors only, not arbitrary CSS, images,
  gradients or executable plugins. Theme/accent save guards protect against stale
  requests and late failures overwriting an import. ([930ac9f], [ff68187])

- **Element colors:** Add validated semantic overrides and an Appearance editor
  with explicit Apply, individual/area/all resets, retained drafts after failed
  saves and advisory contrast previews. Unset colors inherit the selected theme.
  Scope colors to host chrome and neutral controls; retain dialog, error and focus
  styling. Repaint existing terminals without restarting sessions; connection
  color presets still take precedence. Reuse guarded preference storage with toolbar
  and status settings, including safe retries after uncertain save results.
  Replace the native color dialog and nested role dropdown with area-based role
  swatches and a reusable Zync picker: full-spectrum hue, saturation/brightness,
  HEX/RGB entry, theme swatches and before/draft previews. Keep explicit per-color
  Apply and existing reset/save guards. Preview colors in a lightweight sample
  workspace with host/navigation chrome, active tabs, terminal cursor/selection,
  split headers and file-list controls, without mounting live sessions or changing
  the opaque-color storage contract. ([2d5cd09], [194f3cc], [df363b4], [125df46])

- **Toolbar and status customization:** Show or hide optional registered controls
  and reset each area independently, without action-reordering controls or dragging.
  Keep connection status, recovery and required indicators available; retain existing
  command handlers and notification placement. Save changes with acknowledgement,
  future-format protection and retryable errors through a shared settings editor.
  Right-click the toolbar or status bar to jump to its settings section; keep
  toolbar recovery in the empty pane-strip menu when all optional actions are hidden.
  Use themed diagnostics tooltips, explain grouped controls and session
  tools, and remove obsolete saved-layout help text.
  Include checked visibility rows directly in both context menus, with hidden
  actions available for recovery. Omit protected indicators from the visibility
  menus rather than presenting disabled choices; their status-bar behavior is unchanged.
  Settings lists only configurable actions using the same full-row switches as
  navigation, with one note instead of separate non-editable status rows.
  ([28306b2], [c7edbd9])

- **Workspace tab customization:** Add display-only names with reset, Unicode
  validation in a name-only Rename dialog (F2). Right-click a main tab for
  Pin/Unpin, Appearance and guarded Close; keyboard opening uses Shift+F10 or
  the context-menu key, without an extra three-dot button. Remaining strip Close/
  Disconnect controls share a theme-based gradient fade instead of a solid patch.
  Soften and shorten the fade, align equal-size icons and fade only the trailing
  label while controls are revealed, without a permanent blank tail or resizing
  on hover. Compact tabs retain icon clearance; always-visible Close alone
  reserves its own slot.
  Drag remains the primary ordering
  gesture, with Alt+Shift+Left/Right for keyboard reordering and no Arrange
  submenu on main tabs. Keep host names,
  canonical feature titles, connection IDs and running content unchanged.
  ([8bc3ecc], [740c8a5])

- **Pane display names:** Rename individual terminal, built-in and plugin panes
  from tab/header context menus or F2. Labels follow the same content
  instance through layout changes and can be reset without renaming its resource.
  ([1cac232], [b1f5608])

- **Pane pins and ordering:** Pin individual content instances and move them within
  pinned/unpinned groups by dragging tabs, with keyboard alternatives under Arrange.
  Remove the extra Workspace contents button and inventory modal; share Rename,
  Pin/Unpin, Hide and Move to actions through contextual menus. Mixed tab order follows these
  preferences without reordering resource hosts; resetting order keeps names and pins.
  ([1cac232], [b1f5608])

- **Pane visibility:** Hide or show individual panes and recover all hidden panes
  from tab-bar context menus or the Show hidden panes command without closing sessions. Hidden panes keep their saved
  split positions and count toward the existing four-pane limit. ([b1f5608], [2963282])

- **Main-tab pins:** Pin workspace tabs and reorder inside pinned/unpinned groups
  without changing running content or explicit close/disconnect actions.
  ([740c8a5])

- **Main-tab appearance:** Customize built-in icons, optional accent markers and
  legacy close-button overrides from a compact appearance-only editor. Set the
  app-wide close-button default in Settings → Appearance; per-tab overrides
  appear directly in the editor and take precedence. Keep a guarded Close tab
  action in the context menu when its strip button is hidden. Apply decorations consistently
  to tabs and drag previews without replacing running content. Preserve preferences
  across pin edits, migrate old pin-only metadata and keep a separate recovery copy.
  Existing default rendering is unchanged; obsolete all-in-one customization
  controls are removed. Menu/rename/appearance focus and inheritance regressions
  replace tests for the old dialog. ([8bc3ecc], [740c8a5])

- **Pane docking controls:** Choose supported sidebar, bottom-panel or workspace
  locations from pane context menus. Reset just that connection's docking locations
  and sizes while retaining names, pins, hidden state and running content. Failed
  moves report an inline error; unsupported saved formats remain protected.
  ([2963282])

- **Empty-region docking:** Drag existing content into an empty sidebar or bottom
  panel, or return it to the workspace, using visible destination guides. Recheck
  source identity, capacity and target on release without reopening content;
  keyboard users can use the same location choices in pane context menus.
  ([7f76bde], [2963282])

- **Pane maximize/restore:** Temporarily expand a terminal, built-in or plugin pane
  from its shared header or the configurable “Toggle maximized pane” command.
  Restore the existing split and dock geometry without moving retained content
  hosts, closing siblings or saving a replacement layout. ([e84221b], [567989d])

- **Drag panes back to tabs:** Drag a grouped pane header onto its host's pane-tab
  strip to return that exact pane as a separate tab at the insertion marker.
  Reuse guarded unsplit behavior for shells, features and plugins, with atomic
  layout/order updates, pin boundaries and cancellation. Keep sessions and
  content identity intact; horizontal and sidebar tab strips share the gesture.
  Drops over the + button or trailing space append the pane without opening the
  tab menu; workspace action buttons remain outside the drop area. ([7f76bde], [2963282])

- **Hybrid terminal shortcuts:** Expand catalog-driven terminal reservations to
  navigation, tab, pane and view commands without changing existing preferences.
  Settings adds per-command availability, an opt-in recommended preset, search,
  scoped conflict checks, visible fixed aliases and Remove/Reset. Empty bindings
  disable primary and alternate keys consistently across routing, File Manager,
  plugin chrome and hints. Keep text fields, composition/AltGraph and shell input
  protected; shared save controls lock pending writes and report rollback errors.
  Shortcut recording cancels on Escape or focus loss; directional pane focus
  requires an arrow key. No process detection, extra global router or SSH polling.
  ([338c397], [5fde763], [acd9f33])

- **Terminal-accessible shortcut alternatives:** Add independently editable and
  reservable alternatives for Hosts/sidebar, palette, AI and navigation sections.
  Ctrl+B toggles Hosts with the navigation bar visible, or the remembered sidebar
  when hidden; Ctrl+Shift+B shares that action without reserving shell Ctrl+B.
  Expand the recommended preset, make host-feature shortcuts editable, show
  alternatives in shared hints, and retain existing saved keyboard preferences.
  Fresh installations save the recommended preset once. Existing profiles gain
  secondary reservations automatically, without a preset click; versioned adoption
  preserves later opt-outs and custom primary bindings. Saved custom chords take
  priority over conflicting defaults, including terminal pass-through for an
  unreserved custom key. Inactive defaults remain visible and configurable;
  resetting or removing their custom blocker reactivates them automatically.
  Routing, hints, File Manager and plugin chrome share this resolution rule.
  ([338c397], [5fde763])

- **Shortcut editor quick access:** Profile → Keyboard shortcuts now offers
  “View & edit shortcuts…” in a modal using the same searchable Settings editor,
  recording, primary/secondary bindings, conflict checks and terminal reservations.
  Escape cancels shortcut recording without dismissing its containing dialog.
  Binding writes are serialized with shared pending state across editor reopenings;
  failed saves restore the settled baseline. Recording retains keyboard focus
  during saving, and Remove clarifies that independent bindings are preserved.
  ([e4ed903])

- **Dock-aware workspace commands:** Toolbar Split and Find now follow the
  visible focused dock instead of the selected center tab. Disconnected plugin
  panels use renderer-owned focus and visibility for reconnect interaction.
  ([2963282], [567989d])

- **Custom theme sync safety:** Keep imported theme documents and their `custom`
  selector device-local on upload and restore, including older sync records.
  Other allowlisted settings still merge normally. Correct shortcut documentation
  for recommended defaults, automatic secondary reservations and editable host keys.
  ([0f28ce5])

- **Dock return focus and header tooltips:** Coordinate context-menu dismissal
  and dock-return focus in one post-commit path, so removing a standalone header
  focuses the returned pane's own tab instead of the first tab. Preserve outside
  focus and discard consumed requests. Maximize, Restore and Close now use Zync
  tooltips on their existing named buttons, without native tooltip duplication.
  ([8bc3ecc], [2963282])

- **Docked-tab focus and drop clarity:** Selecting a docked shell, plugin or
  entirely docked group focuses its existing pane without replacing the selected
  center canvas. Keep neighboring panes and retained resources intact. Shared
  drag previews distinguish a tab-group split from a persistent side/bottom dock.
  ([7f76bde], [2963282])

- **Theme save and preview consistency:** Serialize theme, accent, import and
  element-color writes in one acknowledged queue, so rapid failed saves cannot
  restore an unsaved intermediate theme. Share Unicode theme-name normalization
  with native validation. Nested theme dialogs consume Escape without closing
  Settings, including while Apply is pending. Preview every supported interface
  area and warn about low contrast in pane headers, active tabs, navigation hover
  and terminal selection. Use Zync's color picker for custom accents with explicit
  Apply, and attach keyboard tooltip descriptions to enabled action buttons.
  ([4f3ea03], [125df46], [ff68187])

- **Customization regression coverage:** Add browser fixtures for docking,
  maximization, pane drag-back, content menus and workspace presentation, plus
  a projection benchmark and final test-harness registration. ([d3cf693], [2e9c615])

- **Docking feedback and recovery:** Mark docked pane tabs with shared location
  icons and Zync tooltips explaining persistent visibility. Highlight the focused
  dock without replacing center-tab selection. Return an existing pane to tabs
  from its shared header or context menu, preserving content and recovering
  keyboard focus through the guarded, kind-agnostic release action. ([8bc3ecc], [2963282])

- **Theme customization clarity:** Move Theme files to the bottom of Appearance.
  Add a grouped, read-only theme-key reference and copyable elements example using
  the editor/validator catalogs. Keep exports limited to actual saved overrides
  so inherited colors remain flexible. Show complete wrapping color-action labels
  with Zync tooltips explaining Apply and per-color/area/all resets. ([125df46], [ff68187])

- **Navigation context menu:** Show registered destinations as checked visibility
  options with current shortcut hints, plus left/right placement and hide/reset
  actions. Keep Settings/Profile protected and reuse confirmed preference saves.
  Right-click no longer auto-focuses a row; keyboard opening and menu arrow keys
  retain visible focus through shared menu navigation. ([c06c5f9], [8e2cd22])

- **Icon-only global navigation:** Remove the name-display toggle, use Zync's
  themed tooltips with current shortcut hints, and add configurable shortcuts for
  Hosts, workspace, Public URLs, global forwarding, Snippets, Vaults, Plugins and
  Profile. Clicking and keyboard navigation share the same destination actions;
  terminal-first routing and existing host-feature shortcuts remain unchanged.
  ([c06c5f9], [338c397])

- **Multiline controls:** Add a reusable, accessible textarea with shared focus,
  validation and theme styling; extend the control gallery and regression coverage.
  ([654a8d7])

- **Shared state messages:** Add reusable wrapping empty, error and result styling
  with explicit focus behavior. ([654a8d7])

- **Workspace commands:** Discover tab customization, Show hidden panes and Show
  all panes in the command palette, with optional user-configured shortcuts.
  ([c7edbd9], [5fde763])

- **Movable host navigation:** Keep the host's existing Shell/Files/plugin tab
  strip in its current position or place that same inventory on the left/right.
  Main host tabs, pane layouts and running content remain unchanged. Shared drag
  geometry supports both axes; navigation saves publish after acknowledgement,
  preserve unknown formats and migrate older mixed navigation only on an edit.
  ([c06c5f9], [2963282])

- **Docking lifecycle groundwork:** Add geometry-only region allocation and a
  development fixture covering retained iframe state, focus, visibility and close
  behavior. Docking controls remain under development. ([e84221b], [567989d])

- **Docking recovery groundwork:** Validate bounded allocation metadata during
  session save/restore, preserve unsupported formats and secure a separate original
  session recovery copy before first use. Docking controls remain under development.
  ([75a2b87])

- **Docking capacity safeguards:** Reserve docked panes before creating or splitting
  content, without leaving refused shells or file listings behind. Open Files beside
  a shell navigates the accepted Files instance instead of the default listing.
  ([b1f5608], [5d825c3])

- **Docking renderer and focus:** Allocate saved connection-wide docks through the
  existing retained hosts, preserve center selection while focusing a dock, and
  navigate visible regions with directional shortcuts. Known invalid allocations
  offer a metadata-only reset; unknown formats remain protected. ([567989d])

- **Dock region resizing:** Resize occupied sidebars and the bottom panel with
  pointer, wheel or keyboard controls; reset each region's size or cancel a draft.
  Coalesce previews and save only accepted size changes without remounting content.
  ([7f76bde])

- **Docking action consistency:** Address split, close and edge-drop targets by
  stable content identity and dividers by their canonical owner. Docked duplicates
  stay in their region; moving into a dock preserves center selection. Refused
  actions leave resources unchanged, and guarded closes remove only disposed
  allocation metadata. Closing a shell pane retains its existing tab/session.
  ([b1f5608], [2963282])

- **Docked reconnect and ungroup:** Give a visible docked shell the first reconnect
  channel even beside Files or plugins. Ungroup addresses the exact resource and
  returns it to its own tab without recreating its content, retaining names/pins
  and unrelated saved placements. Hidden, stale and protected requests are refused.
  ([b1f5608], [567989d])

- **Shared switches:** Add compact and labeled switches with native keyboard
  activation, accessible descriptions, shared theme tokens and track-relative
  thumb geometry. Existing settings callbacks continue to own persistence.
  ([c502279])

- **Switch and navigation coverage:** Add ten component/navigation contract tests
  and expand the development control gallery to 94 checks, including scaled switch
  geometry, grouped-row alignment and Settings tab semantics. ([b6cbb16])

- **Shared UI regression coverage:** Add control and surface contract tests plus
  development-only light/dark galleries for buttons, inputs, dropdowns, menus and
  dialogs. These fixtures are not production app routes. ([3039d68])

- **Panel and action primitives:** Add reusable panel headers, named icon buttons
  and wrapping action groups with shared sizing tokens and native Tab navigation.
  ([829aa77])

- **Header and action coverage:** Add six component contract tests and extend the
  control gallery with narrow-header, loading-action and form-safety checks.
  ([fe2da58])

- **Sidebar/navigation regression coverage:** Promote the four audit TODOs to
  passing regression checks. Cover hidden-bar destinations, refused visibility
  saves, malformed placement values and late failures after rapid navigation,
  settings reloads or strip placement changes. ([28306b2], [c06c5f9])

- **Sidebar navigation boundaries:** Keep Vaults/Plugins shortcuts working when
  the icon rail is hidden. Restore transient selection on refused visibility saves
  without undoing newer navigation or reloads; buttons, sidebar shortcut and
  small-screen backdrop share the same visibility action. Reject non-string strip
  placement values consistently with native validation, preserving malformed data
  read-only rather than making it editable through string coercion. ([28306b2], [c06c5f9])

- **Sidebar navigation toggles:** Pressing the selected Hosts, Vaults, Plugins or
  docked Host workspace button again closes its sidebar. Pressing it while closed
  reopens it; selecting another sidebar destination switches sections. Buttons
  and shortcuts share this action without changing host sessions or saved width.
  ([28306b2], [c06c5f9])

- **Plugins navigation:** Show searchable Installed and Marketplace views in the
  sidebar without automatically opening Settings. Add compact plugin menus for
  details, enable/disable, reviewed updates, retry and confirmed uninstall; share
  the existing management controller and permission review. Group app-owned
  themes under Zync Built-in Themes with a shared, Worker-independent theme picker.
  Keep Developer options behind the explicit Plugin settings action. ([a2261b6], [db959c9])

- **Pane metadata safety:** Refuse presentation edits while sessions are loading,
  restoring or protected from persistence, including resets and close cleanup.
  ([b1f5608])

- **Single docked panes:** Ungroup a single-pane dock back to its existing tab
  without rebuilding the canvas or restarting terminal/plugin content.
  ([b1f5608], [2963282])

- **Workspace recovery message:** Show all-hidden recovery only when every
  canonical canvas is hidden, not while a docked or unselected pane remains visible.
  ([2963282])

- **Main-tab metadata safety:** Guard customization during session restore and
  preserve a separate original-session recovery copy before saving the first pin.
  ([75a2b87], [b1f5608])

- **Navigation save safety:** Preserve unsupported preference formats, serialize
  rapid edits and keep a failed save from replacing newer reloaded settings.
  ([28306b2], [4f3ea03])

- **Split close target:** Address the visible pane when a split's remembered focus
  points to hidden content. ([b1f5608])

- **Hidden-pane routing:** Keep focus, split and docking targets on visible content,
  prevent implicit commands reaching user-hidden shells, and skip reconnect waits
  for terminals that will not render. Feature tabs now derive from live panes so
  later updates cannot recreate a pane closed from its header. ([b1f5608], [2963282])

- **Plugin pane identity:** Preserve the selected plugin instance when switching
  canvases or unsplitting, and give supported duplicates independent identities.
  Respect single-instance declarations without blocking moves of existing panes.
  ([e84221b], [b1f5608])

- **Pane metadata recovery:** Keep aliases separate from live session inventory and
  preserve unsupported future presentation formats instead of overwriting them.
  Preserve an original-session recovery copy before upgrading saved pane preferences.
  ([1cac232], [75a2b87])

### Changed

- **Activity-bar default:** Show global side navigation when no navigation preference
  has been saved. Preserve existing visible/hidden choices, including older supported
  settings; keep unsupported preferences read-only with a hidden fallback. Reset
  navigation restores the visible default. Host workspace tab-strip sidebar placement
  remains opt-in, and no load-time preference rewrite is introduced. ([905f8eb])

- **Consistent tab add buttons:** Main and pane strips share one themed add-button
  component, with matching size, icon weight, hover/menu states and Zync tooltips.
  Remove the pane trigger's extra boxed background; preserve both menus' existing
  actions, placement, focus recovery and drag/drop handling. ([8bc3ecc], [740c8a5])

- **Grouped-tab labels:** Keep the existing member icons and use a middle dot
  between two pane names, without a redundant count badge. Larger groups show
  the first name and visible-pane count in one label. Drag previews share that
  label; Zync tooltips retain every visible name and hidden-member counts.
  ([8bc3ecc], [2963282])

- **Settings organization:** Keep themes, interface typography, compact mode and
  element colors in Appearance. Group navigation, pane-tab placement, main-tab
  close buttons, workspace toolbar and status-bar controls in Layout & Navigation.
  Move terminal fonts, cursor, opacity and transparency directly into Terminal,
  with one link to the shared Appearance color editor. Update contextual settings
  shortcuts without changing saved preference keys or reset/save behavior.
  ([ff68187])

- **Grouped pane tabs:** Replace generic Split-number labels with visible member
  names, readable resource icons in one shared frame and a compact pane count. Share the group treatment
  with drag previews; expose all visible names and hidden counts accessibly, while
  preserving canonical grouping, pinning and whole-group close behavior.
  Larger groups use the first member name with one explicit “N panes” badge,
  avoiding a redundant +N suffix.
  Center group-tab items with consistent gaps, a fixed-size close slot and bounded
  long labels; share compact row geometry with the drag preview.
  Explicitly label group close as closing all members, including hidden panes.
  ([8bc3ecc], [2963282])

- **Pane-tab accessibility and recovery:** Share native selection buttons across
  shell, feature, plugin and grouped tabs, with selected-state announcements and
  separate close controls. Preserve pointer dragging, F2, contextual menus and focus
  restoration. If a hidden pane is shown but selection fails, report partial success
  instead of incorrectly claiming its visibility remained unchanged.
  When a menu hides its pane tab, recover keyboard focus to a surviving selection
  button, or the empty strip if no tabs remain, without activating or closing panes.
  ([8bc3ecc], [2963282])

- **Shared tab dragging:** Host tabs and pane tabs now use one pointer controller,
  inert preview and sorting animation, with overflow edge scrolling and common
  cancellation/cleanup. Keep close actions out of drag previews, preserve pinned
  groups and revalidate live identities on drop. Host reordering and pane docking
  retain their separate guarded actions without moving running resource hosts.
  ([b72eaae], [7f76bde])

- **Acknowledged workspace saving:** Report explicit session-save outcomes to
  layout actions, preserve a rapid change-and-undo while writes are pending, and
  invalidate the save cache after uncertain write results. Unknown snapshot
  envelopes remain protected rather than clearing the persistence guard.
  ([b1f5608], [75a2b87])

- **Portable workspace recovery copies:** Publish complete pre-upgrade snapshots
  without overwriting the first copy, using platform no-overwrite operations instead
  of requiring hard links. Invalid destinations still stop migration safely.
  ([75a2b87])

- **Atomic split launches:** Insert a requested shell directly beside the exact
  pane, keeping its dock placement and center selection without a temporary shell
  tab. Open Files here retains its target across directory lookups and loads only
  the accepted new listing. Feature-only moves retain the remembered shell.
  ([b1f5608], [5d825c3])

- **Exact Files-to-terminal launches:** Open a new or synced shell beside the
  addressed Files instance, including docked panes. New split shells publish
  atomically; reused shells move only after layout validation and are rechecked
  around directory navigation. Concurrent requests reuse the enrolled synced
  shell, and stale or hidden sessions are not replaced or navigated. ([5d825c3])

- **Workspace rendering:** Reuse validated, unchanged docking preferences during
  allocation updates instead of revalidating every workspace's metadata on each
  focus or tab change. Actions and saves still validate fresh state. ([567989d])

- **Settings consistency:** Use shared inputs, buttons and wrapping action rows
  in AI, Feedback, File Manager, typography and settings.json controls while
  retaining existing save, consent and validation behavior. ([ff68187], [e3a0783])

- **Workspace view contracts:** Compose validated, bounded built-in/plugin view
  metadata separately from live content. Keep plugin instances distinct in the tab
  inventory and retain installed labels while plugin workers reload. ([e84221b], [2963282])

- **Settings and connection controls:** Adopt shared switches and action groups in
  General Settings, plus named icon buttons and wrapping footer actions in Add
  Connection. Existing save, test and confirmation handlers are retained.
  ([4a679a5])

- **Consistent shared controls:** Centralize control sizing, typography, focus,
  disabled states and theme colors for buttons and inputs while preserving native
  form behavior and caller styling overrides. ([c1057ee])

- **Consistent popup surfaces:** Align shared selects, menus and dialogs with
  reusable surface tokens, clearer labels and reduced-motion support. Existing
  placement and protected-dialog dismissal rules are retained. ([c23b6fe])

- **Settings and Snippets headers:** Adopt shared panel headers and a named Settings
  close action. Keep snippet copy/edit/delete actions visible without hovering and
  allow their row to wrap in narrow panes, preserving existing action handlers.
  ([5e525a1])

- **Hosts sidebar resize cost:** Size the shared sidebar content wrapper directly
  instead of updating an inherited width variable across every host row. Reduce
  per-frame style/layout work for large host lists; retain the same sizing contract
  for navigation and AI, without changing sessions or host actions. ([c426235])

- **Shared sidebar resizing:** Primary navigation and AI now reuse one sidebar
  shell and resize controller. Paint live widths without per-frame React updates,
  preserve the grab offset and subpixel motion, and save whole pixels once on
  release. Share mirrored keyboard resizing and defer restoring transitions until
  the final width is painted; keep each panel's content, limits and storage separate.
  ([c426235])

- **Tab switching:** Remove stale entry-animation classes and broad tab-body
  transitions from global and host workspace tabs. Selection only changes
  visibility; retain visited content and first-open loading boundaries. This
  cleanup does not claim to resolve unmeasured rendering or native-loading delays.
  ([2963282])

- **Navigation focus and tooltips:** Share a thinner, inset keyboard-focus ring
  across activity-bar and sidebar controls so it cannot overflow or be clipped.
  Use Zync's themed tooltips for host Edit/Disconnect/status, section Create,
  split sidebar actions and provider refresh instead of native browser titles.
  ([f7827ea], [c06c5f9])

- **Popup positioning:** Open shared toolbar/profile dropdowns instantly at their
  trigger without animating viewport placement from an edge of the window.
  ([8e2cd22])

- **Host-tab drops:** Restore whole-slot sorting so adjacent forward/backward drops
  do not snap back on the near/far half of a tab. Accept drops across the strip's
  full height, including padding; share target geometry between preview and drop
  while preserving pane insertion, pin boundaries and live-session guards.
  ([b72eaae])

- **Pane drag feedback:** Share the host-tab preview (icon and title, without a close symbol),
  keep the grabbed point under the cursor, and animate neighbouring tab chrome into
  its proposed position. Use one visual update per animation frame, dim the source,
  hide docking hints during tab
  reordering, and soften destination hints/previews without bright borders. Preserve
  final-drop validation, cancellation and retained pane resources. ([b72eaae], [7f76bde])

- Keep the workspace content-tab bar out of native window dragging so right-clicking
  its empty area opens pane recovery actions instead of the Windows system menu.
  Window dragging remains on the top title bar; tab reordering and docking are unchanged.
  ([2963282])

- **Customization menus:** Float tab icon/close-button, navigation-position and
  element-color selectors outside scrolling surfaces so narrow layouts do not
  clip their options. Keep nested Escape dismissal and focus restoration intact.
  ([8e2cd22], [8bc3ecc], [ff68187])

- **Open Files here guidance:** Distinguish a missing split destination from a
  pane-capacity refusal, without loading files or changing resources in either case.
  ([5d825c3])

- **Mixed-pane shortcuts:** Split and focus the selected visible workspace canvas,
  including feature/plugin groups, while preserving input ownership and pane limits.
  A directional focus action now repairs a hidden origin and reaches its visible
  neighbor in the same keystroke. ([5fde763])

- **Settings dependency isolation:** Keep idle-terminal defaults and normalization
  independent of terminal scheduling, avoiding a settings/store initialization cycle.
  ([09253a0])

- **Settings switch alignment:** Give boxed, plain and nested Terminal settings
  rows a consistent gutter; use the same grouping for Compact Mode. ([c502279])

- **Settings keyboard navigation:** Scope Up/Down and Home/End to the vertical
  section list, with Enter/Space activation and one Tab stop. Separate settings.json
  from the section tabs, link tabs to their panel, and exclude inactive tabs from
  dialog focus wrapping. Arrow keys elsewhere no longer switch sections.
  ([3a47a70])

### Fixed

- **Shell-tab close isolation:** Closing a shell no longer removes unrelated
  single-pane feature or plugin tabs. Keep neighboring canvases and their
  presentation metadata intact; existing explicit group-close behavior remains.
  ([b1f5608])

- **Pane resize alignment:** Update retained pane allocations during resize-observer
  delivery instead of delaying another animation frame. Keep neighbouring panes
  aligned with sidebar resizing without remounting content or changing sessions.
  ([c426235])

- **Sidebar width saving:** Round fractional resize measurements to whole pixels
  on both sidebar edges so increasing or decreasing width does not fail native
  settings validation. ([c426235])

- **Short dropdown placement:** Keep portaled menus beside their actual trigger,
  including short menus opening upward and selectors inside scrolling dialogs.
  ([8e2cd22])

- **Dialog focus:** Preserve valid focus already established inside a dialog while
  its initial portal-focus step is pending. ([8e2cd22])

- **Workspace content retention:** Reordering main tabs preserves mounted content
  order, preventing retained plugin iframes from reloading during tab movement.
  ([567989d], [740c8a5])

- **Session recovery:** Restore feature/plugin-only layouts and refuse overwriting
  unsupported future session files.
  Serialize native saves and suppress pre-restore/stale writes; release notes open
  only after workspace restoration has completed. ([75a2b87], [b1f5608])

- **Visible dialog focus targets:** Skip hidden, disabled and inert controls when
  acquiring or wrapping focus. Verify initial focus succeeds and fall back to the
  dialog when no eligible control exists; add hidden/empty-control fixtures.
  ([56fc544])

- **Dialog focus restoration:** Capture the opener before auto-focused portal
  content mounts, so dismissal returns focus to the correct control. Add an
  auto-focus regression fixture to the overlay gallery. ([2ac5078])

- **Dialog initial focus:** Wait for portal content to mount before moving keyboard
  focus into a dialog, and restore its opener on dismissal. ([c23b6fe])

- **Accessible input errors:** Associate validation messages with their inputs
  without losing caller-provided descriptions; expose loading buttons as busy.
  ([c1057ee])

## [2.34.1] - 2026-10-05

### Changed

- **Global keyboard shortcut control:** Move the Terminal first / Zync first
  selector from the sidebar footer to a flyout below Settings in the profile
  menu. The choice applies to all terminals; detailed exceptions remain in
  Settings → Shortcuts. ([025d573])

### Fixed

- **Submenu dismissal:** Keep the parent context menu open when Escape closes
  an expanded submenu, including when its trigger has focus. Share flyout
  positioning and keyboard navigation across context and profile menus.
  ([025d573])

## [2.34.0] - 2026-10-05

### Added

- **Terminal shortcut control:** Share the same shortcut priority control across
  the sidebar, terminal quick settings and Settings. Keep command palette
  (Ctrl/Cmd+Shift+P) and Snippets (Ctrl+Shift+S) available in terminal-first mode;
  select or disable app exceptions in Settings → Shortcuts. Existing app-first
  choices are preserved. ([133fcff])
- **Clear shortcut modes:** Choose **Terminal first** (recommended) or **Zync first**
  from a themed, keyboard-accessible dropdown that avoids panel clipping, with
  app exceptions under **Customize terminal-first shortcuts**. ([133fcff])
- **Pause suggestions:** Temporarily pause Zync suggestions for an individual
  terminal from its context menu. ([077ede6])
- **Terminal Find button:** Add a small search icon beside the split controls to
  search the selected shell in either shortcut mode, without intercepting Ctrl+F.
  ([133fcff])
- **tmux regression coverage:** Add an isolated real-tmux browser smoke test for
  pane switching, interrupts, shortcut routing, resize, mouse mode, and
  detach/reattach. ([4cacff1])

### Changed

- **Terminal first by default:** Give shortcuts to the focused terminal unless
  they are reserved app exceptions or host clipboard utilities. Existing explicit
  **Zync first** choices remain unchanged; switch modes in the terminal controls
  or Settings → Shortcuts. ([077ede6], [133fcff])

### Fixed

- **Terminal-first input:** Let tmux prefixes and other terminal keys reach the
  focused terminal without sidebar, palette, split or tab shortcuts intercepting
  them unless explicitly reserved. Copy/paste remain explicit host utilities;
  remove duplicate palette routing and outdated quick-settings descriptions.
  ([077ede6], [133fcff])
- **Focused clipboard actions:** Target the actual workspace or host-owned plugin
  terminal, and cancel delayed pastes after focus, visibility or session changes.
  ([077ede6])
- **Terminal input ownership:** Stop an open plain-text editor from capturing a
  neighboring terminal's keys, and prevent context-menu Escape from also reaching
  the terminal. Resolve circular terminal input-pipeline bundle imports. ([077ede6])
- **Full-screen suggestion safety:** Suppress ghost suggestions and shell history/CWD
  inference in alternate-screen and mouse-reporting contexts; reject stale results
  across context changes and reconnects. ([077ede6])
- **Explicit working-directory tracking:** Accept OSC 7 directory reports in
  normal-shell contexts even before suggestion tracking initializes or while
  suggestions are paused. Keep alternate-screen and mouse-reporting safeguards.
  ([3efbf72])

## [2.33.12] - 2026-10-03

### Added

- **Inbox status bar access:** Keep an icon-only inbox shortcut in the bottom
  status bar, with an unread badge and accessible tooltip, so conversations
  remain easy to reopen. ([ac501c3], [4e3c5ff])
- **Report issue shortcut:** Open Settings > Feedback directly from the replies
  inbox. ([4e3c5ff])

### Changed

- **Survey inbox detail:** Show all submitted survey answers as labeled fields,
  including in earlier conversations, while keeping contact and installation
  metadata out of the conversation. ([ac501c3], [35cd831])
- License future Zync desktop releases under FSL-1.1-ALv2, with Apache 2.0
  rights for each version after two years. Preserve prior MIT releases and
  keep the plugin SDK and UI packages under MIT. ([8cb2bb0])
- Move the npm plugin SDK and UI packages to separate repositories. Zync now
  pins the published SDK for signing and host compatibility checks rather
  than importing its source tree. ([b344e7e], [6f032cb], [815f317])

## [2.33.11] - 2026-10-03

### Added

- **Team conversation closure:** End survey and feedback conversations from
  Analytics while retaining history. Closing the last open conversation stops
  live reply delivery, even when earlier messages remain unread.
  ([c0766ce], [c9b15f3])

### Fixed

- **Installed terminal styling:** Authorize xterm-generated styles with the
  release CSP nonce for workspace and embedded plugin terminals, preserving
  typography, ANSI colours, and cursor styling when using the DOM renderer.
  ([0d78142])

## [2.33.10] - 2026-10-02

### Added

- **Earlier survey replies:** Let upgraded installations explicitly connect
  older app surveys that retained an installation ID to the private inbox.
  Analytics queues team replies until the installation connects; a separate
  rollout switch limits this lower-assurance migration path.
  ([ddd629b], [a9bad02])
- **Private replies inbox (feature gated):** Let Zync receive team responses to
  desktop surveys and feedback in a secure installation-specific inbox, with live
  unread updates, one user follow-up per team response, and conversation history.
  Analytics adds authenticated storage, admin replies, and bounded notifications.
  Both sides are disabled unless explicitly enabled during rollout.
  ([6335b4b], [fbb4b5c])

### Fixed

- **Inbox submission fallback:** If secure credential storage is unavailable,
  submit surveys and feedback through the existing endpoint. Other inbox errors
  retain their retry behavior to avoid duplicate submissions.
  ([ddd629b])

### Changed

- **Plugin terminal feedback:** Keep expired-proposal and startup-failure feedback
  visible after native cleanup instead of silently removing the terminal header.
  Load xterm styling independently and keep terminal output visible when a popup
  covers the header; clip only popup bounds and preserve the uncovered header.
  ([8bd83bc])
- **Plugin terminal resize:** Treat remote resize errors/timeouts as best-effort
  so they do not close a live shell and later size updates can proceed. ([6bbdec3])

- **Plugin terminal groundwork:** Document the generic embedded-terminal design
  and add tested launch validation, pane-bounded geometry and host session
  lifecycle helpers. Existing plugins and workspace terminals are unchanged.
  ([3969740])
- **Native plugin terminals:** Add a separate SSH PTY service with a Manifest v2
  terminal permission, document-bound one-use approvals, connection checks,
  bounded input/output, resize coalescing and cancellation-safe cleanup.
  ([e020d15])
- **Experimental plugin terminal integration:** The host surface and optional
  SDK worker/surface helpers are wired for experimental
  testing in SDK 2.1.0-beta.3. Docker adoption, packaged UI validation and SSH
  resource profiling remain pending; this is not a stable terminal API release.
  Clear terminal runtime ownership when pane message registration is disposed.
  ([3969740])

- **Plugin terminal overlays:** Add an optional SDK popup registration contract
  with bounded, document-scoped geometry and host clipping. Preserve terminal
  layout/session state and fall back safely on old hosts. Published in SDK
  2.1.0-beta.4 under the npm `beta` tag. ([49e3b34], [8bd83bc])

- **Plugin terminal launch:** Request confirmation once a terminal proposal has a
  visible, focused surface, removing the separate launch-button step. Starting
  the SSH session still requires approval in Zync's confirmation dialog.
  Coalesce handshake replies so rapidly remounted surfaces receive a response.
  ([8bd83bc])

## [2.33.9] - 2026-09-30

### Changed

- **Editor provider startup:** Scan and verify editor packages on a blocking
  worker so opening an editor cannot stall the desktop UI thread. ([dc40757])
- **Editor provider toolbar:** Give external editors the same compact save,
  shortcut, go-to-line and find/replace controls as the built-in editor, and
  use inline save state instead of repetitive success notifications. Saving
  remains accurate across queued requests and provider reloads.

### Fixed

- **Packaged plugin styling:** Apply the release CSP nonce to dynamically
  installed built-in theme styles, matching development and packaged builds. ([1bdd4a6])
- **Packaged editor providers:** Load manifest-declared editor CSS, scripts,
  fonts and workers through the isolated plugin resource route instead of
  direct filesystem asset URLs, while retaining permission and package-integrity checks. ([dc40757])
- **Editor provider lifecycle:** Release document registrations and their
  isolated runtimes when the main webview reloads or is destroyed, including
  when browser-side cleanup cannot run.

## [2.33.8] - 2026-09-29

### Added

- **Isolated plugin panes:** Serve plugin pane documents and package assets through an isolated resource route, with SDK starter assets and validation for compatible desktop builds. ([ca4162a])

### Fixed

- **Unsaved Files in terminal groups:** Closing a shell-owned pane group no longer bypasses the unsaved-editor guard and kills its terminals before the editor can be reviewed. ([6e90c71])
- **SDK pane preview:** Inject the preview shim after a document's doctype when no `<head>` is present, so the preview remains valid HTML. ([309aa26])
- **SDK pane resource validation:** Inspect parsed resource elements instead of matching HTML text, avoiding false positives in comments and scripts while checking `srcset` references. ([5283448])
- **Plugin pane asset loading:** Allow sandboxed panes to load isolated package assets with the asset response's CORS header, without changing the existing content type, cache-control, or `nosniff` headers. ([ca4162a])

## [2.33.7] - 2026-09-29

### Added

- **Editor status API:** Editor providers can report their cursor position and language in Zync's bottom status bar. The plain fallback editor now shows line and column there too.

### Fixed

- **File editor target identity:** Ignore stale file reads after a connection switch or newer open, and bind saves to the connection and path from the original read.
- **Plugin editor saves:** Keep the host's modified state until a matching content snapshot or successful save proves the file is clean. The bundled plugin editor now waits for the save result before updating its own saved baseline.
- **Fallback editor saves:** Preserve edits typed while an earlier save is in progress, keep save completions from changing a different document, and save to the originally opened path even if file navigation changes.
- **Unsaved Files panes:** Block pane, feature-tab, group and connection-tab closure while a file editor has unsaved changes. Close the editor first to review or discard those changes.

## [2.33.6] - 2026-09-29

### Fixed

- **File editor saves:** Keep the editor and its unsaved changes open when a save fails because the connection drops. The disconnected state and save error still appear; other connection errors retain their existing behavior.

## [2.33.5] - 2026-09-28

### Fixed

- **File editor memory safety:** Refuse files over 8 MiB before opening and bound the actual local or SSH read, including when listing sizes are stale or unavailable. The editor never receives a truncated file.
- **Installed CodeMirror layout:** Apply the release build's style nonce to
  CodeMirror's generated CSS so file content remains beside the gutter after
  installation or update.
- **Plugin editor saves:** Confirm saves to editor providers only after the
  file write succeeds, preserving unsaved state when a save fails or more
  changes are made while it is in progress. Keep same-named files in different
  locations distinct. Report disconnected writes as failures instead of
  marking them saved. Older providers remain compatible.

## [2.33.4] - 2026-09-28

### Changed

- **Plugin editor chrome:** Use a compact Zync-styled filename, provider,
  readiness, save-state and close header for third-party editor providers.

### Fixed

- **CodeMirror visibility:** Re-measure retained editor instances when their pane
  becomes visible or changes size, preventing file contents from rendering
  underneath the fixed gutter after a tab or layout transition.
- **Plugin editor startup:** Recover editor-provider handshakes when an iframe's
  first ready event arrives before the host listener, ignore duplicate ready
  events for an active document, preserve reload compatibility for providers
  that do not implement the bootstrap message, and allow package-only blob
  workers without granting editor frames general network access.

## [2.33.3] - 2026-09-28

### Added

- **File editor controls:** Added mouse-accessible Save, Go to Line, Find/Replace and Close actions, Zync-styled tooltips, and a shortcuts dialog. ([fd34b9c])
- **Returning-user feedback:** Added a one-time post-upgrade survey with workflow and improvement questions plus a persistent, non-blocking reminder when the user chooses **Skip for now**. ([611d6be])

### Changed

- **CodeMirror performance:** Lazy-load the editor and language support, retain bounded per-document editing sessions across pane switches, and use a reduced feature set for large files to limit memory and processing overhead. ([fd34b9c])
- **Survey lifecycle and privacy:** Completed returning-user surveys never appear again, successful submissions persist completion before the thank-you delay, and survey responses include the same pseudonymous installation ID used by usage reporting so repeated responses can be identified without overwriting them. ([611d6be])
- **Usage reporting:** Keep a cumulative UTC-day open-time total across launches, retain distinct session records across midnight and restarts, preserve the server's 14-day backfill window, and fit reports within the 8 KiB and 64-session limits. ([4b0fdbd])

### Fixed

- **Built-in file editor:** Restore visible code and gutter spacing, keep editor state stable after saves, preserve newer content that arrives during an asynchronous save, update highlighting when the theme changes, and publish cursor and save state through the shared status bar. ([fd34b9c], [4b0fdbd])
- **Survey reminder persistence:** Preserve a dismissed returning-user survey when the installation survey was already completed, so the floating reminder remains available after restarting Zync. ([a898355])
- **Usage recovery:** Preserve timing while feature counters change, retry dirty reports safely, remove accepted expired reports, checkpoint app-close data, and avoid double-counting legacy or multi-day session segments. ([4b0fdbd])

## [2.33.2] - 2026-09-27

This release includes the changes recorded below for 2.33.0 and 2.33.1, whose releases remained drafts, together with the following fixes.

### Fixed

- **Plugin close ownership:** Preserve surviving canvases when promoted owner keys collide, including groups processed later, and retain the correct active selection. ([feed932])
- **Structural pane retention:** Keep content hosts and their DOM order stable across splits, moves, owner changes and collapse, preserving iframe documents and pane state. Split geometry and resize observations are separate from content lifecycle; closed content is disposed and hidden terminals remain inactive. ([feed932])
- **Plugin fallbacks:** Keep valid marketplace thumbnails when installed plugins have no icon or their local image fails to load, preserve registry icon fallbacks, and show a loading state while a plugin canvas is being prepared instead of a blank view. ([7b7ac50])
- **Plugin visibility:** Publish only committed pane visibility so interrupted renders cannot change background polling state. ([7b7ac50])
- **Standalone shell self-drop:** Recognize an unsplit shell as its own canvas so dragging its tab onto itself creates a sibling shell instead of hiding the original tab. ([7b7ac50])
- **Same-canvas pane dragging:** Preserve moved pane IDs and suppress the browser's trailing drop click so rearranging panes cannot activate a close button after the layout changes. ([7b7ac50])
- **Shared plugin canvases:** Render standalone plugins through the shared pane layout instead of terminal overlays, keep the destination selected during tab docking, preserve pane identities and surviving canvases after moves/close, and keep host drag events outside sandboxed frames. ([7b7ac50])
- **Plugin icons:** Load package-relative image assets dynamically in workspace menus, pane headers, installed-plugin settings, and details. Marketplace cards use installed icons or HTTPS thumbnails, with safe-path validation and generic fallbacks. ([76b045b])
- **Plugin tab lifecycle:** Preserve visited plugin frames across workspace and pane-tab switches, signal visibility to pause background reads, and dispose closed or disconnected panes without plugin-specific layout branches. ([e58e875])
- **Retained-tab correctness:** Start plugin visibility as hidden until confirmed by the host, and retain visited connection-free tabs through the same live inventory as connection tabs. ([e58e875])
- **Release documentation:** Correct the 2.33.1 changelog comparison links and clarify that production registry metadata must expire within seven days; zero-expiry metadata is supported only for historical verification. ([dc9f7f9])

### Changed

- **Icon regression coverage:** Exercise independent thumbnail and local-asset error handlers and verify their state-driven fallbacks. ([c1b57d2])

## [2.33.1] - 2026-09-27

### Fixed

- **Failed plugin reload cleanup:** Remove commands, panels, and pane routing as soon as their workers stop, even when recovery-status loading fails. ([cc010f6])
- **Plugin startup recovery:** Ordinary app restarts no longer globally pause third-party plugins. Per-plugin crash-loop quarantine is retained, and unavailable or corrupt recovery history blocks activation without overwriting the original history. ([57b9c5e])
- **Tunnel reconciliation:** Send the required `connectionId` argument to Tauri for positional and object calls, retaining compatibility with legacy `connection_id` callers. ([57b9c5e])
- **SDK signing guidance:** Use operation-neutral passphrase errors and accurately describe published versus upcoming CLI commands and unattended signing requirements. ([cef8c21])
- **Plugin staging workflow:** Quote the native registry test command so YAML parses correctly and GitHub can start the manually triggered staging checks. ([cb3e9a9])

### Changed

- **Plugin security guidance:** Clarify Manifest v2 isolation, powerful remote-command permissions, optional Allow/Deny grants, sensitive log exports, legacy Developer Mode limits, and publisher-signature guarantees. ([cb3e9a9])

### Security

- **Production registry release gate:** Reject non-expiring metadata and signed validity periods longer than seven days, independently of the publication pipeline. ([cc010f6])
- **Registry freshness guidance:** Production registry publication uses a maximum seven-day expiry with daily automated refreshes. The next desktop release must raise its minimum registry version to reject historical non-expiring metadata; signing workflow and input protection remain required operational controls. ([cef8c21])

## [2.33.0] - 2026-09-26

### Added
- **Plugin authoring SDK (beta):** Published `@zync-sh/plugin-sdk@2.1.0-beta.1` provides Manifest v2 and host-provided Worker/pane types, a manifest helper, pre-signing validation, a starter template, and automatic package/type/release checks. Manifest v2 engine ranges are enforced by Zync before install, load, and rollback. ([ea32a61], [cdda828], [e9aa6c8])
- **Plugin API 2.1 SSH commands:** Pane-bound, permission-authorized remote commands with argument quoting, execution/output/concurrency limits, and stale-connection protection. ([e9aa6c8])
- **Shared plugin UI (beta):** Published `@zync-sh/plugin-ui@0.1.0-beta.1` provides theme handling, keyboard-accessible dropdowns, tooltips, controls, and sandbox-safe DOM helpers. ([41eaaa2])
- **Plugin sandbox v2:** Manifest v2 permissions, brokered native capabilities, isolated panes and workers, runtime health/safe mode, automatic rollback, publisher identity, and generic plugin pane splitting. ([93f3fc0], [7ccfe31])
- **Signed plugin distribution:** Local signing tools, signed registry verification and publisher binding, revocation and root-key rotation support, and an operations runbook. ([2c21fc2])

### Changed

- **Optional plugin permissions:** Host-owned Allow/Deny prompts can approve an optional action without restarting the plugin; denial cancels the action and asks again on the next attempt. ([e9aa6c8], [c20e841])
- **Demo cleanup:** Standalone demo sources are now test-only fixtures; developer guidance uses the SDK starter instead. ([e9aa6c8], [da6ac74])

### Fixed

- **Plugin workspace recovery:** Preserve pane identity and tab inventory during failures/reloads, provide recovery UI and host-owned SSH reconnect screens, and avoid stale pane bindings. ([c20e841])
- **Sidebar and split resizing:** Pointer capture and cleanup keep left and AI sidebars resizable across plugin frames; pane dividers no longer lose drags to the iframe. ([c20e841])
- **Theme selection and shell readiness:** Host-owned color-theme selection works independently of plugin workers, and shell discovery waits for a ready connection and retries safely after reconnect. ([c20e841])

### Security

- **Plugin shortcut authorization:** Untrusted shortcut messages are restricted by a host command allowlist; matching a binding is not treated as proof of a user keypress. Privileged actions remain host-controlled. ([c20e841])
- **Permission runtime revalidation:** Optional-permission checks release the runtime lock before package/grant I/O and revalidate package identity before applying approval. ([e9aa6c8])
- **Plugin registry release gate**: Added a bounded live staging/production registry check with HTTPS-only redirects, root-rotation signature verification, expiry and version floors, a protected staging workflow, and a production release preflight that rejects partial or invalid trust configuration and can require marketplace-enabled builds. ([da2b064])
- **Plugin marketplace updates:** Marketplace package downgrades and same-version package replacement are rejected; explicit retained-version rollback remains available. ([ea32a61])
- **Plugin beta releases:** Signed registry entries can publish stable and beta builds of one plugin. The marketplace keeps one listing and offers an opt-in beta switch per plugin; native inspection rejects beta installs without that opt-in. ([ea32a61], [79a6f73])
- **Plugin and asset isolation:** The desktop CSP and Tauri asset protocol are restricted to approved plugin assets; plugin editor frames receive their own deny-by-default policy, and release notes no longer load local filesystem media. ([be3a109])
- **Plugin Developer Mode boundary:** Local and legacy plugins now require an explicit, persisted Developer Mode that defaults off. Disabling it stops those plugins and revokes active runtime identities without affecting signed marketplace plugins. ([ea32a61], [79a6f73])
- **Typed plugin broker boundary:** Manifest v2 messages now leave React composition code through a dedicated, generation-aware frontend broker before reaching the native policy engine; legacy bridge operations remain isolated behind Developer Mode. ([79a6f73])
- **Plugin adversarial defenses:** Hostile package and permission tests now cover archive traversal and bombs, oversized pane content, unknown capability grants, malformed Worker messages, and network-scope smuggling. Unknown optional permissions remain denied, invalid wildcard scopes are rejected, and highly compressed archive entries fail before extraction. ([ea32a61], [79a6f73])

## [2.32.2] - 2026-09-24

### Changed
- **Anonymous usage:** The daily report also includes how long the app was open, when it was opened and closed, the timezone, and counts for connections, sign-in method, tunnel starts, finished file transfers, snippet insertion attempts, and Files splits. Still no IP, hosts, paths, or commands. ([7c5509b], [69ce069])

### Fixed
- **SSH login banners and startup:** Authentication banners and the remote login MOTD now reach the first terminal instead of being consumed by metadata/SFTP setup. Deferred shell and working-directory startup uses generation-safe cached metadata, preserves Windows shell syntax, and will not inject commands after the user starts typing. Windows OpenSSH detects its configured default shell so CMD, PowerShell, explicit shell paths, and cross-drive navigation use the correct syntax. ([e3dab28], [2adf32b], [00e7e49])
- **Files tabs on host switch:** Leaving a host (or Local) and coming back no longer adds another Files tab. The Files panes already saved for that host are reused. A Files pane docked beside a shell stays the active tab instead of a later Files pane. A new Files tab is created only when that host does not have one yet. ([d251558], [00e7e49])

## [2.32.1] - 2026-09-20

### Changed
- **Workspace tabs:** More space between tabs, a bit more padding in each tab, and more gap between Disconnect and Close on hover. ([2857eaf])

### Fixed
- **Analytics URL in release builds:** Production builds bake `VITE_ANALYTICS_API_URL` (falls back to `VITE_SURVEY_API_URL`) so usage/survey/feedback hit the analytics host instead of localhost. ([b83c2f2])

## [2.32.0] - 2026-09-20

### Added
- **Anonymous usage:** Settings → General → **Share anonymous usage** is on by default. The app may send a random install id, app version, OS, and which features you opened. The payload has no IP, hosts, paths, or commands. Flushes on open, close, and about every 15 minutes. Turn it off in Settings to stop. ([58610af], [97743bc], [13f5301])
- **Disconnect on hover:** A connected host in the sidebar shows Disconnect on hover. The active connected workspace tab shows Disconnect (and Close) over the title on hover. Disconnect drops the session and leaves the tab open. ([a99db16])
- **Workspace panes:** One split container for shell, Files, Dashboard, tunnels, snippets, and plugins. Drag a tab onto a pane **edge** to split (cap 4). Drag a pane header onto **another pane’s edge** to move it, or onto **its own edge** for a sibling (Files copies the current folder). Drop in the **center** cancels. Grouped items leave the tab bar as **Split N** and come back on unsplit. Files-only splits are valid — no shell required. ([1776541])
- **Public URLs v2 binary data frames:** After handshake, agent and relay send page bytes as WebSocket binary frames instead of JSON+base64. Hello still sends `v: 1` plus `max_v: 2` so older relays keep working. ([ad505c5])

### Changed
- **Files is a pane, not an overlay:** Opening Files fills the workspace canvas like a shell. Extra Files tabs keep independent listings (folder, selection, error) instead of sharing one host-wide view. ([1776541])
- **+ menu:** Dropped the extra Files in split / Port Forwarding in split / Dashboard in split / Snippets in split rows. Open a tab, then split from the toolbar or by dragging onto a pane edge. ([4debaba])
- **Workspace tabs:** Close and Disconnect sit over the title on hover instead of stretching the tab. Overflowing tabs fade at the edges and scroll with the mouse wheel. ([a99db16])

### Fixed
- **Plugin full-view:** Opening a plugin tab is no longer covered by the terminal canvas. A plugin that is not in a split keeps its inventory tab. ([d7560f0])
- **Split Files cut and Open Terminal Here:** Cut updates the source pane’s listing. Open Terminal Here uses that Files pane’s folder. ([d7560f0])
- **Feature-only remainder persist:** A Files-only or plugin-only pane after the last shell exits is saved and restored. ([d7560f0])
- **Public URLs loopback headers:** Origin, Referer, and X-Forwarded-Host are rewritten for localhost and not also forwarded raw. ([d7560f0])
- **Pane header on a full-view tab:** The inner Files (and other feature) header with the X only shows after a split. Close the tab from the tab bar. ([4debaba])
- **Split shell titles:** Extra shells in a split are named Shell 2, Shell 3, … instead of stacking “pane” on the source title. ([4debaba])
- **Last shell `exit` in a mixed split:** Typing `exit` in the only shell beside Files no longer blanks the canvas. Remaining Files panes stay as **Split N**. ([1776541])
- **Drag a pane onto itself:** Dropping in the middle of a pane no longer counts as the left edge or spawns extra splits. Only the outer edge band splits. ([1776541])
- **Files disconnect in a split:** The disconnect banner follows that Files pane’s listing, not a shared host key. ([1776541])
- **Files opens at Home:** Workspace **+ → Files** (and Files in split) lists the account home, not the active shell cwd. **Open File Manager Here** still uses the terminal directory. A confirmed SFTP home of `/` is listed; `~` is still not. ([aaa9e82])
- **Places Recent:** Gear at the bottom of Places, or right-click the sidebar, to show/hide Recent, pick how many folders to keep, or clear the list (also in Settings → File Manager). Hiding Recent removes the whole section. ([09ea72c])
- **Pin folders in Places:** Right-click a folder or empty listing to pin it, or drag a folder onto Pins. Drops from another host are ignored. ([063c515])
- **Public URLs IPv6 localhost**: Shares stored as `127.0.0.1` now also dial `[::1]` when the local app bound IPv6-only (common for Node/Vite on Windows). Visitors were seeing “App unreachable” even though the agent was connected. ([fd36e88])
- **Public URLs loopback latency**: The local hop races IPv4 and IPv6 and remembers the winner, so Windows no longer waits ~2s on a refused `127.0.0.1` before using `[::1]` on every request. ([fd36e88])
- **Public URLs dial localhost**: The share agent forwards to `http://localhost:{port}` (ngrok/cloudflared/browser), not `127.0.0.1`, so Node/Astro bound on `[::1]` is reachable. ([fd36e88])
- **Public URLs skip Happy Eyeballs delay**: After the first local race, HTTP pins `localhost` to the winning loopback IP so Windows does not wait ~300ms on a dead `127.0.0.1` every request. ([fd36e88])
- **Public URLs stale-family retry**: GET/HEAD/OPTIONS retry once on an unpinned `localhost` client if the pinned loopback family fails. ([fd36e88])

## [2.31.0] - 2026-09-12

### Added
- **Drag-select in Files:** Click empty space and drag to rubber-band select, like Explorer. Shift+click selects a range; Ctrl/Cmd+click still toggles. Ctrl/Cmd+drag adds to the current selection. ([ab9707d])
- **This PC / Volumes in Files:** Local Places lists other disks (Windows `C:` / `D:` / USB, macOS `/Volumes`, Linux mounts). Home stays Home; click a drive to open it. On Windows, WSL distros appear under Linux, separate from Home and `C:`. Remote SSH hosts do not show this section. ([fb3861f])
- **Drag Files into a shell:** Drop a Files item onto any visible terminal pane, or onto a Shell tab, to paste quoted path(s) at the cursor (no Enter). Works from the full Files overlay via Shell tabs, and from a Files split onto any on-screen shell. Quoting matches the target shell (POSIX, PowerShell, or cmd) so `$()` / `%VAR%` / `!VAR!` cannot expand. ([df0cc65], [9dfba1b])
- **Terminal inline images:** Sixel and iTerm inline images render in the shell (`fastfetch` logos, `chafa`, `imgcat`). The terminal advertises cell/window size so those tools pick bitmap output instead of mosaic ASCII. On Windows, local shells sideload Windows Terminal’s ConPTY pair so Sixel is not stripped by in-box conhost. Local PTYs no longer inherit `TERM_PROGRAM=vscode` / `WT_SESSION` when Zync was started from an IDE. Kitty graphics are not supported yet. ([0a2a077])
- **Files owner/group:** List view has one Owner:Group column as `user:group` (Unix names when `/etc/passwd` and `/etc/group` resolve; otherwise uid/gid). Icon grid is icon + two-line name with an Explorer/GNOME highlight; size, owner, and date are in the tooltip. Windows local Files and WSL listings show —. ([#105], [a677afe], [b205754])

### Changed
- **Files list view:** Details columns are Name, Date modified, Type, Size, and Owner:Group. Name stays compact so metadata sits next to the names; leftover width is after Owner:Group. Folders show as File folder; long fake types (`.bash_history`) show as File. Size is blank for folders. Places **Bookmarks** are labeled **Pins**. ([65e654e])
- **Files listing scroll:** Icon view virtualizes after 96 items, skips painting off-screen tiles, and does not re-render on every scroll just to hide an unused hover tip. File icons decode lazily; Places volume lists are cached for 30s. ([bbcced4])
- **File icons:** Themed icons resolve once per type (e.g. all `.ts` files share one URL) instead of running the theme loader on every tile. ([b820ecd], [ea123c2])
- **Files chrome:** Compact toolbar with Back/Forward, crumb path (click or Ctrl+L to type a location), search, grid/list plus view options, and a New menu. Places (Home, last 5 Recent, Pins) takes a column on a wide pane and overlays only when the pane is narrow. Properties still overlays. Narrow panes move history and view to a bottom bar. List vs grid and Places open/closed are remembered. Grid zoom and single-click open live in File Manager settings. ([61e0bcf], [5a0bed1], [76d8dc1], [acdfc3d])
- **Remote listings:** `/etc/passwd` and `/etc/group` are read once per SSH connection and reused for owner/group names, instead of on every folder list. ([5670eb0])
- **Files search:** Search still filters the current folder only. The unimplemented Search Everywhere shortcut (`Mod+Shift+F`) is removed so it no longer collides with Files. ([2d9b98b])

### Fixed
- **Linux volume names:** Places mount paths with spaces or non-ASCII (octal escapes in `/proc/mounts`) decode as UTF-8 instead of Latin-1. ([b820ecd])
- **Files Home from C:** Opening Local Disk (C:) no longer replaces Home with `C:\`. Home stays the user folder and remains clickable from the drive root. ([fb3861f])
- **Files list/grid shortcuts:** Ctrl+Shift+1 / Ctrl+Shift+2 (Cmd+Shift on macOS) switch list and grid view again. Shift+digit sends `!` / `@` on a US layout; those chords now match. ([65c8f28])
- **Shell-tab file drops:** Only an in-app Files drag can drop a path onto a Shell tab. Plain text from other apps is ignored. ([65c8f28])
- **Drag a shell onto Files:** Dropping a Shell tab onto the full Files view now splits that shell beside Files, instead of switching away from Files and cancelling the drop. ([c4f2f4c])
- **Exit in a Files split:** Typing `exit` in a shell that is split with Files (or another feature) no longer closes the whole tab. That shell pane closes; the feature stays as the full view. ([9dfba1b])
- **Sixel in a split:** Inline images no longer cover the rest of the pane with a black rectangle. The overlay stays transparent; the original shell recreates its image canvas after the split instead of keeping a black backing store. ([fb671e7])
- **Split divider after a new pane:** The seam is an overlay above WebGL so it can be grabbed. Drag follows the pointer locally (no store write per pixel); the split is saved on release. Double-click / arrows ease to the new size. ([df639a8])
- **Files grid crash on resize:** Switching away from Files after an upload, or toggling Places, could call `scrollToCell` with a column index the virtual grid had not adopted yet (`RangeError: Invalid index`). That took down the whole window. Scroll waits for the live column count; empty grids are skipped; a Files error no longer blanks the shell. ([2fb21e6], [76d8dc1])
- **UNC/WSL volume roots:** `\\server\share\` and `\\wsl.localhost\Ubuntu\` count as disk roots, not Home. ([80484b9])
- **Themed icon fallback:** A missing type icon tries the category asset before Lucide. ([80484b9])
- **Empty drag-select:** A rubber-band that hits nothing clears focus. ([80484b9])

## [2.30.0] - 2026-09-08

### Changed
- **Terminal output flush:** First PTY bytes after quiet go to the terminal immediately (typing echo no longer waits up to 8 ms). Busy output merges for a 12 ms burst, or sooner at 128 KiB. The live Channel frame is still generation + raw bytes. Debug: `localStorage.zyncTerminalIoDebug = '1'`. ([2424743], [d6ca46b])
- **Terminal sniffers:** Secret/cwd helpers scan at most the last 4 KiB of large PTY frames so `cat` does not regex the whole dump. The terminal still receives every byte. ([2424743], [1ed79d8])
- **File list and grid windowing:** File Manager list and icon grid only paint visible cells. Sort lives on FileManager so keyboard order matches the painted order. Grid arrows use the live column count instead of scanning the DOM. Folder loads no longer grayscale/scale the listing; recycled cells skip Radix tooltips and icon fade-in so scroll and clicks stay immediate. Icon-grid tiles use a fixed row height so the first row stays on screen and selected folders are normal-sized cards. ([c266a76], [5750e36], [ccb38e4], [7fa63ae], [ae6b9fa], [ecdaefc], [e5c2254])

### Added
- **What's New media**: Release notes show images, GIFs, and short videos inline (GitHub attachments, HTTPS `.gif`/`.png`/`.mp4` CDNs, and local files). A bare Demo URL is embedded instead of left as a link. Click an image to enlarge. GitHub alerts, `<kbd>`, and task lists render; HTML stays sanitized. ([84080c5], [d6ca46b])
- **Smooth splits**: New panes grow in (about 280ms) instead of jumping to 50/50 — keyboard split, split icons, drag-to-dock, and Open in split / Open here. A quiet accent veil marks the incoming pane. Drag-to-split preview eases between edges. Divider drag stays immediate (no laggy flex transition). `prefers-reduced-motion` skips the intro. PTY resize waits until the intro ends, same as a divider drag. ([2d3b7c8])
- **Scroll to resize a split**: Hover the seam and use the mouse wheel or trackpad to move it. Drag and arrow keys still work. PTY resize waits until scrolling settles, same as a divider drag. Ctrl/Cmd+wheel is left for zoom. ([2d3b7c8])
- **Files in split**: Open Files beside a shell in the same tab (folder button next to the split icons, or workspace **+ → Files in split**). Split icons and Ctrl+Shift+arrows still create a shell. Workspace **+ → Files** stays the full-view overlay. Closing the Files pane unsplits that leaf; the tab × still closes the whole group. Files counts toward the 4-pane cap and never replaces the last shell. ([2d3b7c8])
- **Drag tab to split**: Drag a host feature tab (Files, Port Forwarding, Dashboard, Snippets) or another shell tab onto the workspace. The highlighted half is the pane under the pointer, not the whole workspace. Click without a drag still opens the tab. After a dock, that tab leaves the tab bar (the pane header keeps it). Dragging the current shell tab onto itself is a no-op. Split icons still create a new shell. Plugin tabs and global workspace tabs are not dockable. ([2d3b7c8])
- **Open in split from menus**: Right-click a feature tab, another shell tab, or a row in workspace **+** for **Open in split to the Right** / **Bottom**. A normal click still opens a tab. ([2d3b7c8])
- **Open here in split**: Terminal **Open File Manager Here** is one row with **In a new tab** / **Left** / **Right** / **Bottom**. Files **Open Terminal Here** and **Follow with Terminal** use the same submenu. Split docks beside the current pane (not a stray new tab). ([2d3b7c8])

### Fixed
- **Files opening at `/`**: File Manager no longer treats `/` as home. Open File Manager Here uses the shell cwd (or a real `fs_cwd`), not the pre-connect placeholder. First open ignores a shell cwd of `/` or `~` (SFTP cannot list a tilde) and expands to a real home instead of walking up to `/`. Reconnect keeps `/` when that listing already has files (hash button). Switching hosts clears selection and the open editor. On Windows, local home uses `%USERPROFILE%` instead of unset `HOME`. ([e5c2254], [e7334e6])
- **Icon grid right gap:** Grid columns fill the Files pane (no empty strip, no leftover 3-column layout in a wide window). Large folders re-render less while the shell cwd updates. ([40f3988])

- **Drag shell tab onto itself**: Dropping the current shell tab on its own split is a no-op again and restores Files / Dashboard / Snippets if the drag started from that overlay. ([2d3b7c8])
- **Open here after a tab switch**: Open File Manager Here / Open Terminal Here keep the tab that opened the menu, instead of applying to whichever tab is active after the await. ([2d3b7c8])
- **Files overlay vs Files pane**: The keep-alive overlay FileManager no longer steals focus or drives Follow-terminal while a Files pane is showing (and the reverse). ([2d3b7c8])
- **Tab-drag click**: A cancelled or captured-failed tab drag no longer swallows the next tab click. ([2d3b7c8])

## [2.29.0] - 2026-09-04

### Added
- **Nested split shells**: Up to four live xterms in one tab, side by side or stacked. Split controls sit next to session tools (side-by-side and stacked icons). **Ctrl+Shift+Left / Right** splits side by side; **Ctrl+Shift+Up / Down** splits stacked (not Ctrl+B). Extra panes stay off the tab bar; the owner tab shows a split mark. Unsplit is on that tab’s context menu. ([5181d5e], [7c7ebc5], [655a71c])
- **Focus neighboring split pane**: **Ctrl+Alt+arrows** moves keyboard focus to the pane in that direction. Remappable in Settings → Shortcuts. ([72596b4])

### Changed
- **Title-bar + menu**: The window **+** is Create or go — New Host / Folder / Tunnel stay on top; search lists Port Forwarding, Public URLs, Local, and hosts. Host addresses follow Settings → Privacy (show host addresses in lists). Escape returns focus to +. ([ebf1846], [65833ff])
- **Workspace + menu**: The tab-bar **+** opens a searchable picker for this host — New Shell, Other shells, then Files / Port Forwarding / Dashboard / Snippets. Other shells is a second page; typing still finds them. Escape returns focus to +. Split stays on the bar. Plugin panels are not listed. ([79322a5], [65833ff])
- **Split this pane**: Split always creates a new shell on the **current** tab instead of pulling other tabs into the layout. **New Shell** (`+`) always adds a real tab. Unsplit removes the focused pane and does not kill the PTY — leftover shells become tabs. Layout persists per tab; corrupt or oversized trees are ignored on restore. Closing an owner tab also closes its extra pane PTYs. ([655a71c])
- **Split chrome**: Focused pane shows a quiet accent on its inner seams only (1px hairline dividers; double-click a seam to even both sides). ([8169fbd])

### Fixed
- **Session tab cap with splits**: Hidden split panes whose owner is kept are persisted; combined visible + hidden tabs never exceed 20 per host. If extras cannot fit, the owner tab is kept and extras are dropped. ([655a71c], [e967b44])
- **Unsplit leftover tabs**: The sibling kept when a split group is removed is shown on the tab bar (`tabVisible`), not left as a hidden pane. ([655a71c])
- **One reconnect card while split**: A disconnected host no longer repeats Resume session in every pane. The split comes back after connect. ([bd768f2])
- **Shell exit in a split pane**: `exit` / Ctrl+D closes that pane only. The rest of the split tab stays; closing the tab with × still closes every pane in the group. SSH channel EOF no longer drops the whole host while other panes are still live. Channel Close / ExitSignal also end that pane so logout is not left stuck on screen. ([0a0e016], [0112f52], [e4b307a])
- **Pane drag prompt reprint**: Dragging a split divider no longer SIGWINCHes the PTY on every move, which reprinted `user@host` prompts. The shell is resized once when the drag ends. ([486e4be])
- **Split cursor after restore**: Highlight and blinking cursor stay on the same pane after reconnect; only the focused pane takes DOM focus. ([e6e2aae], [72596b4])
- **SSH drop while split**: A dead transport with several live panes suspends the group instead of closing extras as if each had typed `exit`. ([42086bc], [8007934], [75df10a])
- **Unsplit owner in a nested split**: Removing the owner leaf rekeys the leftover group so that shell stays a real tab. ([e5d0d68])
- **Split chords in fields**: Ctrl+Shift+arrows are not consumed in inputs, off the terminal view, or when the pane cap is already reached. ([133714f])

## [2.28.0] - 2026-09-02

### Added
- **Shortcut catalog**: Named Zync commands with `when` clauses (`always` / `app` / `xterm` / `files`) and a single dispatcher. Settings → Shortcuts is generated from the catalog. New shortcuts are one catalog row plus an action. ([0631f20])
- **Shell-first keys**: Default policy sends Ctrl+T / W / F / N to the PTY while a terminal is focused. **Ctrl+B** (sidebar), **Ctrl+P** (palette), and **Ctrl+I** (AI) still open Zync. Settings → Shortcuts (and the session-tools Terminal tab) can switch to Zync-first so the remaining app shortcuts win too. ([0631f20], [ea9a822])
- **Session tools rail**: Snippets | Terminal overlay with quick font, cursor, GPU, and shell-key controls. Toggle from the far right of the shell/feature tab bar or Ctrl+Shift+S. ([516edb0])

### Changed
- **Public URLs signed-in line**: Header and profile menu show “Signed in” instead of the account email. ([51b3c7d], [0631f20])

### Fixed
- **PTY table (#104)**: xterm.js dropped Ctrl+/; the missing `^_` (`0x1F`) sequence is sent so nano go-to-line works. Match the produced `/` (and numpad divide), not the US physical Slash key. Not a remappable Zync shortcut. ([0631f20], [e6ce0f5])
- **Session-tools toggle id**: Scoped to the workspace tab so closing the rail focuses the matching button when several hosts are open. ([e6ce0f5])
- **Feature shortcuts with no host tab**: Files / Port Forwarding / Dashboard chords no longer consume the key when the active tab is not a connection. ([e6ce0f5])
- **Shell-first shortcut copy**: Settings and session-tools labels use platform Mod (Command on macOS, Ctrl elsewhere). ([e6ce0f5])
- **Public URLs after reopen**: Agents start again on hydrate/sign-in for reserved/active shares. ([51b3c7d])

## [2.27.1] - 2026-08-29

### Added
- **Public URLs (Beta)**: Share a local port on the internet with an HTTPS link via Zync account sign-in (GitHub/Google). Separate from Google Drive Sync and from SSH port forwarding. Includes create/stop/start/delete, copy URL, local share agent, OAuth cancel/retry, Beta badge, and bug-report link. Profile avatar prefers the Zync account photo when signed in. ([b44475a], [d826b82], [97ccad1], [c8da354])

### Changed
- **Port Forwarding list**: Compact table grouped by SSH host, with a matching quiet grid. Search, status/type filters, host icons, persisted list/grid, and Copy/Open on the row. ([1203446], [d2d12e1], [72d839b])

### Fixed
- **Remote port conflict**: Busy SSH `-R` listen ports use the same next-port / manual picker as local forwards. If every probe fails, the original reject is kept. Probe binds that cannot be cancelled stay tracked until disconnect. ([9acc835], [72d839b])
- **Public URLs WebSocket**: Forward pre-close request bytes before later frames so upgrade payloads stay in order. ([4784865])
- **Public URLs build config**: Production API/relay hosts are no longer hardcoded. Release builds bake `ZYNC_SHARE_API_BASE` and `ZYNC_SHARE_RELAY_URL` from GitHub Actions secrets. Debug builds may use local `zync-share` loopback.

## [2.26.1] - 2026-08-28

### Fixed
- **Survey upgrade check-in**: Existing users updating into a survey-enabled build see **Help Zync improve** once (new installs still get Welcome). Skip/Submit never re-prompts on later releases. Captures `lastSeenVersion` before What's New rewrites it so the upgrade modal is not skipped. ([d3f4060])
- **Status bar “No Connection” stacking**: Keep the idle connection label on one line (`whitespace-nowrap` + `shrink-0`) so it no longer wraps vertically when the status bar is tight. ([d3f4060])
- **Status bar host name width**: Cap the connection label at `8rem` with a fixed rem max (not a `%` of a squeezed flex parent), truncate with ellipsis, and keep the full name on hover — avoids both huge names and ~1-character crush. ([840afc2])
- **Survey API fetch hardening**: Accept any `127.x.x.x` loopback host for local `http`, and abort survey/feedback POSTs after 15s (including body read). ([193f568])

## [2.26.0] - 2026-08-28

### Added
- **Status bar SSH latency**: Live round-trip chip replaces the connected wifi icon (`21ms`), with Settings → Status Bar to toggle it. Probes the active SSH session only; fails soft when unknown. ([2608d05])
- **Branded connect stage**: Host connect uses a loaders kit (`ConnectLoader` / `ConnectStagePanel`) with a dash on the host tile, quiet Connecting… copy, and a fade into the workspace (or the same-frame error + Retry). ([12a8aa7])
- **In-app survey & feedback**: Optional welcome/update check-in popup and Settings → Feedback (private API submit + optional public GitHub issue). ([9903eb8])

### Fixed
- **Remote PTY / tmux initial size (#101)**: Terminal geometry is retained while the PTY is starting and flushed on `terminal-ready`, so tmux and other remote sessions fill the viewport on first attach without requiring a manual window resize. ([ff07642])
- **Survey API URL hardening**: Reject non-loopback `http` survey API bases, require HTTPS for remote hosts, refuse POST redirects, and persist discovery “Other” free text in prefs. Release builds bake `VITE_SURVEY_API_URL`. ([db0233d])

## [2.25.8] - 2026-08-22

### Added
- **Google Drive Collection Crypto & Recovery Wrap**: Modularized sync collection crypto architecture into focused modules (`keyring`, `lifecycle`, `manifest`, `wrap`). Validates 24-byte nonces and recovery key wrap slots atomically before updating manifest state. ([c625061])
- **Google Encryption Setup & Link Wizards**: Guided discovery, backup linking, and collection encryption configuration wizards (`CreateGoogleCollectionForm`, `LinkGoogleBackupForm`, `GoogleEncryptionScanPanel`). Scans Drive for existing encrypted backups and lets you choose which one to link when more than one is found. ([c625061])
- **Global Connections Restore Orchestration**: Global restore job store (`useConnectionsRestoreJobStore`) and app-level mounted preview modal (`GlobalConnectionsRestorePreviewModal`) ensuring restore previews persist and operate cleanly across tab switches and tab closures. ([c625061], [6ed8f66])
- **On-demand Connect-time Vault Credential Pulling**: Automatically fetches referenced vault credentials on connect when host definitions are restored without bundled secrets. ([c625061], [6ed8f66])
- **Arch Linux pacman repository**: Release CI builds `zync-*-x86_64.pkg.tar.zst`, GPG-signs packages/DB with the APT packaging key, and publishes to [`zync-sh/zync-arch`](https://github.com/zync-sh/zync-arch) (GitHub Pages at `arch.zync.thesudoer.in`) for `pacman -Syu zync` with `SigLevel = Required TrustedOnly`.
- **AppImage Wayland fix in CI**: Post-process release AppImages to strip bundled `libwayland-*` libraries, re-sign, and refresh `latest.json` so newer Mesa/Wayland hosts (Arch) avoid `EGL_BAD_PARAMETER`.

### Fixed
- **Modal Overlay Mouse Click Interception**: Fixed mouse clicks getting blocked across the application after vault creation or modal close by placing portals inside `AnimatePresence`, disabling pointer events immediately on exit, and preventing orphaned backdrop overlays. ([c625061])
- **Global Confirm Dialog Cleanup**: Kept `Dialog.Root` permanently mounted in `GlobalConfirmDialog` to allow Radix UI to cleanly tear down overlays from `#modal-portal-root` on dismiss. ([c625061])
- **Connections Restore Preview Persistence**: Prevented restore preview dialog from unmounting when navigating away from or closing the Sync & Backup tab. ([c625061], [6ed8f66])
- **Recovery-key regenerate upload failures**: Regenerating the Google encryption recovery key no longer returns a new key when the Drive wrap upload fails; the previous local recovery slot stays intact. ([db8442c])
- **Recovery-key regenerate save rollback**: If Drive upload succeeds but local manifest save fails, Zync restores the previous Drive wrap so the old recovery key keeps working and the new key is never shown. ([7027a17])
- **Vault unlock retry during host save/test**: Nested unlock retries await completion and skip a second preflight unlock so saving stays in progress until the retry finishes. ([db8442c])
- **Linux AppImage EGL on Wayland**: Bundled AppImage `libwayland-*` copies no longer override the host graphics stack on modern Mesa (see [#39](https://github.com/zync-sh/zync/issues/39)).
- **Arch package CI deps**: `makepkg` uses `--nodeps` when repacking the release `.deb` so the container does not need WebKit/GTK installed ([2cb5071]).
- **Arch package CI draft assets**: download the release `.deb` with authenticated `gh` (same pattern as apt-repo) before `makepkg` so draft GitHub release assets do not 404 ([0da67e4], [93d8609]).
- **Arch pacman DB on GitHub Pages**: publish real `zync.db` / `zync.db.sig` copies (not git symlinks) so pacman signature checks succeed ([c8fc155]).

## [2.25.7] - 2026-08-22

First Arch pacman publish (`arch.zync.thesudoer.in`). DB symlink/signature files were patched on `zync-arch` `gh-pages` after CI; **2.25.8** does that in the publish script.

## [2.25.6] - 2026-08-22

Partial draft: desktop builds / AppImage / APT likely published; Arch `.pkg` failed with `gh release not found` (missing `GH_TOKEN` on download). Prefer **2.25.7**.

## [2.25.5] - 2026-08-22

Partial draft: desktop builds / AppImage / APT `2.25.5` published; Arch `.pkg` failed downloading draft `.deb` anonymously. Prefer **2.25.7**.

## [2.25.4] - 2026-08-22

Partial draft: desktop builds, AppImage Wayland strip, and APT `2.25.4` published; Arch `.pkg` job failed on makepkg deps. Prefer **2.25.7**.

## [2.25.2] - 2026-08-22

### Added
- **Reset Vault**: Destructive local vault wipe when both passphrase and recovery key are lost (unlock dialog + Vault settings). Clears remember-device unlock, local sync-collection cache, and host `authRef` links; does not delete remote provider data. Local key-file / on-host password hosts are kept. ([b8241b9], [c54859c], [9fc091c])
- **Change Passphrase**: Rotate the vault passphrase without deleting credentials (Vault → Security). After recovery-key unlock, prompts to set a new passphrase so password unlock works again. Preserves the remember-on-device preference. ([b8241b9], [9fc091c])
- **Forgot passphrase on unlock**: Unlock dialog offers **Forgot passphrase?** (switches to Recovery Key) and **Don't have your recovery key? Reset Vault…** at the bottom. ([b8241b9])

### Security
- **Passphrase change without current passphrase**: Requires a prior recovery-key unlock authorization flag; cleared on lock, normal unlock, session unlock, and after a successful change. ([b8241b9])
- **Reset Vault cleanup**: Propagates remember-device and sync-cache cleanup failures instead of reporting a successful uninitialized status after partial cleanup. Strips host `authRef`s before deleting vault files (vault mutex then connections lock, held across strip and wipe) to avoid dangling links after a failed wipe. ([b8241b9], [c54859c], [9fc091c])

### Fixed
- **Forget Device hang**: Dropped the vault read transaction before clearing the session-cache verifier write so Forget Device no longer stalls under redb. ([b8241b9])
- **Labeled inputs**: `Input` / `SecretField` associate labels with controls via stable `id` / `htmlFor` (including when no explicit `id` is passed). ([b8241b9])
- **Create Vault after reset**: Confirm passphrase always shows when creating a vault; submit validation no longer depends on a stale Recovery Key mode. ([b8241b9])
- **Reset leftover vault files**: Deletes leftover `vault.redb*` and export temp/backup artifacts during Reset Vault, and fails the reset if file metadata cannot be read. ([c54859c])
- **Queued connect cancel**: A cancel while another connect is queued is kept until the queued attempt starts; vault-locked retries are scheduled after the serialized connect op. ([c54859c], [9fc091c])
- **Late connect cancel**: Cancelling after SSH is up suspends terminal PTYs and restores `pendingRestore` the same way disconnect does. ([9fc091c])

## [2.25.1] - 2026-08-21

### Changed
- **Canonical desktop app identity**: Standardized the Tauri bundle identifier to `in.thesudoer.zync` across platforms and added copy-only first-launch migration from legacy default app data/config directories (`zync`, `com.zync.desktop`) while preserving custom `dataPath` locations. ([bf4bf99])
- **Modal and frameless window polish**: Removed full-window backdrop blur from modal-like overlays, added constrained header-only dragging with reset-on-open for shared and Settings modals, and refined the custom frameless window border. ([bf4bf99])

### Fixed
- **Host connect cancellation**: Added attempt-scoped SSH connect cancellation so cancel requests cannot remove newer retries or already-established sessions. Closing the last tab for a connecting host now cancels the pending attempt without affecting the existing connected-tab confirmation flow. ([bf4bf99])
- **Custom modal accessibility**: Added dialog roles/labels, focus trap, and focus restore behavior to the shared modal and Settings modal. ([bf4bf99])
- **macOS Keychain prompt reduction**: Avoided passive status reads of OS credential-store secrets for Vault remember-device state, sync collection cache state, and Google sync status so macOS prompts are limited to real secret use instead of routine refreshes. ([bf4bf99])
- **Sync collection key recovery states**: Preserved first-time setup with provider-selected collection IDs while keeping remote relink failures explicit when no recoverable key wrap exists. ([bf4bf99])
- **Legacy Google token migration**: Preserved migration of plaintext refresh tokens into the OS credential store even when only metadata/status is read. ([bf4bf99])
- **Command palette theme switching**: Preserved active plugin worker requester across quick-pick dispatches and fallback resolution, restoring `Preferences: Color Theme` selection from the command palette. ([e3f1732])
- **Default Dark theme in theme picker**: Added `builtin_dark` plugin registration and included `'dark'` in trusted built-in theme choices so `Dark (Default)` is available in the theme selection list and Appearance settings. ([e3f1732])
- **Quick-pick lifecycle & abandonment cleanup**: Extracted `cancelActiveQuickPick` helper in `CommandPalette.tsx` to dispatch cancellation on `Escape`, backdrop close, mode switches, and before request replacement, preventing dangling worker promises. ([e3f1732])

## [2.25.0] - 2026-08-20

### Security
- **SSH host key verification (`known_hosts`)**: Prompts for confirmation when connecting to an unknown host for the first time, persists approved fingerprints to `~/.ssh/known_hosts`, and blocks connections with a warning if a host key has changed to protect against MITM attacks. ([9f61b28])
- **Consent-based SSH agent forwarding**: Per-connection opt-in toggle under Advanced Settings to forward one explicitly chosen private key or Vault credential. Every cryptographic signature request from the remote server requires approval via an interactive dialog with a 30-second expiry timer. ([9f61b28], [7b45919])
- **Plugin iframe isolation & command confirmation**: Dropped `allow-same-origin` from plugin iframes to prevent access to parent Tauri internals, added user confirmation prompts before executing plugin-requested SSH commands, and introduced a FIFO confirmation queue. ([48645c8], [c53f4f6])
- **AI provider API keys encrypted in Vault**: AI provider API keys (OpenAI, Anthropic, Gemini, Groq, Mistral) are stored encrypted with AES-256-GCM in the Vault, with automatic migration of legacy plaintext keys upon vault unlock. ([c050715], [c53f4f6])
- **Expanded AI secret redaction**: Masks command-line passwords (`sshpass`, `mysql -p`, `PGPASSWORD`), URL credentials, Basic/Bearer authorization headers, raw JWTs, cloud API keys, and truncated PEM private keys before sending terminal context to AI models. ([49e23f4], [c53f4f6])
- **Restricted file permissions & atomic vault exports**: Sets POSIX file mode `0600` on Unix for vault databases and managed private keys, and makes vault exports atomic via temporary staging. ([c050715], [c53f4f6])

### Added
- **Multi-platform auto-updater & background download**: Unified in-app updater across Windows, macOS, and Linux with silent background downloads, dedicated status bar progress indicator, and celebration toast upon launch. ([9952051], [9971575], [ecc61cf])
- **Status bar update indicator**: Translucent soft-highlight button in the bottom status bar displaying download progress (`Updating X%`), available update actions (`Download vX.X.X`), and one-click `Restart to update`. ([9952051])
- **Updater dev simulation suite**: Built-in interactive test controls in Settings → About and `window.zyncUpdater` (development mode only) to test auto-download, manual flow, and post-update celebration. ([9952051])
- **SSH agent forwarding documentation**: Canonical architecture and security guide in `docs/AGENT_FORWARDING.md`. ([b8e5e65])

### Fixed
- **Modal stacking over Settings**: Elevated z-index (`z-[15000]`) for global Vault unlock and SSH key passphrase prompts so they float cleanly on top of open Settings and Connection modals. ([dbf2cda])
- **Native restart on all platforms**: Added native Rust `app_relaunch` command ensuring clean restarts without permission or process lifecycle issues across Windows, macOS, and Linux. ([9952051])
- **Updater download reliability**: Clears stale update handles and retries failed background downloads. ([9971575], [ecc61cf])
- **Status bar placeholder cleanup**: Removed unused static "Ready" label from the bottom status bar. ([9952051])

## [2.24.0] - 2026-08-18

### Added
- **Import tunnels with connection files**: Zync JSON/`.zync` imports can include a `tunnels` array; import applies those forwards with the host so dummy and full workspace files work in one step. ([cb1cdc6], [af92092])
- **Export tunnels in `.zync` files**: Full connection export writes saved tunnels (stopped) into the `tunnels` array; scoped export includes only tunnels for the selected hosts. ([af92092])
- **Password → Vault on host create**: Password auth offers **On this host** or **Save to Vault**; vault path creates an `ssh-password` credential and links the host via `authRef` (no plaintext password on the host). ([060f1c2])
- **Notification center**: Modular notification package with public `notify.*` API for features/plugins. Toasts and the bell follow the chosen corner. Short-lived success/info stay on-screen only; errors/warnings and sticky/actionable items go to the inbox (localStorage, max 50, auto-prune after 7 days). Inbox: Clear all, hover/focus pause, gear prefs (position, DND, sound), in-session actions. ([fa72d25], [af92092])
- **Plugin notify bridge**: Plugins can emit `api:ui:notify` and receive action click results over the existing worker RPC (namespaced action ids, concurrent in-flight lock). ([cc51d57])
- **Notifications architecture docs**: Canonical `docs/NOTIFICATIONS.md` for the module layout, history policy, and plugin bridge. ([fa72d25])

### Changed
- **Connection form password storage**: Segmented **On this host** / **Save to Vault** choice when creating a password-auth host (vault must be unlocked for the vault path). ([060f1c2])
- **Status bar height**: Bottom bar is slightly taller again (36px, was 32px) for a bit more breathing room. Toast stack and notification center bottom offsets updated to match.
- **Toast enter animation**: Corner-aware fade/slide uses project CSS (`animate-fade-in-from-left` / `from-right`) instead of missing tailwindcss-animate utilities. ([af92092])

### Fixed
- **Full export keeps orphan tunnels**: Unscoped `.zync` export no longer drops tunnels whose host is missing from the connection list; filtering applies only to scoped export. ([af92092])
- **tunnels.json load errors on export**: Missing file still exports empty tunnels; read/parse failures surface instead of silently exporting no tunnels. ([af92092])
- **Partial tunnel import**: A single tunnel save failure no longer aborts the whole import; connections stay saved and a warning toast reports how many tunnels failed. ([af92092])
- **Notification duration guards**: `NaN`, negative, and non-finite custom durations fall back to type defaults so auto-hide timers stay valid. ([af92092])
- **Notification center a11y**: Backdrop under the modal, position control as a radiogroup with roving tabindex and arrow/Home/End keys, and focus trap that respects non-tab stops. ([af92092])

## [2.23.1] - 2026-08-16

### Added
- **Terminal font weight range**: Font Weight options cover the full CSS ladder Thin (100) through Black (900), not only Regular/Medium/Semi-bold/Bold. ([402ec67])

### Changed
- **Custom font in Font Family dropdown**: When the active stack is not a built-in preset, the Font Family select shows **Custom** with the saved stack instead of an empty “Select…” label. ([402ec67])
- **Default Shell icons**: Settings shell picker uses the same real shell icons as the tab bar (bundled assets, OS-extracted WSL icons when available). ([caa6e37])
- **Default window size**: Main window opens at 1300×800 (was 1000×700). ([b50b074], [79aee11])
- **Status bar height**: Bottom bar is slightly taller (32px) with larger type and icons for readability. ([b50b074])
- **Sidebar / AI toggles**: Moved from the top tab bar to the bottom status bar (sidebar left, AI right), with separators and tooltips that include keyboard shortcuts (e.g. Ctrl/⌘+B, Ctrl/⌘+I). ([b50b074])

### Fixed
- **Custom Font Stack after restart**: Multi-family custom stacks (e.g. JetBrainsMono Nerd Font + Sarasa Term SC) are no longer rewritten into built-in presets on load while `settings.json` still held the custom value. ([#93], [402ec67])
- **AI Settings provider switch**: Choosing a provider in Settings now writes that provider’s default model (same as the AI sidebar) so deep-merge no longer keeps the previous provider’s model id on disk. ([010a742])
- **Orphan Settings selects**: Windows local shell (missing WSL distro) and default file editor (uninstalled plugin) show an unavailable option instead of a blank “Select…” label. ([caa6e37])
- **Terminal font size range**: Appearance slider matches zoom (Ctrl/Cmd +/-) at 8–32px; load/save clamps into that range. ([caa6e37])
- **Settings save errors**: Terminal, local shell, ghost suggestions, and general settings surface a toast when persist fails (instead of silent rollback); failed updates no longer rethrow unhandled rejections from General handlers. ([caa6e37])
- **Tablet sidebar auto-collapse**: Narrow layouts collapse the sidebar for the session only and no longer write `sidebarCollapsed: true` into settings.json. ([caa6e37])
- **Raw settings.json last-known-good**: In-app raw editor saves promote the previous file to `settings.last-known-good.json` before overwrite; real read errors abort before overwrite; schema-invalid previous files log why LKG was skipped. ([caa6e37])
- **Open shell tab icon vs Default Shell**: Changing Settings → Default Shell no longer rebrands already-open local terminal tabs; shell is stamped at create/spawn so icons stay fixed. ([caa6e37])
- **Local shell id normalization**: Empty/`default`/padded Windows shell values normalize consistently for spawn and the Settings selector. ([caa6e37])
- **Local workspace chrome**: Status bar shows **Local** (not “No Connection”) on the local terminal workspace; top tab and sidebar New Terminal use the same Monitor icon. ([cb9ad27])
- **Status bar connection accuracy**: Green “Connected” only when the host status is actually `connected`; restored/offline hosts show offline (not a false green link). ([b50b074])

## [2.23.0] - 2026-08-13

### Added
- **Host auth docs**: Canonical `docs/CONNECTIONS.md` for add/edit host auth modes, storage split, and connect-time resolution. ([feee7bb])
- **Private Key paste → managed file**: Paste PEM under Private Key writes `{dataDir}/keys/` and stores only `privateKeyPath` on the host; new key passphrases are not written to the host record. ([fb93f5c])
- **Passphrase retention choices**: Encrypted local keys can ask every time, remember the passphrase in the OS credential store, or move the key and passphrase into Vault. ([fb93f5c])
- **Connect-time passphrase prompt**: Hosts with encrypted local keys can be saved without entering a passphrase; Zync prompts on the next connection and resumes the connection after the user responds. ([fb93f5c], [54f5d35])
- **Vault paste / import-file**: Vault tab can paste PEM or import a local key file into the vault on Save; Test uses ephemeral `{dataDir}/tmp-keys/`. ([fb93f5c], [26e702a])
- **Open File Manager Here**: Terminal context menu opens Files at the shell’s current directory (mirrors Files → Open Terminal Here) and keeps the initiating tab stable while Files loads. ([d98c8cc], [6bbda5b])

### Changed
- **Private Key vs Vault UX**: Key auth is local file / paste-as-file with local inspection and explicit passphrase retention; Vault owns existing / paste / import credentials. Selecting an existing system SSH agent remains deferred (issue #90). ([fb93f5c])
- **Connected folder membership**: Only fully `connected` hosts move into Connected — hosts stay in place while `connecting` so multi-click cannot retarget a neighbor. ([fb93f5c])

### Fixed
- **Sidebar multi-click connects neighbors**: Double/triple-click no longer opens the next host after the list reorders under the pointer. ([fb93f5c])
- **Vault status camelCase**: Locked/Unlocked wire fields use `vaultId` / `itemCount` (with renderer normalize for legacy snake_case) so unlock UI and credential assignment no longer disagree. ([#92], [fb93f5c])
- **Locked vault empty credential list**: Existing-credential picker prompts to unlock instead of “No items in vault yet.” ([fb93f5c])
- **Key-paste Test leftovers**: Local paste Test uses ephemeral tmp-keys (deleted after) instead of writing durable managed keys before Save. ([26e702a])
- **Private key readiness errors**: Missing, unreadable, and invalid private keys surface as key-readiness states instead of raw command failures. ([26e702a])
- **Shared key passphrase prompts**: Simultaneous jump-host and destination requests for the same encrypted key share one prompt instead of asking twice. ([54f5d35])
- **Vault conversion cleanup**: Moving a remembered local key passphrase into Vault forgets the device-stored copy after the host is saved. ([26e702a], [c6db231])
- **Stale auth-mode transitions**: Auth-method switches no longer leave stale passphrase or vault fields in the host form. ([1ca6932], [6bbda5b])

## [2.22.5] - 2026-08-09

### Added
- **Resume-session disconnect card**: Host-aware restore / offline / error UI for terminal and Files/SFTP with last-connected time, Enter-to-reconnect, Edit host, Open vault, and Files ↔ Terminal actions. Shared `relativeTime` helper; autofocus and Enter only when that surface is active so a hidden Files panel cannot steal input. ([481ad20])
- **All Hosts create menu**: Section header **+** opens New host / New folder / New tunnel (same options on All Hosts context menu). ([fc9981c])
- **Connected virtual folder**: Live sessions (`connected` / `connecting`) group at the top of All Hosts instead of a separate Active section; no host duplication. ([fc9981c])

### Changed
- **Sidebar host list polish**: Quieter host/remote row hover and selection, clearer search/filter hit targets, improved empty-state copy with **New host** CTA, Connected starts expanded with a visible count. ([946e94d])
- **Session restore / tab switch auto-connect**: Restored host tabs no longer open SSH on app restart or when switching to them in the tab bar. Connections stay disconnected until an explicit sidebar open or **Reconnect**. ([bbab9ce])

## [2.22.4] - 2026-08-07

### Added
- **Brand asset kit**: Canonical SVGs under `assets/` — app mark (`logo-icon.svg`), legacy backup, square and circular variants, wordmark/horizontal lockups (light + dark), monochrome marks, and banner art for marketing/YouTube. ([60fc375])
- **`ZyncMark`**: Shared mark component with `bare` / `borderless` / `ring` frames and theme or brand color variants for in-app chrome. ([b5d1e3d])

### Changed
- **App icon**: Desktop and mobile bundled icons (`src-tauri/icons/**`, `public/icon.png`) now use the free-floating rounded dark plate with indigo hairline ring and `>_` glyph. Cargo rebuilds when core icon files change (`build.rs`). ([60fc375])
- **Splash**: Boot splash and React fallback use a themed plated mark (panel + accent plate, accent ring and chevron, text underscore) with vignette, wordmark-style title, and a loading arc that travels the fixed logo ring path. Theme tokens only (no hardcoded brand indigo on splash). ([b5d1e3d])
- **Title bar mark**: Top-left chrome uses the background-less (`bare`) monochrome geometry via `ZyncMark`, themed with accent. ([b5d1e3d])
- **Brand hairline softness**: Logo SVGs, banner mark, and regenerated OS icons use a softer indigo plate ring (`stroke-opacity` 0.35) so the border matches the pre-rebrand banner rather than a full-bright indigo edge. ([688a927])
- **About mark**: Settings → About hero uses themed `ZyncMark` with `frame="ring"` (dark product plate, theme-accent ring at 70% opacity) and a light accent wash on the outer tilt card. ([688a927])

### Fixed
- **Ghost overlay vertical alignment**: Inline ghost text no longer sits several rows above the caret when terminal `lineHeight` is greater than 1. Cell **width** still comes from `.xterm-char-measure-element` (subpixel); cell **height** uses viewport `screenHeight / rows` because char-measure uses `line-height: normal` and underestimates real xterm row pitch. ([a901e71])
- **Terminal Ctrl+P command palette**: While the terminal is focused, **Ctrl+P** / **Ctrl+Shift+P** open the command palette via xterm custom key handlers (same reliability as **Ctrl+I**). Global `ShortcutManager` no longer dispatches the dead `ssh-ui:toggle-command-palette` event; it uses `zync:open-command-palette`, skips palette/AI chords when xterm is focused to avoid double-fire, and listens for `zync:ai-command-bar` so terminal **Ctrl+I** still toggles the AI sidebar. ([18fe3b9])

## [2.22.2] - 2026-07-16

### Fixed
- **Vault list privacy**: Credential labels, assignment/detail/history/restore modals, and related confirms/toasts respect **Settings → General → Show host addresses in lists**, so host addresses stay hidden in vault UI when that option is off. New secured-key labels avoid embedding `user@ip`. ([5dd0c07])
- **AI provider selection**: Partial `settings.ai` (e.g. Mistral without `enabled`) no longer fails parse and silently falls back to Ollama. Serde defaults, soft recovery on read, and full AI object persistence when changing provider/model. ([5dd0c07])
- **Agent mode routing**: Short greetings no longer force Ask mode while Agent is selected. ([5dd0c07])
- **Missing API key UX**: Cloud providers fail fast in the AI sidebar with a clear in-chat message and **Open Settings → AI** deep link (all BYOK providers, not only Mistral). ([5dd0c07])

### Changed
- Shared privacy label helpers and setup-error copy; AI settings rollback is key-scoped so concurrent AI updates are preserved. ([5dd0c07])

## [2.22.1] - 2026-07-14

### Fixed
- **Ghost mid-token spacing**: History completions no longer invent a leading space (e.g. `ls` + `lsblk` no longer ghosts as `ls blk`). Normalize passes provider suffixes through; path suggest owns spaces for bare `cd` path args; ranking prefers mid-token matches over spaced new-word entries. ([34192d9])
- **Ghost SSH echo lag**: Inline ghost positions from line origin + typed display cells when the caret lags remote echo, so faded text does not stack under delayed keystrokes. ([34192d9])
- **Ghost overlay cell metrics**: Overlay segments use terminal display width (wide CJK/emoji, combining marks) and measured xterm cell size; wrap prediction clamps to the viewport bottom row. ([34192d9])
- **Path bare-command false positive**: `cd cd` (and similar) is no longer treated as bare `cd`; partial stays the argument and no leading space is injected. ([64fb421])
- **Ghost overlay combining marks / emoji width**: Zero-width marks merge into the previous base glyph; ZWJ/skin-tone clusters use grapheme-aware cell width. ([64fb421])

### Changed
- **Ghost spacing ownership**: Frontend no longer rewrites suggestion suffixes; backend ranking and normalize own mid-token vs new-word boundaries. ([34192d9])
- **Mid-token ranking constant**: History mid-token score boost is a named constant. ([64fb421])

## [2.22.0] - 2026-07-12

### Added
- **Multi-location host catalog**: Merge local hosts with provider inventory by stable `logicalId`; All / Local / Remote filters, session inventory cache, and Keep / Keep-and-open materialize (host + referenced credentials). ([5abc280], [f6a5e06])
- **Shared sync readiness store**: Single source of truth for Google OAuth + collection encryption (`connected` / `configured` / `keyCached`) used by Sync & Backup and All Hosts so status cannot diverge. ([c0c46a0])
- **Vault sidebar attention**: Quiet cues for setup / unsecured credentials / locked vault without nagging when nothing needs action; Vault destinations open from a compact popup menu. ([c0c46a0])

### Changed
- **All Hosts chrome**: Sticky section header and search/filter bar; host list scrolls underneath. New host button only when the catalog is empty. ([f6a5e06])
- **Location chips**: Hide local-only badges; multi-location rows still show provider marks with theme-token chip chrome. ([f6a5e06])
- **Provider collection lifecycle**: Unlock / lock / setup / recovery-key changes notify listeners so host inventory refreshes with encryption state. ([c0c46a0])

### Fixed
- **Stale “Unlock Google encryption” on All Hosts**: Inventory gates on shared readiness after Sync & Backup unlock. ([c0c46a0])
- **Theme-token warning banners**: Recovery key, Sync setup, Sync card, Vault secure-to-vault, and domain gate copy use `--color-app-*` (Zync themes via `data-theme`, not Tailwind `dark:`). ([c0c46a0])
- **Secure-to-vault badge noise**: Missing key-file hosts no longer count as forever-unsecured. ([c0c46a0])
- **Key-wrap download / apply**: Only explicit missing-object means “no wrap”; wrong wrap version or provider is rejected; transient provider errors are not treated as missing wrap. ([c0c46a0], [9014826])
- **Jump-host restore IDs**: Filtered Keep/restore chain uses normalized host ids for dedupe while preserving original casing for object names. ([9014826])
- **Host inventory cache**: Scoped by provider account (email); cleared on disconnect so a previous Google account’s remote list cannot linger. ([9014826])
- **Sync domain actions**: Google OAuth connect in-flight no longer disables Upload/Restore when encryption is already ready. ([9014826])
- **Keep / materialize error handling**: Restore vs local reload failures separated; success toast suppressed when list reload fails; remote Keep actions clear busy state without unhandled rejections. ([5abc280], [f6a5e06], [9014826])

## [2.21.0] - 2026-07-09

### Added
- **Dynamic / SOCKS forwarding (`ssh -D`)**: New `type: "dynamic"` tunnel — local SOCKS5 proxy through the SSH session (`tunnels/socks5.rs`, `tunnels/dynamic.rs`). UI preset, Add Tunnel modal, copy `socks5://` URL, `-D` import support.
- **Tunnel reconnect restore**: On reconnect, Zync restarts tunnels that were active before disconnect plus any with per-tunnel **auto-start** enabled (`tunnelReconnectService.ts`).
- **Tunnel documentation**: Canonical `docs/TUNNELS.md` — architecture, lifecycle, manual QA playbook, improvement plan.
- **Tunnel tests**: `tests/tunnelReconnectService.test.mjs` for reconnect + auto-start merge behavior; Rust unit tests for SOCKS5 parsing and `ssh -D` command import.

### Changed
- **Tunnel start path**: All UI surfaces use `tunnelSlice` → `tunnel:start` (honors saved `bindAddress`); removed 30s status polling from tunnel UIs.
- **Tunnel backend layout**: Tunnel subsystem consolidated under `src-tauri/src/tunnels/` (`commands.rs` IPC, `manager.rs` runtime).
- **Add Port Forward wizard**: Redesigned as a two-step create flow — type selection with SVG diagrams, then configuration. Refined diagram animations and form layout; edit opens on the configuration step.
- **Port Forward list**: List-first layout with footer type badges (SOCKS-style), port-flow chips, full-width list/grid, grid/list toggle on per-host PF, and `active/total` group counts.
- **Add Tunnel modal**: Label clarified to “Auto-start tunnel when connection opens”.

### Fixed
- **Add Port Forward modal**: Target Server label no longer inherits the select field background.
- **Tunnel status on transport drop**: Active tunnels flip Off when the SSH pipe breaks (WiFi loss, idle timeout). Backend detects fatal session errors (`Channel send error`, etc.), probes the session every 15s while a forward is running, and tears down listeners via `session_failure.rs` watcher.
- **Transport drop scope**: `stop_tunnels_for_connections` stops only **runtime-active** forwards — saved but idle tunnel configs on the same host are no longer spammed with “not found in listeners”.
- **Transport drop + terminals**: `connection:transport-lost` uses `handleTransportLost` (suspend PTY, preserve tabs/scrollback, `pendingRestore`) instead of full `disconnect()` — terminal tabs no longer disappear on unexpected disconnect.
- **Transport drop backend**: New `ssh_transport_lost` drops the dead session without `close_by_connection`; PTY EOF also emits `connection:transport-lost`.
- **Tunnel list reconcile**: `tunnel:list` / `tunnel:reconcileConnection` probe dead sessions and sync stale “active” status.
- **Tunnel IPC**: `tunnel:start` mapping in `tauri-ipc.ts` — was missing `{ id }` payload after unify.
- **SSH disconnect**: `ssh_disconnect` now stops runtime tunnels for the connection (no leaked listeners / stale active status).
- **Tunnel runtime IDs**: Scoped by `connectionId` + endpoints — fixes cross-connection port collision.
- **Port conflict revert**: Stopping after alternate-port swap no longer leaves the On/Off toggle stuck active.
- **TunnelManager crash**: Stable empty-array Zustand selector (fixes infinite re-render on mount).
- **Reconnect failures**: Toast when a tunnel fails to restart after reconnect.
- **Code review hardening**: Transport-lost stops tunnels before session removal; bounded SSH session probes; runtime mutex snapshots to avoid deadlocks; SOCKS handshake cancel/timeout; PTY emits `connection:transport-lost` before `terminal-exit` on EOF; `-D` hostname bind import; `tunnel:reconcileConnection` IPC payload fix; Add Tunnel port bounds and bulk-row a11y.

## [2.20.1] - 2026-07-07

### Added
- **Ghost native shell policy**: Settings → Terminal → Ghost suggestions → **Native shell policy** (`auto` / `always` / `off`) suppresses inline ghost when fish is active or zsh autosuggestions are detected (probes `~/.zshrc` and related init files on host and WSL). ([7ecf0a5])
- **WSL path completion**: Local WSL terminals list the Linux filesystem via `fs_list_wsl` / `wsl_get_cwd` instead of Windows `%USERPROFILE%`; spawn shell is persisted on the tab; prompt sniffing supports `host:~ $` themes. ([d2cef31])
- **Ghost cwd tracking**: Passive cwd extraction from PowerShell (`PS E:\path›`) and common Unix prompts in PTY output; spawn cwd is seeded on `terminal-ready` when OSC 7 is unavailable. ([ee1b6c4])
- **Ghost documentation**: `docs/TERMINAL_GHOST.md` — consolidated architecture, suggestion engine, settings, and future plans. ([0df3d49])
- **Ghost suggest v2 (P5)**: Backend-first `ghost_suggest_v2` IPC — Rust decides history vs path in one engine; renderer calls a thin TS client. Path listing moved to `path_suggest.rs` (local, SSH SFTP, WSL). ([2245969])
- **Ghost context ranking (P6)**: Cwd boost/penalty and recent in-session commands from terminal scrollback improve history and path picks per scope. ([2245969])
- **Ghost SSH history seed (P7)**: Opt-in **Import remote shell history on connect** reads `~/.zsh_history` / `~/.bash_history` once per host over SFTP (never logged). ([2245969])
- **Ghost spacing debug**: With `localStorage.setItem('zync:ghost-debug', '1')`, v2 responses include `rawSuffix` and `spacingReason` for suffix normalization. ([2245969])

### Changed
- **Ghost escape handling (P2)**: Left/Right/Home/End and history keys desync the input tracker without wiping the line buffer; hard reset remains on Enter/Ctrl+C/Ctrl+U. ([7ecf0a5])
- **Ghost path completion**: Bare `cd` skips history fallback (avoids `cd ..` from unrelated history); WSL listings use longer timeouts, prefetch, and shared `WSL_FS_LIST_TIMEOUT_MS`. ([d2cef31])
- **Documentation**: `docs/TERMINAL_GHOST.md` — WSL path completion, architecture, scaling limits, and shipped robustness notes. ([a55b4db], [0df3d49])
- **Ghost suggestions (inline only)**: Inline faded suffix, history frecency, and filesystem path completion remain. Path commands such as `cd` and file-aware commands again show inline ghost suffixes (previously deferred to the popup list). Rust `ghost_candidates` IPC is retained for a future popup v2 rebuild. ([336d54d])
- **Ghost shell-safe keys**: Tab always forwards to the shell for native completion (fish/zsh/bash Tab completion). Right arrow accepts inline ghost; Tab dismisses ghost and pauses new suggestions until the line resets (Enter/Ctrl+C/Ctrl+U). ([a68a705])
- **Ghost path listing connection id**: Filesystem ghost suffixes call `fs_list` with the workspace connection id instead of the history scope key. ([ee1b6c4])
- **Documentation**: Updated ghost docs for inline-only architecture and Tab desync behavior. ([d5f8cee], [0df3d49])
- **Ghost TS path layer**: Removed duplicate `pathCompletion.ts`; cwd tracking keeps `commandTokens.ts` / `pathUtils.ts` helpers only. ([2245969])

### Fixed
- **Ghost pipeline suggestions (P4)**: Path completion and cwd tracking parse the active command segment after `|`, `&&`, and `;`; history matches pipeline tails with correct leading-space suffixes. ([c6442e9])
- **Ghost suggestion spacing**: Inline suffixes add a leading space when the typed line lacks trailing whitespace; duplicate space is stripped when the user already typed one. ([c6442e9])
- **Ghost WSL tilde listing**: Local WSL tabs expand `~` / `~/…` via `wsl_get_cwd` before `fs_list_wsl` instead of sending empty or `.` paths. ([c6442e9])
- **Synced terminal navigation**: `terminal:navigate` issues shell-specific `cd` commands (cmd `/d`, PowerShell `Set-Location`, POSIX tilde-safe paths) based on the live PTY session. ([ba187a5])
- **Ghost open-quote paths**: Filesystem suggestions still run inside open quotes (e.g. `cd "My D`); history is suppressed until the quote closes. ([ba187a5])
- **Ghost remote home listing**: Remote `~` paths no longer normalize to SFTP `.` before home expansion. ([ba187a5])
- **Ghost Windows drive root**: `cd ..` from `C:\` or `C:` stays at the drive root instead of collapsing. ([ba187a5])
- **Ghost overlay metrics**: Inline suffix position refreshes when cell width/height change, not only cursor left/top. ([ba187a5])
- **Ghost prompt sniffing**: PowerShell cwd regex requires a real path prefix; sniffer state clears on terminal teardown; PTY output pre-filter skips non-prompt chunks. ([ba187a5])
- **Ghost SSH cwd seed**: Remote `fs_cwd` seed on `terminal-ready` uses the same timeout discipline as remote `fs_list`. ([ba187a5])
- **WSL zsh probe**: `read_wsl_zsh_init_files` times out and terminates stuck `wsl.exe` children; `~/…` list scripts use `"$HOME"/'suffix'` quoting. ([ba187a5])
- **SSH terminal reconnect cwd**: Restoring `lastKnownCwd` `~` no longer sends `cd '~'` (bash treats quoted tilde as a literal path); home reconnect clears the banner only; `~/…` paths use shell-safe tilde quoting. `terminal:navigate` uses the same POSIX cd path helper. ([8099dd3])
- **Ghost SSH path completion**: Remote `fs_list` uses a 900ms timeout; `~` / `~/…` paths expand via cached remote home from `fs_cwd`; home dir is seeded on SSH `terminal-ready`. Opt-in debug logging via `localStorage.setItem('zync:ghost-debug', '1')`. ([8099dd3])
- **Ghost WSL listing**: `fs_list_wsl` inlines paths in `wsl.exe` scripts (host spawn drops shell assignments); fixes empty `WSL list failed` errors. ([d2cef31])
- **Ghost WSL wrong suggestions**: Path completion resolves WSL only on local tabs; Linux cwd inference no longer misroutes SSH sessions to `fs_list_wsl`. ([d2cef31])
- **Ghost WSL cwd races**: `fetchWslCwd` uses a timeout and generation guard so stale results cannot overwrite cwd after PTY respawn. ([d2cef31])
- **Ghost cwd tracking**: `cd ..` from bare `~` returns unknown cwd instead of guessing `/`; shared `isAbsoluteOrHomePath` helper with path completion. ([d2cef31])
- **Ghost overlay alignment**: Position inline suffix relative to the overlay parent using `.xterm-screen` offset and measured cell height so ghost text sits on the cursor row under WebGL and DOM renderers. ([a91e477])
- **Ghost path completion cwd**: Bare `cd` lists the current directory; `~` maps to local HOME or remote SFTP cwd for directory and file-aware commands; relative multi-segment paths (e.g. `cd foo/bar`) resolve against tracked cwd; `cd ..` handles `~/…` parents correctly. ([ee1b6c4])
- **Ghost cwd after `cd`**: `lastKnownCwd` updates on submitted `cd` / `pushd` commands (Enter) only — not when partially accepting an inline ghost suffix. ([ee1b6c4], [a68a705])
- **Ghost Tab desync history**: After shell Tab completion, Enter no longer commits a stale input-tracker line buffer to ghost history or cwd inference. ([a68a705])
- **Ghost suffix spacing (P5+)**: Partial command names glue without a space (`c` → `lear`); bare `cd` gets a space before dot/absolute paths (`.acme.sh/`, `/usr`); multi-token new words keep history leading space (`git status` + ` modified`). ([2245969])
- **Ghost history import**: Zsh backslash-continued EXTENDED_HISTORY lines reassemble correctly; bash `#` metadata lines skipped. ([2245969])
- **Ghost history seed**: Skips when remote home path fetch fails (no silent `/` seed); SFTP read timeouts no longer clear a healthy session; batch import uses HashSet dedup. ([2245969])
- **WSL zsh probe stdin**: `read_wsl_zsh_init_files` sets stdin to null so background probes cannot hang on inherited input. ([2245969])
- **Release build**: Removed unused import in `useTerminalGhost.ts` that failed TypeScript on CI (`tsc` exit 2). ([bee917a])

### Security
- **Ghost password leak**: Detect hidden-input prompts (`sudo`, `su`, SSH `Password:`, passphrases) and suppress inline ghost plus history commits while active; block credential-like tokens from ghost history storage and suggestions (including alphanumeric passwords such as `su` credentials). SSH history import and the secret prompt sniffer use the same credential filter; prompt detection clears its PTY tail buffer so secret-input mode is not re-entered on every output chunk. ([5ebdaaf])

### Removed
- **Tab popup ghost suggestions**: Removed the Tab-triggered completion list overlay, popup state/routing modules (`GhostSuggestionListOverlay`, tab/popup controller stack), and the **Tab popup suggestions** setting toggle. Tab no longer opens or navigates a Zync list. Removed auto-open popup while typing when multiple candidates matched. Context-menu suggestion actions now cover inline accept only (no multi-item popup list). ([336d54d])

## [2.19.2] - 2026-07-02

### Added
- **Connection list privacy**: Settings → General → Privacy → **Show host addresses in lists** (default off). Sidebar, welcome, command palette, quick connect, and connection pickers use display names with `SSH, username` secondary labels; full endpoints remain in connection details. ([3e024e4], [4e1408c])

### Changed
- **README**: Restructured for v2.19 with local terminal, data ownership, APT install, documentation links, and workspace hero assets. ([2d709ca], [9533afc])
- **Documentation**: Consolidated `docs/SECURITY.md` and `docs/TERMINAL.md`; refreshed ghost suggestions docs; removed obsolete terminal roadmap. ([7ab6d17])

## [2.19.1] - 2026-06-29

### Added
- **Terminal font weight**: Settings → Appearance → Terminal → **Font Weight** (Regular / Medium / Semi-bold / Bold); bold ANSI text uses a paired heavier weight. ([a5e45f2])
- **Windows terminal typography defaults**: Settings → Appearance → Terminal recommended reset uses Consolas-first stack, 15px size, and medium (500) weight. ([a5e45f2])
- **Idle host PTY suspend (opt-in)**: Settings → Terminal → **Suspend idle host shells** suspends background workspace host PTYs after a configurable idle timeout (scrollback preserved; press Enter to resume). Shells with output or buffered input since the host was backgrounded stay alive until quiet. ([3b05fec])
- **PTY output channel streaming**: `terminal:create` accepts a Tauri `Channel`; batched PTY output is framed as u32 LE generation + raw bytes. `terminal-output-*` events removed. ([517ff30])
- **Process-aware idle suspend probe**: `terminal_has_active_processes` IPC uses a local sysinfo child-tree scan (fail-closed) to defer idle suspend while child processes are running. ([517ff30])
- **Shell exit closes tab**: Natural shell `exit` (local reader / remote SSH manager) emits `terminal-exit` and closes the shell tab. ([517ff30])

### Fixed
- **Terminal live theme sync**: Theme and accent changes apply to open terminals immediately without reload. ([6183150])
- **Light theme terminal colors**: Gruvbox Light, Solarized Light, Catppuccin Latte, and other `mode: light` themes use a high-contrast ANSI palette so prompts and errors stay readable. ([6183150])
- **Theme variant detection**: Terminal palette follows each theme plugin manifest `mode` field (with luminance fallback). ([6183150])
- **Custom accent on theme change**: Selecting a new theme clears a custom accent so the theme default applies. ([6183150])
- **Terminal font weight on GPU**: Font weight changes rebuild the WebGL glyph atlas and apply on DOM fallback. ([a5e45f2])
- **Idle suspend message**: Suspend banner writes synchronously (PTY kill does not emit `terminal-exit`); idle guard clears only after `terminal-ready`. ([3b05fec])
- **Idle suspend timers**: Pending jobs cancel when the setting is disabled; idle timeout minutes clamped at the settings store boundary. ([3b05fec])
- **Terminal spawn errors**: Unreachable host / offline network failures show a user-friendly reconnect message instead of raw OS error codes. ([238e3fd])
- **Local terminal gate**: Local shell mounts without a remote `activeConnectionId`. ([238e3fd])
- **Terminal clipboard**: Context menu Copy/Paste uses the shared Tauri-with-browser-fallback clipboard path. ([238e3fd])
- **Terminal search focus**: Closed search bar is removed from the DOM so it cannot receive keyboard focus. ([238e3fd])
- **Idle suspend busy deferral**: Background shells with past activity no longer stay busy forever; quiet baseline advances after each deferral. ([5504a33])
- **Terminal spawn error matching**: Unreachable-host message limited to DNS/network failures; reachable-host errors (e.g. connection refused) keep raw backend text. ([5504a33])
- **Idle timeout accessibility**: Idle suspend minutes input exposes an accessible name for screen readers. ([5504a33])
- **Terminal shortcut guards**: Global paste/find skip when no xterm instance is mounted (e.g. disconnected view). ([5504a33])
- **Programmatic PTY close**: `close` / `close_by_connection` tear down handles without emitting `terminal-exit` (natural exit paths only). ([517ff30])
- **Local PTY exit hang**: Local reader waits on the child process in parallel with PTY read so PowerShell `exit` does not stall. ([517ff30])
- **Local terminal theme sync**: Theme and opacity changes apply to the local shell when no workspace connection is active. ([f03aeb5])
- **Terminal search interaction**: Clicking the search bar no longer steals focus from the input; right-click on search/controls no longer opens the terminal context menu. ([f03aeb5])
- **Idle host suspend reliability**: Stale suspend jobs are ignored after reactivation; process-busy tabs use a minimum retry delay; missing PTY sessions defer suspend instead of treating as idle. ([f03aeb5])
- **Settings keyboard navigation**: Arrow keys on the inner App/Terminal control no longer also switch outer settings tabs. ([15f515d])
- **Settings accessibility**: Theme, accent, and cursor selectors expose selected state via `aria-pressed`. ([15f515d])

### Changed
- **Terminal module layout**: Split `Terminal.tsx` into focused hooks and components; route tab destroy through `terminalService`; remove deprecated canvas renderer aliases. ([d872b3d])
- **Terminal xterm options**: Centralized xterm 6 init in `xtermOptions.ts`; scrollback increased to 5000 rows; local Windows ConPTY uses `windowsPty` heuristics. ([ae2af4c])
- **Idle host PTY suspend policy**: Local workspace shells are excluded from idle suspend; remote host shell tabs share one idle timer (no immediate kill on sidebar host switch). ([517ff30])
- **Settings Appearance layout**: App | Terminal segmented control; theme and accent under App; terminal font, ligatures, opacity, transparency, and cursor under Appearance → Terminal. ([15f515d])
- **Settings Terminal tab**: Behavior-only — GPU rendering, idle host suspend, local default shell (Windows, moved to top), ghost suggestions; intro links jump to Appearance for look-and-feel. ([15f515d])

### Internal

- **PTY output channel teardown (dev)**: Dev HMR revokes output channel callbacks to avoid Tauri "callback id" warnings; production tab close silences the channel without user-visible change. ([517ff30])
- **PtySession struct cleanup**: Removed unused `term_id`, `generation`, and `app_handle` fields from Rust `PtySession`; silences `dead_code` warning in dev builds. ([cad54e4])
- **Terminal module layout**: Extracted `TerminalHost.tsx` presentation shell; canonical `LOCAL_TERMINAL_CONNECTION_ID` in `connectionIds.ts` with `tabService` re-export. ([cad54e4])

## [2.18.0] - 2026-06-28

### Added
- **Terminal xterm 6.x Upgrade**: Bump `@xterm/xterm` to 6.x; remove deprecated `@xterm/addon-canvas`. WebGL remains primary; GPU-off, init failure, and context loss fall back to xterm's built-in **DOM renderer**. Renderer types, diagnostics, and Settings → Terminal labels updated from canvas to DOM. Theme and vibrancy/transparency align with xterm 6 CSS; WebGL restores on active shell tab switch; ghost overlays use subpixel char-measure sizing; renderer setup is hardened for in-flight WebGL→DOM transitions, per-session settings cache, and `desiredKind` policy owned by `syncTerminalRenderer()` only. ([21a2c5d], [571fe5f])
- **Terminal Renderer Tests**: `needsTerminalRendererSetup()` helper, `tests/terminalRendererSetup.test.mjs`, and expanded controller/diagnostics coverage. ([21a2c5d])

### Changed
- **Modal `explicitDismissOnly`**: When set, Escape, overlay click, and header close are disabled so dismissal is only via in-content actions. ([571fe5f])
- **Terminal Roadmap**: `docs/TERMINAL_ROADMAP.md` updated for the xterm 6 upgrade and DOM fallback renderer. ([21a2c5d])

## [2.17.0] - 2026-06-27

### Added
- **Terminal P2 Output IPC**: PTY output events encode payload as base64 instead of JSON `number[]`; frontend `decodeTerminalOutputData()` accepts base64 and legacy array payloads. ([5e87642])
- **Terminal Panel Restore**: `restoreTerminalDisplay` and `isTerminalDomMeasurable` refit/redraw xterm after Files/Dashboard overlay; agent tests for panel restore and scrollback preserve. ([5e87642])
- **Terminal Phase 2 Lifecycle Extraction**: `spawnTerminalFromStoreContext`, `resolveLazyPtyAction`, `attachTerminalLifecycleListeners`, `syncTerminalResize`, and `terminalConnectionWakeup` modules; `connection-wakeup` dispatched on SSH reconnect; integration tests for spawn → ready → resize → suspend → respawn generation chain. ([d15f536], [a684bb5])
- **Terminal Phase 1 Hardening**: Serialized async `onData` via per-session input queue; input gated on `terminal-ready` and suspended PTY state; hidden-tab `ResizeObserver` skips fit/IPC; local PTY output batching (8ms / 4KB) mirroring remote path. ([d15f536], [a684bb5])
- **Lazy PTY Spawn**: PTYs spawn when a shell tab is first selected. Switching hosts, local terminal, internal shell tabs, or Files/Dashboard overlays keeps shells and scrollback alive. ([d15f536], [5e87642])
- **Terminal PTY Lifecycle Module**: `spawnTerminalSession` / `suspendTerminalPty` in `src/lib/terminal/ptyLifecycle.ts` with agent tests for spawn, suspend, and input-pipeline buffering. ([d15f536], [a684bb5])
- **Terminal Resize Unification (roadmap 5.2)**: `createResizeScheduler` (60ms trailing edge) + `safeFitTerminal`/`syncTerminalResize` primitives in `src/lib/terminal/terminalFit.ts`; all fit/sync triggers now funnel through the scheduler. ([d15f536])
- **Terminal GPU Acceleration (WebGL)**: Modular `src/lib/terminal/` renderer stack — policy, WebGL2 probe, lazy `@xterm/addon-webgl` load, session-scoped state, context-loss handling, and canvas fallback via `@xterm/addon-canvas`. Settings → Terminal adds a **GPU Acceleration** toggle (default on). ([15576ab])
- **GPU + Font Ligatures**: WebGL and `LigaturesAddon` can run together using xterm’s recommended activation order (WebGL → ligatures → WebGL reactivate for texture-atlas font features). ([15576ab])
- **Terminal Renderer Status**: Settings → Terminal shows live renderer health for the active tab (GPU active, canvas fallback, or GPU off) with WebGL2 availability and a refresh control. ([15576ab])
- **Terminal Renderer Tests**: `npm run test:terminal-renderer` and agent-test coverage for policy, WebGL probe cache, session ownership, controller sync/reactivate, and diagnostics. ([15576ab])
- **Terminal Roadmap**: `docs/TERMINAL_ROADMAP.md` — optimization/robustness audit, P0/P1 priorities, and GPU implementation notes. ([15576ab])

### Fixed
- **Tab Switch Performance**: Shell ↔ Files and shell-tab switches are much faster by mounting one active workspace UI, one active shell terminal, and keeping FileManager warm after first visit (CSS hide + memo) instead of remounting heavy panels on every switch. Background shells and running apps stay alive in `terminalCache`/PTY. ([e6e9e3f])
- **Session Data Directory**: Custom `dataPath` no longer caches a default fallback after a transient create failure; stale invalid paths log once and retry until settings are corrected. ([e6e9e3f])
- **Terminal Accent Theme**: Non-hex accent colors (`rgb()`, etc.) no longer produce invalid xterm selection and highlight colors. ([e6e9e3f])
- **Shell Tab UI State**: Search, ghost suggestion, and context-menu state reset when switching shell tabs without remounting the terminal component. ([e6e9e3f])
- **Terminal Files Scrollback**: Returning from Files/Dashboard no longer blanks the active shell — PTYs stay alive under the overlay, display restore runs only for the visible tab, and GPU refit avoids tearing down WebGL on panel return. ([5e87642])
- **Terminal Ghost IPC (P2)**: Ghost suggestion handlers skip IPC when the shell tab is hidden. ([47cfc18])
- **Connecting Screen Transparency**: Host connection loading no longer flashes fully transparent when vibrancy/terminal transparency is enabled — connecting and error states use an opaque shell and skip the tab fade-in animation. ([e6e9e3f])
- **Terminal External Writes**: Snippet, plugin, and command-palette terminal injections now route through `queueTerminalInput` (ready/suspend gating) instead of direct `terminal:write` IPC. ([d15f536])
- **Input Queue Drain**: `clearTerminalInputQueue` bumps a per-session epoch so in-flight ghost tasks cannot apply stale input after suspend/destroy. ([d15f536])
- **Terminal Child Cleanup (5.7)**: Local PTY sessions now explicitly `child.kill()` on close instead of relying on Drop. ([8d17335])
- **Input Batching Perf (5.8)**: `pendingInputBytes` is tracked incrementally; avoids full re-encode of pending input on each keystroke. ([1fd77d5])
- **Reconnect Tab Preservation (5.9)**: `clearTerminals` now supports `preservePendingRestore`; SSH disconnect marks tabs with `pendingRestore` so they survive for restore flow. ([1fd77d5])
- **Reconnect race & handle cleanup**: Added `reconnect_lock` guard; only drop handles on full success path; removed stray console.log of connection config. ([8d17335], [1fd77d5])
- **Terminal Resize Hardening**: Layout transitions always run visual `fit()` while deferring PTY resize IPC until settle; removed legacy width pinning; added window-resize refit, post-fit screen refresh, layout-transition safety timeout, and terminal container fill CSS to keep the xterm canvas aligned with its host. ([c10c082])
- **Dev Single-Instance Focus Steal**: `tauri dev` no longer focuses the installed production app — single-instance guard is release-only (`debug_assertions` off) because dev and production share the same app identifier. ([c10c082])
- **GPU Off Blank Terminal**: Turning off GPU acceleration no longer wipes the active terminal — WebGL dispose now loads the explicit canvas renderer and refreshes the buffer so existing tabs stay visible and usable. ([15576ab])
- **WebGL Reactivate Races**: `reactivateTerminalWebgl` coalesces concurrent loads through the shared `loadPromise` used by `syncTerminalRenderer`. ([15576ab])
- **FileManager Visibility Guard**: Keyboard and sync effects no longer run when the files panel container ref is missing.
- **Welcome Screen AI Targeting**: AI sidebar clears connection targeting while the welcome screen is shown.
- **Terminal Session Polish**: Theme reapplies when swapping cached xterm instances; focus timers clear on detach; `clearTerminals` persists session state; search Escape handler stays in sync on cached terminals.
- **Vault Passphrase Autocomplete**: Vault and Google sync unlock/setup password fields set appropriate `autocomplete` attributes.
- **Recovery Key Modal**: Dismiss only via the in-content confirmation action — no forced header close button or dev accessibility warning.

### Changed
- **Active Workspace UI**: Main content mounts one `TabContent` for the selected host tab; terminal React UI mounts only for the active shell on Terminal view while xterm/GPU state stays in `terminalCache` when opening Files or Dashboard. ([e6e9e3f])
- **Terminal Lifecycle Split**: `useTerminalLifecycle` and `useTerminalTheme` extracted from `Terminal.tsx`; `WorkspaceTabBar` isolates shell-tab store subscriptions from feature panel renders. ([e6e9e3f])
- **Terminal Files Overlay Layout**: Terminal panel stays laid out under Files/Dashboard (`invisible` overlay) instead of `display: none`, preserving xterm geometry and renderer state. Superseded for tab-switch perf by cache + selective mount above. ([5e87642], [e6e9e3f])
- **Terminal Module Layout**: Moved `Terminal.tsx` to `src/components/terminal/`; extracted `terminalCache`, ligatures, renderer setup, and instance lifecycle (`destroyTerminalInstance`, `getTerminalRecentLines`) into `src/lib/terminal/`. Store and AI context now import from `lib/terminal` instead of the React component. ([b0cfd5f], [d15f536])

## [2.16.1] - 2026-06-15

### Fixed
- **CodeQL CI Alerts**: Add explicit `permissions: contents: read` to the CI workflow and move vault crypto known-answer test vectors into `src-tauri/test-fixtures/vault_crypto_vectors.json`. ([6a51a70], [e64d2c1])
- **Vault-Backed SSH Reconnect**: Terminal reconnect after a pipeline break now resolves vault credential refs against an unlocked vault instead of failing with a hard lock error, and no longer resurrects connections removed while reconnect was in flight. ([dec2bc1], [ce57b8e])
- **Multi-Instance Vault Lock Handling**: `DatabaseAlreadyOpen` is detected as `vault_in_use` rather than an uninitialized vault; only redb lock conflicts map to `InUseByAnotherInstance`, with other open errors surfaced as storage failures. ([018063c])
- **Vault Unlock Stale Error Handling**: `requestUnlock` no longer skips the unlock modal when a prior `vault_in_use` error lingers after a successful vault status refresh. ([ce57b8e])

### Added
- **Single-Instance Local Vault Docs**: Documented why only one Zync process can open `vault.redb` at a time, expected `vault_in_use` behavior, workarounds, and deferred vault-broker direction. ([f83b09d])

### Changed
- **Single-Instance Desktop Guard**: Launching a second Zync window on desktop OS targets now focuses the existing instance via `tauri-plugin-single-instance` instead of opening a competing vault lock. ([018063c])
- **Vault In-Use UX**: Vault status, unlock modal, and connect flows surface a dedicated in-use state, block Create Vault when another instance holds the lock, and require explicit refresh from `VaultStatusCard`. ([018063c])

## [2.16.0] - 2026-06-15

### Added
- **Global Vault Workspace**: Vault as a first-class sidebar/workspace with profile-based navigation for Local Vault and Google Vault Sync, dedicated panels, unlock/recovery flows, and command-palette entries. ([6e8dd42], [d9d3663])
- **Vault Core Backend Foundation**: Crypto, schema, storage, lifecycle commands, and migration scaffolding for encrypted credential storage and recovery. ([6e8dd42])
- **Google Drive Vault Sync**: Connect/disconnect/backup/restore IPC and command module for encrypted vault sync. ([8cdb20d])
- **Vault Credential Identity Model**: Durable `credentialId` identity, key-first creation/assignment, auth-ref relinking/backfill, and lifecycle docs. ([1d865ed], [bdbd81b], [bf01457])
- **Vault Credential Revision History**: Revision snapshots and restore across backend, IPC, and Vault workspace UI. ([e0409f4])
- **Provider App-Data Sync**: Manual Google-backed domains for hosts, tunnels, snippets, and settings with domain status, policy metadata, and frontend IPC helpers.
- **Sync & Backup Workspace UI**: List-card rows aligned with Local Vault styling, grouped domain sections, sidebar split navigation, and clearer Upload/Restore affordances.
- **Connections Bundle Restore**: Scoped connections restore with preview/options modals, eligible-host filtering, global-snippet scope rules, and frontend/backend tests.
- **Google Encryption Setup**: Local Vault passphrase uses a single verified input; custom passphrase still confirms; shared `syncPassphrase` validation helpers and tests.
- **Google Drive Backup Picker**: Scans Drive for multiple encrypted sync collections after local reset and lets you choose which backup to link.
- **Provider Host Inventory**: Read-only Google host inventory in Sync & Backup before local restore/materialization. ([22256fb])
- **Vault Remember-On-Device Unlock**: Optional OS keychain session cache, global unlock modal for connect/test/save, deferred auto-connect for vault-backed tabs, and Forget Device controls. ([b7587e0])
- **Full Local Reset Test Mode**: `full-local-reset` script mode to wipe local hosts/folders plus vault/sync state for restore-path validation. ([22256fb])
- **Selective Sync Architecture Docs**: Phase 3/Phase 4 planning docs and typed vault credential model docs.

### Changed
- **Settings Information Architecture**: Vault management moved out of Settings into the dedicated Vault workspace; related copy updated from “Settings → Vault” to “Vault tab/workspace”. ([d9d3663])
- **Add Host Wizard**: Identity-first layout, collapsible Appearance after Authentication, plaintext-first credential entry, sticky footer actions (Test, Save, Save & Connect), awaited save before connect, and `vaultId` backfill for vault-backed auth refs. ([dbfac90])

## [2.15.1] - 2026-04-27

### Fixed
- **macOS/Linux Default Shell Sentinel Handling**: Local PTY startup now treats shell override `"default"` as "use user login shell" instead of trying to spawn a literal `default` binary. This restores expected behavior for shells configured via `chsh`. ([480a8f9])
- **macOS Maximize Behavior**: Window maximize toggle now uses native fullscreen semantics on macOS and treats native fullscreen as a maximized state for UI layout decisions (for example, suppressing rounded corners). ([480a8f9])
- **macOS/Linux Default Shell Icon Consistency**: Local shell discovery now pins the login shell (`$SHELL`) to the top of the detected list, and terminal-tab fallback icon resolution now prefers that first entry so default-shell tabs show the correct icon (e.g., zsh/fish instead of bash). ([480a8f9])
- **macOS Auto-Update Download Flow**: Removed forced GitHub redirect for available updates on macOS; update notifications now trigger the same in-app download/install pipeline used on other platforms, with manual download still available as an error fallback. ([b915006])

## [2.15.0] - 2026-04-26

### Added
- **Shell Icon Pipeline**: Added reusable shell icon infrastructure across frontend and Tauri backend, including cache/types helpers, `ShellIcon` UI component, shell icon discovery backend module, and architecture notes for future maintenance. ([dd13dcf])

### Changed
- **Shell Picker & Dropdown UX**: Unified local/remote shell discovery flow and refreshed terminal dropdown UX by renaming the section to **Shells**, moving shortcut hints to tooltips, improving tooltip consistency for tabs/header controls, and keeping reload affordances aligned with the shell header row. ([dd13dcf])
- **Cross-Host Shell Handling**: Improved host-aware shell option normalization so local and SSH contexts return appropriate shell choices for Linux/macOS/Windows scenarios. ([dd13dcf])
- **Feature Dropdown Guard Redundancy**: Removed redundant `onOpenFeature` null checks inside already-gated feature/plugin sections to simplify click/disabled logic without changing behavior. ([dd13dcf])

### Fixed
- **Terminal Wakeup Shell Resolution**: Wakeup/restart paths now read fresh `windowsShell` settings from store state instead of closure-captured values, preventing stale shell selection after settings changes. ([dd13dcf])
- **Close Terminal Shortcut Reliability**: Fixed `Ctrl+Shift+W` / `Mod+Shift+W` terminal-tab close handling to always target the current active terminal tab by using the live ref in the event listener path. ([53aeb1f])
- **Shell Discovery, Caching, and Terminal Lifecycle Hardening**: Added timeout protection for remote Windows shell discovery, improved shell cache scoping/reset behavior, hardened shell-icon cache file handling, and included terminal exit codes in lifecycle events for clearer diagnostics. ([817ccb6])
- **UI Accessibility and Safety Refinements**: Made tooltip triggers keyboard-focusable, tightened feature-key filtering to own properties only, and made bundled shell icon URLs base-path aware. ([817ccb6])
- **WSL Startup Working Directory**: Fixed local WSL terminal startup so new WSL tabs open in Linux home (or saved Linux path) instead of inheriting the host Windows working directory. ([1c519b2])
- **Plugin View Restore, Tooltip Composition, and Shell Cache Invalidation**: Hardened restored plugin view validation against loaded plugin panels, improved tooltip trigger composition/dismiss behavior, invalidated cached shell lists after connection target edits/imports, preserved `plugin:*` views on restore, and tightened PTY shell parsing/interactivity checks while removing noisy recompute logs. ([8faf6ef])

## [2.14.1] - 2026-04-23

### Changed
- **Welcome Screen Layout**: Content is now vertically centered on large displays. Connection lists grow with available height (up to 40% of viewport) instead of a fixed cap. On wide screens the content area expands slightly (`max-w-3xl`). On narrow widths, Favorites and Recent stack vertically with a horizontal divider and tighter padding. ([cea3fa0])
- **Snippet Sidebar Shortcut**: Reassigned `Ctrl+Shift+S` to toggle the snippet sidebar (previously only `Ctrl+Shift+Backquote` triggered it). Both bindings remain active for compatibility. ([4104e34])
- **Snippet Picker Removed**: Removed the snippet picker modal in favour of the snippet sidebar, simplifying the snippets UX to a single surface. ([4104e34])
- **Global Snippets Tab Isolation**: Global snippets tab now uses `connectionId: 'global'` (no longer shares the `'local'` sentinel with the local terminal), preventing tab collision and incorrect snippet filtering. The tab now shows only globally-scoped snippets. ([4104e34])
- **`LOCAL_TERMINAL_CONNECTION_ID` Constant**: Exported named constant from `tabService` to mirror `GLOBAL_SNIPPETS_CONNECTION_ID` and eliminate bare `'local'` string literals. ([4104e34])

### Fixed
- **Ctrl+Shift+Backquote Cross-Platform**: Added `e.code === 'Backquote'` check so the snippet sidebar shortcut fires reliably on Windows keyboard layouts where `e.key` may not produce a backtick with Ctrl held. ([4104e34])
- **Jump Host / Bastion Auth Detection**: Fixed key-auth jump hosts failing with "Password is required" after app restart. Connections loaded from disk have `password: null` (Rust `Option<String>` serializes `None` as JSON `null`), which incorrectly satisfied the `password !== undefined` discriminator and routed key-auth connections into the password branch. Switched to `privateKeyPath` as the auth discriminator — matching `buildConnectConfig` — so `null`, `undefined`, and `''` all correctly resolve as "no key set". No connection data migration required. ([a5a25ef])

## [2.14.0] - 2026-04-21

### Added
- **In-App `settings.json` Editing Surface**: Added a full in-app editor workflow for global `settings.json` including load/save/reload/restore integration in the Settings experience. ([7f9c425])

### Changed
- **Settings Persistence Flow**: Moved `config:set` patch merge responsibility to backend `settings_set` so merge + validation happen in one canonical path. ([7f9c425])
- **Settings Editor UX**: Improved settings error/conflict handling and in-editor save/reload/restore reliability. ([7f9c425])
- **Settings Architecture Refactor**: Split Settings into modular tabs/hooks/common components and restored non-working settings + font control flows. ([da93f23], [bb42e1c])
- **Terminal Dependency Alignment**: Migrated terminal runtime packages to a consistent scoped `@xterm/*` stack. ([9958c44])
- **Shell/UI Loading Cleanup**: Stabilized modal loading paths and shell-level UI wiring across layout/sidebar/modal bridge points. ([e1d6109])
- **Settings Patch Persistence Safety**: Sub-slice settings writes now persist patch payloads with safer merge semantics, and accent reset semantics were normalized for clearer default-color behavior. ([8dfe727])
- **Settings/Update UX Robustness**: Improved settings runtime guards for plugin/update flows, UI-side effect gating, and terminal ligature state bookkeeping consistency. ([e70f7a0])
- **Connectivity & Copy Fallback Hardening**: Tightened quick-connect parsing/limits, improved Windows path normalization in file workflows, and hardened server-side copy fallback behavior. ([e7f4f02])

### Fixed
- **IPC Listener Cleanup Race**: Hardened Tauri IPC listener setup/teardown flow to avoid pending-listener unsubscribe edge cases. ([7f9c425])
- **Editor Search Focus Stability**: Prevented unintended focus jumps in `PlainFileEditor` during match recalculation. ([7f9c425])
- **Batch SFTP Copy Retry Guard**: Added retry caps for session-closed reconnect loops in batch copy paths to avoid unbounded retries. ([7f9c425])
- **Batch Rename Retry Idempotency**: Added remote existence probes before retry rename operations after reconnect to avoid duplicate/unsafe replays. ([7f9c425])
- **Settings Backup Promotion Safety**: Validate existing settings payload before promoting it to last-known-good backup. ([7f9c425])
- **Transfer Progress Accuracy**: Final transfer progress emit now reports real transferred/total values instead of hardcoded `100/100`. ([7f9c425])
- **Plugin Window HTML Transport**: Replaced large base64 data URL rendering with temp-file-backed `file://` webview loading for plugin HTML windows. ([7f9c425])
- **Blocking Folder Picker Call**: Offloaded blocking folder selection dialog invocation to blocking runtime executor. ([7f9c425])
- **Terminal Path Escaping Consistency**: Reused shared `shell_quote` helper for terminal navigation command construction. ([7f9c425])
- **SSH Config Import Redundant Read**: Removed unnecessary duplicate file open before parse. ([7f9c425])
- **Data Directory Resolution Cost**: Added cached data-dir resolution to avoid repeated blocking settings reads on hot paths. ([7f9c425])
- **AI Settings Parse Diagnostics**: Expanded debug logging to include actual settings path context for AI config parse/default fallback cases. ([7f9c425])
- **Settings Action Re-entry + Parser/Picker Consistency**: Added in-flight guards for update actions, switched welcome quick-connect helper parsing to shared canonical logic, and aligned theme color picker fallback with theme default accent when valid. ([c9e8345])
- **File Manager Interaction Stability**: Improved callback/effect stability, keyboard behavior, and quick-connect parsing edge-case handling. ([9f41e0f])
- **Plugin Temp HTML Lifecycle**: Hardened plugin temp-file registration and stale cache cleanup behavior. ([2ef1c90])

## [2.13.2] - 2026-04-18

### Changed
- **Welcome Screen & Quick Connect Rebuild**: Split the quick-connect area into focused auth, suggestions, and templates components, tightened keyboard/accessibility behavior, and hardened the welcome screen interactions. ([ad0aea5], [ef6f9eb])


## [2.13.1] - 2026-04-17

### Fixed
- **Terminal PTY Generation Guarding**: Added per-spawn generation tagging for terminal ready/output/exit events so stale PTY events from earlier reload/restart cycles are ignored cleanly. ([d049d01])
- **Session Persistence Snapshot Integrity**: Hardened persisted `activeTabId` and `activeTerminalIds` so saved session state cannot point to filtered tabs or terminals dropped by snapshot truncation. ([d049d01])

### Added
- **Session Persistence Test Coverage**: Added focused regression coverage for session snapshot serialization, tab filtering, terminal truncation, and active-terminal ID persistence. ([d049d01])

## [2.13.0] - 2026-04-16

### Removed
- **Status Bar Version Number**: Removed the app version display from the bottom status bar. ([648102c])

### Added
- **Session Persistence**: Zync now restores its full UI state across restarts. Open sidebar tabs (order, active tab, active connection), terminal tabs per connection, and last-known working directory are saved to `session.json` and restored on next launch. ([2de6066])
- **SSH Terminal Restore**: SSH terminal tabs are restored as metadata-only on launch and show a "Reconnect to resume" prompt; the live PTY is re-established when the user reconnects the connection. ([2de6066])
- **Passive CWD Tracking**: Working directory is captured via OSC 7 for shells that emit it natively (starship, oh-my-posh, fish, zsh with precmd) and surfaced to ghost suggestions and AI context. ([2de6066])

## [2.12.0] - 2026-04-15

### Added
- **Ghost Suggestion System (Inline + Popup)**: Introduced fish-style inline ghost text completions and a Tab-triggered popup list for all terminal sessions. Completions are driven by frecency-scored command history (scoped per connection) and live filesystem path listing via SFTP/local. ([b4e8078])
- **Ghost Suggestion Settings**: Added a Ghost Suggestions section in Settings with toggles for inline ghost text, Tab popup, context-menu actions, and per-provider controls (history / filesystem). ([dff03a1])
- **Frecency History Backend (Rust)**: Added a Rust `ghost` module with `GhostManager` for frecency-scored command history, scoped per SSH connection or local session. Includes `ghost_commit`, `ghost_accept`, `ghost_suggest`, and `ghost_candidates` Tauri commands. ([a20af8c])
- **Ghost Suggestion Test Suite**: Added `tests/ghostSuggestionsHelpers.test.mjs` covering tab behavior, popup state, input tracker, path completion, and runtime routing. ([f174726])

## [2.11.1] - 2026-04-12

### Fixed
- **Plugin Theme Payload Reliability**: Versioned the host → plugin theme payload, improved CSS variable resolution (body + root fallback), expanded rgb parsing, and fixed memoization so editor/panel plugins receive accurate theme updates. ([c87e3d7])


- **AI Tool Path Validation Hardening**: Updated backend AI file-tool path validation to block real traversal components (`..`) while allowing valid filenames containing double dots (for example, `config..bak`). ([5d4f87f])
- **AI Write Tool Output Capping**: Routed `write_file` tool status output through shared `cap_output()` so all AI tool outputs consistently respect truncation limits and artifact fallback behavior. ([5d4f87f])

## [2.11.0] - 2026-04-10

### Added
- **Connection Domain Test Suite**: Added focused tests for connection domain, transforms, lifecycle, tab services, and tunnel auto-start behavior to lock refactor parity. ([d2a50c3])
- **Connection Import Planning Module**: Added `importPlan` domain helpers to build deterministic import recommendations and apply decisions for create/update/skip flows. ([088fdf9])
- **Source-Based SSH Import (Phase 1)**: Added source-driven import support for default `~/.ssh/config`, custom SSH config files, and pasted SSH config text through a unified backend source command. ([64cb56a])
- **Connection Manual Smoke Checklist**: Added `tests/connectionManualSmokeChecklist.md` to standardize add/edit/import/cancellation release smoke validation. ([d0d56d7])
- **Connection Export/Import File Flows**: Added backend commands and UI plumbing for exporting/importing connections in `zync`, JSON, CSV, and SSH config formats. ([a2dffb7])
- **Scoped Export Modal**: Added `ExportConnectionsModal` with host selection, search, and format selection for connection/folder/all-hosts context exports. ([a2dffb7])

### Changed
- **Connection Flow Architecture**: Extracted connection logic into `src/features/connections` domain/application/infrastructure modules and routed store/modal flows through typed helpers. ([d2a50c3])
- **Add Connection Form UX**: Replaced multi-step manual entry with a compact single-scroll structure, mode chooser, validation-aware actions, and cleaner advanced options handling. ([088fdf9])
- **Shared Modal/Select Primitives**: Extended modal shell slots and reworked select dropdown positioning/escape handling for bounded modal-safe behavior. ([088fdf9])
- **Import SSH Modal UX**: Refined import modal density and hierarchy with header subtitle guidance, compact connection cards, sticky footer actions, and an extracted `ImportSummaryBar` for cleaner structure. ([fd1107c])
- **Import Conflict Resolution UX**: Reworked the import list into a compact table-style layout, added conflict bulk-decision controls, and added an in-modal import completion report summary. ([5c7afc3])
- **Import Modal State Handling**: Prevented open-session resets from store churn, removed index-based internalization fallback, and tightened stale async request handling for load/import actions. ([d0d56d7])
- **Sidebar Export Entry Points**: Moved export actions into sidebar context menus for connection rows, folder rows, and all-hosts header scope. ([a2dffb7])

### Fixed
- **Sidebar Host Drag-and-Drop**: Fixed root-folder drag/drop regressions so hosts can be moved reliably into folders and back to the main host area. ([d2a50c3])
- **Connection Import/Validation Edge Cases**: Hardened merge/id collision handling, normalization, field-level validation feedback, and null-safe feature pinning based on reviewed reliability findings. ([d2a50c3])
- **Import Modal Selection/Filter Behavior**: Updated Select All/Deselect All to operate on visible filtered rows and removed duplicated match-expression rendering paths for better readability and consistency. ([fd1107c])
- **Import Modal Reliability/Consistency**: Limited bulk conflict actions to selected conflicts, unified dropdown rendering with shared Select primitives, and aligned import payload typing in connection IPC helpers. ([5c7afc3])
- **Import Source Reliability & IPC Wiring**: Added request-shape mapping for unified source import IPC calls, centralized SSH import text-size guardrails, improved file-source validation, and tightened parser alias/quote handling for safer import behavior. ([64cb56a])
- **Connection Validation + Import Diagnostics**: Tightened host/username/key-path validation, added lightweight credential health hints in add/edit modal, and added source-level import diagnostics for clearer import troubleshooting feedback. ([636db7a])
- **Connection Reliability Hardening**: Added file-source import size guardrails, fixed nested import modal close state, preserved unmatched duplicate records during merge, refined local terminal close behavior, and hardened transfer cancel cleanup/error handling. ([d0d56d7])
- **Scoped Zync Export Integrity**: Filtered exported folder metadata to the selected connection scope and aligned SSH `ProxyJump` aliases with sanitized `Host` aliases in generated configs. ([a2dffb7])

## [2.10.1] - 2026-04-09

### Added
- **Sidebar Connection Search**: Added a top-of-sidebar connection search input that filters active hosts and the full host tree from a single query. ([1dfe5f3])

### Changed
- **Sidebar Structure Refactor**: Split the sidebar into focused subcomponents (`ConnectionItem`, `FolderItem`, `SidebarSection`, `FolderFormModal`) with shared tree/types helpers to improve maintainability without changing core workflows. ([2a16938])
- **Shared Connection Context Menu Ownership**: Lifted connection context-menu state to `Sidebar` and render a single shared menu instance instead of per-row menu state/rendering. ([bd73a72])

### Fixed
- **Smart Context Menu Positioning**: Reworked context menu/submenu placement with measured viewport-aware clamping so menus remain visible near edges and close reliably on escape/outside interactions. ([b9e726f])

## [2.10.0] - 2026-04-08

### Added
- **Plugin-Hosted Editor Runtime**: Introduced `FileEditorHost` with provider-aware rendering, built-in plain fallback, and CodeMirror default provider surfaces. ([a9afb01])
- **CodeMirror Helper Test Surface**: Added `tests/codeMirrorHelpers.test.mjs` to lock language mapping, comment shortcuts, status formatting, and provider helper behavior. ([a9afb01])
- **Editor Provider Quick Actions**: Added File Manager context menu actions for `Open With…` (per-open provider override) and `Set Default Editor` (global editor preference update). ([a332012])
- **Local Plugin Install Command**: Added `plugins_install_local` so provider/theme plugins can be installed from local ZIP or folder paths during pre-marketplace validation. ([5e86529])
- **Developer Plugin Testing Tab**: Added `Settings → Plugins → Developer` with dedicated local install actions for ZIP packages and unpacked folders. ([42c2b66])

### Changed
- **Editor Platform Migration**: Removed the legacy `light-editor` subsystem from active code paths and routed file editing through provider-hosted components (`CodeMirrorFileEditor`, `PlainFileEditor`, `EditorPluginFrame`). ([a9afb01])
- **Marketplace Filter UX**: Replaced ad-hoc category control with Zync's shared `Select` dropdown and aligned filter/category presentation with plugin category labels. ([a332012])
- **Editor Settings UX**: Added provider capability summary visibility and improved provider option ordering/metadata for default editor selection. ([a332012])
- **Editor Escape Behavior**: `Esc` now closes go-to-line/find overlays before any editor-close behavior. ([a9afb01])
- **Editor Dirty Baseline After Save**: Saving now updates editor baseline state so close confirmation no longer reports false unsaved changes. ([a332012])
- **Ctrl/Cmd+W Host Conflict**: While a file editor overlay is open, tab/host close shortcuts are blocked and `Ctrl/Cmd+W` is scoped to closing only the editor overlay. ([a332012])
- **Editor Overlay Focus Reliability**: Added stronger focus handoff on open so users can type immediately without requiring an extra click. ([a332012])
- **Go-to-Line Submit & Compact Bar**: Fixed go-to-line submit behavior and tightened the inline go-to-line bar layout. ([a332012])
- **Replace Input Focus Recovery**: Fixed focus interception that prevented typing in replace after opening find/replace. ([a332012])
- **Editor Completion Popup Styling**: Made autocomplete popup theme-aware for dark/light palette consistency. ([a332012])
- **Plugin Frame Messaging Reliability**: Updated editor iframe postMessage target handling for srcDoc scenarios and reduced false-fatal handler escalation on non-fatal parsing/runtime exceptions. ([a332012])
- **Plugins Settings Structure**: Refactored plugin tab rendering into dedicated subcomponents (`PluginsInstalledTab`, `PluginsMarketplaceTab`, `PluginsDeveloperTab`) for better readability and maintenance. ([42c2b66])

### Fixed
- **Runtime Blocking During Local Install**: Moved local plugin installation filesystem work into `spawn_blocking` to avoid blocking async runtime threads. ([5e86529])
- **Conflicting Local-Install Toasts**: Success toast is now gated by plugin-list reload success to avoid warning + success toast conflicts on refresh failure. ([42c2b66])

## [2.9.2] - 2026-04-06

### Added
- **Large Output Artifacts**: Tool outputs exceeding 8 KB are now automatically saved as text files within the session folder, preventing IPC bottlenecks and keeping the chat history lightweight. ([ece9793])
- **Reference-Aware Truncation**: Capped terminal outputs now include a clickable file path reference, allowing the agent to "remember" detailed logs without cluttering the prompt. ([ece9793])

### Changed
- **Thinking Architecture**: Reasoning bubbles are now treated as ephemeral; they are automatically cleared and replaced by the final DONE summary to prevent visual duplication during streaming. ([ece9793])
- **Prompt Privacy**: Tools now return relative `artifacts/` paths, shielding local user directory structures from AI exposure. ([4bd3e05])
- **Session Auditability**: Every AI run—even those that fail during planning or provider calls—now generates a complete session history, eliminating orphaned "ghost" directories. ([4bd3e05])
- **Reliable Checkpoints**: Refactored the "Always Allow" security handler to guarantee a response to the backend, preventing agent hangs if whitelisting fails. ([ece9793])

### Fixed
- **Summary Deduplication**: Eliminated the "echo" effect where streaming models (Groq/Mistral) would repeat their thinking text inside the final completion bubble. ([ece9793])
- **Timestamp Synchronization**: Synchronized `walkthrough.md` generation with the session directory timestamp to ensure log consistency. ([ece9793])
- **Robust IPC**: Added explicit error propagation and logging to `save_artifact` to prevent silent disk-write failures. ([ece9793])
- **Network Resilience**: Added `504 Gateway Timeout` to the list of retryable errors for transient API failures. ([ece9793])
- **Command Persistence**: Fixed a bug where background executors bypassed the truncation layer, potentially crashing the frontend with massive raw strings. ([ece9793])
- **Technical Formatting**: Frontend now automatically detects and highlights technical terms in single quotes (like 'file.js') as inline code. ([ece9793])
- **Done Bubble Alignment**: Fixed status icon positioning in completion bubbles to prevent it from floating in the middle of long summaries. ([ece9793])


## [2.9.1] - 2026-04-05

### Fixed

- **Agent Stop Button**: Wrapped `call_provider` calls in `tokio::select!` with the cancel flag so the Stop button works immediately during AI API calls instead of hanging until the response arrives. ([88bb61a])
- **Brain Session Cleanup**: Clear button now deletes only the current conversation's session folders instead of wiping the entire connection history, preserving other sessions for future history management. ([88bb61a])
- **Brain Path Resolution**: Fixed `ai_clear_brain_sessions` using `app_data_dir()` instead of `get_data_dir()`, which caused clearing to silently fail when a custom data path was configured. ([88bb61a])

### Changed

- **Path Traversal Hardening**: Added `std::fs::canonicalize` to brain session deletion to prevent directory traversal via crafted paths. ([88bb61a])
- **Shared Slug Utility**: Extracted `slugify` from `brain.rs` into a reusable `ai::util` module. ([88bb61a])
- **Agent Store Modularity**: Added `getSessionPaths(scope)` helper to `agentRunStore` to cleanly extract brain session paths from conversation messages. ([88bb61a])

## [2.9.0] - 2026-03-31

### Added

- **Cascading Icon System**: Implemented a 3-tier cascading resolution logic for file icons (Semantic ID → Category Fallback → Lucide) ensuring compatibility with future high-fidelity icon packs. ([ee88b22])
- **Success-Guarded Dynamic Icons**: Introduced an `isLoaded` state guard to hide `<img>` tags until SVG assets are confirmed, completely eliminating broken image placeholders (404s). ([ee88b22])
- **Optimized Batch Deletion**: Introduced localized `fs_delete_batch` with SSH command bundling and SFTP fallback, significantly improving multi-file removal performance. ([ee88b22])
- **Targeted UI Rollback**: Enhanced the File Manager to only restore specific items that failed during a batch operation, preventing unnecessary full-list reverts. ([ee88b22])

### Changed

- **Resilient Remote IPC**: Added 15-second `tokio` timeouts and automatic session reconnection logic to all batch file system operations. ([ee88b22])
- **Monaco Editor Integration**: Successfully migrated from CodeMirror 6 to Monaco Editor for all file editing operations. Features include managed model lifecycles for memory efficiency, URI-based model reuse, and robust dirty-state detection for a seamless "Pro" development experience. ([7f3480e])
- **Local Language Intelligence**: Integrated `@enjoys/context-engine` (v1.8.0) to provide local, zero-backend autocomplete, hover documentation, and definitions for 94+ languages, including improved detection for extensionless files like `Dockerfile` and `Makefile`. ([7f3480e])
- **Expanded AI Providers**: Added support for **Groq** and **Mistral** AI providers (OpenAI-compatible) for ultra-fast command generation and reasoning. ([7f3480e])
- **AI Agent Mode (v2.8.2)**: Introduced a new agentic reasoning engine with a step-by-step planning UI, a terminal feedback loop for automated diagnostics and fixes, and 35+ hardcoded safety rails. ([7f3480e])
- **Package Cleanup**: Removed legacy syntax highlighter and windowing type definitions from `package.json`. ([7f3480e])
- **"Sandwich" Layout Modernization**: Implemented a modern app architecture with a full-width `TabBar` header and a persistent `StatusBar` footer, consolidating global workspace controls into a unified header. ([9aa7d67])
- **Platform-Aware Workspace Shortcuts**: Dashboard search now automatically handles `⌘+P` (Mac) and `Ctrl+P` (Windows/Linux) based on the user's platform. ([9aa7d67])
- **AI Sidebar Migration**: Unified all AI interactions into a persistent, high-performance side panel. ([ad807aa])
- **Flicker-Free Terminal Transitions**: Implemented "Width Pinning" to completely eliminate visual shimmering and text-shaking during sidebar animations and manual resizing. ([ad807aa])

- **Unified AI Shortcut**: Reassigned `Mod+I` to the new sidebar and removed the legacy AI modal. ([ad807aa])
- **Header Layout Optimization**: Reorganized `TabBar` icons to a more logical grouping: `[Left Panel] [AI Assistant] | [Settings]`. ([ad807aa])
- **Technical Hardening & Reliability**: 
    - Refactored Dashboard metrics polling with live store state to prevent desynchronization during tab switching. ([9aa7d67])
    - Optimized React performance through memoization of expensive connection tree sets and event handlers. ([9aa7d67])
    - Hardened IPC robustness by replacing module-level assertions with safe optional chaining in the layout layer. ([9aa7d67])
    - Switched folder interaction logic to idiomatic React state management for consistent drag-and-drop feedback. ([9aa7d67])
- **Sidebar De-cluttering**: Optimized the sidebar by removing redundant footers, maximizing space for connection browsing. ([9aa7d67])
- **Tooltip Flexibility**: Added an optional `dismissOnClick` property for granular interaction control. ([9aa7d67])
- **Audit & Type Safety**: Addressed CodeRabbit findings regarding modal lifecycle guards and type safety in the Tab layer. ([9aa7d67])

## [2.8.1] - 2026-03-25

### Added

- **New File Support**: Added ability to create empty files locally and remotely via SFTP. ([ad0e116])
- **Cascading Context Menus**: Implemented recursive, nested context menus with smart edge-detection positioning. ([ad0e116])
- **File Manager Hardening**: Added pre-emptive existence checks for files/folders before creation or rename to provide clear user-friendly errors. ([ad0e116])

### Changed

- **Smart "Open Terminal Here" Optimization**: Refactored the context menu to check if a terminal is already open at the target path, switching focus without forcing a reload or clearing the terminal history. ([7d8809e])
- The `terminal:navigate` IPC command now only issues a `cd` command to the PTY instead of `cd && clear`. This prevents the entire terminal scroll-back buffer from being wiped out every time the user clicks a new folder in the File Manager while using Synced Mode. ([7d8809e])
- Refactored `initHomeDirectory` in `FileManager.tsx` to automatically supply the active home directory to `ensureTerminal` upon successful connection, improving the reliability of the terminal bootstrap process so it starts natively at the remote directory rather than requiring a post-launch `cd` command. ([7d8809e])
- Updated `ensureTerminal` in `terminalSlice` to return the new terminal ID, enabling better tracking of newly created tabs. ([ad0e116])

### Security & Technical Audit

- **SFTP Command Hardening**: Added 10-second request timeouts and automatic session recovery logic to remote `touch` and `mkdir` operations. ([ad0e116])
- **Audit Remediations**: Addressed all CodeRabbit findings around modal lifecycle management, case-sensitive collisions, and SFTP existence probe resilience. ([bb7f0d9])

### Fixed

- Fixed a bug where creating a new "Synced Terminal" from the background context menu failed to track its `lastKnownCwd`, breaking future path matching operations. ([7d8809e])
- Removed an unnecessary `connectionId` argument from the background context menu's `terminal:navigate` IPC call to align with the core backend signature. ([7d8809e])
- Fixed regression in `CombinedTabBar` dropdown positioning that caused it to overlap active tabs; re-aligned the menu to the left of the actions group so it opens to the right. ([e604f6f])
- **Terminal Navigation Race Condition**: Added `await` to `terminal:navigate` IPC calls in the file manager to prevent store/state sync desynchronization on failure. ([ad0e116])
- **Keyboard Shortcut Guarding**: Resolved issue where global keyboard shortcuts remained active while the "New File" modal was open. ([bb7f0d9])
- **Case-Sensitive Collision Logic**: Reverted to exact equality for local file collision checks to support case-distinct filenames on supported filesystems. ([bb7f0d9])


## [2.8.0] - 2026-03-24

### Added

- **Editor Polish Pass**: Enhanced `FileEditor.tsx` with high-performance "Pro" features.
- **Shell Script Support**: Added syntax highlighting for `.sh`, `.bash`, `.zsh`, and `.fish` files. ([8e7c173])
- **Interactive Status Bar**: Real-time Line/Column, Filesize, and Language tracking using direct DOM refs for zero-render performance. ([21ff87a])
- **Go to Line (Ctrl+G)**: Implementation of a modal and shortcut for fast line migration. ([21ff87a])
- **Search & Replace (Ctrl+F)**: Integrated CodeMirror search panels with a dedicated toolbar button. ([7c0035f])
- **Word Completion**: Buffer-based autocompletion for a lightweight "LSP-lite" typing experience. ([ddb0687])
- **Custom Deletion Modal**: Replaced native browser `confirm()` with a themed `ConfirmModal` in the sidebar, featuring highlighted host and folder names. ([f1aaa84])
- **Tab Bar Layout Refinement**: Fixed `CombinedTabBar` dropdown overlapping active tabs by aligning the menu to the left of the actions group, causing it to open to the right. ([86ea5db])
- **Terminal Enhancements**: Integrated "Open Terminal Here," Session Deduplication, and Synced Terminal mode (live path follow) for a unified CLI/GUI experience. ([c53fde6])

### Security & Technical Audit

- **Secure Terminal Navigation**: Replaced manual `cd` string interpolation with a robust backend-escaped `terminal:navigate` IPC to prevent command injection. ([0dd4487])
- **PTY Reliability**: Hardened error propagation in `pty.rs` to ensure transport failures correctly fail terminal session creation. ([0dd4487])
- **Editor UX Hardening**: Implemented save handler guards and debounced O(N) filesize recomputation for smooth performance in large files. ([0dd4487])
- **Memory Safety**: Added active timer cleanup for editor debounce cycles to prevent leaks on unmount. ([0dd4487])
- **Accessibility Compliance**: Programmatically linked "Go to Line" labels and added `aria-label` descriptors to search controls. ([0dd4487])
- **Type Safety**: Introduced strict interfaces for Sidebar connection items and eliminated `any` types across the layout layer. ([0dd4487])

### Fixed

- **Conflict Modal Guards**: Added re-entrancy protection to prevent duplicate operations during resolution. ([21ff87a])
- **Editor Focus Stability**: Fixed a regression that caused the cursor to disappear or focus to be lost when clicking or moving the pointer. ([21ff87a])
- **State Persistence**: Fixed a bug where the editor would reset to `initialContent` during rapid typing. ([21ff87a])
- **Event Propagation Shield**: Implemented `stopPropagation` on the editor container to prevent parent components from interfering with keyboard events. ([21ff87a])

## [2.7.0] - 2026-03-22

### Added

- **Pro Conflict Resolution Modal**: Implemented a professional collision handler for all file operations (move, copy, paste). Features clear choices (**Overwrite**, **Skip**, **Keep Both**) and native cross-connection support. ([d6f1928])
- **Batch Resolution ("Apply to All")**: Added a "Do this for all remaining conflicts" toggle to the Conflict Modal, allowing users to efficiently resolve multiple collisions in a single action. ([d6f1928])
- **Unified Operation Engine**: Refactored all file movement and duplication logic into a consolidated `executeFileOperations` helper, improving maintainability and ensuring consistent behavior across the entire File Manager. ([b62e613])

### Security

- **Drag-and-Drop Hardening**: Replaced `innerHTML` with `textContent` in drag previews to prevent DOM injection via malicious file names. ([61dc6e8])

### Fixed

- **Atomic Overwrite Protection**: Implemented a safe "Rename-to-Backup -> Move -> Delete-Backup" pattern for all overwrite operations, ensuring no data loss if a move or copy operation fails mid-way. ([82c1612])
- **Multi-File DND Stability**: Resolved a critical bug where drag-and-drop operations on the background or into subfolders would only process the first selected item. Selection-wide batch operations are now fully supported. ([3dc9898])
- **Parallel Collision Detection**: Optimized remote existence checks in the file manager using parallel execution (`Promise.all`), significantly improving performance on high-latency SFTP connections. ([82c1612])
- **Atomic SFTP Renaming**: Hardened the SFTP renaming logic with standard 10s timeout guards, automatic session reconnection, and a secondary backend-powered unique path generator. ([f28e04a])
- **Unique Name Loop Safety**: Prevented potential infinite loops in the duplicate name generator by implementing a 100-attempt safety bail-out with automated user notification and explicit error propagation. ([f28e04a])
- **DRY Refactor**: Extracted a unified `Conflict` type and grouped same-connection operations by `op` type for cleaner batch processing. ([82c1612])
- **Descendant Drop Prevention**: Refactored `onDrop` logic to block invalid move operations where a folder is dropped into its own subdirectory. ([61dc6e8])
- **Dotfile Renaming Truth**: Implemented `splitFileName` to correctly handle collisions for hidden files (e.g., `.env (1)` instead of `. (1).env`). ([61dc6e8])
- **Context Menu Selection**: Synchronized context menu behavior to ensure items are selected on right-click before the menu opens. ([61dc6e8])
- **Animation Polish**: Disabled "closure" layout animations during file movements to prevent visual artifacts and provide instant feedback. ([61dc6e8])

## [2.6.2] - 2026-03-21

### Fixed

- **Terminal Layout Overlap**: Resolved an issue where terminal text was obscured by the bottom status bar by implementing strict structural padding. ([d67c8a8])
- **Snippet Picker Focus Restoration**: Fixed a focus recovery failure when closing the snippet palette by implementing a synchronous blur-and-focus handoff mechanism. ([198b7bf])
- **DRY Refactor**: Consolidated repetitive focus restoration logic in the Snippet Picker into a single maintainable helper. ([198b7bf])
- **Snippet Sidebar Focus**: Aligned the snippet sidebar with the new synchronous focus handoff pattern for consistent reliability. ([4ab273a])

## [2.6.1] - 2026-03-21

### Fixed

- **Terminal Focus Restoration**: Refined snippet overlays to precisely restore keyboard focus back to the terminal shell when closed or when a snippet executes, utilizing transition tracking to eliminate ghost focus events. ([2846afa])

## [2.6.0] - 2026-03-20

### Added

- **Graceful SFTP Disconnect UI**: Replaced generic toasts with a dedicated "Connection Lost" overlay in the File Manager, featuring a prominent "Reconnect" button and stylized `Unplug` icon. ([3f73902])
- **Automated Terminal Recovery**: Implemented a seamless "wakeup" system where reconnecting an SFTP session automatically restarts any associated terminal sessions. ([3f73902])
- **SFTP Network Safeguards**: Added strict 10-second `tokio` timeouts to all remote file system commands (`ls`, `read`, `write`, `mkdir`, `rename`, `delete`, `copy`) to prevent UI hangs during silent network failures. ([3f73902])
- **Snippet Quick Access (`Ctrl+Shift+S`)**: Implemented a high-performance, command-palette-style picker for instant snippet execution with fuzzy search and auto-focus. ([4c923ce])
- **Snippet Sidebar (`Ctrl+Shift+``)**: Added a collapsible sidebar for managing and executing terminal snippets, featuring connection-scoped filtering and category grouping. ([4c923ce])
- **Compact UI Refinement**: Overhauled snippet overlays with a high-density, single-column design, featuring glassmorphism effects, scope-specific icons (Globe/Server), and real-time command previews. ([4c923ce])

### Fixed

- **Atomic SFTP Reconnection**: Eliminated TOCTOU (Time-Of-Check to Time-Of-Use) race conditions in the SFTP manager by consolidating session checks into atomic lock blocks. ([3f73902])
- **Robust Batch Copies**: Refactored the SFTP copy batch logic to use an index-based resume system, ensuring data integrity and preventing duplicate work if a connection drops mid-transfer. ([3f73902])
- **Terminal State Leak**: Added proper session cleanup (`clearPendingInput`, `lastResize`) during shell restarts to ensure fresh state after reconnection. ([3f73902])
- **UI Loading State Leak**: Fixed an issue where a failed SFTP download would leave the `FileManager` stuck in an infinite loading state. ([1dca207])
- **Cross-Platform Pathing**: Implemented strict Windows-to-POSIX path normalization (`\` to `/`) in the paste engine to prevent collision-detection failures. ([e3310ef], [1dca207])
- **SSH Command Deadlocks**: Added missing 10-second `tokio` timeouts to batch renaming and file existence checks, completely preventing UI hangs on dead SSH channels. ([1dca207])
- **Early Return Safety**: Added missing early returns in the `fileSystemSlice` catch blocks to prevent redundant file refresh attempts on disconnected sessions. ([3f73902])
- **Snippet Shortcut Reliability**: Resolved a conflict in `ShortcutManager` where the terminal textarea would block global snippet shortcuts (`Ctrl+Shift+S` and `Ctrl+Shift+``). ([4c923ce])
- **Snippet Scope Persistence**: Fixed a serialization mismatch in `snippets.rs` (CamelCase vs snake_case) that prevented snippet connection scope from persisting across application restarts. ([4c609d6])
- **Snippet Overlay Accessibility**: Added global "Escape" key listener and intelligent auto-focus to ensure snippet views are keyboard-navigable and quickly closable. ([4c923ce])
- **Window Corner & Edge Polish**: Implemented an internal portal root (`ZPortal`) and moved modals, tooltips, and dropdowns to absolute positioning. This preserves the anti-aliased rounded window corners without clipping issues. ([5003999])
- **Transparent Window Artifacts**: Removed the hardcoded black background color (`backgroundColor: "#09090b"`) from the Tauri window configuration, fixing a solid square wrapper appearing around transparent window edges. ([aaf246a])
- **Pointer Event Interactivity**: Fixed a stacking context mismatch in the `FileToolbar`, `SettingsModal`, and `TransferPanel` components by migrating to native click-away listeners and properly attaching refs, preventing invisible backdrops from blocking UI interactions. ([098b8c8])
- **SFTP Transfer Cancellation**: Added a local loading state to prevent concurrent cancellation requests and improved error handling to display descriptive toasts if a cancellation fails. ([9ce71b4])
- **ZPortal Dev Stability**: Removed redundant unmount cleanup in `ZPortal` to eliminate component flickering during React 18 Strict Mode development cycles. ([0d20343])
- **Dialog.Portal Safety**: Added a safe `document.body` fallback to `GlobalConfirmDialog` to prevent crashes when the modal root is not yet mounted. ([3ce4e78])
- **SSH Key File Filter**: Removed the `.pub` extension from the "Add Connection" private key file picker, preventing users from accidentally selecting public keys. ([b64f68d])
- **Toast Accessibility & UI**: Migrated toasts to Zustand state, restored the bottom-center position with rounded window corner compatibility, eliminated the generic `X` icon collision for error states, and added full ARIA live region support (`role="status/alert"`) for screen readers. ([19de065])

### Internal

- **SFTP Stability Audit**: Performed a comprehensive audit of all SFTP and terminal synchronization logic, addressing 7 potential stability failure points. ([3f73902])


## [2.5.5] - 2026-03-08

### Added

- **Atomic Plugin Installation**: Implemented atomic extraction using temporary folders to prevent corrupted states during installs or updates. ([f766ac2])
- **Collision-Free Plugin Naming**: Switched to Base64-hashed directory names to prevent filesystem ID collisions, with automatic legacy folder migration. ([f766ac2])
- **Lazy Loaded Modals**: Modals like `SettingsModal` and `AddTunnelModal` are now lazy-loaded, improving initial bundle size and application startup speed. ([f9e31f4])
- **Glass Empty States**: Improved terminal empty state legibility with high-blur glassmorphism (`backdrop-blur-xl`) when vibrancy is enabled. ([42eeb4c])

### Changed

- **Unified Sidebar Transition**: Overhauled sidebar animation to use a coordinated layout width transition, eliminating visual gaps and sub-pixel desync artifacts. ([bc4ec09])
- **Optimized Sidebar Duration**: Reduced sidebar toggle duration to 300ms for a snappier, more responsive user experience. ([bc4ec09])

### Security

- **Plugin ID Sanitization**: Implemented strict whitelist-based sanitization for plugin directory names to prevent directory traversal attacks. ([f766ac2])
- **Path Traversal Shield**: Hardened plugin asset loading with path canonicalization and strict root-directory validation. ([f766ac2])
- **Plugin Load Error Propagation**: Upgraded plugin loading to strictly propagate filesystem read errors, preventing partially failed plugins from entering an inconsistent active state. ([7048422])
- **SSH Key Decoding Fix**: Fixed a critical bug where encrypted private key passphrases were ignored; implemented robust decoding for all standard OpenSSH formats. ([3df9766])
- **Single-Pass Virtual Agent**: Optimized the virtual agent's key identification response to a single-pass loop, reducing performance overhead and potential timing side-channels. ([3df9766])

### Fixed

- **Terminal Listener Exhaustive Cleanup**: Updated the terminal manager to explicitly unlisten from all tauri event handlers before clearing cleanup timeouts, preventing potential listener leaks. ([7048422])
- **Throttled Terminal Resizing**: Implemented intelligent resize throttling for xterm.js instances to prevent layout thrashing and maintain 60FPS during UI transitions. ([bc4ec09])

### Internal

- **Code Polish**: Refined log macro imports, optimized SSH config helper scope, and unified terminal session refs per security audit feedback. ([7048422],[0b4e9f8])

## [2.5.4] - 2026-03-07

### Added

- **Terminal Startup Handshake**: Implemented a deterministic signal (`terminal-ready`) between Rust and React to ensure initial commands sent to new tabs (like PM2 logs) wait precisely for the PTY to be ready. ([#38])
- **Handshake Safety Timeout**: Added a 5-second automatic fallback and full listener cleanup to the terminal handshake to prevent stalled connections from leaking memory. ([#38])
- **Portalled Tooltips**: Migrated the `Tooltip` component to use React Portals, resolving all clipping and z-index overlap issues project-wide. ([#38])
- **Sidebar Header Redesign**: Polished the sidebar header and "+" dropdown menu with better spacing and clipping fixes. ([#38])
- **Dynamic Theme Accent Synchronization**: Implemented intelligent accent color reset logic—choosing a new theme now automatically updates the app accent to match the theme's default. ([#38])
- **Stable Theme Default Swatch**: Added a dedicated "Theme Default" swatch in settings that accurately reflects the original theme color even when a custom accent is active, using plugin manifest metadata. ([#38])

### Changed

- **Terminal-Only Transparency Scope**: Kept the full app shell opaque and limited transparency effects to the terminal viewport path so sidebars, chrome, and feature tabs remain stable. ([#38])
- **Terminal Opacity UX**: Updated appearance behavior so the terminal opacity slider is continuously applied instead of behaving like a binary on/off toggle below 100%. ([#38])
- **Accent-Aware Terminal Branding**: ANSI Yellow and Bright Yellow colors in the terminal now dynamically map to the active application accent color for a unified brand experience. ([#38])

### Security

- **Virtual Agent Key Registration**: Delayed SSH private key registration until after successful handshake to prevent pre-auth key leakage. ([#38])
- **OOM Protection**: Added a 256KB sanity cap to Virtual Agent packet frames to prevent malicious server-side memory exhaustion. ([#38])
- **Plugin ID Sanitization**: Implemented strict whitelist-based sanitization for plugin directory names to prevent directory traversal attacks. ([#38])
- **Path Traversal Shield**: Hardened plugin asset loading with path canonicalization and strict root-directory validation. ([#38])
- **SSH Key Decoding Fix**: Fixed a critical bug where encrypted private key passphrases were ignored; implemented robust decoding for all standard OpenSSH formats. ([#38])
- **Single-Pass Virtual Agent**: Optimized the virtual agent's key identification response to a single-pass loop, reducing performance overhead and potential timing side-channels. ([#38])

### Fixed

- **PTY Deadlock**: Fixed a critical backend deadlock in `pty.rs` where the global session mutex was being held across asynchronous I/O operations. ([#38])
- **Terminal Event Leak**: Resolved a memory leak in `Terminal.tsx` where Tauri event listeners were not being fully unregistered when closing tabs. ([#38])
- **Terminal Recreation**: Fixed logic errors that previously prevented terminal tabs from being "Restarted" after their backend session exited. ([#38])
- **Remote Exit Events**: Ensured SSH sessions correctly emit exit events so the frontend recognized remote channel terminations. ([#38])
- **Settings Toggle Accessibility**: Refactored the `Toggle` component to use semantic HTML specifically for keyboard and screen-reader compliance. ([#38])
- **Sidebar Resize Stale Closure**: Fixed a bug that caused outdated sidebar width values to be saved when resizing. ([#38])
- **Race Condition Safety**: Fixed potential double command execution if the terminal-ready signal and safety timeout collided. ([#38])
- **Terminal Interactivity Hot Path**: Reduced IPC/event burst pressure with short input and output batching so high-frequency typing and echo behavior feel smoother on remote sessions. ([#38])
- **Resize Event Noise**: Deduplicated repeated terminal resize sends when rows/cols are unchanged. ([#38])
- **Hidden Dashboard Polling**: Prevented background metric polling traffic while the dashboard tab is not visible. ([#38])
- **Window Edge Artifacts**: Removed bright edge bleed in dark themes after transparency path cleanup. ([#38])
- **Terminal Color Compatibility**: Replaced the CSS `color-mix()` function with a manual hex blending helper to ensure custom accent colors render correctly across all xterm.js renderers and Node.js environments. ([#38])
- **Transparency Over-Exposure**: Fixed a bug where terminal loading and error states inherited transparency; these states now maintain a solid background for readability until the session is active. ([#38])
- **spawn_blocking Handle Safety**: Fixed backend emit path to use the cloned app handle inside blocking closures. ([#38])
- **Tunnel State Synchronization**: Ensured remote tunnel entries are only removed if server-side cancellation succeeds, preventing stale "active" tunnels from polluting internal maps. ([#38])
- **Plugin State Robustness**: Implemented proper error propagation for plugin JSON loading to prevent silent state loss or over-writes during I/O failures. ([#38])
- **SSH Config Comment Parsing**: Added quote-aware and escape-aware inline comment stripping for `ssh_config` properties to prevent parsing errors on lines with trailing comments. ([#38])
- **Sidebar Resize Stale Context**: Synchronized `widthRef.current` updates to prevent stale sidebar settings during fast resizing or external sync events. ([#38])
- **Terminal Vibrancy Consistency**: Fixed empty terminal states where the background incorrectly remained opaque even when vibrancy was enabled. ([#38])
- **Tab-Switch Command Persistence**: Fixed a bug where switching tabs during a connection handshake could prematurely clear the `terminal-ready` signal. ([#38])
- **Tooltip Keyboard Accessibility**: Added focus and blur event handlers to tooltips for full keyboard navigation and screen-reader support. ([#38])

## [2.5.3] - 2026-03-06

### Added

- **AI Panel Draggability**: Made the AI Command Bar fully draggable so it can be repositioned across the window without obstructing terminal views.
- **Theme-Aware Boot Splash**: Added startup splash color persistence so boot visuals now match the active theme (including plugin-provided themes) instead of defaulting to built-in palettes.

### Changed

- **Prompt Restructuring**: Replaced the underlying JSON parsing model with a lightweight TOON prompt structure to prevent string escaping bugs and improve streaming animation performance.
- **Window Rendering Policy**: Switched to opaque-by-default shell rendering and applied translucency only when vibrancy is explicitly enabled.
- **Sidebar Header Refresh**: Refined the sidebar header hierarchy with a cleaner one-line title layout, compact action grouping, and host count metadata.
- **Release Notes Reader Polish**: Upgraded markdown rendering with GFM support, unified TOC/heading slug generation, and tighter content spacing for better readability.

### Fixed

- **Ollama Integration**: Fixed model name mappings causing selected Ollama local endpoint models to fail during AI invocation.
- **Transparent Edge Artifacts**: Removed window edge halo/bleed effects by tightening shell background behavior and frame styling.
- **Startup Black Flash**: Eliminated the pre-splash black frame by delaying main window visibility until the webview page load is ready.
- **Sidebar Toggle Alignment**: Fixed collapsed-sidebar toggle alignment and matched its control sizing/states with surrounding tab controls.
- **Theme Color Validation**: Hardened boot-splash theme color parsing to prevent invalid or malicious CSS injections from local storage (`index.html`).
- **Startup Splash Resilience**: Wrapped the boot splash removal in a `try...finally` block to guarantee fallback execution even if the global window function throws an error (`MainLayout.tsx`).
- **AI Response Consistency**: Made the TOON parser case-insensitive for `type` fields to better handle unpredictable LLM casing like "Chat" vs "chat" (`toon.rs`).
- **AI History Scoping**: Fixed a bug where clearing the AI command prompt history cleared all terminal tabs instead of just the active one, and fixed a deduplication flaw where differing explanations were dropped (`AiCommandBar.tsx`).
- **Accessibility**: Reverted `menu` and `menuitem` ARIA roles on the Sidebar "Add New" dropdown to native button semantics to prevent screen reader dead-ends since full keyboard navigation is not yet supported.


## [2.5.2] - 2026-03-04

### Fixed

- **Settings Integration**: Clicking the "What's New" button in the Settings > About panel now opens the dedicated in-app Release Notes tab instead of an inline markdown preview.
- **Release Notes Auto-Open**: Fixed a bug where the "What's New" tab failed to open after an update; now reliably detects updates using a trusted installation flag instead of cached disk settings.
- **TOC Scroll-Spy**: Corrected the placement of HTML IDs in the Release Notes viewer so the sidebar Table of Contents scroll-spy accurately highlights the active section.
- **Code Block Reliability**: Enhanced the markdown parser's block detection to prevent inline code fragments with newlines from being incorrectly rendered as expanding fenced code blocks.
- **Copy Button Leaks**: Resolved a React state unmount leak in the CodeBlock copy button by properly clearing timeouts and handling clipboard write errors.
- **Dropdown UX**: Added an outside-click listener to the version history dropdown so it automatically closes when clicking elsewhere on the screen.
- **AI Error Classification**: Improved error parsing logic so backend messages containing both "disabled" and "connection" are correctly categorized as Disabled rather than Connection Error.
- **AI Ollama Hints**: Added specific error classification and actionable "pull" hints when selected Ollama models are not found on the local host.
- **AI Streaming UX**: Implemented a real-time JSON streaming parser in the Command Bar to hide raw JSON boilerplate (keys/quotes) while the model is generating responses.
- **System Dashboard Metrics**: Fixed "missing terminator" errors on Windows Local by resolving redundant PowerShell wrapping and quote escaping desync.
- **UI Dragging**: Fixed the missing drag-and-drop overlay icon for the "What's New" tab.

## [2.5.1] - 2026-03-03

### Added

- **"What's New" Tab**: On first launch after an update, Zync automatically opens a dedicated "What's New" tab inside the main workspace — showing the current release notes formatted and fetched live from GitHub. The tab appears exactly once per version bump and never again after being seen.
- **Release Notes Viewer**: A built-in release notes reader featuring a version history dropdown (browse the 10 most recent releases), auto-generated sticky Table of Contents with scroll-spy, colorful section badges (`Added`, `Fixed`, `Security`, etc.), syntax-highlighted code blocks with one-click copy buttons, and a live hero header showing the version and release date.
- **Version History**: Users can browse and read release notes for any past version directly from within the app via the version dropdown in the "What's New" tab.

### Fixed

- **AI Setting Override**: Added strict backend validation to prevent AI command execution when AI is disabled in user settings.
- **AI UX**: Added a dedicated "Enable AI Features" toggle in Settings to control the feature, and replaced the raw "Error" alert with a friendly "AI is disabled" info box with a Settings shortcut.
- **AI Privacy Enforcement**: Prevented sensitive raw terminal output from leaking to third-party providers by implementing explicit opt-in blocks and aggressive redaction regex for tokens and passwords.
- **Keyboard Navigation**: Fixed modal arrow-key navigation desyncing from the sidebar by properly registering the 'plugins' and 'ai' tabs.
- **Code Quality**: Resolved Biome lint warnings (`useIterableCallbackReturn`) and trailing space MarkdownLint errors (`MD038`).

## [2.5.0] - 2026-03-01

### Added

- **AI Command Bar** (`Ctrl+I`): Natural-language to shell command translation powered by Ollama, Gemini, OpenAI, and Claude — press `Ctrl+I` in any terminal session, describe what you want, and the command is generated ready to execute
- **Streaming Responses**: AI responses stream token-by-token with a typewriter cursor instead of waiting for the full response
- **Dual-mode AI**: Automatically detects intent — command requests return an executable shell command; questions and explanations return a prose answer. No mode switching required
- **Chat Interface**: Full conversation history within each session; previous Q&A pairs are preserved above the current response with user bubbles (right) and AI responses (left)
- **Query History Navigation**: Arrow Up/Down cycles through past queries; position badge shows current index (N/M); recent queries appear as clickable chips when the input is focused and empty
- **Editable Commands**: AI-generated commands are editable inline in a terminal-style `$` block before executing; an "edited" indicator appears when the command has been modified
- **Safety Classification**: Each command is classified as `SAFE`, `MODERATE`, or `DANGEROUS` with a color-coded badge and explanation; dangerous commands require an explicit "Run anyway" confirmation
- **Save to Snippets**: Bookmark any AI-generated command directly to the Snippets panel under the "AI Generated" category
- **Retry & Make Safer**: Re-run the same query or re-submit with a safety-first instruction to get a less destructive alternative
- **Provider & Model Selection**: Switch AI provider (Ollama / Gemini / OpenAI / Claude) and model without leaving the command bar; unconfigured providers are shown with a setup indicator
- **Contextual Awareness**: Sends current OS, shell, working directory, and recent terminal output as context so commands are accurate for the active session

## [2.4.1] - 2026-02-28

### Fixed

- **Windows Port Forwarding**: Fixed tunnel add button not working on Windows — decorative grid overlay was missing `pointer-events-none`, intercepting all clicks in the modal's visual flow header on WebView2
- **Port Validation**: Added missing `isNaN(remotePort)` check that allowed invalid port values through silently
- **Modal Select Dropdown**: Target Server dropdown now uses portal mode to render above the Modal's stacking context, fixing z-index clipping on WebView2
- **Modal Background**: Increased overlay opacity and made panel fully opaque as fallback for WebView2 where `backdrop-blur` can fail silently
- **Button Types**: Added explicit `type="button"` to Cancel and Save buttons to prevent form submission edge cases

### Changed

- Migrated all repository URLs from personal repo to `zync-sh` GitHub organization
- Updated CI/CD workflow permissions for organization context

## [2.4.0] - 2026-02-27

### Added

- **Native OS Drag & Drop Upload**: File uploads now use Rust-level Tauri drag-drop events (`zync://file-drop`) instead of WebView HTML5 drops, providing reliable cross-platform behavior with deduplication guard
- **Download as Archive (.tar.gz)**: Select multiple remote files/directories and download them as a single `.tar.gz` archive streamed directly over SSH exec — no temp files on the server
- **Status Bar Transfer Indicator**: Nautilus/Finder-style circular pie progress in the status bar replaces the old floating overlay; click to expand a dropdown panel with full transfer details
- **Transfer Tooltips**: Brief contextual tooltips above the status bar indicator when transfers start or complete
- **Archive Button in Toolbar**: Quick-access toolbar button to download selected items as `.tar.gz`

### Changed

- Transfer progress moved from fixed bottom-right overlay (`TransferManager`) to an integrated status bar component with portaled dropdown panel
- Transfer notifications replaced with inline tooltips and panel feedback (no more toast spam during file operations)
- Speed calculation improved with EMA-smoothed windowed measurement using `speedBaseline` tracking for accurate throughput display
- Transfer completion uses two-phase animation (snap progress to 100%, then transition to completed state) for smooth visual feedback
- Drag-and-drop handler simplified: OS file drops routed through Tauri events, server-to-server drops handled via JSON data transfer

### Fixed

- Transfer speed jitter caused by using per-event byte deltas instead of windowed baseline measurement
- Upload progress reporting removed unused `file_size` / `file_metadata` / `file_transferred` variables in Rust backend
- Deprecated `substr` replaced with `substring` in transfer ID generation
- Removed stale `console.log` statements from transfer event handlers
- Added ARIA attributes (`aria-label`, `aria-expanded`) to transfer indicator for screen reader accessibility

- **Windows WSL terminal**: `-i` (interactive) flag no longer passed to `wsl.exe` which doesn't support it, fixing terminal launch failures on Windows with WSL shell (contributed by [@coderboyakashemertech](https://github.com/coderboyakashemertech))

## [2.3.1] - 2026-02-23

### Added
- **Official APT Repository**: Debian and Ubuntu users can now install and automatically update Zync alongside their system packages via our new APT repository (`apt-get install zync`), as an alternative to the built-in AppImage auto-updater. Read the [full installation guide here](https://zync.thesudoer.in/docs).
- **CI/CD Pipeline Integration**: The repository is fully automated via GitHub Actions using `reprepro`, securely mapping `.deb` binaries to the `gh-pages` branch with headless GPG batch signing.

## [2.3.0] - 2026-02-22

### Added

- **Plugin Panel API**: Sandboxed panel rendering engine; plugins can register HTML/JS/CSS payloads via `zync.panel.register` and render in isolated iframes with `postMessage` bridge
- **Dynamic Tab Routing**: Support for `plugin:<id>` view routes alongside standard SSH connection tabs
- **PM2 Monitor Plugin**: Process management dashboard with real-time telemetry, lifecycle actions (Stop/Start/Restart), bulk selections, and process inspector modal
- **Native Global Confirmation Dialog**: Theme-aware `GlobalConfirmDialog` replacing `window.confirm()`; accessible via Zustand state or `zync.ui.confirm`
- **Unified Settings & Marketplace**: Merged Plugins and Marketplace into a single compact view with deferred restart lifecycle (no forced reload during plugin install/update/uninstall)
- **Expanded Theme Library**: New dark themes (Synthwave, Nordic, Monokai Pro, Dracula, Tokyo Night) and refined light themes (Modern Light, Clean Light, Warm Light)
- **Marketplace Thumbnails**: Support for remote `thumbnailUrl` in registry with Lucide SVG fallback on load failure
- **Dedicated Extensions Repository**: [zync-extensions](https://github.com/zync-sh/zync-extensions) as central source and marketplace registry

### Changed

- Settings interface refactored for clearer plugin lifecycle and visual hierarchy
- Terminal copy/paste re-engineered to use Tauri native `plugin-clipboard-manager`, bypassing webview clipboard restrictions
- Extension manifest signatures standardized to reverse-DNS format (`com.zync.plugin.*`)
- `TerminalManager` refactored as centralized router for `zync:terminal:send` events

### Fixed

- Terminal IPC race conditions and `DataCloneError` during cross-context messaging
- Terminal commands from plugins now correctly routed to active connection instead of hidden panes
- Global shortcut collision: `Ctrl+Shift+C` / `Ctrl+Shift+V` no longer swallowed by xterm.js hidden textareas
- Z-index collisions between `GlobalConfirmDialog` and `SettingsModal`
- Light theme contrast and invisible text clipping in modals
- Extension registry detection mismatch (Marketplace prompting to install already-active extensions)

### Deprecated

- `window.confirm()` in favor of integrated `GlobalConfirmDialog`

---

## [2.2.1] - 2026-02-16

### Added

- SSH client with connection management
- SFTP file manager with drag-and-drop
- Local and remote SSH tunnel management
- Integrated terminal with xterm.js
- Command palette and keyboard shortcuts
- Auto-updates
- Multiple themes (Dark, Light, Dracula)

[2.24.0]: https://github.com/zync-sh/zync/compare/v2.23.1...v2.24.0
[2.23.1]: https://github.com/zync-sh/zync/compare/v2.23.0...v2.23.1
[2.23.0]: https://github.com/zync-sh/zync/compare/v2.22.5...v2.23.0
[2.22.5]: https://github.com/zync-sh/zync/compare/v2.22.4...v2.22.5
[2.22.4]: https://github.com/zync-sh/zync/compare/v2.22.2...v2.22.4
[2.22.2]: https://github.com/zync-sh/zync/compare/v2.22.1...v2.22.2
[2.22.1]: https://github.com/zync-sh/zync/compare/v2.22.0...v2.22.1
[2.22.0]: https://github.com/zync-sh/zync/compare/v2.21.0...v2.22.0
[2.21.0]: https://github.com/zync-sh/zync/compare/v2.20.1...v2.21.0
[2.20.1]: https://github.com/zync-sh/zync/compare/v2.19.2...v2.20.1
[2.19.2]: https://github.com/zync-sh/zync/compare/v2.19.1...v2.19.2
[2.19.1]: https://github.com/zync-sh/zync/compare/v2.18.0...v2.19.1
[2.18.0]: https://github.com/zync-sh/zync/compare/v2.17.0...v2.18.0
[#92]: https://github.com/zync-sh/zync/issues/92
[#93]: https://github.com/zync-sh/zync/issues/93
[af92092]: https://github.com/zync-sh/zync/commit/af92092
[cc51d57]: https://github.com/zync-sh/zync/commit/cc51d57
[fa72d25]: https://github.com/zync-sh/zync/commit/fa72d25
[060f1c2]: https://github.com/zync-sh/zync/commit/060f1c2
[cb1cdc6]: https://github.com/zync-sh/zync/commit/cb1cdc6
[402ec67]: https://github.com/zync-sh/zync/commit/402ec67
[010a742]: https://github.com/zync-sh/zync/commit/010a742
[caa6e37]: https://github.com/zync-sh/zync/commit/caa6e37
[cb9ad27]: https://github.com/zync-sh/zync/commit/cb9ad27
[b50b074]: https://github.com/zync-sh/zync/commit/b50b074
[79aee11]: https://github.com/zync-sh/zync/commit/79aee11
[fb93f5c]: https://github.com/zync-sh/zync/commit/fb93f5c
[26e702a]: https://github.com/zync-sh/zync/commit/26e702a
[d98c8cc]: https://github.com/zync-sh/zync/commit/d98c8cc
[6bbda5b]: https://github.com/zync-sh/zync/commit/6bbda5b
[54f5d35]: https://github.com/zync-sh/zync/commit/54f5d35
[c6db231]: https://github.com/zync-sh/zync/commit/c6db231
[1ca6932]: https://github.com/zync-sh/zync/commit/1ca6932
[3e024e4]: https://github.com/zync-sh/zync/commit/3e024e4
[4e1408c]: https://github.com/zync-sh/zync/commit/4e1408c
[2d709ca]: https://github.com/zync-sh/zync/commit/2d709ca
[9533afc]: https://github.com/zync-sh/zync/commit/9533afc
[7ab6d17]: https://github.com/zync-sh/zync/commit/7ab6d17
[f03aeb5]: https://github.com/zync-sh/zync/commit/f03aeb5
[15f515d]: https://github.com/zync-sh/zync/commit/15f515d
[a5e45f2]: https://github.com/zync-sh/zync/commit/a5e45f2
[6183150]: https://github.com/zync-sh/zync/commit/6183150
[cad54e4]: https://github.com/zync-sh/zync/commit/cad54e4
[517ff30]: https://github.com/zync-sh/zync/commit/517ff30
[5504a33]: https://github.com/zync-sh/zync/commit/5504a33
[238e3fd]: https://github.com/zync-sh/zync/commit/238e3fd
[3b05fec]: https://github.com/zync-sh/zync/commit/3b05fec
[ae2af4c]: https://github.com/zync-sh/zync/commit/ae2af4c
[d872b3d]: https://github.com/zync-sh/zync/commit/d872b3d
[21a2c5d]: https://github.com/zync-sh/zync/commit/21a2c5d
[571fe5f]: https://github.com/zync-sh/zync/commit/571fe5f
[c10c082]: https://github.com/zync-sh/zync/commit/c10c082
[15576ab]: https://github.com/zync-sh/zync/commit/15576ab
[b0cfd5f]: https://github.com/zync-sh/zync/commit/b0cfd5f
[ce57b8e]: https://github.com/zync-sh/zync/commit/ce57b8e
[dec2bc1]: https://github.com/zync-sh/zync/commit/dec2bc1
[018063c]: https://github.com/zync-sh/zync/commit/018063c
[f83b09d]: https://github.com/zync-sh/zync/commit/f83b09d
[6a51a70]: https://github.com/zync-sh/zync/commit/6a51a70
[e64d2c1]: https://github.com/zync-sh/zync/commit/e64d2c1
[#38]: https://github.com/zync-sh/zync/pull/38
[f766ac2]: https://github.com/zync-sh/zync/commit/f766ac2
[3df9766]: https://github.com/zync-sh/zync/commit/3df9766
[7048422]: https://github.com/zync-sh/zync/commit/7048422
[f9e31f4]: https://github.com/zync-sh/zync/commit/f9e31f4
[0b4e9f8]: https://github.com/zync-sh/zync/commit/0b4e9f8
[42eeb4c]: https://github.com/zync-sh/zync/commit/42eeb4c
[bc4ec09]: https://github.com/zync-sh/zync/commit/bc4ec09
[5003999]: https://github.com/zync-sh/zync/commit/5003999
[aaf246a]: https://github.com/zync-sh/zync/commit/aaf246a
[9ce71b4]: https://github.com/zync-sh/zync/commit/9ce71b4
[3ce4e78]: https://github.com/zync-sh/zync/commit/3ce4e78
[b64f68d]: https://github.com/zync-sh/zync/commit/b64f68d
[19de065]: https://github.com/zync-sh/zync/commit/19de065
[0d20343]: https://github.com/zync-sh/zync/commit/0d20343
[098b8c8]: https://github.com/zync-sh/zync/commit/098b8c8
[2846afa]: https://github.com/zync-sh/zync/commit/2846afa
[d6f1928]: https://github.com/zync-sh/zync/commit/d6f1928
[b62e613]: https://github.com/zync-sh/zync/commit/b62e613
[61dc6e8]: https://github.com/zync-sh/zync/commit/61dc6e8
[82c1612]: https://github.com/zync-sh/zync/commit/82c1612
[f28e04a]: https://github.com/zync-sh/zync/commit/f28e04a
[3dc9898]: https://github.com/zync-sh/zync/commit/3dc9898
[8e7c173]: https://github.com/zync-sh/zync/commit/8e7c173
[ddb0687]: https://github.com/zync-sh/zync/commit/ddb0687
[7c0035f]: https://github.com/zync-sh/zync/commit/7c0035f
[21ff87a]: https://github.com/zync-sh/zync/commit/21ff87a
[f1aaa84]: https://github.com/zync-sh/zync/commit/f1aaa84
[86ea5db]: https://github.com/zync-sh/zync/commit/86ea5db
[c53fde6]: https://github.com/zync-sh/zync/commit/c53fde6
[0dd4487]: https://github.com/zync-sh/zync/commit/0dd4487
[7d8809e]: https://github.com/zync-sh/zync/commit/7d8809e
[e604f6f]: https://github.com/zync-sh/zync/commit/e604f6f
[ad0e116]: https://github.com/zync-sh/zync/commit/ad0e116
[bb7f0d9]: https://github.com/zync-sh/zync/commit/bb7f0d9
[7f3480e]: https://github.com/zync-sh/zync/commit/7f3480e
[9aa7d67]: https://github.com/zync-sh/zync/commit/9aa7d67
[ad807aa]: https://github.com/zync-sh/zync/commit/ad807aa
[88bb61a]: https://github.com/zync-sh/zync/commit/88bb61a
[ece9793]: https://github.com/zync-sh/zync/commit/ece9793
[4bd3e05]: https://github.com/zync-sh/zync/commit/4bd3e05
[a9afb01]: https://github.com/zync-sh/zync/commit/a9afb01
[a332012]: https://github.com/zync-sh/zync/commit/a332012
[5e86529]: https://github.com/zync-sh/zync/commit/5e86529
[42c2b66]: https://github.com/zync-sh/zync/commit/42c2b66
[2a16938]: https://github.com/zync-sh/zync/commit/2a16938
[b9e726f]: https://github.com/zync-sh/zync/commit/b9e726f
[bd73a72]: https://github.com/zync-sh/zync/commit/bd73a72
[1dfe5f3]: https://github.com/zync-sh/zync/commit/1dfe5f3
[d2a50c3]: https://github.com/zync-sh/zync/commit/d2a50c3
[088fdf9]: https://github.com/zync-sh/zync/commit/088fdf9
[fd1107c]: https://github.com/zync-sh/zync/commit/fd1107c
[5c7afc3]: https://github.com/zync-sh/zync/commit/5c7afc3
[64cb56a]: https://github.com/zync-sh/zync/commit/64cb56a
[636db7a]: https://github.com/zync-sh/zync/commit/636db7a
[a2dffb7]: https://github.com/zync-sh/zync/commit/a2dffb7
[c87e3d7]: https://github.com/zync-sh/zync/commit/c87e3d7
[5d4f87f]: https://github.com/zync-sh/zync/commit/5d4f87f
[b4e8078]: https://github.com/zync-sh/zync/commit/b4e8078
[dff03a1]: https://github.com/zync-sh/zync/commit/dff03a1
[a20af8c]: https://github.com/zync-sh/zync/commit/a20af8c
[4e589d9]: https://github.com/zync-sh/zync/commit/4e589d9
[f174726]: https://github.com/zync-sh/zync/commit/f174726
[dae1856]: https://github.com/zync-sh/zync/commit/dae1856
[d049d01]: https://github.com/zync-sh/zync/commit/d049d01
[648102c]: https://github.com/zync-sh/zync/commit/648102c
[2de6066]: https://github.com/zync-sh/zync/commit/2de6066
[ad0aea5]: https://github.com/zync-sh/zync/commit/ad0aea5
[ef6f9eb]: https://github.com/zync-sh/zync/commit/ef6f9eb
[7f9c425]: https://github.com/zync-sh/zync/commit/7f9c425
[8dfe727]: https://github.com/zync-sh/zync/commit/8dfe727
[e70f7a0]: https://github.com/zync-sh/zync/commit/e70f7a0
[e7f4f02]: https://github.com/zync-sh/zync/commit/e7f4f02
[c9e8345]: https://github.com/zync-sh/zync/commit/c9e8345
[da93f23]: https://github.com/zync-sh/zync/commit/da93f23
[bb42e1c]: https://github.com/zync-sh/zync/commit/bb42e1c
[9958c44]: https://github.com/zync-sh/zync/commit/9958c44
[e1d6109]: https://github.com/zync-sh/zync/commit/e1d6109
[9f41e0f]: https://github.com/zync-sh/zync/commit/9f41e0f
[2ef1c90]: https://github.com/zync-sh/zync/commit/2ef1c90
[a5a25ef]: https://github.com/zync-sh/zync/commit/a5a25ef
[4104e34]: https://github.com/zync-sh/zync/commit/4104e34
[cea3fa0]: https://github.com/zync-sh/zync/commit/cea3fa0
[dd13dcf]: https://github.com/zync-sh/zync/commit/dd13dcf
[53aeb1f]: https://github.com/zync-sh/zync/commit/53aeb1f
[817ccb6]: https://github.com/zync-sh/zync/commit/817ccb6
[1c519b2]: https://github.com/zync-sh/zync/commit/1c519b2
[8faf6ef]: https://github.com/zync-sh/zync/commit/8faf6ef
[480a8f9]: https://github.com/zync-sh/zync/commit/480a8f9
[b915006]: https://github.com/zync-sh/zync/commit/b915006
[e6e9e3f]: https://github.com/zync-sh/zync/commit/e6e9e3f
[d15f536]: https://github.com/zync-sh/zync/commit/d15f536
[c625061]: https://github.com/zync-sh/zync/commit/c625061
[6ed8f66]: https://github.com/zync-sh/zync/commit/6ed8f66
[db8442c]: https://github.com/zync-sh/zync/commit/db8442c
[7027a17]: https://github.com/zync-sh/zync/commit/7027a17
[2608d05]: https://github.com/zync-sh/zync/commit/2608d05
[12a8aa7]: https://github.com/zync-sh/zync/commit/12a8aa7
[9903eb8]: https://github.com/zync-sh/zync/commit/9903eb8
[ff07642]: https://github.com/zync-sh/zync/commit/ff07642
[db0233d]: https://github.com/zync-sh/zync/commit/db0233d
[d3f4060]: https://github.com/zync-sh/zync/commit/d3f4060
[840afc2]: https://github.com/zync-sh/zync/commit/840afc2
[193f568]: https://github.com/zync-sh/zync/commit/193f568
[4e3c5ff]: https://github.com/zync-sh/zync/commit/4e3c5ff
[72ef282c]: https://github.com/zync-sh/zync/commit/72ef282cf48c46f3b3f483c6628963b5f9911516
[88cd7825]: https://github.com/zync-sh/zync/commit/88cd78251ba40630d033a5d8a33e62dec4ac3cd9
[d1b18e8f]: https://github.com/zync-sh/zync/commit/d1b18e8f2ff4994414ec5dd8cf1bfad053411dea
[Unreleased]: https://github.com/zync-sh/zync/compare/v2.42.0...HEAD
[2.42.0]: https://github.com/zync-sh/zync/compare/v2.41.6...v2.42.0
[2.41.6]: https://github.com/zync-sh/zync/compare/v2.41.5...v2.41.6
[2.41.5]: https://github.com/zync-sh/zync/compare/v2.41.4...v2.41.5
[2.41.4]: https://github.com/zync-sh/zync/compare/v2.41.3...v2.41.4
[2.41.3]: https://github.com/zync-sh/zync/compare/v2.41.2...v2.41.3
[2.41.2]: https://github.com/zync-sh/zync/compare/v2.41.1...v2.41.2
[2.41.1]: https://github.com/zync-sh/zync/compare/v2.40.0...v2.41.1
[2.40.0]: https://github.com/zync-sh/zync/compare/v2.39.0...v2.40.0
[2.39.0]: https://github.com/zync-sh/zync/compare/v2.38.2...v2.39.0
[2.38.2]: https://github.com/zync-sh/zync/compare/v2.38.0...v2.38.2
[2.38.0]: https://github.com/zync-sh/zync/compare/v2.37.0...v2.38.0
[2.37.0]: https://github.com/zync-sh/zync/compare/v2.36.0...v2.37.0
[2.36.0]: https://github.com/zync-sh/zync/compare/v2.35.1...v2.36.0
[2.35.1]: https://github.com/zync-sh/zync/compare/v2.34.1...v2.35.1
[2.34.1]: https://github.com/zync-sh/zync/compare/v2.34.0...v2.34.1
[2.34.0]: https://github.com/zync-sh/zync/compare/v2.33.12...v2.34.0
[2.33.12]: https://github.com/zync-sh/zync/compare/v2.33.11...v2.33.12
[2.33.11]: https://github.com/zync-sh/zync/compare/v2.33.10...v2.33.11
[2.33.10]: https://github.com/zync-sh/zync/compare/v2.33.9...v2.33.10
[2.33.9]: https://github.com/zync-sh/zync/compare/v2.33.8...v2.33.9
[2.33.8]: https://github.com/zync-sh/zync/compare/v2.33.7...v2.33.8
[2.33.7]: https://github.com/zync-sh/zync/compare/v2.33.6...v2.33.7
[2.33.6]: https://github.com/zync-sh/zync/compare/v2.33.5...v2.33.6
[2.33.5]: https://github.com/zync-sh/zync/compare/v2.33.4...v2.33.5
[2.33.4]: https://github.com/zync-sh/zync/compare/v2.33.3...v2.33.4
[2.33.3]: https://github.com/zync-sh/zync/compare/v2.33.2...v2.33.3
[2.33.2]: https://github.com/zync-sh/zync/compare/v2.33.1...v2.33.2
[2.33.1]: https://github.com/zync-sh/zync/compare/v2.33.0...v2.33.1
[2.33.0]: https://github.com/zync-sh/zync/compare/v2.32.2...v2.33.0
[2.32.2]: https://github.com/zync-sh/zync/compare/v2.32.1...v2.32.2
[2.32.1]: https://github.com/zync-sh/zync/compare/v2.32.0...v2.32.1
[2.32.0]: https://github.com/zync-sh/zync/compare/v2.31.0...v2.32.0
[2.31.0]: https://github.com/zync-sh/zync/compare/v2.30.0...v2.31.0
[1776541]: https://github.com/zync-sh/zync/commit/1776541
[a99db16]: https://github.com/zync-sh/zync/commit/a99db16
[4debaba]: https://github.com/zync-sh/zync/commit/4debaba
[d7560f0]: https://github.com/zync-sh/zync/commit/d7560f0
[58610af]: https://github.com/zync-sh/zync/commit/58610af
[97743bc]: https://github.com/zync-sh/zync/commit/97743bc
[13f5301]: https://github.com/zync-sh/zync/commit/13f5301
[2857eaf]: https://github.com/zync-sh/zync/commit/2857eaf
[b83c2f2]: https://github.com/zync-sh/zync/commit/b83c2f2
[93f3fc0]: https://github.com/zync-sh/zync/commit/93f3fc0
[7ccfe31]: https://github.com/zync-sh/zync/commit/7ccfe31
[2c21fc2]: https://github.com/zync-sh/zync/commit/2c21fc2
[be3a109]: https://github.com/zync-sh/zync/commit/be3a109
[0a2a077]: https://github.com/zync-sh/zync/commit/0a2a077
[df639a8]: https://github.com/zync-sh/zync/commit/df639a8
[2fb21e6]: https://github.com/zync-sh/zync/commit/2fb21e6
[2.30.0]: https://github.com/zync-sh/zync/compare/v2.29.0...v2.30.0
[2424743]: https://github.com/zync-sh/zync/commit/2424743
[1ed79d8]: https://github.com/zync-sh/zync/commit/1ed79d8
[c266a76]: https://github.com/zync-sh/zync/commit/c266a76
[5750e36]: https://github.com/zync-sh/zync/commit/5750e36
[ccb38e4]: https://github.com/zync-sh/zync/commit/ccb38e4
[7fa63ae]: https://github.com/zync-sh/zync/commit/7fa63ae
[ae6b9fa]: https://github.com/zync-sh/zync/commit/ae6b9fa
[ecdaefc]: https://github.com/zync-sh/zync/commit/ecdaefc
[e5c2254]: https://github.com/zync-sh/zync/commit/e5c2254
[40f3988]: https://github.com/zync-sh/zync/commit/40f3988
[e7334e6]: https://github.com/zync-sh/zync/commit/e7334e6
[84080c5]: https://github.com/zync-sh/zync/commit/84080c5
[d6ca46b]: https://github.com/zync-sh/zync/commit/d6ca46b
[2d3b7c8]: https://github.com/zync-sh/zync/commit/2d3b7c8
[2.29.0]: https://github.com/zync-sh/zync/compare/v2.28.0...v2.29.0
[2.28.0]: https://github.com/zync-sh/zync/compare/v2.27.1...v2.28.0
[5181d5e]: https://github.com/zync-sh/zync/commit/5181d5e
[7c7ebc5]: https://github.com/zync-sh/zync/commit/7c7ebc5
[655a71c]: https://github.com/zync-sh/zync/commit/655a71c
[72596b4]: https://github.com/zync-sh/zync/commit/72596b4
[ebf1846]: https://github.com/zync-sh/zync/commit/ebf1846
[79322a5]: https://github.com/zync-sh/zync/commit/79322a5
[65833ff]: https://github.com/zync-sh/zync/commit/65833ff
[8169fbd]: https://github.com/zync-sh/zync/commit/8169fbd
[e967b44]: https://github.com/zync-sh/zync/commit/e967b44
[bd768f2]: https://github.com/zync-sh/zync/commit/bd768f2
[0a0e016]: https://github.com/zync-sh/zync/commit/0a0e016
[0112f52]: https://github.com/zync-sh/zync/commit/0112f52
[e4b307a]: https://github.com/zync-sh/zync/commit/e4b307a
[486e4be]: https://github.com/zync-sh/zync/commit/486e4be
[e6e2aae]: https://github.com/zync-sh/zync/commit/e6e2aae
[42086bc]: https://github.com/zync-sh/zync/commit/42086bc
[8007934]: https://github.com/zync-sh/zync/commit/8007934
[75df10a]: https://github.com/zync-sh/zync/commit/75df10a
[e5d0d68]: https://github.com/zync-sh/zync/commit/e5d0d68
[133714f]: https://github.com/zync-sh/zync/commit/133714f
[ed1d516]: https://github.com/zync-sh/zync/commit/ed1d516
[2.27.1]: https://github.com/zync-sh/zync/compare/v2.26.1...v2.27.1
[0631f20]: https://github.com/zync-sh/zync/commit/0631f20
[516edb0]: https://github.com/zync-sh/zync/commit/516edb0
[51b3c7d]: https://github.com/zync-sh/zync/commit/51b3c7d
[ea9a822]: https://github.com/zync-sh/zync/commit/ea9a822
[e6ce0f5]: https://github.com/zync-sh/zync/commit/e6ce0f5
[2.26.1]: https://github.com/zync-sh/zync/compare/v2.26.0...v2.26.1
[2.26.0]: https://github.com/zync-sh/zync/compare/v2.25.8...v2.26.0
[b44475a]: https://github.com/zync-sh/zync/commit/b44475a
[d826b82]: https://github.com/zync-sh/zync/commit/d826b82
[97ccad1]: https://github.com/zync-sh/zync/commit/97ccad1
[c8da354]: https://github.com/zync-sh/zync/commit/c8da354
[1203446]: https://github.com/zync-sh/zync/commit/1203446
[d2d12e1]: https://github.com/zync-sh/zync/commit/d2d12e1
[72d839b]: https://github.com/zync-sh/zync/commit/72d839b
[9acc835]: https://github.com/zync-sh/zync/commit/9acc835
[4784865]: https://github.com/zync-sh/zync/commit/4784865
[2.25.8]: https://github.com/zync-sh/zync/compare/v2.25.7...v2.25.8
[2.25.7]: https://github.com/zync-sh/zync/compare/v2.25.6...v2.25.7
[2.25.6]: https://github.com/zync-sh/zync/compare/v2.25.5...v2.25.6
[2.25.5]: https://github.com/zync-sh/zync/compare/v2.25.4...v2.25.5
[2.25.4]: https://github.com/zync-sh/zync/compare/v2.25.2...v2.25.4
[2.25.3]: https://github.com/zync-sh/zync/compare/v2.25.2...v2.25.3
[2.25.2]: https://github.com/zync-sh/zync/compare/v2.25.1...v2.25.2
[2.25.1]: https://github.com/zync-sh/zync/compare/v2.25.0...v2.25.1
[2.25.0]: https://github.com/zync-sh/zync/compare/v2.24.0...v2.25.0
[2.24.0]: https://github.com/zync-sh/zync/compare/v2.23.1...v2.24.0
[2.23.1]: https://github.com/zync-sh/zync/compare/v2.23.0...v2.23.1
[2.23.0]: https://github.com/zync-sh/zync/compare/v2.22.0...v2.23.0
[2.22.0]: https://github.com/zync-sh/zync/compare/v2.21.0...v2.22.0
[2.21.0]: https://github.com/zync-sh/zync/compare/v2.20.0...v2.21.0
[2.20.0]: https://github.com/zync-sh/zync/compare/v2.19.0...v2.20.0
[2.19.0]: https://github.com/zync-sh/zync/compare/v2.18.0...v2.19.0
[2.18.0]: https://github.com/zync-sh/zync/compare/v2.17.0...v2.18.0
[2.17.0]: https://github.com/zync-sh/zync/compare/v2.16.1...v2.17.0
[2.16.1]: https://github.com/zync-sh/zync/compare/v2.16.0...v2.16.1
[2.16.0]: https://github.com/zync-sh/zync/compare/v2.15.1...v2.16.0
[2.15.1]: https://github.com/zync-sh/zync/compare/v2.15.0...v2.15.1
[2.15.0]: https://github.com/zync-sh/zync/compare/v2.14.1...v2.15.0
[2.14.1]: https://github.com/zync-sh/zync/compare/v2.14.0...v2.14.1
[2.14.0]: https://github.com/zync-sh/zync/compare/v2.13.2...v2.14.0
[2.13.2]: https://github.com/zync-sh/zync/compare/v2.13.1...v2.13.2
[2.13.1]: https://github.com/zync-sh/zync/compare/v2.13.0...v2.13.1
[2.13.0]: https://github.com/zync-sh/zync/compare/v2.12.0...v2.13.0
[2.12.0]: https://github.com/zync-sh/zync/compare/v2.11.1...v2.12.0
[2.11.1]: https://github.com/zync-sh/zync/compare/v2.11.0...v2.11.1
[2.11.0]: https://github.com/zync-sh/zync/compare/v2.10.1...v2.11.0
[2.10.1]: https://github.com/zync-sh/zync/compare/v2.10.0...v2.10.1
[2.10.0]: https://github.com/zync-sh/zync/compare/v2.9.2...v2.10.0
[2.9.2]: https://github.com/zync-sh/zync/compare/v2.9.1...v2.9.2
[2.9.1]: https://github.com/zync-sh/zync/compare/v2.9.0...v2.9.1
[2.9.0]: https://github.com/zync-sh/zync/compare/v2.8.1...v2.9.0
[2.8.1]: https://github.com/zync-sh/zync/compare/v2.8.0...v2.8.1
[2.8.0]: https://github.com/zync-sh/zync/compare/v2.7.0...v2.8.0
[2.7.0]: https://github.com/zync-sh/zync/compare/v2.6.0...v2.7.0
[2.6.2]: https://github.com/zync-sh/zync/compare/v2.6.1...v2.6.2
[2.6.1]: https://github.com/zync-sh/zync/compare/v2.6.0...v2.6.1
[2.6.0]: https://github.com/zync-sh/zync/compare/v2.5.5...v2.6.0
[2.5.5]: https://github.com/zync-sh/zync/compare/v2.5.4...v2.5.5
[2.5.4]: https://github.com/zync-sh/zync/compare/v2.5.3...v2.5.4
[2.5.3]: https://github.com/zync-sh/zync/compare/v2.5.2...v2.5.3
[2.5.2]: https://github.com/zync-sh/zync/compare/v2.5.1...v2.5.2
[2.5.1]: https://github.com/zync-sh/zync/compare/v2.5.0...v2.5.1
[2.5.0]: https://github.com/zync-sh/zync/compare/v2.4.1...v2.5.0
[2.4.1]: https://github.com/zync-sh/zync/compare/v2.4.0...v2.4.1
[2.4.0]: https://github.com/zync-sh/zync/compare/v2.3.1...v2.4.0
[2.3.1]: https://github.com/zync-sh/zync/compare/v2.3.0...v2.3.1
[2.3.0]: https://github.com/zync-sh/zync/compare/v2.2.1...v2.3.0
[2.2.1]: https://github.com/zync-sh/zync/releases/tag/v2.2.1

[9f61b28]: https://github.com/zync-sh/zync/commit/9f61b28
[7b45919]: https://github.com/zync-sh/zync/commit/7b45919
[48645c8]: https://github.com/zync-sh/zync/commit/48645c8
[c53f4f6]: https://github.com/zync-sh/zync/commit/c53f4f6
[c050715]: https://github.com/zync-sh/zync/commit/c050715
[49e23f4]: https://github.com/zync-sh/zync/commit/49e23f4
[dbf2cda]: https://github.com/zync-sh/zync/commit/dbf2cda
[9952051]: https://github.com/zync-sh/zync/commit/9952051
[9971575]: https://github.com/zync-sh/zync/commit/9971575
[ecc61cf]: https://github.com/zync-sh/zync/commit/ecc61cf
[b8e5e65]: https://github.com/zync-sh/zync/commit/b8e5e65
[feee7bb]: https://github.com/zync-sh/zync/commit/feee7bb
[6e8dd42]: https://github.com/zync-sh/zync/commit/6e8dd42
[d9d3663]: https://github.com/zync-sh/zync/commit/d9d3663
[8cdb20d]: https://github.com/zync-sh/zync/commit/8cdb20d
[1d865ed]: https://github.com/zync-sh/zync/commit/1d865ed
[bdbd81b]: https://github.com/zync-sh/zync/commit/bdbd81b
[bf01457]: https://github.com/zync-sh/zync/commit/bf01457
[2df515d]: https://github.com/zync-sh/zync/commit/2df515d
[22256fb]: https://github.com/zync-sh/zync/commit/22256fb
[7b8e5a6]: https://github.com/zync-sh/zync/commit/7b8e5a6
[e3f1732]: https://github.com/zync-sh/zync/commit/e3f1732
[b8241b9]: https://github.com/zync-sh/zync/commit/b8241b9
[c54859c]: https://github.com/zync-sh/zync/commit/c54859c
[9fc091c]: https://github.com/zync-sh/zync/commit/9fc091c
[ad505c5]: https://github.com/zync-sh/zync/commit/ad505c5
[fd36e88]: https://github.com/zync-sh/zync/commit/fd36e88
[aaa9e82]: https://github.com/zync-sh/zync/commit/aaa9e82
[09ea72c]: https://github.com/zync-sh/zync/commit/09ea72c
[063c515]: https://github.com/zync-sh/zync/commit/063c515
[e3dab28]: https://github.com/zync-sh/zync/commit/e3dab28
[2adf32b]: https://github.com/zync-sh/zync/commit/2adf32b
[e9aa6c8]: https://github.com/zync-sh/zync/commit/e9aa6c8
[c20e841]: https://github.com/zync-sh/zync/commit/c20e841
[41eaaa2]: https://github.com/zync-sh/zync/commit/41eaaa2
[da6ac74]: https://github.com/zync-sh/zync/commit/da6ac74
[cb3e9a9]: https://github.com/zync-sh/zync/commit/cb3e9a9
[cef8c21]: https://github.com/zync-sh/zync/commit/cef8c21
[57b9c5e]: https://github.com/zync-sh/zync/commit/57b9c5e
[7b7ac50]: https://github.com/zync-sh/zync/commit/7b7ac50cda7fd1a4a73cf94ae4756754efdc8d25
[76b045b]: https://github.com/zync-sh/zync/commit/76b045b
[e58e875]: https://github.com/zync-sh/zync/commit/e58e875
[dc9f7f9]: https://github.com/zync-sh/zync/commit/dc9f7f9
[feed932]: https://github.com/zync-sh/zync/commit/feed932040da773f83f1d69c79b1a8c6e8aaf613
[cc010f6]: https://github.com/zync-sh/zync/commit/cc010f6
[c1b57d2]: https://github.com/zync-sh/zync/commit/c1b57d2
[fd34b9c]: https://github.com/zync-sh/zync/commit/fd34b9c
[4b0fdbd]: https://github.com/zync-sh/zync/commit/4b0fdbd
[611d6be]: https://github.com/zync-sh/zync/commit/611d6be
[a898355]: https://github.com/zync-sh/zync/commit/a898355
[6e90c71]: https://github.com/zync-sh/zync/commit/6e90c71
[309aa26]: https://github.com/zync-sh/zync/commit/309aa26
[5283448]: https://github.com/zync-sh/zync/commit/5283448
[ca4162a]: https://github.com/zync-sh/zync/commit/ca4162a
[1bdd4a6]: https://github.com/zync-sh/zync/commit/1bdd4a6
[dc40757]: https://github.com/zync-sh/zync/commit/dc40757
[e020d15]: https://github.com/zync-sh/zync/commit/e020d15
[3969740]: https://github.com/zync-sh/zync/commit/3969740
[6bbdec3]: https://github.com/zync-sh/zync/commit/6bbdec3
[49e3b34]: https://github.com/zync-sh/zync/commit/49e3b34
[8bd83bc]: https://github.com/zync-sh/zync/commit/8bd83bc
[6335b4b]: https://github.com/zync-sh/zync/commit/6335b4b
[fbb4b5c]: https://github.com/zync-sh/zync-analytics/commit/fbb4b5c
[ddd629b]: https://github.com/zync-sh/zync/commit/ddd629b
[a9bad02]: https://github.com/zync-sh/zync-analytics/commit/a9bad02
[c0766ce]: https://github.com/zync-sh/zync/commit/c0766ce
[c9b15f3]: https://github.com/zync-sh/zync-analytics/commit/c9b15f3
[0d78142]: https://github.com/zync-sh/zync/commit/0d78142
[8cb2bb0]: https://github.com/zync-sh/zync/commit/8cb2bb0
[b344e7e]: https://github.com/zync-sh/zync/commit/b344e7e
[6f032cb]: https://github.com/zync-sh/plugin-sdk/commit/6f032cb
[815f317]: https://github.com/zync-sh/plugin-ui/commit/815f317
[ac501c3]: https://github.com/zync-sh/zync/commit/ac501c3
[35cd831]: https://github.com/zync-sh/zync-analytics/commit/35cd831
[077ede6]: https://github.com/zync-sh/zync/commit/077ede6
[133fcff]: https://github.com/zync-sh/zync/commit/133fcff
[4cacff1]: https://github.com/zync-sh/zync/commit/4cacff1
[3efbf72]: https://github.com/zync-sh/zync/commit/3efbf72
[025d573]: https://github.com/zync-sh/zync/commit/025d573
[c1057ee]: https://github.com/zync-sh/zync/commit/c1057ee
[c23b6fe]: https://github.com/zync-sh/zync/commit/c23b6fe
[3039d68]: https://github.com/zync-sh/zync/commit/3039d68
[829aa77]: https://github.com/zync-sh/zync/commit/829aa77
[5e525a1]: https://github.com/zync-sh/zync/commit/5e525a1
[fe2da58]: https://github.com/zync-sh/zync/commit/fe2da58
[2ac5078]: https://github.com/zync-sh/zync/commit/2ac5078
[56fc544]: https://github.com/zync-sh/zync/commit/56fc544
[c502279]: https://github.com/zync-sh/zync/commit/c502279
[3a47a70]: https://github.com/zync-sh/zync/commit/3a47a70
[4a679a5]: https://github.com/zync-sh/zync/commit/4a679a5
[b6cbb16]: https://github.com/zync-sh/zync/commit/b6cbb16

[09253a0]: https://github.com/zync-sh/zync/commit/09253a075d41e827bdab203298528e30e8e273fc
[2d5cd09]: https://github.com/zync-sh/zync/commit/2d5cd098857a1bed35a6bcef1f79917d86e6d3d1
[930ac9f]: https://github.com/zync-sh/zync/commit/930ac9f4028af4a6508a8a06a0258be8c06a6893
[1cac232]: https://github.com/zync-sh/zync/commit/1cac2327e6de4d7ec11935612a8eacb03d3f5127
[e84221b]: https://github.com/zync-sh/zync/commit/e84221b36fca926ac3d3754c75cf68c3e1c4bc7e
[28306b2]: https://github.com/zync-sh/zync/commit/28306b27f4f40eae18e5ee6440077e03bad32244
[194f3cc]: https://github.com/zync-sh/zync/commit/194f3cca5105f80700781e20575a9f6b2d67995b
[75a2b87]: https://github.com/zync-sh/zync/commit/75a2b874f553fd4af0473e8b40df2dfa4617b919
[0f28ce5]: https://github.com/zync-sh/zync/commit/0f28ce5a5c11e4928326b1d044cfc36f51be8ec8
[8e2cd22]: https://github.com/zync-sh/zync/commit/8e2cd2272703053605bc2eccf12b14df970a3cab
[654a8d7]: https://github.com/zync-sh/zync/commit/654a8d7a4d43ed25f892b3795042ea1c8f9ed74c
[df363b4]: https://github.com/zync-sh/zync/commit/df363b4dcb5c3a6fa1f83e22f5fb3eab7346ddb8
[125df46]: https://github.com/zync-sh/zync/commit/125df46ad57c854f6a2d4cdee78b6a3707a2bf8e
[338c397]: https://github.com/zync-sh/zync/commit/338c39735d7fbd865694c63739361062dcf56f92
[b1f5608]: https://github.com/zync-sh/zync/commit/b1f560868c03174acf5384f87b75534882eed3f5
[4f3ea03]: https://github.com/zync-sh/zync/commit/4f3ea037d7e6a8502b83161ed719be19f4a33d0a
[a2261b6]: https://github.com/zync-sh/zync/commit/a2261b61ca962312d167369196df9a11c4ff9733
[db959c9]: https://github.com/zync-sh/zync/commit/db959c98759c81d37f0fbe52addc17dd4453fd7e
[ff68187]: https://github.com/zync-sh/zync/commit/ff68187d95cbfff9f069c892c939276de6c4965d
[c426235]: https://github.com/zync-sh/zync/commit/c42623525bbd527817eacc6b3abc7adaaaf8732f
[f7827ea]: https://github.com/zync-sh/zync/commit/f7827ea7d2f0472e09ad872b75fc4ae2a04a6b0a
[b72eaae]: https://github.com/zync-sh/zync/commit/b72eaae5a2939168e67c6b5d22ef65de299ae4b0
[8bc3ecc]: https://github.com/zync-sh/zync/commit/8bc3ecc6fa2931845f7c098713397a1afb6505f9
[7f76bde]: https://github.com/zync-sh/zync/commit/7f76bdefa65cc9c45a5596c8dc187e48e22511ad
[5d825c3]: https://github.com/zync-sh/zync/commit/5d825c3d682e3873f5a64ae9d8d75f6e01b8d48c
[567989d]: https://github.com/zync-sh/zync/commit/567989d7e16879f7910540bab05bb434d4151036
[5fde763]: https://github.com/zync-sh/zync/commit/5fde7634fafdab1996b1325e421d934eefa266e4
[e4ed903]: https://github.com/zync-sh/zync/commit/e4ed9035f4a432c7621d300e1c69fdd53a6b0b2c
[c06c5f9]: https://github.com/zync-sh/zync/commit/c06c5f91a55ebc9d8243b93ebc45e145f5ee3677
[c7edbd9]: https://github.com/zync-sh/zync/commit/c7edbd9a30dc888204be6ab28e5aa0cab258d3e1
[740c8a5]: https://github.com/zync-sh/zync/commit/740c8a513ed6cb90dee540683bc816f30587d174
[2963282]: https://github.com/zync-sh/zync/commit/2963282975ae2f405f8620778d55d17cd750e1da
[e3a0783]: https://github.com/zync-sh/zync/commit/e3a0783aedc10db482566ac2030f5438e30d00e6
[d3cf693]: https://github.com/zync-sh/zync/commit/d3cf693e623a71e84ca198a33360342aaef8c12c
[2e9c615]: https://github.com/zync-sh/zync/commit/2e9c6154e8849dc4454ae948e4f29a49d34eb28b
[acd9f33]: https://github.com/zync-sh/zync/commit/acd9f33dcc20ff92e175e6b0d8e9dac1f2496c4c
[905f8eb]: https://github.com/zync-sh/zync/commit/905f8eb304391ffdb135c207167a767512d62b11
[6ab62e4]: https://github.com/zync-sh/zync/commit/6ab62e4ffa18cd89c4fb74bb02c5d48cd2a2959a
[c44431b]: https://github.com/zync-sh/zync/commit/c44431bd4c9f237c4fb2dffd8c699cbffe47a296
[5bed17b]: https://github.com/zync-sh/zync/commit/5bed17b6e73a58a2b763dcd83a6ff5a446789f35
[7c7c5db]: https://github.com/zync-sh/zync/commit/7c7c5db11256178b299e5853dcbfe9ffd26bd8f8
[de93c92]: https://github.com/zync-sh/zync/commit/de93c92483f3cb0eba668573ead87223966b1239
[a8e470a]: https://github.com/zync-sh/zync/commit/a8e470a1504ab22ad3c95ad82ec2fd5001d8c5bf
[28ae8ee]: https://github.com/zync-sh/zync/commit/28ae8eeb09101a5e8b0be590a1e9c18865df0090
[a356400]: https://github.com/zync-sh/zync/commit/a356400de65ea09118dee96cfcdc2391b6756d1b
[1bcfd30]: https://github.com/zync-sh/zync/commit/1bcfd30eda8bd76dd5caece0cbf5f1f6ba34a87c
[6f0bf22]: https://github.com/zync-sh/zync/commit/6f0bf22e41a54186b27f70a931dc367e9a55cd7a
[90d9ea5]: https://github.com/zync-sh/zync/commit/90d9ea5cdc9da1ef8dec5b7e5070ae9b0d99c4e4
[bfb9231]: https://github.com/zync-sh/zync/commit/bfb9231d4ec73f1810b1abd277dc7f641e9696be
[822c8c9]: https://github.com/zync-sh/zync/commit/822c8c99943d4834a6ee6db66458ce636ba40cc8
[d32d8bc]: https://github.com/zync-sh/zync/commit/d32d8bcc546035dd79e2744603c0f6f359d83df0
[1842b93]: https://github.com/zync-sh/zync/commit/1842b93ffaf5d1054b20a597d660222c5e2ea918
[d4469ff]: https://github.com/zync-sh/zync/commit/d4469ff66b5dee6e15f1e15e4a238271aea9cdf0
[241b0d4]: https://github.com/zync-sh/zync/commit/241b0d48e9b61ed71b7b6eaad10e3811512ad3c1
[5bdc13e]: https://github.com/zync-sh/zync/commit/5bdc13e5553d675d497a48fbd0c59340bbc9e113
[aee7155]: https://github.com/zync-sh/zync/commit/aee7155d4e386c38a848e6617e7f3d31a2be92bd
[2e7e674]: https://github.com/zync-sh/zync/commit/2e7e674e811b7e68741d4697f0aeaae1d33df811
[11d005e]: https://github.com/zync-sh/zync/commit/11d005e04529bf9d1b7f972bdf8a17f4930f20b0
[d8d6586]: https://github.com/zync-sh/zync/commit/d8d6586bfa0790730bf8ea84c52acfe6c18adcaf
[69a16cb]: https://github.com/zync-sh/zync/commit/69a16cbaf7401b57a0990760d3c21263e7844397
[ac067a6]: https://github.com/zync-sh/zync/commit/ac067a6fe20f9b58e5c4cd8e6e67e47c0e89e85b
[65fd388]: https://github.com/zync-sh/zync/commit/65fd388a03262ac8502376021459679430e38893
[d652434]: https://github.com/zync-sh/zync/commit/d652434460ba7d175b0cd069037a98e36d46e5b9
[e4febfe]: https://github.com/zync-sh/zync/commit/e4febfed671ce30c48a2b5825aaa0710b040fa40
[70168e8]: https://github.com/zync-sh/zync/commit/70168e81ba307f82c9a527afb9422c7fed856fcd
[d98c359]: https://github.com/zync-sh/zync/commit/d98c35951560eba18f012ac0e3abeb658c84c5b5
[99856dd]: https://github.com/zync-sh/zync/commit/99856dd1217ef016a311ace4f8314b0e78f02152
[2b1d77d]: https://github.com/zync-sh/zync/commit/2b1d77d18192d5b76e9b494d5cebbfb1c925cf92
[f7bb076]: https://github.com/zync-sh/zync/commit/f7bb076e86979523d28fa970ddc6752d8836c8df
[2b54a0d]: https://github.com/zync-sh/zync/commit/2b54a0de6b83c65df5bc8a463fc27e7d5a27d871
[5a0ce24]: https://github.com/zync-sh/zync/commit/5a0ce24d82003801aaa07ad86bfbd0a8fb4769c0
[43d59da]: https://github.com/zync-sh/zync/commit/43d59da1cdf91177c8c01683cbc0294f4da156f3
[67c532b]: https://github.com/zync-sh/zync/commit/67c532b4345a0ba7093195316d53f92487306e68
[22b5ed1]: https://github.com/zync-sh/zync/commit/22b5ed1e3291d72c9e3f377cfa6b81f169b7d493
[2b17a85]: https://github.com/zync-sh/zync/commit/2b17a85894263dd196d6e56ec7220742cd41a988
[0177174]: https://github.com/zync-sh/zync/commit/0177174e18fb8e15463ebb720bee3859ee16c799
[7ce3773]: https://github.com/zync-sh/zync/commit/7ce3773e0fdb115b42b9f4c1d432c6f9a236677d
[e12821c]: https://github.com/zync-sh/zync/commit/e12821c7c6b47f45361bdaa3b4ea68d531f2fae3
[91a0a73]: https://github.com/zync-sh/zync/commit/91a0a73edea630b5163033696d2caccfd97f159b
[38628ac]: https://github.com/zync-sh/zync/commit/38628acc7af16efcf92761316356c7a777fa565a
[a676f06]: https://github.com/zync-sh/zync/commit/a676f06a8663197edfbad54d5e50c5924e26846e
[bcfe6f4]: https://github.com/zync-sh/zync/commit/bcfe6f42dd3f00b3ff650da0f3622b1bb60154d1
[387ddc7]: https://github.com/zync-sh/zync/commit/387ddc7efa2905cc29e1842730daa5f2aa6b3c4e
[354db7d]: https://github.com/zync-sh/zync/commit/354db7d2cf43a04d42c6dc7213d078a7be1eca3b
[94d4f06]: https://github.com/zync-sh/zync/commit/94d4f06296ea8fb61b8c846994c19970b4ae07dc
[87e62bb]: https://github.com/zync-sh/zync/commit/87e62bb600b36f3f0e95e4b419ff6d34057ad284
[fa7ad8c]: https://github.com/zync-sh/zync/commit/fa7ad8c9db8fba55e6f3769f4cb148fda8844d4f
[9ee6ba5]: https://github.com/zync-sh/zync/commit/9ee6ba5bfac0689fb5f8f98873758428b938d96a
[2fa623e]: https://github.com/zync-sh/zync/commit/2fa623e546e10356133ae6a6b0f8d379aee53653
[b534c07]: https://github.com/zync-sh/zync/commit/b534c07a886f16fa22fefbf040ca6bd3dd12f400
[9272802]: https://github.com/zync-sh/zync/commit/92728022a340136c4e95d613d73df09c8abe1c04
[a9c29d6]: https://github.com/zync-sh/zync/commit/a9c29d687d552078cbaa02233f02e064719468d9
[e6b3bbc]: https://github.com/zync-sh/zync/commit/e6b3bbce5b03baf5180f06030c93f0bd5f8db3c3
[2dc52de]: https://github.com/zync-sh/zync/commit/2dc52def4487e719f18c1f7e10d37b3141553181
[a5a7894]: https://github.com/zync-sh/zync/commit/a5a7894a2c7879a902dee029bf527961d1c5d0bc
[cc27338]: https://github.com/zync-sh/zync/commit/cc273385dde498cc9b0a19e576ff7d66372c1eb2
[b81abbd]: https://github.com/zync-sh/zync/commit/b81abbd030036fd8e693f1f33e89076f78dd58f8
[50978eb]: https://github.com/zync-sh/zync/commit/50978ebe6d5fff1cbed86ff2b0827c1aa5538555
[9ca8e2b]: https://github.com/zync-sh/zync/commit/9ca8e2bff37fbd3f0fdb23d85c14eeddb74778d2
[c1fb5bd]: https://github.com/zync-sh/zync/commit/c1fb5bd41b9bcb6aa08957cb929ac6a45fdd65ca
[36327af]: https://github.com/zync-sh/zync/commit/36327afc287c18cc741b0746d380301a47ef2c31
[484ca1c]: https://github.com/zync-sh/zync/commit/484ca1cabd76e7a919a3d3cd5743f368a236da34
[1fa69c8]: https://github.com/zync-sh/zync/commit/1fa69c86635fda49d8bf35ee606d158fcff9a0ca
[c96d801]: https://github.com/zync-sh/zync/commit/c96d8019256821dddbcc3dfc9a0920f13c669129
[acc34dc1]: https://github.com/zync-sh/zync/commit/acc34dc133a2c301aa56a73df1a39b48d41717e1
[148a5d26]: https://github.com/zync-sh/zync/commit/148a5d26af8a85739bb927cfe840d1277c0f0d49
[c24a24ab]: https://github.com/zync-sh/zync/commit/c24a24ab8207ce23b1d7151a08804cda7f4d0971
[fcc5d546]: https://github.com/zync-sh/zync/commit/fcc5d5468ba729b2b5ffd3adc01b15de8f81fef0
[5d65c1f8]: https://github.com/zync-sh/zync/commit/5d65c1f80bb333ca8125b6fc4f2cf29c2ec243ed
[ab4820be]: https://github.com/zync-sh/zync/commit/ab4820be6590188c702bbd35cab9891fe9e1524f

[7850716a]: https://github.com/zync-sh/zync/commit/7850716ad541d9afa50a983ca670361492b7980c
[3a0eb5da]: https://github.com/zync-sh/zync/commit/3a0eb5da3a916d3586fb836f027a700eecc1e14f
[6e19291c]: https://github.com/zync-sh/zync/commit/6e19291c1b7c29313bfb40052cd2030bb2ba2be6
[093f96cc]: https://github.com/zync-sh/zync/commit/093f96cc62b09924e0c86488994152d86c7ae72f
[984adfe8]: https://github.com/zync-sh/zync/commit/984adfe8d455ca2267dc9309cf679d5339e8312d
[15e0fd2b]: https://github.com/zync-sh/zync/commit/15e0fd2b3a827600ebe03198c27b914ba927f78e
[7efc0536]: https://github.com/zync-sh/zync/commit/7efc0536796faf749143be12c0521ca78998fd85
[fafa1575]: https://github.com/zync-sh/zync/commit/fafa1575cb9d75b09b4c8876e456322eebe3b0a4
[148e52c7]: https://github.com/zync-sh/zync/commit/148e52c76733d715ebed10e0c529d9a5919d7dcb
[1bc5cf06]: https://github.com/zync-sh/zync/commit/1bc5cf062c37c449282c25e609c60a767aae4d46
[8ed5d09d]: https://github.com/zync-sh/zync/commit/8ed5d09dcdc9940bb2020e04693d22eba1da8139
[caa4fe00]: https://github.com/zync-sh/zync/commit/caa4fe00582b98aa91832f81cf6417cddf5894f6
[4d79ba0f]: https://github.com/zync-sh/zync/commit/4d79ba0fc3721baeb65737ee54b9f568a84ffb85
[8c71793c]: https://github.com/zync-sh/zync/commit/8c71793c43b489cc3b4957c8445be917a83fd8fc
[de076f65]: https://github.com/zync-sh/zync/commit/de076f65a8cb9280b842df6e5ce56abc2ff4e6ff
[93a8245f]: https://github.com/zync-sh/zync/commit/93a8245fc1a9602be68684b67ed87d279c69f391
[4b097fb5]: https://github.com/zync-sh/zync/commit/4b097fb56e023e3b8f20d6dcbaaf6fc4bf7d376a
[abb99367]: https://github.com/zync-sh/zync/commit/abb9936791b40b1bc1f09f2cee8b3cd1d0be8736
[718dc895]: https://github.com/zync-sh/zync/commit/718dc89582953a47902f44695d78beaa5b39d004
[10b76fc2]: https://github.com/zync-sh/zync/commit/10b76fc2034a54a3f6fe721442fa554555c83ddd
[08defa69]: https://github.com/zync-sh/zync/commit/08defa695dca25be546ff902edeefb856f901758
[c1f57934]: https://github.com/zync-sh/zync/commit/c1f5793423e368361fdd7062a975ff392be4441e
[64739d08]: https://github.com/zync-sh/zync/commit/64739d08e860c9608d663c5d7bbc9e8eed19620f
[1f9712ca]: https://github.com/zync-sh/zync/commit/1f9712ca9a75432fb0b3326a31aefc9fe0467630
[3ed7e190]: https://github.com/zync-sh/zync/commit/3ed7e190ca739a31d775b078a9529782b059da13

[31d18732]: https://github.com/zync-sh/zync/commit/31d18732e6e6dccf6e52bb60971ade560c27584d
[e351f453]: https://github.com/zync-sh/zync/commit/e351f453a4f7cbb10b681af535cab8bb0415a06c
[0387ecff]: https://github.com/zync-sh/zync/commit/0387ecffee51d36b5dfd5352efe2c4d7d2c51fa6
[ccef7d87]: https://github.com/zync-sh/zync/commit/ccef7d87ee195287496adfed8365dbf1ea48e66e
[8cc6df81]: https://github.com/zync-sh/zync/commit/8cc6df817c748cb83b5dc49aeaae6dfd9968f452
[c7ca739e]: https://github.com/zync-sh/zync/commit/c7ca739e07c9e474303065ac39ebbfba0f9054c1
[6be8d0de]: https://github.com/zync-sh/zync/commit/6be8d0de6baf5d65cfc1acb836fb4b4a2cb1ad29
[7000de7c]: https://github.com/zync-sh/zync/commit/7000de7cdf104c4fb68506791ee288135218d7d3
[17253d4d]: https://github.com/zync-sh/zync/commit/17253d4da60a47bc9f9c53330233c6516564c779
[2de227e8]: https://github.com/zync-sh/zync/commit/2de227e82c8343daf07dacaaf533d08a889f6138
[6c37ca69]: https://github.com/zync-sh/zync/commit/6c37ca69c33803bde63bff28281691b387569605
[0e1cad47]: https://github.com/zync-sh/zync/commit/0e1cad47b6a9824a600d347e4e4f5418a4302f2d
[0fdcf068]: https://github.com/zync-sh/zync/commit/0fdcf06839c353a87ab75a580df04983856aa66c
[cd7d4f00]: https://github.com/zync-sh/zync/commit/cd7d4f0075337b750a3c70c6e972547b26258218
[822354de]: https://github.com/zync-sh/zync/commit/822354de2d0a611de6be334ea44b57df7bc67f37
[6353993d]: https://github.com/zync-sh/zync/commit/6353993d98451ebaa0ec82bd18f93d01951dd509
[ce0f4d5f]: https://github.com/zync-sh/zync/commit/ce0f4d5f9292dfa4c213020139706d09a9cc3ebd
[d2bd24f7]: https://github.com/zync-sh/zync/commit/d2bd24f7304ca3e104f824a15883a66488a528ad
[be5a6e46]: https://github.com/zync-sh/zync/commit/be5a6e46b0114279bd90989cc325454dae576d7e
[a51083a9]: https://github.com/zync-sh/zync/commit/a51083a907fb7c249ff80e3dd3d8d4dbfc8a82d5
[51255c35]: https://github.com/zync-sh/zync/commit/51255c35252cdc7f176233f99f45308c578b62ff
[dc45c276]: https://github.com/zync-sh/zync/commit/dc45c276b4b468d9c179e383dfb6b6ccd9e414a1
[5f765fc7]: https://github.com/zync-sh/zync/commit/5f765fc74b5fc006ba6198cba827bebc483971eb
[10f6d399]: https://github.com/zync-sh/zync/commit/10f6d399745b9db1c6506e0265614244668f9a8e
[f2ec7db3]: https://github.com/zync-sh/zync/commit/f2ec7db362a11650f3b36661892fc113f3d305b7
[73b530bc]: https://github.com/zync-sh/zync/commit/73b530bc06bb555bb63799200eca2290e8a06a38
