function save(settings) {
  return new Promise(resolve => chrome.storage.local.set(settings, resolve))
}

function load(keys) {
  return new Promise(resolve => chrome.storage.local.get(keys, resolve))
}

async function init() {
  const els = {
    enabled: document.getElementById("enabled"),
    fabShown: document.getElementById("fabShown"),
    debug: document.getElementById("debug"),
    hosts: document.getElementById("hosts"),
    exportBtn: document.getElementById("exportBtn"),
    importBtn: document.getElementById("importBtn"),
    clearBtn: document.getElementById("clearBtn"),
    fileInput: document.getElementById("fileInput")
  }

  const s = await load(["enabled", "hostWhitelist", "fabHidden", "debug"])
  els.enabled.checked = s.enabled !== false
  els.fabShown.checked = !s.fabHidden
  els.debug.checked = !!s.debug
  els.hosts.value = Array.isArray(s.hostWhitelist) ? s.hostWhitelist.join(",") : ""

  els.enabled.addEventListener("change", () => save({ enabled: els.enabled.checked }))
  els.fabShown.addEventListener("change", () => save({ fabHidden: !els.fabShown.checked }))
  els.debug.addEventListener("change", () => save({ debug: els.debug.checked }))
  els.hosts.addEventListener("change", () => {
    const list = els.hosts.value.split(",").map(x => x.trim()).filter(Boolean)
    save({ hostWhitelist: list })
  })
  // 其他页面（如点击扩展图标）修改白名单时同步显示
  chrome.storage.onChanged.addListener(changes => {
    if (changes.hostWhitelist) els.hosts.value = (changes.hostWhitelist.newValue || []).join(",")
    if (changes.enabled) els.enabled.checked = changes.enabled.newValue !== false
    if (changes.fabHidden) els.fabShown.checked = !changes.fabHidden.newValue
  })

  els.exportBtn.addEventListener("click", async () => {
    const base = globalThis.LANGFUSE_ZH_DICT || {}
    const { userDict } = await load(["userDict"])
    const user = userDict || {}
    const merged = {
      exact: Object.assign({}, base.exact, user.exact),
      regex: [].concat(base.regex || [], user.regex || [])
    }
    const blob = new Blob([JSON.stringify(merged, null, 2)], { type: "application/json" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = "zh.json"
    a.click()
  })

  els.importBtn.addEventListener("click", () => els.fileInput.click())
  els.fileInput.addEventListener("change", async () => {
    const file = els.fileInput.files[0]
    if (!file) return
    const text = await file.text()
    els.fileInput.value = ""
    try {
      const json = JSON.parse(text)
      // 过滤掉“复制未翻译文案”导出的空译文，避免把原文替换成空字符串
      const exact = {}
      Object.entries(json.exact || {}).forEach(([k, v]) => { if (v) exact[k] = v })
      await save({ userDict: { exact, regex: Array.isArray(json.regex) ? json.regex : [] } })
      alert(`导入成功：${Object.keys(exact).length} 条精确匹配`)
    } catch (e) {
      alert("JSON 格式错误：" + e.message)
    }
  })

  els.clearBtn.addEventListener("click", async () => {
    await new Promise(resolve => chrome.storage.local.remove("userDict", resolve))
    alert("已清除导入的词典")
  })
}

init()
