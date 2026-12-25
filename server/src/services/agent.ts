import { AGENT_USER_ID } from '@yueju/shared';
import { db } from '../db/index.js';
import { messages } from '../db/schema.js';
import { newId } from '../lib/utils.js';
import { broadcastToCircle } from '../ws/broadcast.js';

/**
 * Agent service skeleton (docs/03 §5.1, three duties).
 * M1 implements the rule-based welcome message only; M2 adds event
 * coordination (summary/proposal/invite recognition), M3 adds content
 * production (weekly report / memories) on top of the same message pipe.
 */
export const agentService = {
  /**
   * Posts a welcome message when a new member joins a circle.
   * Rule engine only — no LLM call (BYOK budget, docs/03 §5.5).
   */
  async welcomeToCircle(
    circleId: string,
    circleName: string,
    nickname: string,
  ): Promise<void> {
    const messageId = newId();
    const row = await db
      .insert(messages)
      .values({
        id: messageId,
        senderId: AGENT_USER_ID,
        circleId,
        receiverId: null,
        type: 'agent',
        content: `欢迎 ${nickname} 加入「${circleName}」！我是EChat管家，组局、记账、回忆都交给我打理，慢慢熟悉这里吧。`,
        refs: [],
      })
      .returning();
    if (row[0]) {
      await broadcastToCircle(circleId, {
        type: 'message.new',
        payload: {
          id: row[0].id,
          senderId: AGENT_USER_ID,
          sender: null,
          circleId,
          receiverId: null,
          type: 'agent',
          content: row[0].content,
          refs: [],
          createdAt: row[0].createdAt.toISOString(),
          editedAt: null,
          deletedAt: null,
        },
      });
    }
  },

  // --- M2/M3 placeholders (rule engine first, LLM fallback) ---
  // detectEventIntent(text): 组局邀请识别 — only prompts the sender (docs/03 §5.1)
  // proposeTimeAndVenue(eventId): agent 汇总提案 with traceable stats
  // summarizeBacklog(circleId, since): 积压摘要 (docs/02 §4.2)
  // produceWeeklyReport(circleId, week): 周报 pipeline (docs/03 §3.4)
};
