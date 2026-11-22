-- A confirmed AI proposal can be applied exactly once (replaying the same confirmation is refused).
ALTER TABLE ai_actions ADD COLUMN IF NOT EXISTS proposal_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_actions_proposal ON ai_actions (proposal_id) WHERE proposal_id IS NOT NULL;
