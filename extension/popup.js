// popup.js - triggers a scan of the current tab and opens dashboard

document.addEventListener('DOMContentLoaded', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const urlDisplay = document.getElementById('urlDisplay');
  if (tab?.url) {
    try {
      const urlObj = new URL(tab.url);
      urlDisplay.textContent = urlObj.hostname;
      urlDisplay.title = tab.url;
    } catch (e) {
      urlDisplay.textContent = tab.url;
    }
  } else {
    urlDisplay.textContent = 'Unable to get URL';
  }
});

document.getElementById('scanBtn').addEventListener('click', async () => {
  // Get the active tab URL using the activeTab permission
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) {
    alert('Unable to retrieve the current page URL.');
    return;
  }

  // Automatically check which local port is active (5173 vs 5174)
  let targetPort = 5173;
  try {
    // A quick fetch to see if 5173 responds
    await fetch('http://localhost:5173', { mode: 'no-cors' });
  } catch (err) {
    // If it fails, fallback to 5174
    targetPort = 5174;
  }

  // Encode the URL and open the dashboard with the URL query param
  const dashboardUrl = `http://localhost:${targetPort}/?url=${encodeURIComponent(tab.url)}`;
  chrome.tabs.create({ url: dashboardUrl });
});
