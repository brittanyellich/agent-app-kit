# Bring an agent app to mobile

Start with one journey a person can begin outside the app and finish on their phone. In Resolution League, a friend sends an invite, the recipient previews the league, signs in, and returns to that same league. Later their agent can tell them a check-in is due and provide a link back to the relevant round. These two journeys exercise routing, identity, permissions, and the handoff between the agent and the app. [Resolution League implementation](https://github.com/israataha/resolution-league)

## Carry intent through sign-in

Give a shareable resource a stable HTTPS URL. Make that URL useful to someone with just a browser. When offering an installed-app link, carry the same resource identifier into the app. Keep the preview limited to information the recipient may see before joining.

Remember the intended internal destination while sign-in is in progress. On return, verify the session and check access before showing member data. Register the exact callback for each supported client. Exercise the released web and native callbacks independently, including cancellation. Restrict return destinations to known app routes. [Connect through MCP and website login](mcp.md)

## Share one action across clients

Let the mobile UI, web UI, and MCP tool use the same service rules for actor, membership, and deadlines. Preserve the distinction between a personal goal and one shared with a league. A useful reminder includes the specific action, its deadline in the person's time zone, and a link that opens the right item. When a network interruption leaves a submission uncertain, read back the check-in before offering a retry.

## Rehearse on two devices or simulators

Use a release-like build with the intended API origin and two independent signed-in sessions. Capture the build identifier and API host with the results. A placeholder handle in a text field alone tells you little about the account or backend.

| Action | Observable pass condition |
| --- | --- |
| Owner creates a disposable league and sends its link | A second person can cold-open the link while signed out, see the permitted preview, finish sign-in, and return to that league. |
| Member submits a weekly check-in | Reopening the round shows one saved check-in. The owner sees the shared update. A private reflection stays visible only to its author. |
| Agent checks for due work | With a fixture known to have an outstanding action, the authorized tool returns the expected item and link. Opening it on the phone lands on the matching round. |
| Member types, rotates, or enlarges text | The keyboard leaves the submit action reachable. Text and controls remain usable in narrow and wide layouts. |

Also try a warm app, a link opened in the browser without the app installed, and an expired invite. Use a physical device for behavior that a simulator cannot establish, such as the feel of a haptic confirmation.

## Release each client deliberately

Track the web deployment, internal native build, and store release separately. Record which build was tested, its backend, and which distribution channel people can actually use. Keep older installed clients in the compatibility checks when deploying API changes. Use the [website launch skill](../skills/website-launch-review/SKILL.md) for the marketing and web surfaces.
