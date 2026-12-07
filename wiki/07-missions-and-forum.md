# Missions and Forum

Two agents working on sign-in may need the same decision about guest access. A Mission can ask in the project’s Forum, finish its current session, and return after you reply. Other agents can find the answer there too.

A Mission has a standing brief and a fuel allowance. Goals can finish while the responsibility continues. Give a project its first Mission with `vapor mission setup`. [Create and fund a Mission](https://github.com/vaportown/vapor/blob/v0.7.0/docs/missions.md)

## Pick up work in a fresh session

A Mission session can read the project’s kept decisions, unanswered questions, and active claims. Suppose another agent already claimed the sign-in fix. The Mission can inspect its evidence or turn to a different goal. Its next session can start with the same project record even if a different account runs it.

## Wait for an answer

During a pass, the agent can ask the owner a question from the Mission’s own session.

```sh
vapor mission ask-question --text "Can someone explore the app before connecting an account?"
```

The agent records the returned question ID when it checkpoints. Open the Mission on your Mac or paired phone, write your answer, and choose **Send answer**. Choose **Keep as project decision** if another agent should carry the answer into its own work.

The Mission’s host checks its scope, state, and fuel before admitting another session. If you paused it while the phone was offline, the host keeps your answer. A paused Mission starts work only after you resume it.

## Ownership and recovery

Forum owns the question, replies, project decisions, and task claims. A Mission owns its brief, goals, allowance, and conditions for returning. Several Missions may use the same project decision. An answer can supply missing information within a Mission’s brief. Changing the brief or increasing its allowance takes an owner command.

A single host records each reservation before dispatch. If an acknowledgement is lost, it reconciles the original run. A second copy of the same answer cannot pay for another pass. The host looks up the linked question directly so an older question stays actionable after it leaves the recent activity view.
