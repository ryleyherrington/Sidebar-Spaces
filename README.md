# Sidebar Spaces

An Arc-style sidebar for Chrome: spaces, folders, pinned tabs, a "Today" list of
everything else, and split view.

<p>
  <img src="demo.webp" alt="Demo: previewing palettes in the theme menu, switching to light, pinning a tab to another space from its right-click menu, changing a folder's icon, and switching spaces" width="380">
</p>

<sub>A 24-second tour, recorded from the test page (<a href="demo.mp4">sharper MP4</a>).</sub>

<p>
  <img src="Screenshot.png" alt="Sidebar Spaces next to Google Calendar in Chrome" height="520">
  <img src="SnowTheme.png" alt="The Snowfall palette with falling snow" height="520">
</p>

## Install

It isn't in the Chrome Web Store, so you load it yourself in Developer mode.
You need Chrome 116 or later.

1. **Get the code.** Either:
   - Download it: on GitHub click **Code → Download ZIP**, then unzip it, or
   - Clone it:
     ```bash
     git clone https://github.com/ryleyherrington/Sidebar-Spaces.git
     ```
   Put it somewhere it can stay. Chrome runs the extension straight from this folder, so
   if you move or delete the folder, the extension stops working.
2. **Load it.** Open `chrome://extensions`, turn on **Developer mode** (top right), click
   **Load unpacked**, and choose the `sidebar-extension` folder inside the download
   (the one that has `manifest.json` in it, not the folder above it).
3. **Pin it.** Click the puzzle-piece icon in Chrome's toolbar and pin **Sidebar Spaces**.
   Click its icon to open the sidebar, or press **Control+Shift+S** on Mac / **Alt+Shift+S**
   on Windows and Linux. You can change the shortcut at `chrome://extensions/shortcuts`.
4. **Optional: put it on the left** like Arc: Chrome menu → **Settings → Appearance →
   Side panel position → Left**.

The first time it opens, it creates a bookmarks folder named **Arc** under *Other bookmarks*
with an empty **Personal** space. Start pinning tabs, or see below to bring in bookmarks you
already have.

### Bringing in Arc (or other) bookmarks

If you have your Arc bookmarks as a bookmarks HTML file with a top folder named **Arc**,
import it: `chrome://settings/importData` → **Bookmarks HTML File** → pick the file. Each
folder inside **Arc** becomes a space. If there's more than one folder named **Arc** (say,
the empty starter one plus your import), the sidebar uses the one with the most in it.

You can also build it by hand in Chrome's bookmark manager (`chrome://bookmarks`): any folder
you put inside **Arc** shows up as a space. See [How it's organized](#how-its-organized).

### Updating

Download or `git pull` the new version into the same folder, then click the reload arrow
on the extension's card in `chrome://extensions` and reopen the sidebar. Your spaces and
links are kept, because they're stored in your Chrome bookmarks, not in the extension.

### Uninstalling

Click **Remove** on the extension's card in `chrome://extensions`. Your bookmarks stay; only
the sidebar's own settings (themes, collapsed folders, tab names) are deleted.

## How it's organized

Everything lives in a normal Chrome bookmarks folder named **Arc** (the importer
creates it, usually inside *Bookmarks bar → Imported*). If there isn't one, the
extension creates it under *Other bookmarks*. Because it's plain bookmarks, it syncs
to your other computers with Chrome sync.

| In the bookmarks folder        | In the sidebar               |
| ------------------------------ | ---------------------------- |
| Links directly inside **Arc**  | Favorites (icon tiles on top) |
| Folders directly inside **Arc** | Spaces (Work, Personal…)     |
| Folders inside a space         | Collapsible folders          |
| Links inside a space           | Pinned tabs                  |

Open tabs in the window that aren't pinned show up under **Today**.

## Look and feel

- Each space has its own drifting mesh-gradient background. Hover the space's title and
  click the **palette** button (or right-click the space and choose **Theme**) to open the
  theme menu:
  - **9 palettes**: Lavender, Peach, Mint, Ocean, Rose, Citrus, Dusk, Slate and Snowfall.
    Point at one to preview it on the whole sidebar; click to keep it.
  - **Appearance**: Auto follows your system's light/dark mode, or pick Light or Dark
    for just this space.
  - **Grain**: how much film-grain texture sits over the gradient, from none to double.

  <img src="theme-chooser.png" alt="The theme menu: palette swatches, Auto/Light/Dark, and a grain slider" width="363">

  Colors cross-fade when you switch spaces.
- **Snowfall** is an icy blue palette with falling snow. Nearer flakes are bigger and
  faster, and they drift out of the way of your pointer. The snow only animates while
  that space is showing; with *Reduce motion* on, the flakes stay still.
- Spaces live in the bar at the bottom. **Ctrl+1…9** (or Cmd) jumps to a space while
  the sidebar has focus.
- Animations: folders expand and collapse, new rows slide in, closed tabs slide out,
  spaces slide sideways, and the highlight pill glides between spaces. If you turn on
  *Reduce motion* in macOS Accessibility settings, the animations are switched off.

## Using it

- **Click a pinned link**: switches to its tab if it's open, otherwise opens it.
  Cmd/Ctrl-click or middle-click opens it in the background. Closed pinned links look faded.
- **Pin a tab**: drag it from Today into a space or folder, hover it and click the pin,
  or use **+** on a folder or space header to pin the current tab there.
- **Unpin**: drag a pinned link down into Today (the tab stays open), or use the trash
  button (two clicks).
- **Reorder / move**: drag rows. Drop on the middle of a folder to put the item inside it.
  Drop on a space in the bottom bar to move it to that space.
- **Favorites**: drag a tab or link to the tiles at the top (an empty drop zone appears while dragging).
- **New tab**: the **+ New Tab** row at the top of Today.
- **Right-click** anything for a menu of what you can do with it:
  - **Open tabs**: pin to this or another space, add to favorites, rename, split view,
    copy link, duplicate, close.
  - **Pinned links and favorites**: open (or open in the background), split view, rename,
    copy link, move to another space, add to favorites, close the tab, unpin.
  - **Folders**: collapse/expand, open every link in it, rename, change icon, pin the
    current tab, new folder, move to another space, delete.
  - **Spaces** (the header, or a space in the bottom bar): rename, change icon, theme,
    pin the current tab, new folder, move left/right in the bar, new space, delete.

  Lists such as "Move to space" slide in, with a back arrow. Arrow keys and Enter work
  too. Deleting and unpinning ask for a second click.
- **Rename**: pencil button, or double-click a tab, pinned tab or space title. Enter saves,
  Esc cancels. Open tabs can be renamed too: the new name shows only in the sidebar (Chrome
  doesn't let extensions change a tab's real title) and lasts until you quit Chrome. Pin
  the tab to keep the name for good. Clear the name to go back to the page's own title.
- **Folder icons**: click a folder's icon to choose from every emoji. Search by name
  ("tv", "money", "ai"), or use the tabs along the bottom to jump between groups. You can
  also press Ctrl+Cmd+Space while the picker is open to use the Mac emoji picker. Whatever
  you choose applies straight away, including flags and other emoji the grid doesn't show.
  The emoji is stored at the start of the folder's bookmark name ("📺 Media"), so it syncs
  with your bookmarks. Typing "🎮 Games" when renaming works too. "Use the folder icon"
  puts the plain icon back.
- **Space icons** work the same way: click the smiley next to the space's name. The emoji
  shows in the header and replaces the color dot in the bottom bar. "Remove the icon"
  brings the dot back.
- **Long names** scroll back and forth when you hover them, so the buttons stay
  visible. Hovering a row also shows its full name and address as a tooltip.
- **New folder / space**: folder-plus button on a header, or **+** in the bottom space bar.
- **Clear**: closes every unpinned tab in Today except the current one (two clicks).
- **Search**: filters pinned links and open tabs. Enter opens the first result, Esc clears.
- **Split view**: hover a tab or pinned link and click the split button. The current window
  takes the left half of the screen and that tab opens in a window on the right. Split again
  to swap what's on the right. **Unsplit** (banner at the top) brings the tabs back into one
  window. Closing either half also ends the split.

Chrome also has its own split view (right-click a tab → *split view*, in recent versions)
that keeps both tabs in one window. Extensions can't control it, but it works alongside this.

## Limits (set by Chrome, not fixable from an extension)

- Chrome's tab strip at the top stays visible. The sidebar sits next to it.
- The panel can't slide out when you hover the screen edge. Open it with the icon or shortcut.
- Split view uses two windows, not two panes in one window.

## Working on it

- `sidebar-extension/` is the extension itself. After editing a file, click the reload arrow
  on the extension's card in `chrome://extensions`, then reopen the sidebar.
- `dev/` runs the sidebar in a normal browser tab with made-up bookmarks and tabs, which is
  handy for quick changes and screenshots:
  ```bash
  python3 dev/serve.py
  ```
  Then open http://127.0.0.1:8765/dev/index.html (add `?long` for long-name test rows).
  The site icons on that page come from Google's public favicon service.
- `dev/demo/` records the demo at the top of this page from the test page, using your
  installed Chrome. With `python3 dev/serve.py` running:
  ```bash
  cd dev && npm install && npm run demo
  ```
  It needs ffmpeg and Pillow, and writes `demo.mp4` and `demo.webp`. Edit the steps in
  `dev/demo/record.mjs` to change what it shows.
- `tools/emoji/` rebuilds `sidebar-extension/emoji-data.js` (the emoji picker's list) from
  Node's and Python's Unicode data. See the comment at the top of `build.py`.
