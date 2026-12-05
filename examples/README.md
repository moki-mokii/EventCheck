# EventCheck 中文使用教程

EventCheck 用于上线前对照一份英文活动公告和一份 JSON 配置。当前模板支持不同活动时长、独立兑换窗口、一个玩家群体、一种代币和一项固定奖励。界面使用英文。

[QA 报告与跨版本复检教程](qa-workflow.md) · [导出报告样例](qa-output/)

## 1. 在 Windows 启动

打开 PowerShell，进入 EventCheck 项目目录。如果是首次克隆仓库，需要先有 Node.js 24 或更新版本和 pnpm 11，再运行以下命令。

```powershell
git clone https://github.com/moki-mokii/EventCheck.git
Set-Location EventCheck
pnpm.cmd install --frozen-lockfile
pnpm.cmd build
pnpm.cmd start
```

已经有此仓库的本地副本时，请从项目根目录执行 `pnpm.cmd build` 和 `pnpm.cmd start`。保留 PowerShell 窗口，再在浏览器打开 [本地工作台](http://127.0.0.1:4173)。按 Ctrl+C 可以关闭服务。

### 配置实时检查

当前本机已经配置过的情况下，可直接使用实时检查。新电脑上先在 [DeepSeek 平台](https://platform.deepseek.com/api_keys) 创建 API key，然后在本地项目根目录运行 `pnpm.cmd configure:key`，按提示输入密钥并重启 EventCheck。密钥写入本地 `.env`。实时审核会把公告文字发给 DeepSeek，承诺核验、澄清和试算在本机处理。离线查看请在首页选择 **Open recorded demo**，用 **History** 依次查看 v1 的代币缺口、v2 的公告价格冲突，以及 v3 修正公告后的 **Checked claims consistent**。回放里的 **View evidence** 可以打开当时的原句和配置值。

## 2. 从提交材料到查看报告

首次试用可在空白的 **New review** 页面点击 **Load editable sample**，载入可编辑的 Starfarer 公告和配置。校验完成后，点步骤条中的 **Review** 可跳到检查按钮。**Run Local Review** 在本机检查，**Run Review** 需要 DeepSeek API Key。

1. 在 **New review** 页面，把英文公告粘贴到 **Announcement**，或用 **Upload TXT** 选文件。建议一条承诺占一个完整句子，每句单独一行。
2. 将配置粘贴到 **Event settings**，或用 **Upload JSON** 选文件。**Download Example JSON** 可下载模板，**Settings field reference** 可展开字段说明。`event_id` 和 `version` 必填。如果公告写了活动 ID，两份材料的 ID 需要一致。
3. 点击 **Run Review** 做实时审核，或点击 **Run Local Review** 完全在本机审核已支持的写法。报告中的 **Conflict** 表示公告和配置存在冲突，**Consistent** 表示现有证据支持该承诺，**Needs Confirmation** 表示需要补充信息。**Coverage gaps** 显示没能完成核验的原文。
4. 点击 **View evidence** 查看原句、适用的算式和相关配置字段。
5. 点击 **Edit Current Materials** 可在当前报告的公告和配置基础上直接修改。点击 **Upload Revised Materials** 会打开空白表单，可以上传或粘贴新版公告、完整配置 JSON，或同时提交两份。留空的一项沿用当前报告中的材料。**History** 保留旧报告，**Copy QA Summary** 可复制核对摘要。
6. 点击 **Download QA Report** 下载独立的 HTML 报告。关闭工作台后仍可从浏览器打开，查看正式版本、原句、配置字段、算式和待处理事项。

### 在报告里提问

在当前报告的 **Ask EventCheck** 面板中，可通过 **Scope** 选择整份报告或某一项检查。快捷问题和 **Ask locally** 在本机回答，比如 `Where did the 42 come from?`，或在复检后问 `What changed?`。

配置 API Key 后，可以点击 **Ask DeepSeek** 用中文或英文提问。例如用 Starfarer 样例问「玩家做完七天任务，为什么还是换不到奖励？」。回答引用的证据可以点开，调用失败时会显示本地答复。

**Ask DeepSeek** 会发送问题和已核验的报告证据，包括相关公告原句和配置值。同一范围内追问时，也可能发送上一次问 DeepSeek 的问题。请使用示例材料或已获准发给 DeepSeek 的材料。

## 3. 三组可直接上传的示例

| 想试什么 | 上传 TXT | 上传 JSON | 预期结果 |
| --- | --- | --- | --- |
| 找出奖励缺口，再试算和复检 | [普通公告](starfarer-announcement.txt) | [v1 配置](starfarer-settings-v1.json) | 七天共获得 42 枚，兑换需 50 枚，差 8 枚。 |
| 澄清公告时区 | [缺少时区的公告](starfarer-announcement-timezone.txt) | [v1 配置](starfarer-settings-v1.json) | 赚取截止时间待确认，公告中的 50 枚价格仍可核对。 |
| 找到额外兑换门槛 | [含付费通行证的公告](starfarer-announcement-premium-pass.txt) | [v2 配置](starfarer-settings-v2.json) | 42 枚价格与配置一致，奖励可达性待确认，证据里能看到通行证要求。 |

### 示例一的试算和复检

1. 在空白首页点击 **Load editable sample**，再点 **Run Local Review** 或 **Run Review**。展开报告中的 **Materials used in this review** 可查看实际核对的两份材料。打开奖励缺口卡的 **View evidence**，核对 `0 + 7 × 6 = 42` 和 `50 − 42 = 8`。
2. 点击 **Preview Price at 42**。**Preview Only** 会显示价降到 42 枚后奖励可达，同时会与公告写着的 50 枚发生冲突。此时正式报告仍基于 v1。选择 **Edit Current Materials** 可在当前材料上修改，或用 **Upload Revised Materials** 提交新版文件。
3. 点击 **Upload Revised Materials**，用 **Upload JSON** 选择 [v2 配置](starfarer-settings-v2.json)，公告留空，然后点击 **Recheck materials**。结果应为 **1 resolved · 1 new conflict**。在对话中问 `What changed?` 可打开两版证据。
4. 点击 **Edit Current Materials**，把公告中的 `The Starfarer Avatar costs 50 tokens.` 改为 `The Starfarer Avatar costs 42 tokens.`。保留配置中的价格 42，并把 `version` 改为 `"v3"`。点击 **Recheck changes**，报告应显示 **Checked claims consistent** 和 **1 resolved · 0 new conflicts**。

### 示例二的澄清操作

在赚取截止时间卡点击 **Answer clarification**，选 **Hong Kong time** 后点击 **Apply Answer and Recheck**。公告中的 `Dec 8 at 00:00` 会与配置的香港时间截止点吻合。若选择 **UTC**，同一个公告时间将比配置晚 8 小时，报告会显示冲突。

## 4. 换成自己的活动

先下载模板，再填写活动 ID、版本、带 UTC 偏移的起止时间、等级门槛、每日代币、奖励价格和兑换次数。公告中的时间建议写上时区。只有确认配置涵盖所有适用的免费代币来源时，才把 `free_sources_complete` 设为 `true`。上线前结合证据、待确认项和覆盖缺口完成复核。

## 5. 更多活动示例

**Night Market Banner · 跨年窗口与同句两处冲突。** 上传[夜市公告](night-market-announcement.txt)和 [r4 配置](night-market-settings-r4.json)。公告最后一行同时承诺了 45 枚 Market Tickets 和每账号 2 次兑换，r4 分别配置为 50 枚和 3 次。两张冲突卡会引用同一句话。上传 [r5 配置](night-market-settings-r5.json)后复检，两处冲突都应解决。时间检查按跨年的实际时刻核对。

**Coral Voyage · 跨夏令时及免费来源待确认。** 上传[珊瑚航行公告](coral-voyage-announcement.txt)和[活动配置](coral-voyage-settings.json)。洛杉矶本地的赚取窗口跨过夏令时切换，UTC 偏移从 `-08:00` 变为 `-07:00`。起止时间与 36 枚兑换价均可核对。每日任务共 35 枚，配置暂时缺少免费来源完整性说明。点 **Answer clarification**，选 **Yes, all sources are listed** 并提交后，奖励卡会显示差 1 枚。

**Ember Sprint · 三天活动、提前关闭兑换与联合复检。** 先上传 [r1 公告](ember-sprint-announcement-r1.txt)和 [r1 配置](ember-sprint-settings-r1.json)，报告应指出公告价格 17 枚、配置 18 枚。随后打开 **Upload Revised Materials**，通过 **Upload TXT** 和 **Upload JSON** 分别选择 [r2 公告](ember-sprint-announcement-r2.txt)和 [r2 配置](ember-sprint-settings-r2.json)，点击 **Recheck materials**。r2 仅要求完成两天任务，且兑换在第三天中午关闭。报告应显示 1 个冲突解决，旧报价证据仍可从 r2 的发现卡跳回。这个例子可以用 **Run Local Review** 离线走完。

## 6. 把核对结果交给 QA

按[专题教程](qa-workflow.md)练习下载正式报告、持续追踪旧冲突，以及把时区澄清记录交给同事。教程同时提供公告、配置和可离线打开的输出样例。
