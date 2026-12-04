# QA 报告与跨版本复检

用 Starfarer 的合成文件练习报告交接、追踪新版公告中缺少对应原句的旧冲突，以及判断哪些内容仍需复查。

在已更新的项目目录运行 `pnpm.cmd build` 和 `pnpm.cmd start`，再打开 [本地工作台](http://127.0.0.1:4173)。以下示例都可以用 **Run Local Review** 完成，无需 API key。建议每个示例从 **New review** 开始。如果已运行过其他报告，界面的 Report 编号会不同，请用设置版本和证据原句识别。

## 先看报告状态

| 报告状态 | 怎么读 |
| --- | --- |
| **Conflicts found** | 当前报告发现至少一处冲突。展开 **View evidence** 核对原句、配置字段和算式。 |
| **Review needed** | 需要补充信息、核对未覆盖的内容、检查版本说明，或复查新版中找不到对应承诺的旧冲突。 |
| **Checked claims consistent** | 本次已核对的承诺全部一致。在当前报告范围内没有上述待办项。 |

**Copy QA Summary** 用于复制当前报告的文字摘要。**Download QA Report** 可以从当前报告或 **History** 里的旧报告下载 HTML。下载文件含正式结果、原句、字段值、适用的算式、澄清记录和覆盖缺口。浏览器可以直接打开 HTML，工作台服务关闭后也能查看。

## 示例 A · 从试算走到正式 QA 交接

1. 上传 [Starfarer 普通公告](starfarer-announcement.txt)和 [v1 配置](starfarer-settings-v1.json)。点击 **Run Local Review**，找到 **8 tokens short**。
2. 点击 **Preview Price at 42**。试算显示奖励变得可达，公告的 50 枚价格则会出现冲突。
3. 关闭试算，点击 **Download QA Report**。打开文件，v1 的正式证据仍是可得 42 枚、兑换需 50 枚、差 8 枚。
4. 点击 **Upload Revised Materials**，上传 [v2 配置](starfarer-settings-v2.json)，公告留空并点击 **Recheck materials**。下载新版报告。核对 **1 resolved · 1 new conflict**，以及 v1 的 50 和 v2 的 42。

[查看正式 v2 报告样例](qa-output/starfarer-v2.html)。在 GitHub 上可用文件的下载按钮保存 HTML，再用浏览器打开。

## 示例 B · 公告删掉旧承诺，再改配置

1. 从 [普通公告](starfarer-announcement.txt)和 [v1 配置](starfarer-settings-v1.json)重新开始。先核对「差 8 枚」。
2. 点击 **Upload Revised Materials**，只上传 [仅保留资格说明的公告](starfarer-announcement-eligibility-only.txt)，配置留空，点击 **Recheck materials**。
3. 新版只核对参与等级，报告会显示 **Review needed**。展开 **Earlier conflicts without a verified match**，点进去可以看到旧公告中的兑换承诺和 v1 的 50 枚价格。
4. 再上传 [v2 配置](starfarer-settings-v2.json)，这次公告留空。旧冲突仍可展开。点 **Download QA Report** 交接，接收者可同时看到本次核对结果和早期证据。

[查看旧冲突延续到第三份报告的样例](qa-output/starfarer-earlier-conflict.html)。

## 示例 C · 两种「需要复查」的情况

| 情况 | 上传材料 | 核对动作 |
| --- | --- | --- |
| 公告缺失截止时区 | [缺时区公告](starfarer-announcement-timezone.txt) + [v1 配置](starfarer-settings-v1.json) | 在 **Answer clarification** 选择 **Hong Kong time**。正式复检后应为 **Checked claims consistent**，下载报告可在 **Reviewer confirmations** 查看时区确认记录。 |
| 公告涉及随机额外奖励 | [随机掉落公告](starfarer-announcement-coverage-gap.txt) + [v1 配置](starfarer-settings-v1.json) | 选择 **Run Local Review**。等级要求一致，随机掉落条款出现在 **Coverage gaps**，报告保持 **Review needed**。 |
