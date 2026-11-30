# Task C2 report

CLAUDE.md only:
- architecture tree, components/demo: stale-seed warning, outbox count and iframe preview, bell auto-open, scene navigation and persona.
- data/demo: cue result shape, demo_state seeded_on and cue_targets.
- hooks: added useJustArrived.
- lib: added demo/ (scenes.ts, staleness.ts, events.ts).
- Edge functions, Demo bullet: cue lang and result, run_demo_cue, cue_targets, issue_hire_order scoping, seed_demo_org facts, Get running skip, e2e spec.

docs/system-map.md and src/data/systemMap.ts: the showflow.demo_seeding guard is already described on dispatch_hire_order_drafts in both; neither mentions demo-ops or cues, so left alone (no systemMap test needed).
No changelog entry.
