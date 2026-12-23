// Clicking the toolbar icon (or the keyboard shortcut) opens the side panel.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error(err));

// When one half of a split is closed, forget the pair and let the other
// window take the full screen again.
chrome.windows.onRemoved.addListener(async (windowId) => {
  const { splits = {} } = await chrome.storage.session.get('splits');
  const partner = splits[windowId];
  if (partner == null) return;
  delete splits[windowId];
  delete splits[partner];
  await chrome.storage.session.set({ splits });
  chrome.windows.update(partner, { state: 'maximized' }).catch(() => {});
});
