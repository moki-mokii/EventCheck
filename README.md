# EventCheck

EventCheck is a local pre-release workbench for game operations and QA. It checks English announcement promises against one event settings snapshot for one player group, one currency and one fixed reward. Earning can span any valid whole number of local calendar days, with a separately configured redemption window. Reports link each finding to the announcement sentence, settings revision, and calculation when applicable.

[中文使用教程](examples/README.md) · [Uploadable examples](examples/) · [QA report walkthrough](examples/qa-workflow.md) · [Evaluation results](evaluation/README.md)

## Run locally

Install Node.js 24 or later and pnpm 11. For a fresh checkout, run the full block. From an existing checkout, start at `pnpm install`.

```sh
git clone https://github.com/moki-mokii/EventCheck.git
cd EventCheck
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Open the local workbench in your browser. For development with reloads, run `pnpm dev` and open the URL printed by Vite. Both modes listen on loopback. [Local workbench on port 4173](http://127.0.0.1:4173/)

After updating an existing checkout, run `pnpm build` again and restart `pnpm start` to load the matching frontend and API. Download reports you want to keep before restarting the server. Review history lives in the running local session.

## Try the offline demo

Click **Open recorded demo**, then use **History** to switch between the three read-only Starfarer Avatar reports. The replay runs locally without an API key.

| Report | Announcement price | Configured price | Outcome |
| --- | ---: | ---: | --- |
| **v1** | 50 | 50 | Players can earn 42 tokens, leaving an 8-token shortfall. |
| **v2** | 50 | 42 | The reward becomes reachable and the announcement price conflicts with the configuration. |
| **v3** | 42 | 42 | The revised announcement resolves the price conflict. All eight checked claims are consistent. |

Expand **Materials used in this review** to see the announcement and settings for the selected report. In v3, open **View evidence** and **Evidence in v2** on the resolved price finding to compare the original 50-token sentence with the revised 42-token sentence.

## Run a review

| Entry point | Materials | How it runs |
| --- | --- | --- |
| **Load editable sample** | Built-in Starfarer announcement and settings | Fills an empty draft with materials you can view, edit, and review. |
| **Run Local Review** | Current draft | Local rules check supported wording without an API key. |
| **Run Review** | Current draft | With an API key, DeepSeek proposes announcement claims, then EventCheck verifies them locally. |

For a first local run, choose **Load editable sample** on an empty draft. Once the settings pass validation, select **Review** in the progress bar to jump to **Run Local Review** and **Run Review**.

To submit your own materials, paste an English announcement and JSON settings or use **Upload TXT** and **Upload JSON**. **Download Example JSON** provides a starting point and **Settings field reference** lists the supported fields. `event_id` and `version` are required. [Starfarer announcement](examples/starfarer-announcement.txt) · [v1 settings](examples/starfarer-settings-v1.json)

### Enable live reviews and DeepSeek report questions

On Windows, run `pnpm configure:key` and enter your DeepSeek API key at the masked prompt. You can also copy `.env.example` to `.env` and set `DEEPSEEK_API_KEY` with a local editor. Restart the workbench after editing the file. The default model is `deepseek-flash`. Set `DEEPSEEK_MODEL` in `.env` to use another compatible model. [DeepSeek API keys](https://platform.deepseek.com/api_keys)

Live reviews send the line-numbered announcement and extraction instructions to DeepSeek. EventCheck verifies claims, processes clarifications, compares versions, and calculates price previews locally. Git ignores `.env`. Use synthetic or approved announcement text for live reviews. [DeepSeek Chat Completions API](https://api-docs.deepseek.com/api/create-chat-completion/)

## Read and revise a report

Open **View evidence** to see the source sentence, calculation when available, and related settings fields. **Needs Confirmation** identifies a question that needs a reviewer answer. **Coverage gaps** lists wording the verifier could not check.

- **Preview Price at 42** shows the hypothetical impact of the price change using the current report. Both revision actions are available at the bottom of the preview.
- **Edit Current Materials** pre-fills the actual announcement and settings from the current report. Edit either input or both, then click **Recheck changes**.
- **Upload Revised Materials** opens empty inputs. Upload or paste a revised announcement, a complete settings JSON, or both, then click **Recheck materials**. A blank input reuses the corresponding material from the current report.

A successful recheck creates a new report and compares it with the preceding report for the same event. A settings-only change rechecks affected claims. Changed announcements are extracted again using the review's local or live mode. Earlier conflicts without a verified match retain links to their original evidence.

Use **History** to revisit earlier reports, **Copy QA Summary** to share a text summary, and **Download QA Report** to save a self-contained HTML snapshot for offline viewing. The export includes the evidence used in the comparison, calculations, reviewer confirmations, and coverage gaps. [QA report walkthrough and HTML examples](examples/qa-workflow.md)

### Ask EventCheck

Open the current report and use **Scope** to select the entire report or one finding. Quick questions and **Ask locally** run in your browser. Try `Where did the 42 come from?` or, after a recheck, `What changed?`.

With a DeepSeek API key configured, **Ask DeepSeek** accepts natural-language questions in English or Chinese. Try `每天都完成任务，为什么还是换不到奖励？` on the Starfarer sample. The answer includes links to the cited findings when available. EventCheck falls back to a local reply if the model call fails.

**Ask DeepSeek** sends the question and checked report evidence, including quoted announcement text and relevant settings values, to DeepSeek. A follow-up may include the previous question sent through DeepSeek in the same scope. Use synthetic materials or materials approved for sharing with DeepSeek.

## Supported checks

The rules check earning start, duration and deadline, redemption start and deadline, eligibility, fixed token awards, advertised price and limit, and whether fixed daily task earnings can fund a reward. Set the earning start and exclusive end to local midnight with explicit UTC offsets. Optionally set `redeem_start`. Older templates default the opening to `earn_start`. Redemption can close before or after earning ends. When the redemption cutoff falls partway through a day required by the announcement, the report asks for the task's completion timing.

English dates can use month-first, day-first, or time-first order with a 24-hour clock or an explicit AM/PM clock. Both earning and redemption ranges can state their boundaries in one sentence. An omitted year uses the calendar date nearest the corresponding settings boundary. Ambiguous midnight wording and invalid or repeated daylight-saving times need confirmation. A missing time zone or free-source inventory can trigger a clarification. If settings explicitly declare the inventory incomplete, upload revised settings with the missing facts.

EventCheck verifies the model's quotation against a complete source sentence. Local rules also scan complete sentences for supported claims that the model skipped. An announcement can use the generic word "tokens" or a currency name matching the settings token ID, such as "Market Tickets" for `market-ticket`. When the names differ, the finding needs confirmation. A promise to allow two redemptions sets a minimum. An explicit two-redemption limit is checked against the configured cap. When a separate prerequisite such as guild membership is detected, eligibility and reachability need confirmation and the evidence shows the additional line. Review coverage gaps for wording the verifier could not check. Reports and chat history are scoped to the local session.

## Verification

Run `pnpm test` for the rule, evidence, report workflow, and report chat regression suite. Run `pnpm build` for TypeScript and production build checks. The recorded demo includes the initial sample, the settings recheck, and a local announcement recheck for a reproducible walkthrough.

With the local key configured, run `pnpm evaluate tmp/eventcheck-acceptance.json` to send the original 20 synthetic announcements through the same live API route as the workbench. Pass an optional second path for the [expanded cases](evaluation/expanded-cases.json) or [separate check cases](evaluation/holdout-cases.json). The output includes case-level results and evidence. See the [acceptance results](evaluation/README.md) for the baseline, retest, and scoring method.
