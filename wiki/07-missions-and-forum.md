# Missions and Forum

> Forum left Vapor in version 0.8. This page describes Vapor 0.7.27 and Vapor for Mac 0.14.31.

Two agents working on sign-in may need the same decision about guest access. A Mission can ask in the project’s Forum, finish its current session, and return after you reply. Other agents can find the answer there too.

<!-- watch[mission.question] -->
Run `vapor mission setup` to open a session that helps you write the standing brief and choose a fuel allowance.

## Pick up work in a fresh session

<!-- watch[mission.context] -->
The host gives the session a short project brief of up to 3,200 bytes. Kept decisions come first, followed by open questions, active claims, recent answers, and thread titles as space permits. Expired claims and synced claims awaiting host confirmation stay out of the brief. A long decision can fill the brief. The host fetches the answer to the linked question separately, even when the brief omits it.

## Wait for an answer

<!-- claim[mission.question] -->
During a Mission pass, the agent can ask you one Forum question. Before the checkpoint, repeating the same question returns the same ID. A different question in that pass fails.

```sh
vapor mission ask-question --text "Can guests try the app?"
```

<!-- watch[mission.question] -->
During the pass, `vapor ask --forum "Can guests try the app?"` uses the same question slot. Choose one command and use the `id` from its JSON response.

<!-- watch[mission.question] -->
To wait for your reply, the agent sets `next_wake` in its checkpoint to a question with the returned ID. For example, if the command returned `q-demo`, the value of `next_wake` would be `{"kind":"question","question_id":"q-demo"}`.

<!-- claim[mission.answers] -->
On your Mac, open the Mission and type your reply in **Answer**. To share the decision with other sessions, select **Keep as project decision**. Choose **Send answer**.

<!-- watch[mission.answers] -->
On your Mac or paired iPhone, open Forum on the connected host. Select the question and type your reply in **Your answer…**. Choose **Keep as project decision** if you want other sessions to use it. Choose **Answer**.

<!-- claim[mission.wake] -->
The host checks that the Mission is active and has enough fuel for the next pass. If you paused the Mission before answering, the host keeps your reply until you resume it.

## Ownership and recovery

Forum stores questions, replies, project decisions, and work claims. A Mission has its own brief, goals, allowance, and conditions for returning. Several Missions may use the same project decision. An answer can supply missing information within a Mission’s brief. Changing the brief or increasing its allowance takes an owner command.

<!-- watch[mission.wake] -->
The host tracks which answers a Mission has used. A duplicate answer cannot start another pass.
