const { appWindow } = window.__TAURI__.window;
const { writeText } = window.__TAURI__.clipboard;
const { invoke } = window.__TAURI__.tauri;
const MAX_CONSOLE_LINES = 2000;
const REFRESH_INTERVAL_MS = 200;
// 状态变量
let consoleLines = [];
let lastSequence = null;
let autoScrollEnabled = true;
let showTimestamp = false;
let isWaitingForStream = true;

// DOM 元素引用
const consoleOutput = document.getElementById("console-output");
const autoScrollCheckbox = document.getElementById("auto-scroll");
const showTimestampCheckbox = document.getElementById("show-timestamp");

// 窗口控制逻辑
document
  .getElementById("win-minimize")
  ?.addEventListener("click", () => appWindow.minimize());
document
  .getElementById("win-maximize")
  ?.addEventListener("click", () => appWindow.toggleMaximize());
document
  .getElementById("win-close")
  ?.addEventListener("click", () => appWindow.close());

// 解析 URL 参数填充标题
const urlParams = new URLSearchParams(window.location.search);
const alias = urlParams.get("alias") || "Unknown Process";
const id = urlParams.get("id");

document.getElementById("process-alias").textContent = alias;
document.title = `${alias} - 控制台输出`;

console.log(`Console window loaded for process ${id} (${alias})`);

// 显示时间戳控制
showTimestampCheckbox.addEventListener("change", (e) => {
  showTimestamp = e.target.checked;
  // 切换所有时间戳的显示状态
  const timestamps = consoleOutput.querySelectorAll(".timestamp");
  timestamps.forEach((ts) => {
    ts.style.display = showTimestamp ? "" : "none";
  });
});

// 自动滚动控制
autoScrollCheckbox.addEventListener("change", (e) => {
  autoScrollEnabled = e.target.checked;
  if (autoScrollEnabled) {
    scrollToBottom();
  }
});

// 辅助函数：滚动到底部
function scrollToBottom() {
  if (consoleOutput) {
    consoleOutput.scrollTop = consoleOutput.scrollHeight;
  }
}

// 功能实现：清空输出
function clearConsoleData() {
  if (consoleOutput) {
    consoleOutput.innerHTML = "";
  }
  consoleLines = [];
}
document.getElementById("btn-clear")?.addEventListener("click", () => {
  clearConsoleData();
  isWaitingForStream = false;
});

// 功能实现：复制所有输出
document.getElementById("btn-copy")?.addEventListener("click", async () => {
  try {
    // 提取纯文本内容
    const textContent = consoleLines
      .map((line) => {
        return `[${line.time}] ${line.text}`;
      })
      .join("");

    await writeText(textContent);

    // 简单的复制成功反馈
    const btn = document.getElementById("btn-copy");
    const originalHtml = btn.innerHTML;

    btn.innerHTML =
      '<span class="material-symbols-outlined">check</span> 已复制';
    btn.style.color = "var(--success)";

    setTimeout(() => {
      btn.innerHTML = originalHtml;
      btn.style.color = "";
    }, 2000);
  } catch (err) {
    console.error("复制失败:", err);
  }
});

function appendConsole(lines) {
  if (!lines.length) return;
  const overflow = Math.max(0, consoleLines.length + lines.length - MAX_CONSOLE_LINES);
  consoleLines.splice(0, overflow);
  for (let i = 0; i < overflow; i++) {
    consoleOutput.removeChild(consoleOutput.firstChild);
  }

  const fragment = document.createDocumentFragment();
  for (const { time, text } of lines) {
    const row = document.createElement("div");
    row.className = "console-line";

    const timeSpan = document.createElement("span");
    timeSpan.className = "timestamp";
    timeSpan.textContent = `[${time}]`;
    // 根据当前设置决定是否显示时间戳
    timeSpan.style.display = showTimestamp ? "" : "none";

    const textSpan = document.createElement("span");
    textSpan.className = "console-text";
    textSpan.textContent = text;

    row.appendChild(timeSpan);
    row.appendChild(textSpan);

    fragment.appendChild(row);
  }
  consoleLines.push(...lines);
  consoleOutput.appendChild(fragment);
  if (autoScrollEnabled) scrollToBottom();
}

// 添加系统消息的辅助函数
function appendSystemMessage(msg) {
  const now = new Date();
  const timeStr =
    now.toLocaleTimeString("zh-CN", { hour12: false }) +
    "." +
    now.getMilliseconds().toString().padStart(3, "0");
  appendConsole([{ time: timeStr, text: msg }]);
}

async function refreshConsole(mtId) {
  try {
    const logs = await invoke("get_target_console_output", {
      id: mtId,
      afterSequence: lastSequence,
    });
    if (logs.length) {
      if (isWaitingForStream) {
        clearConsoleData();
        isWaitingForStream = false;
      }
      appendConsole(
        logs.slice(-MAX_CONSOLE_LINES).map(({ time, msg }) => ({ time, text: msg })),
      );
      lastSequence = logs[logs.length - 1].sequence;
    }
  } catch (error) {
    console.error("读取控制台输出失败:", error);
  } finally {
    setTimeout(() => refreshConsole(mtId), REFRESH_INTERVAL_MS);
  }
}

// 初始化时添加一条准备就绪消息
appendSystemMessage("等待输出流...");
if (id !== null && Number.isSafeInteger(Number(id))) refreshConsole(Number(id));
