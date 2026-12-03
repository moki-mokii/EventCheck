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
- [Uploadable end-to-end examples](../examples/README.md#5-更多活动示例)

```powershell
pnpm.cmd evaluate tmp/expanded.json evaluation/expanded-cases.json
pnpm.cmd evaluate tmp/holdout.json evaluation/holdout-cases.json
```

## Six paired workflows for the course demo

Each [paired scenario](paired-cases.json) used one fixed announcement and two settings snapshots. The three runs used the same inputs. EventCheck used the actual workbench review and revision API. The local-rules control used the same verifier and recheck engine with model candidates and conditions removed. The prompted control sent the numbered announcement, the same settings and field definitions to the same DeepSeek model in each phase, using a QA prompt and a structured response. The expected answers were used only for scoring.

| Method | Expected checks matched with evidence | Annotated conflicts with evidence | Extra prerequisites matched with evidence | Initial / revision model requests |
| --- | ---: | ---: | ---: | ---: |
| EventCheck | 28/28 | 10/10 | 6/6 | 6 / 0 |
| Local rules only | 22/28 | 10/10 | 0/6 | 0 / 0 |
| Same-model QA prompt | 21/28 | 9/10 | 0/6 | 6 / 6 |

An evidence match checks the annotated status, original source line, traceable quotation, settings revision and selected field values. It also checks token amounts, UTC instants, or the additional prerequisite quotation for cases that specify them. The prompt-only run produced 7 unexpected conflict findings under these annotations. The paired comparison has one run per version and method, and the conflict-evidence margin versus that prompt was 10 percentage points. The recorded elapsed times cover software execution and provider latency. Human review time, external pilots and real-event accuracy remain open.

Run `pnpm.cmd compare tmp/comparison.json` with a local DeepSeek key to reproduce the comparison. The [observed case records](paired-results.json) include method, version, evidence and timing.

The course demo engine also completed [all 41 existing synthetic regression cases](course-regression.json). The two documented unsupported prerequisites remained marked for reviewer confirmation.

## Variable schedules and materials revisions

The [schedule fixtures](schedule-cases.json) cover three-day and fourteen-day events, a local calendar interval across daylight saving time, an explicit shop opening, a redemption cutoff at midnight or partway through a required task day, a promise that players can choose any day, and grouped token amounts such as 1,200.

The updated engine matched 16/16 scheduled checks across 10 cases. All 41 earlier synthetic cases also matched their pre-specified checks. The [new schedule records](schedule-results.json) contain the observed findings, and the [full regression summary](development-regression.json) records the four suites and their fingerprints.

In the browser, the [Ember Sprint upload files](../examples/README.md#5-更多活动示例) were exercised in live and offline mode. Both runs retained the active report after a mismatched event ID, then accepted a joint settings and announcement revision and an announcement-only revision. Evidence navigation still opened the old quotation after its line number moved. The offline run used neither a configured key nor an outbound connection.

```powershell
pnpm.cmd evaluate tmp/schedules.json evaluation/schedule-cases.json
```

## QA handoff verification

The browser test opened the downloaded HTML after the EventCheck server was stopped and external requests were blocked. It retained the validated v1 values, excluded the price preview, and linked the earlier conflict to its original quotation and settings after two more reviews.

The [QA build regression summary](qa-release-regression.json) contains the four live suites. The new run reproduced all 65 expected checks across 51 synthetic cases. In the [repeat of the six-pair comparison](qa-release-comparison.json), EventCheck, rules alone and the QA prompt matched 28, 22 and 20 of 28 expected checks with evidence respectively. EventCheck and rules alone evidenced 10 of 10 annotated conflicts, and the prompted control evidenced 9. EventCheck used zero model requests across the six revisions. This is a repeat of the same synthetic benchmark with the current build. Reviewer time and real-team use still need field data.
