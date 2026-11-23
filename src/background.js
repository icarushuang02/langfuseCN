chrome.runtime.onInstalled.addListener(() => {
  // 仅在首次安装时写默认值，升级/重载扩展时不覆盖用户设置
  chrome.storage.local.get(["enabled", "hostWhitelist"], res => {
    const defaults = {}
    if (res.enabled === undefined) defaults.enabled = true
    if (!Array.isArray(res.hostWhitelist)) defaults.hostWhitelist = ["192.168.101.16:3000"]
    chrome.storage.local.set(defaults)
  })
})

chrome.action.onClicked.addListener(tab => {
  if (!tab || !tab.id) return
  chrome.tabs.sendMessage(tab.id, { type: "actionClicked" }, () => {
    // 页面在扩展安装/重载之前已打开时，content script 尚未注入，需要刷新页面
    if (chrome.runtime.lastError) chrome.runtime.openOptionsPage()
  })
})

chrome.runtime.onMessage.addListener(msg => {
  if (msg && msg.type === "openOptions") chrome.runtime.openOptionsPage()
})
