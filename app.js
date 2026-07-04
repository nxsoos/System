// The policy context is deliberately separate from the requests. In a real
// product these values would come from booking, payment, CRM and KB services.
const policy = {
  staffAvailable: 2,
  slotsAvailable: 3,
  currency: "BHD",
  refundApprovalLimit: 25,
  autonomousConfidenceThreshold: 80,
  vipCustomers: new Set(["Layla Hassan"]),
  knowledgeBase: { standardPrice: 18, temporarySlotHoldMinutes: 15 }
};

function formatMoney(value) {
  return new Intl.NumberFormat("en-BH", {
    style: "currency",
    currency: policy.currency,
    minimumFractionDigits: 3,
    maximumFractionDigits: 3
  }).format(value).replace(/\s/g, " ");
}

// These are the raw signals arriving in the queue, not pre-made decisions.
const incomingRequests = [
  {
    id: 1, name: "Layla Hassan", initials: "LH", avatar: "orange", vip: true, time: "Now · same batch",
    title: "VIP booking cancelled", preview: "My appointment was cancelled without notice…",
    type: "cancelled_booking", customerImpact: "high", requestedSlot: "11:30 AM"
  },
  {
    id: 2, name: "Marcus Lee", initials: "ML", avatar: "red", time: "Now · same batch",
    title: "Charged twice", preview: "This is unacceptable. You charged my card twice…",
    type: "duplicate_charge", angry: true, duplicateVerified: true, refundAmount: 42
  },
  {
    id: 3, name: "Omar Khalid", initials: "OK", avatar: "red", time: "Now · same batch",
    title: "Urgent issue · threatens bad review", preview: "Fix this now or I’ll leave a bad review everywhere…",
    type: "unknown_urgent_issue", urgent: true, reviewThreat: true, issueDetailsPresent: false
  },
  {
    id: 4, name: "Noura Ali", initials: "NA", avatar: "blue", time: "Now · same batch",
    title: "Book earliest slot today", preview: "I’m a new customer. What’s the earliest time today?",
    type: "new_booking", newCustomer: true, sameDay: true, requestedSlot: "1:00 PM"
  },
  {
    id: 5, name: "Daniel Park", initials: "DP", avatar: "green", time: "Now · same batch",
    title: "Simple pricing question", preview: "How much is a standard 30-minute appointment?",
    type: "pricing_question", knowledgeBaseMatch: true
  }
];

function decide(request, rules) {
  const isVip = rules.vipCustomers.has(request.name);

  if (request.type === "cancelled_booking") {
    return {
      priority: 78 + (isVip ? 15 : 0) + (request.customerImpact === "high" ? 5 : 0),
      urgency: "critical", confidence: 96, mode: "auto", action: "Reserve earliest slot", owner: "AI concierge",
      response: `Hi ${request.name.split(" ")[0]} — I’m sorry your booking was cancelled. I’ve reserved our earliest available slot today at ${request.requestedSlot} and notified our concierge team. Please reply CONFIRM to secure it.`,
      reasons: ["Verified VIP customer", "Cancellation creates immediate service recovery risk", `${rules.slotsAvailable} appointment slots are still available today`, `Knowledge base permits a temporary ${rules.knowledgeBase.temporarySlotHoldMinutes}-minute hold`],
      next: `Reserve ${request.requestedSlot.replace(" AM", "")} slot & send response`, result: `${request.requestedSlot} slot held for ${request.name.split(" ")[0]}; concierge notified`, consumesSlot: true
    };
  }

  if (request.type === "duplicate_charge") {
    const requiresApproval = request.refundAmount > rules.refundApprovalLimit;
    return {
      priority: 85 + (request.angry ? 10 : 0), urgency: "critical", confidence: 99,
      mode: requiresApproval ? "escalate" : "auto", action: requiresApproval ? "Approve duplicate refund" : "Issue duplicate refund", owner: requiresApproval ? "Manager · Sara" : "AI billing agent",
      response: `Hi ${request.name.split(" ")[0]} — I’m sorry about the duplicate charge. I’ve verified the issue and ${requiresApproval ? "sent the refund request to a manager for immediate approval" : "issued the refund"}. We’ll update you as soon as it is ${requiresApproval ? "approved" : "processed"}.`,
      reasons: ["Duplicate charge detected in payment history", `Refund value is ${formatMoney(request.refundAmount)}`, `Refunds above ${formatMoney(rules.refundApprovalLimit)} require manager approval`, requiresApproval ? "AI may prepare, but must not issue, this refund" : "Amount is within the AI refund authority"],
      ...(requiresApproval && { guardrail: "Approval boundary reached", guardrailText: `${formatMoney(request.refundAmount)} exceeds the ${formatMoney(rules.refundApprovalLimit)} auto-refund limit. A manager must authorize the payment action.` }),
      next: requiresApproval ? "Escalate to manager" : "Issue refund & notify customer", result: requiresApproval ? "Approval case created and assigned to Sara" : "Refund issued and customer notified"
    };
  }

  if (request.type === "unknown_urgent_issue") {
    const confidence = request.issueDetailsPresent ? 88 : 61;
    return {
      priority: 70 + (request.urgent ? 10 : 0) + (request.reviewThreat ? 6 : 0), urgency: "critical", confidence,
      mode: confidence < rules.autonomousConfidenceThreshold ? "assign" : "auto", action: "Clarify & de-escalate", owner: "Support · Maya",
      response: `Hi ${request.name.split(" ")[0]} — I’m sorry this has been frustrating. I want to get the right person on this quickly. I’ve asked Maya from our support team to review it now; could you share the booking or order number involved?`,
      reasons: ["Customer signals urgency and high frustration", "The underlying issue is not stated", "A review threat alone does not justify an automated concession", "Human clarification is safer than guessing the remedy"],
      guardrail: "Low-confidence, high-impact request", guardrailText: "AI does not know what failed. It can draft a calming reply, but a person must diagnose the issue.",
      next: "Assign to Maya & send holding reply", result: "Case assigned to Maya; holding reply sent"
    };
  }

  if (request.type === "new_booking") {
    return {
      priority: 55 + (request.sameDay ? 12 : 0) + (rules.slotsAvailable > 0 ? 5 : 0), urgency: "high", confidence: 94, mode: "auto", action: "Book earliest slot", owner: "AI booking agent",
      response: `Hi ${request.name.split(" ")[0]} — welcome! Our earliest available appointment today is ${request.requestedSlot}. I can book that for you now; please reply CONFIRM and I’ll secure it.`,
      reasons: ["Clear booking intent", `Live availability confirms ${rules.slotsAvailable} slots today`, "No eligibility or approval exception detected", "New-customer booking policy found in knowledge base"],
      next: `Hold ${request.requestedSlot.replace(" PM", "")} slot & send response`, result: `${request.requestedSlot} slot held for ${request.name.split(" ")[0]}; confirmation requested`, consumesSlot: true
    };
  }

  return {
    priority: 32 + (request.knowledgeBaseMatch ? 10 : 0), urgency: "normal", confidence: request.knowledgeBaseMatch ? 98 : 55,
    mode: request.knowledgeBaseMatch ? "auto" : "escalate", action: "Answer from knowledge base", owner: "AI support",
    response: `Hi ${request.name.split(" ")[0]} — a standard 30-minute appointment is ${formatMoney(rules.knowledgeBase.standardPrice)}. This includes the initial consultation, and there are no booking fees. Would you like me to show you today’s available times?`,
    reasons: ["Direct factual question", "Current pricing article matched with high certainty", "No customer-specific judgment is required", "Response can be safely sent without staff review"],
    next: "Send answer", result: `Knowledge-base answer sent to ${request.name.split(" ")[0]}`
  };
}

const requests = incomingRequests
  .map(request => ({ ...request, ...decide(request, policy) }))
  // All requests arrived together, so time and list position are deliberately
  // excluded. The highest business-impact score is handled first.
  .sort((a, b) => b.priority - a.priority);

let selectedId = 1;
let slots = policy.slotsAvailable;
let filter = "all";

const list = document.getElementById("requestList");
const panel = document.getElementById("decisionPanel");

function priorityLabel(score) {
  if (score >= 90) return "Critical";
  if (score >= 70) return "High";
  return "Standard";
}

function decisionLabel(request) {
  if (request.done) return "Completed";
  if (request.mode === "auto") return "AI resolves";
  if (request.mode === "assign") return "Assign to staff";
  return "Manager escalation";
}

function renderList() {
  list.innerHTML = requests.map(r => `
    <article class="request-card ${r.id === selectedId ? "active" : ""} ${r.done ? "resolved" : ""} ${filter === "urgent" && r.urgency !== "critical" ? "hidden" : ""}" data-id="${r.id}" tabindex="0">
      <div class="customer-avatar ${r.avatar}">${r.initials}${r.vip ? '<span class="vip-dot">★</span>' : ""}</div>
      <div class="request-main">
        <div class="request-meta"><strong>${r.name}</strong>${r.vip ? '<span class="tag">VIP</span>' : ""}<time>${r.done ? "Completed" : r.time}</time></div>
        <p class="request-title">${r.title}</p><p class="request-preview">${r.preview}</p>
      </div>
      <div class="priority ${r.urgency}"><b>${r.priority}</b><small>${priorityLabel(r.priority)}</small></div>
    </article>`).join("");
  document.querySelectorAll(".request-card").forEach(card => {
    const select = () => { selectedId = Number(card.dataset.id); render(); };
    card.addEventListener("click", select);
    card.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") select(); });
  });
}

function renderPanel() {
  const r = requests.find(item => item.id === selectedId);
  const rank = requests.filter(item => !item.done || item.id === r.id).sort((a, b) => b.priority - a.priority).findIndex(item => item.id === r.id) + 1;
  const canAct = !r.done && (!r.consumesSlot || slots > 0);
  panel.innerHTML = `
    <div class="decision-head"><div><span class="panel-eyebrow">Decision recommendation</span><h2>${r.title}</h2><p>RQ-${String(r.id).padStart(4, "0")} · Ranked #${rank} in the active queue</p></div><span class="decision-state ${r.mode}"><span></span>${decisionLabel(r)}</span></div>
    <div class="priority-summary"><div><small>Priority score</small><strong>${r.priority}<span>/100</span></strong></div><p><b>${priorityLabel(r.priority)} priority.</b> ${r.priority >= 90 ? "Handle immediately because customer or financial impact is high." : r.priority >= 70 ? "Handle after critical service-recovery cases." : "Safe to handle after urgent requests."}</p></div>
    <div class="confidence-block"><div class="label-row"><span>AI confidence</span><strong>${r.confidence}%</strong></div><div class="confidence-bar"><i style="width:${r.confidence}%"></i></div><p><span>●</span>${r.confidence >= 90 ? "Strong evidence across customer data and policy" : "Below the 80% autonomous-action threshold"}</p></div>
    <div class="decision-grid">
      <article><small>Recommended action</small><strong><span class="mini-icon">${r.mode === "auto" ? "↗" : r.mode === "assign" ? "→" : "!"}</span>${r.action}</strong></article>
      <article><small>Owner</small><strong><span class="mini-icon">${r.mode === "auto" ? "✦" : "♙"}</span>${r.owner}</strong></article>
    </div>
    <div class="explanation"><h3>Why this decision</h3><ul>${r.reasons.map(reason => `<li>${reason}</li>`).join("")}</ul></div>
    ${r.guardrail ? `<div class="guardrail"><span>⚠</span><div><strong>${r.guardrail}</strong><p>${r.guardrailText}</p></div></div>` : ""}
    <div class="response-box"><h3>Suggested response</h3><blockquote>“${r.response}”<button class="copy-button" id="copyButton" title="Copy response">▢</button></blockquote></div>
    <div class="next-step-label">Recommended next step</div>
    <div class="decision-actions"><button class="action-button ${r.mode}" id="executeButton" ${canAct ? "" : "disabled"}>${r.done ? "✓ Action completed" : !canAct ? "No slots available" : r.next}</button><button class="secondary-button" id="detailsButton">View policy</button></div>`;
  document.getElementById("executeButton").addEventListener("click", () => execute(r));
  document.getElementById("copyButton").addEventListener("click", () => copyResponse(r.response));
  document.getElementById("detailsButton").addEventListener("click", () => showToast("Policy evidence", r.reasons[r.reasons.length - 1]));
}

function execute(r) {
  if (r.done) return;
  r.done = true;
  if (r.consumesSlot) slots = Math.max(0, slots - 1);
  const outcomeTitle = r.mode === "auto" ? "Workflow completed" : r.mode === "assign" ? "Assigned to staff" : "Safely escalated";
  showToast(outcomeTitle, r.result);
  render();
}

function runNext() {
  const next = requests.filter(r => !r.done).sort((a,b) => b.priority - a.priority)[0];
  if (!next) return showToast("Queue complete", "All incoming requests have been handled");
  selectedId = next.id;
  execute(next);
}

function copyResponse(text) {
  if (navigator.clipboard) navigator.clipboard.writeText(text);
  showToast("Response copied", "Ready to paste into the customer conversation");
}

let toastTimer;
function showToast(title, message) {
  document.getElementById("toastTitle").textContent = title;
  document.getElementById("toastMessage").textContent = message;
  const toast = document.getElementById("toast");
  toast.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}

function updateMetrics() {
  const open = requests.filter(r => !r.done);
  const openUrgent = open.filter(r => r.urgency === "critical");
  document.getElementById("openCount").textContent = open.length;
  document.getElementById("queueBadge").textContent = open.length;
  document.getElementById("urgentCount").textContent = `${openUrgent.length} urgent`;
  document.getElementById("slotCount").textContent = slots;
  const resolved = requests.filter(r => r.done && r.mode === "auto").length;
  document.getElementById("resolutionRate").textContent = requests.some(r => r.done) ? `${Math.round(resolved / requests.filter(r => r.done).length * 100)}%` : "40%";
  document.getElementById("runNextButton").disabled = open.length === 0;
}

function render() { renderList(); renderPanel(); updateMetrics(); }
document.getElementById("runNextButton").addEventListener("click", runNext);
document.querySelectorAll(".filter button").forEach(btn => btn.addEventListener("click", () => {
  filter = btn.dataset.filter; document.querySelectorAll(".filter button").forEach(b => b.classList.toggle("active", b === btn)); renderList();
}));
render();
