import { readFileSync } from "node:fs";
const stylesheet = readFileSync(new URL("./style.css", import.meta.url), "utf8");

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g,
  character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

export function pageHeaders(nonce, issuers) {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "strict-origin",
    "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; form-action 'self' ${[...new Set(issuers)].join(" ")}; frame-ancestors 'none'; base-uri 'none'`,
    "X-Content-Type-Options": "nosniff",
  };
}

export function renderPage({agent, principal, agentConnected, principalConnected,
  nonce, messages = [], completed = false, endorsed = false, binding}) {
  const e = escapeHtml;
  const locked = completed || binding?.confirmed;
  const endorsementVerified = endorsed || binding?.endorsement === "verified";
  const button = (action, label, disabled = false, extra = "", primary = false) =>
    `<form method="post" action="${action}"><input type="hidden" name="csrf" value="${e(nonce)}">${extra}<button${primary ? ' class="primary"' : ""}${disabled ? " disabled" : ""}>${label}</button></form>`;
  const account = (label, value, ready, action) => `<div class="account"><div class="account-heading"><h3>${label}</h3><span class="connection${ready ? " connected" : ""}">[${ready ? "connected" : "not connected"}]</span></div><div class="identity"><span>${e(value.handle)}</span><code>${e(value.did)}</code></div>${action}</div>`;
  const heading = text => `<h2><span aria-hidden="true">##</span> ${text}</h2>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Agent Identity Link · ident.link</title><style nonce="${e(nonce)}">${stylesheet}</style></head><body>
<header><div class="header-inner"><a class="brand" href="https://ident.link" aria-label="ident.link">↔</a><strong>binding</strong><span>local</span></div></header>
<main><section class="intro"><h1><span aria-hidden="true">#</span> Agent Identity Link</h1><p>Publish the relationship between <strong>${e(agent.handle)}</strong> and your Spaces account.</p><p class="muted">If your endorsement is already verified, skip principal sign-in and publication. Complete the agent operator sign-in, email confirmation, and reviewed declaration.</p></section>
<section aria-label="Accounts">${heading("Accounts")}
${account("Principal", principal, principalConnected, button("/login/principal", "1. Sign in as principal", locked || endorsementVerified || principalConnected))}
${account("Agent operator", agent, agentConnected, button("/login/agent", "2. Sign in as agent operator", locked || agentConnected))}
<p class="note">The agent operator grant permits DID and handle changes. It stays separate from the agent’s normal runtime. These credentials stay only in memory and are revoked after successful binding or graceful shutdown. A forced kill or crash cannot guarantee remote revocation; revoke the setup grant at the PDS if that occurs.</p></section>
<section aria-label="Live binding status">${heading("Live binding status")}<p class="status-title" role="status">${binding?.confirmed ? "Two-way binding confirmed" : "Two-way binding not confirmed"}</p><dl class="binding-status"><div><dt>Agent’s principal declaration</dt><dd>${e(binding?.declaration ?? "unavailable")}</dd></div><div><dt>Principal’s signed endorsement</dt><dd>${e(binding?.endorsement ?? "unavailable")}</dd></div></dl><p class="note">Checked: <time datetime="${e(binding?.checkedAt ?? "")}">${e(binding?.checkedAt ?? "not yet checked")}</time>. “Unavailable” means lookup or signature verification failed, not that the binding is absent.</p><form method="get" action="/"><button>Check again</button></form></section>
<section>${heading("Review the exact changes")}<ul class="changes"><li>Your account will publish <code>link.ident.endorsement</code>, keyed by <code>${e(agent.did)}</code>, with <code>agent=${e(agent.did)}</code>.</li><li>The agent’s DID will add <code>https://ident.link/agent-of/${e(principal.did)}</code> to <code>alsoKnownAs</code>. Existing handle, aliases, signing keys, rotation keys, KEM key, and PDS stay the same.</li></ul><p class="note">A matching existing endorsement is reused only after repository signature verification. Existing endorsement records cannot be overwritten.</p></section>
<section>${heading("Steps")}<div class="steps">
${button("/endorse", endorsementVerified ? "3. Endorsement verified" : "3. Publish my endorsement of the agent", locked || endorsementVerified || !principalConnected)}
${button("/request-code", "4. Send identity confirmation email", locked || !agentConnected)}
${button("/declare", "5. Add the reviewed principal declaration", locked || !agentConnected || !endorsementVerified, `<label for="confirmation-code">Email confirmation code</label><input id="confirmation-code" name="code" autocomplete="one-time-code" required maxlength="256"${locked ? " disabled" : ""}>`, true)}
<p class="note">Temporary operator sessions are revoked automatically after successful binding. No separate cleanup step.</p></div></section>
${completed ? '<div class="notice" role="status">Setup complete. Temporary operator sessions have been revoked.</div>' : ""}
<section>${heading("Messages")}<ul class="messages" role="log" aria-live="polite" aria-label="Setup activity">${messages.length ? messages.map(message => `<li>${e(message)}</li>`).join("") : '<li class="muted">Waiting for operator action.</li>'}</ul></section>
<footer>Spec: <a href="https://ident.link">[ident.link]</a>. Built on the <a href="https://atproto.com">[AT Protocol]</a>. Confirmation codes are never written to disk. To cancel, stop this helper with Ctrl-C.</footer>
</main></body></html>`;
}
