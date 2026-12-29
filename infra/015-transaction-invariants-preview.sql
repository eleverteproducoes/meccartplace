-- Preview-only transaction assertions. Tables are normally empty;
-- markers are inserted and removed in the same D1 batch as the mutation.
CREATE TABLE IF NOT EXISTS transaction_invariants(ok INTEGER NOT NULL CHECK(ok=1));
CREATE TABLE IF NOT EXISTS transaction_mutation_counts(operation_id TEXT PRIMARY KEY, affected INTEGER NOT NULL CHECK(affected>=0));
