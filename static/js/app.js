const chatForm = document.getElementById("chatForm");
const questionInput = document.getElementById("questionInput");
const sendButton = document.getElementById("sendButton");
const messages = document.getElementById("messages");
const characterCount = document.getElementById("characterCount");
const traceList = document.getElementById("traceList");
const sourcesList = document.getElementById("sourcesList");
const sourceCount = document.getElementById("sourceCount");
const workflowState = document.getElementById("workflowState");
const uploadModal = document.getElementById("uploadModal");

let busy = false;

async function checkHealth() {
  try {
    const response = await fetch("/api/health");
    if (!response.ok) throw new Error("API unavailable");
    const data = await response.json();
    document.getElementById("healthStatus").textContent = data.status === "ok" ? "Operational" : "Degraded";
    document.querySelector(".status-dot").classList.toggle("online", data.status === "ok");
  } catch (_) {
    document.getElementById("healthStatus").textContent = "Offline";
  }
}

function escapeHTML(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatAnswer(value) {
  const safe = escapeHTML(value);
  return safe
    .split(/\n{2,}/)
    .map(paragraph => `<p>${paragraph.replace(/\n/g, "<br>").replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")}</p>`)
    .join("");
}

function addUserMessage(question) {
  document.querySelector(".welcome-message")?.remove();
  messages.insertAdjacentHTML("beforeend", `
    <div class="message user">
      <div class="message-body">
        <div class="message-meta"><strong>You</strong><span>Now</span></div>
        <div class="message-content">${escapeHTML(question)}</div>
      </div>
    </div>
  `);
  scrollMessages();
}

function addAssistantMessage(answer, sourceUsed) {
  const sourceLabel = sourceUsed ? sourceUsed.replaceAll("_", " ") : "Answer";
  messages.insertAdjacentHTML("beforeend", `
    <div class="message assistant">
      <div class="message-avatar">AI</div>
      <div class="message-body">
        <div class="message-meta"><strong>NovaCore</strong><span>Agent response</span></div>
        <div class="message-content">
          ${formatAnswer(answer)}
          <span class="source-label">${escapeHTML(sourceLabel)}</span>
        </div>
      </div>
    </div>
  `);
  scrollMessages();
}

function addTypingMessage() {
  messages.insertAdjacentHTML("beforeend", `
    <div class="message assistant" id="typingMessage">
      <div class="message-avatar">AI</div>
      <div class="message-body">
        <div class="message-meta"><strong>NovaCore</strong><span>Working</span></div>
        <div class="message-content typing"><i></i><i></i><i></i></div>
      </div>
    </div>
  `);
  scrollMessages();
}

function removeTypingMessage() {
  document.getElementById("typingMessage")?.remove();
}

function scrollMessages() {
  requestAnimationFrame(() => { messages.scrollTop = messages.scrollHeight; });
}

function setWorkflowRunning(running) {
  workflowState.className = `workflow-state ${running ? "running" : "complete"}`;
  workflowState.innerHTML = `<i></i> ${running ? "Processing" : "Complete"}`;
  document.querySelectorAll(".workflow-step").forEach(step => step.classList.remove("active", "complete"));
  if (running) {
    document.querySelector('[data-step="route"]')?.classList.add("active");
  }
}

function animateWorkflow(trace) {
  const steps = ["route", "retrieve", "grade", "generate"];
  steps.forEach(step => document.querySelector(`[data-step="${step}"]`)?.classList.remove("active", "complete"));
  if (!trace.length) return;

  trace.forEach((_, index) => {
    const stepIndex = Math.min(index, steps.length - 1);
    const element = document.querySelector(`[data-step="${steps[stepIndex]}"]`);
    if (element) {
      if (index < trace.length - 1) element.classList.add("complete");
      else element.classList.add("active");
    }
  });

  const active = document.querySelector(".workflow-step.active");
  active?.classList.remove("active");
  steps.forEach(step => document.querySelector(`[data-step="${step}"]`)?.classList.add("complete"));
}

function renderTrace(trace) {
  if (!Array.isArray(trace) || !trace.length) {
    traceList.innerHTML = '<div class="trace-empty">No trace recorded</div>';
    return;
  }
  traceList.innerHTML = trace.map((item, index) =>
    `<div class="trace-item ${index < trace.length - 1 ? "done" : ""}">
      <span class="trace-dot"></span>
      <span>${escapeHTML(item)}</span>
    </div>`
  ).join("");
  animateWorkflow(trace);
}

function renderSources(citations, sourceUsed) {
  if (!Array.isArray(citations) || !citations.length) {
    const label = sourceUsed ? sourceUsed.replaceAll("_", " ") : "No external source";
    sourcesList.innerHTML = `
      <div class="source-item">
        <div class="source-type">AI</div>
        <div><strong>${escapeHTML(label)}</strong><span>Answer source</span></div>
      </div>`;
    sourceCount.textContent = "1";
    return;
  }

  sourcesList.innerHTML = citations.map((citation, index) => {
    const title = citation.title || `Source ${index + 1}`;
    const type = citation.type === "private_kb" ? "KB" : "WEB";
    const content = citation.url
      ? `<a href="${escapeHTML(citation.url)}" target="_blank" rel="noopener noreferrer"><strong>${escapeHTML(title)}</strong><span>${escapeHTML(citation.url)}</span></a>`
      : `<strong>${escapeHTML(title)}</strong><span>Private knowledge base</span>`;
    return `<div class="source-item"><div class="source-type">${type}</div><div>${content}</div></div>`;
  }).join("");
  sourceCount.textContent = String(citations.length);
}

async function submitQuestion(question) {
  if (busy || question.trim().length < 2) return;
  busy = true;
  sendButton.disabled = true;
  questionInput.value = "";
  characterCount.textContent = "0 / 3000";
  addUserMessage(question);
  addTypingMessage();
  setWorkflowRunning(true);

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "The assistant could not process your request.");

    removeTypingMessage();
    addAssistantMessage(data.answer, data.source_used);
    renderTrace(data.trace || []);
    renderSources(data.citations || [], data.source_used);
    document.getElementById("rewrittenValue").textContent = data.rewritten_query || "—";
    document.getElementById("sourceValue").textContent = (data.source_used || "—").replaceAll("_", " ");
    document.getElementById("routeValue").textContent =
      data.trace?.[0]?.replace("Router → ", "") || (data.source_used === "direct" ? "DIRECT" : "—");
    workflowState.className = "workflow-state complete";
    workflowState.innerHTML = "<i></i> Complete";
  } catch (error) {
    removeTypingMessage();
    addAssistantMessage(`I couldn’t complete that request. ${error.message}`, "error");
  } finally {
    busy = false;
    sendButton.disabled = false;
    questionInput.focus();
  }
}

chatForm.addEventListener("submit", event => {
  event.preventDefault();
  submitQuestion(questionInput.value);
});

questionInput.addEventListener("input", () => {
  questionInput.style.height = "auto";
  questionInput.style.height = `${Math.min(questionInput.scrollHeight, 100)}px`;
  characterCount.textContent = `${questionInput.value.length} / 3000`;
});

questionInput.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

document.querySelectorAll(".prompt-button").forEach(button => {
  button.addEventListener("click", () => submitQuestion(button.dataset.prompt));
});

document.getElementById("clearChat").addEventListener("click", () => {
  messages.innerHTML = `
    <div class="welcome-message">
      <div class="assistant-avatar"><svg viewBox="0 0 24 24"><path d="M12 3 4.8 7v10L12 21l7.2-4V7L12 3Z"/></svg></div>
      <div class="welcome-copy">
        <span>NOVACORE ASSISTANT</span>
        <h2>How can I help with your IT question?</h2>
        <p>I’ll search NovaCore’s private knowledge base first, verify the evidence, and cite my sources.</p>
      </div>
    </div>`;
  traceList.innerHTML = '<div class="trace-empty">Waiting for a question</div>';
  sourcesList.innerHTML = '<div class="empty-state"><div class="empty-icon">◇</div><p>Sources will appear after a response.</p></div>';
  sourceCount.textContent = "0";
  document.getElementById("routeValue").textContent = "—";
  document.getElementById("rewrittenValue").textContent = "—";
  document.getElementById("sourceValue").textContent = "—";
});

document.getElementById("copyTrace").addEventListener("click", async event => {
  const text = [...traceList.querySelectorAll(".trace-item span:last-child")].map(item => item.textContent).join("\n");
  if (!text) return;
  await navigator.clipboard?.writeText(text);
  event.currentTarget.textContent = "Copied";
  setTimeout(() => { event.currentTarget.textContent = "Copy"; }, 1200);
});

const openUpload = () => uploadModal.classList.add("open");
const closeUpload = () => uploadModal.classList.remove("open");
document.getElementById("openUpload").addEventListener("click", openUpload);
document.getElementById("closeUpload").addEventListener("click", closeUpload);
document.querySelector(".modal-backdrop").addEventListener("click", closeUpload);
document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeUpload();
});

const fileInput = document.getElementById("fileInput");
const fileLabel = document.getElementById("fileLabel");
const dropZone = document.getElementById("dropZone");

fileInput.addEventListener("change", () => {
  fileLabel.textContent = fileInput.files[0]?.name || "Choose a file";
});

["dragenter", "dragover"].forEach(name => dropZone.addEventListener(name, event => {
  event.preventDefault();
  dropZone.classList.add("dragover");
}));
["dragleave", "drop"].forEach(name => dropZone.addEventListener(name, event => {
  event.preventDefault();
  dropZone.classList.remove("dragover");
}));
dropZone.addEventListener("drop", event => {
  if (event.dataTransfer.files[0]) {
    fileInput.files = event.dataTransfer.files;
    fileLabel.textContent = event.dataTransfer.files[0].name;
  }
});

document.getElementById("uploadForm").addEventListener("submit", async event => {
  event.preventDefault();
  const file = fileInput.files[0];
  const key = document.getElementById("adminKey").value;
  const result = document.getElementById("uploadResult");
  const button = document.getElementById("uploadButton");
  if (!file) {
    result.className = "upload-result error";
    result.textContent = "Please choose a document.";
    return;
  }

  button.disabled = true;
  button.textContent = "Indexing...";
  result.className = "upload-result";
  result.textContent = "Processing document...";

  try {
    const form = new FormData();
    form.append("file", file);
    const response = await fetch("/api/ingest", {
      method: "POST",
      headers: { "X-Admin-Key": key },
      body: form
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "Upload failed.");
    result.className = "upload-result success";
    result.textContent = `${data.file} indexed • ${data.chunks} chunks created`;
  } catch (error) {
    result.className = "upload-result error";
    result.textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = "Index document";
  }
});

checkHealth();
