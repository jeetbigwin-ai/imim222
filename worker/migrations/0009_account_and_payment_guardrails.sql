CREATE TABLE IF NOT EXISTS auth_registration_attempts (
  id TEXT PRIMARY KEY,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_registration_ip_time ON auth_registration_attempts(ip_hash,created_at DESC);

-- Preserve existing accounts while enforcing case-insensitive uniqueness for future writes.
CREATE TRIGGER IF NOT EXISTS trg_users_username_casefold_insert
BEFORE INSERT ON users
WHEN EXISTS (SELECT 1 FROM users WHERE lower(username)=lower(NEW.username))
BEGIN SELECT RAISE(ABORT,'USERNAME_CASEFOLD_DUPLICATE'); END;
CREATE TRIGGER IF NOT EXISTS trg_users_username_casefold_update
BEFORE UPDATE OF username ON users
WHEN EXISTS (SELECT 1 FROM users WHERE lower(username)=lower(NEW.username) AND id<>OLD.id)
BEGIN SELECT RAISE(ABORT,'USERNAME_CASEFOLD_DUPLICATE'); END;

-- A bank/chain transfer reference may only be attached to one deposit proof.
CREATE TRIGGER IF NOT EXISTS trg_deposit_proof_tx_unique_insert
BEFORE INSERT ON deposit_proofs
WHEN NEW.tx_hash_or_ref IS NOT NULL AND trim(NEW.tx_hash_or_ref)<>''
 AND EXISTS (SELECT 1 FROM deposit_proofs WHERE lower(trim(tx_hash_or_ref))=lower(trim(NEW.tx_hash_or_ref)))
BEGIN SELECT RAISE(ABORT,'DUPLICATE_DEPOSIT_TX_REFERENCE'); END;
CREATE TRIGGER IF NOT EXISTS trg_deposit_proof_tx_unique_update
BEFORE UPDATE OF tx_hash_or_ref ON deposit_proofs
WHEN NEW.tx_hash_or_ref IS NOT NULL AND trim(NEW.tx_hash_or_ref)<>''
 AND EXISTS (SELECT 1 FROM deposit_proofs WHERE lower(trim(tx_hash_or_ref))=lower(trim(NEW.tx_hash_or_ref)) AND id<>OLD.id)
BEGIN SELECT RAISE(ABORT,'DUPLICATE_DEPOSIT_TX_REFERENCE'); END;
