# EventCheck

EventCheck is a local pre-release workbench for game operations and QA. It checks English announcement promises against a seven-day event settings snapshot for one player group, one token, and one fixed reward. Reports link each finding to the announcement sentence, settings revision, and calculation when applicable.

[中文使用教程](examples/README.md) · [Uploadable examples](examples/)

## Run locally

Install Node.js 24 or later and pnpm 11, then run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Open [the local workbench](http://127.0.0.1:4173). For development with reloads, run `pnpm dev` and open the URL printed by Vite. Both modes listen on loopback.

### Enable live reviews

On Windows, run `pnpm configure:key` and enter a [DeepSeek API key](https://platform.deepseek.com/api_keys) at the masked prompt. Alternatively, copy `.env.example` to `.env` and set `DEEPSEEK_API_KEY` with a local editor. Restart the workbench after modifying the file. The default model is `deepseek-flash`. Set `DEEPSEEK_MODEL` in `.env` to use another compatible model.

The server reads the key and sends only the line-numbered announcement and extraction instructions to the [DeepSeek Chat Completions API](https://api-docs.deepseek.com/api/create-chat-completion/). Settings, clarification answers, version comparisons, chat, and price previews are processed locally. `.env` is ignored by Git. Use synthetic or approved announcement text for live reviews.

## Walk through the workbench

1. Paste or upload an English TXT announcement and a settings JSON file. **Download Example JSON** provides a complete 15-field example, and **Settings field reference** explains each field. An event ID and version are required. Missing business fields affect only checks that depend on them.
2. Select **Run Review**, or choose **Run Sample Review** for the Starfarer Avatar example. The sample earns 42 tokens and requires 50. Ask **Where did the 42 come from?** and open the evidence link in the reply.
3. Select **Preview Price at 42**. The preview makes the reward reachable while exposing a conflict with the advertised 50-token price. Closing the preview leaves the formal report unchanged.
4. In the downloaded JSON, set `version` to `"v2"` and `reward_cost` to `42`. Select **Upload Revised Settings** and submit the file. The recheck resolves the reachability conflict and opens the advertised-price conflict. Ask **What changed?** to open the evidence for both versions.
5. Use **History** to open older evidence, or **Copy QA Summary** from the current report. Use **Open recorded demo** from the start screen to replay the captured synthetic v1/v2 reports offline.

## Supported checks

The rules check earning start and deadlines, eligibility, fixed token awards, advertised redemption price and limit, and whether fixed daily task earnings can fund a reward. Explicit dates compare instants. English dates can use month-first, day-first, or time-first order with a 24-hour clock. An omitted year uses the calendar date nearest the corresponding settings boundary. If daylight saving time makes that local time ambiguous, the result needs confirmation. A missing announced timezone or free-source inventory can trigger a clarification. If settings explicitly declare the inventory incomplete, upload revised settings with the missing facts.

EventCheck verifies the model's quotation against a complete source sentence and derives supported amounts, qualifiers, and dates from that evidence. A promise that cannot be mapped to supported wording is shown as a coverage gap when detected. When a separate prerequisite such as a paid pass is detected, eligibility and reachability need confirmation and the evidence shows the additional line. Put distinct promises in separate sentences on single lines for best coverage. Reports and chat history are scoped to the local session.

## Verification

Run `pnpm test` for the rule, evidence, and report workflow regression suite. Run `pnpm build` for TypeScript and production build checks. The recorded demo captures the synthetic sample run and its version recheck for a reproducible walkthrough.

With the local key configured, run `pnpm evaluate tmp/eventcheck-acceptance.json` to send 20 synthetic announcements through the same live API route as the workbench. The output includes case-level results and evidence. See the [acceptance results](evaluation/README.md) for the baseline, retest, and scoring method.
