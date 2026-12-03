# EventCheck live acceptance results

On December 3, 2026, EventCheck ran 20 synthetic cases with DeepSeek Flash through the workbench's review API. The Aurora Crest announcements and expected findings were frozen before the baseline and are distinct from the Starfarer Avatar demo. The fixture hash in both result files is identical.

| Measure | PRD target | Baseline | After fixes |
| --- | ---: | ---: | ---: |
| Conflict cases detected with traceable evidence | ≥9/10 | 2/10 | 10/10 |
| Consistent cases flagged as conflicts | ≤1/10 | 0/10 | 0/10 |
| Consistent cases with all expected checks completed | ≥9/10 | 8/10 | 10/10 |
| Cases with a finding that needs confirmation | Recorded separately | 1 | 0 |
| Reports with coverage gaps | Recorded separately | 1 | 0 |
| Cases without any verified finding | Recorded separately | 8 | 0 |
| Execution failures | Recorded separately | 0 | 0 |
| Findings with invalid source evidence | Fix before pilot | 0 | 0 |

The baseline verified too little wording to detect common conflict cases. The largest gaps were phrases for minimum level, starting balance, per-redemption cost and limit, and date formats. The verifier now accepts these formulations while checking the full source sentence, the settings fields, and the calculation where applicable.

A conflict case counts when at least one expected conflict has the correct category and source line, a quotation traceable to that line, the expected settings fields with matching values and version, and the expected calculation for cases that specify one. A consistent case is complete when the report verifies every expected check and all its findings are consistent.

The retest used the same cases that exposed the original gaps. Performance on unseen announcements, pilot outcomes, and review time savings remain open.

- [Frozen cases and expected findings](cases.json)
- [Baseline case records](baseline.json)
- [Retest case records](retest.json)

Run `pnpm evaluate tmp/eventcheck-acceptance.json` from the repository root with the local DeepSeek key configured. The live evaluator sends the synthetic announcement text to DeepSeek and grades the returned findings locally. The output records fixture and engine hashes, the model name used by the app, and per-case results. `pnpm test` also runs the frozen cases against the local evidence verifier and rules without calling the model.
