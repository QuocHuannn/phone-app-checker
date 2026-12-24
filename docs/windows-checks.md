# Windows: what is proven and what is open

For maintainers. The Windows version (Windows 10 and 11, x64) is a **beta** until the manual checks below are done. There is no Windows computer behind this project so far: the proof comes from GitHub's `windows-2025` runner, which is Windows **Server** without the protections of a normal PC.

## Automated

| Where | What |
| --- | --- |
| `ci.yml`, *test (windows-2025)* | Unit tests and smoke tests on Windows |
| `ci.yml`, *console (windows-2025)* | The menu driven through a real pseudo console (ConPTY) |
| `archive.yml`, *build and verify zip (windows-2025)* | Builds the zip and runs W1-W20 |

`npm run release:build:windows` builds `phone-app-checker-<version>-windows-x64.zip`, `npm run release:verify:windows` checks it. Only a run on Windows counts. On a Mac both commands work too, for a look at the contents: the checks that need Windows are then reported as `OPEN`, not as passed. On Windows the second one only runs with `CI=true`, because it moves the Desktop of the user for a moment.

| ID | Check |
| --- | --- |
| W1 | The SHA-256 file matches the zip |
| W2 | Required files are there; no config, list, database, TypeScript or tests |
| W3 | `node.exe` has the published hash and a valid signature; the publisher is printed |
| W4 | No other machine code |
| W5 | Longest path at most 135 characters, possible names, Windows line endings |
| W6 | Extracted into a path with blanks and Vietnamese letters, every file marked as from the internet |
| W7 | No Node.js on `PATH`, hostile `NODE_*` variables; the message when started inside the zip |
| W8 | First start creates the settings and proposes Vietnamese; a saved English stays |
| W9 | The program folder is read-only |
| W10 | `--version` |
| W11 | `doctor --deep`: no `FAIL`, no `chmod` advice |
| W12 | Offline report; again while another program has the file open |
| W13 | `accounts` |
| W14 | A login without keys fails and leaves nothing |
| W15 | Installing twice; the shortcut, also on a moved Desktop |
| W16 | Upgrade while the old version is open |
| W17 | Uninstalling keeps the data; deletes it after a clear yes |
| W18 | Refuses while a command runs, after an interrupted installation, and in Documents or OneDrive |
| W19 | Data of 0.1.0 and 0.2.0 is upgraded |
| W20 | The menu in a console: drop a file, check, Ctrl+C, no "Terminate batch job" question. The apps are played by a stand-in |

## Open: only a real PC can show it

None of these has been done. Use Windows 10 22H2, Windows 11, and Windows 11 with Smart App Control on. Use test numbers and synthetic QR codes; no real account is needed. The zip of a pull request is kept for a week as the artifact `windows-x64-preview` of its *Archive* run (GitHub wraps it in a second zip).

- [ ] **M-1** Which warning appears after a normal browser download and "Extract all", without and with *Unblock*.
- [ ] **M-2** Smart App Control on: blocked before *Unblock*, works after it; also `Tao bieu tuong Desktop.cmd` and the icon.
- [ ] **M-3** Classic console (Windows 10): icons, boxes, Vietnamese letters, the dashboard while it redraws.
- [ ] **M-4** A phone scans a **synthetic** QR code of 61 modules, in the classic console and in Windows Terminal.
- [ ] **M-5** The launcher makes both windows 100 x 40, also with display scaling of 125% and 150%.
- [ ] **M-6** Dropping a file: with and without blanks, a Vietnamese name, a network path, onto the list of recent files.
- [ ] **M-7** Closing the window during a check, then starting again: `C` goes on with it.
- [ ] **M-8** The result is open in Excel when a check ends.
- [ ] **M-9** Desktop inside OneDrive: the note in the plan, and the icon.
- [ ] **M-10** `icacls` on the data folder; a second, normal user cannot read it.
- [ ] **M-11** Typing Vietnamese with UniKey at a question.
- [ ] **M-12** A click into the classic console during a check (Quick Edit pauses the program until Esc).
- [ ] **M-13** Microsoft Defender and one common other antivirus scan the zip, the extracted folder and a running check. The program starts a hidden PowerShell to keep the computer awake and to show a notification.

Look at these on the same occasion: the picture of the icon, a double-click on it, whether the computer stays awake during a check that waits (the runner only shows that Windows has the request), and whether the notification appears.

## Decisions behind it

- **No signature.** Scripts cannot carry one, and the official `node.exe` has its own, which any change would break. So there is no `.exe` of ours and no installer program.
- **PowerShell** is only started with a fixed inline text, never with a script file, and no policy is changed. Where it is forbidden, the icon becomes a small `.cmd`, and there is no notification and no request to stay awake.
- **The mark of the internet is never removed** by the program. The guide asks the user to unblock the zip.
- **An installation puts each version into its own folder** and switches with one small file, because Windows cannot replace a program that is running.
