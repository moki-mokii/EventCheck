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

## Expanded coverage

The Night Market cases cover AM/PM dates, earning ranges, named currencies, two checks in one sentence, lower bounds on redemptions, and incomplete or conditional reward promises. The Coral Voyage set was authored before the parser changes and was kept separate during debugging. It exercises California's spring daylight-saving transition, a currency mismatch, and two differently punctuated spellings of a reward name. Both suites use synthetic inputs.

| Live run | Fully matched cases | Matched checks | Execution failures |
| --- | ---: | ---: | ---: |
| Night Market baseline | 1/14 | 2/17 | 0 |
| Night Market retest | 14/14 | 17/17 | 0 |
| Coral Voyage separate set | 7/7 | 10/10 | 0 |
| Original Aurora Crest regression | 20/20 | 22/22 | 0 |

A full match requires each pre-specified check to agree with the finding's category, status, source line and settings evidence. Where specified, the calculation, preview availability, clarification type or prerequisite line must also match. An unexpected conflict prevents a full match. The Night Market retest and Coral Voyage run each had one intentional coverage gap for an unsupported prerequisite, with the expected finding held for confirmation. The synthetic results establish behavior for the listed inputs. Accuracy on real event materials and measured workflow savings remain open.

- Night Market [cases](expanded-cases.json), [baseline](expanded-baseline.json) and [retest](expanded-retest.json)
- Coral Voyage [cases](holdout-cases.json) and [live results](holdout-results.json)
- Original Aurora Crest [regression results on the updated engine](original-regression.json)
- [Uploadable end-to-end examples](../examples/README.md#5-用两种不同的活动练习)

```powershell
pnpm.cmd evaluate tmp/expanded.json evaluation/expanded-cases.json
pnpm.cmd evaluate tmp/holdout.json evaluation/holdout-cases.json
```
