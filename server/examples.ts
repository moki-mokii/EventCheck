import type { Settings } from './settings.ts'

export const exampleSettings: Settings = {
  event_id: 'starfarer', version: 'v1', timezone: 'Asia/Hong_Kong',
  earn_start: '2026-12-01T00:00:00+08:00', earn_end_exclusive: '2026-12-08T00:00:00+08:00',
  redeem_end_exclusive: '2026-12-09T00:00:00+08:00', eligible_min_level: 10,
  token_id: 'star-token', initial_tokens: 0, daily_free_tokens: 6, free_sources_complete: true,
  reward_id: 'starfarer-avatar', reward_name: 'Starfarer Avatar', reward_cost: 50, max_redemptions: 1,
}

export const exampleAnnouncement = [
  'Event ID: starfarer',
  'Level 10 and above can join.',
  'Complete the daily tasks on all seven event days to redeem the Starfarer Avatar for free.',
  'The Starfarer Avatar costs 50 tokens.',
  'Earn 6 tokens per day.',
  'Earning starts at 2026-12-01T00:00:00+08:00.',
  'Earning ends at 2026-12-08T00:00:00+08:00.',
  'Redemption closes at 2026-12-09T00:00:00+08:00.',
  'Redeem the Starfarer Avatar once per player.',
].join('\n')

export const exampleKinds = ['eligibility', 'reachability', 'reward_cost', 'daily_free_tokens', 'earn_start',
  'earn_end_exclusive', 'redeem_end_exclusive', 'max_redemptions'] as const
