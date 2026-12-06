import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const schema = readFileSync(new URL('../supabase_schema.sql', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../sql-scripts/round-archive-reliability.sql', import.meta.url), 'utf8');
const roundClient = readFileSync(new URL('../assets/round.js', import.meta.url), 'utf8');

describe('round lifecycle archival', () => {
  it('archives atomically from end_round', () => {
    expect(schema).toMatch(/update rounds set ended = true where id = p_round_id;\s*perform public\.archive_round\(p_round_id\);/);
  });

  it('guards archive to ended, non-cancelled rounds', () => {
    expect(schema).toMatch(/if v_round\.ended is not true or v_round\.cancelled is true/);
  });

  it('allows archive retries after the live round is removed', () => {
    expect(schema).toMatch(/where original_round_id = p_round_id/);
    expect(schema).toMatch(/v_archived_host_user_id is distinct from auth\.uid\(\)/);
    expect(schema).toMatch(/v_archived_status is distinct from 'completed'/);
  });

  it('makes end_round retryable only by the original host', () => {
    expect(schema).toMatch(/from completed_rounds\s+where original_round_id = p_round_id;\s+if found then\s+if v_archived_host_user_id is distinct from auth\.uid\(\)/);
  });

  it('uses the original round id for idempotent inserts', () => {
    expect(schema).toMatch(/on conflict \(original_round_id\) do nothing/);
  });

  it('adds a unique original-round index in the migration', () => {
    expect(migration).toMatch(/create unique index if not exists completed_rounds_original_round_id_key/);
  });

  it('removes the timer-only client archival sequence', () => {
    expect(roundClient).not.toMatch(/setTimeout\(async \(\) =>[\s\S]*archive_round/);
    expect(roundClient).not.toMatch(/rpc\('archive_round'/);
  });
});
