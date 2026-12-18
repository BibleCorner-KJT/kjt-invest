-- KJT Finance 3.25: the SQLite schema a new or upgraded database has after prepareDb() (app.js).
-- Generated from the app itself; existing databases are upgraded in place by prepareDb (ALTER TABLE ... ADD COLUMN, CREATE ... IF NOT EXISTS), never recreated.

CREATE TABLE account_balances (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  date TEXT NOT NULL, balance REAL NOT NULL, note TEXT, created INTEGER, cov_from TEXT, cut INTEGER, compare INTEGER, uid TEXT, mod INTEGER);

CREATE TABLE accounts (id INTEGER PRIMARY KEY, name TEXT NOT NULL, type TEXT DEFAULT 'savings', institution TEXT, currency TEXT,
  interest_rate REAL, owners INTEGER DEFAULT 1, notes TEXT, credit_limit REAL, share_pct REAL, co_owners TEXT, expires TEXT, status TEXT, color TEXT, no_total INTEGER, uid TEXT, mod INTEGER, sealed INTEGER, archived_to TEXT);

CREATE TABLE asset_values (id INTEGER PRIMARY KEY, asset_id INTEGER NOT NULL REFERENCES other_assets(id) ON DELETE CASCADE,
  date TEXT NOT NULL, value REAL NOT NULL, note TEXT, uid TEXT, mod INTEGER);

CREATE TABLE attachments (id INTEGER PRIMARY KEY, tx_uid TEXT, name TEXT, mime TEXT, b64 TEXT, created INTEGER, uid TEXT, mod INTEGER);

CREATE TABLE bank_files (id INTEGER PRIMARY KEY, digest TEXT, name TEXT, fmt TEXT, size INTEGER, b64 TEXT, created INTEGER, uid TEXT, mod INTEGER);

CREATE TABLE bank_lines (id INTEGER PRIMARY KEY, batch_id INTEGER, account_id INTEGER, iid TEXT, raw TEXT, status TEXT, tx_uid TEXT, created INTEGER, uid TEXT, mod INTEGER);

CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL, parent_id INTEGER, kind TEXT NOT NULL DEFAULT 'out', sort INTEGER DEFAULT 0, icon TEXT, color TEXT, uid TEXT, mod INTEGER);

CREATE TABLE div_links (id INTEGER PRIMARY KEY, div_uid TEXT NOT NULL, tx_uid TEXT NOT NULL, how TEXT NOT NULL, created INTEGER, uid TEXT, mod INTEGER);

CREATE TABLE fx (currency TEXT PRIMARY KEY, per_eur REAL, updated TEXT, source TEXT);

CREATE TABLE fx_history (currency TEXT NOT NULL, date TEXT NOT NULL, per_eur REAL NOT NULL, PRIMARY KEY(currency, date));

CREATE TABLE import_batches (id INTEGER PRIMARY KEY, created INTEGER, account_id INTEGER, file TEXT, n INTEGER, a TEXT, b TEXT, changes TEXT, undone INTEGER, gen TEXT, uid TEXT, mod INTEGER);

CREATE TABLE inv_trades (id INTEGER PRIMARY KEY, inv_id INTEGER NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL,
    qty REAL DEFAULT 0, price REAL DEFAULT 0, fees REAL DEFAULT 0, amount REAL DEFAULT 0, note TEXT, uid TEXT, mod INTEGER);

CREATE TABLE investments (id INTEGER PRIMARY KEY, kind TEXT DEFAULT 'stock', symbol TEXT, name TEXT NOT NULL, exchange TEXT, currency TEXT,
    account TEXT DEFAULT 'nonreg', broker TEXT, notes TEXT, price REAL, price_date TEXT, created INTEGER, color TEXT, principal REAL, rate REAL, start_date TEXT, maturity TEXT, comp TEXT, closed INTEGER, logo TEXT, uid TEXT, mod INTEGER);

CREATE TABLE journal (id INTEGER PRIMARY KEY, kind TEXT, ref TEXT, src TEXT, day TEXT, sealed INTEGER DEFAULT 0, info TEXT);

CREATE TABLE loan_payments (id INTEGER PRIMARY KEY, loan_id INTEGER NOT NULL, date TEXT NOT NULL, principal REAL DEFAULT 0, interest REAL DEFAULT 0,
  account_id INTEGER, note TEXT, tx_uid TEXT, uid TEXT, mod INTEGER);

CREATE TABLE loans (id INTEGER PRIMARY KEY, person TEXT NOT NULL, amount REAL NOT NULL, currency TEXT, date TEXT NOT NULL, due_date TEXT,
  rate REAL, notes TEXT, closed INTEGER DEFAULT 0, share_pct REAL, owners INTEGER DEFAULT 1, co_owners TEXT, written_off TEXT, profit REAL, dir TEXT, payment REAL, color TEXT, uid TEXT, mod INTEGER);

CREATE TABLE lock_off (x INTEGER);

CREATE TABLE metal_holdings (id INTEGER PRIMARY KEY, metal TEXT NOT NULL, description TEXT, quantity REAL DEFAULT 1,
  weight REAL, unit TEXT DEFAULT 'ozt', purity REAL DEFAULT 1, form TEXT DEFAULT 'coin', cost REAL, commission REAL DEFAULT 0, shipping REAL DEFAULT 0, other_fees REAL DEFAULT 0,
  currency TEXT, purchase_date TEXT, notes TEXT, share_pct REAL, owners INTEGER DEFAULT 1, co_owners TEXT, color TEXT, uid TEXT, mod INTEGER);

CREATE TABLE other_assets (id INTEGER PRIMARY KEY, name TEXT NOT NULL, type TEXT DEFAULT 'other', purchase_date TEXT,
  purchase_price REAL, currency TEXT, owners INTEGER DEFAULT 1, notes TEXT, share_pct REAL, co_owners TEXT, growth_pct REAL, color TEXT, uid TEXT, mod INTEGER);

CREATE TABLE payee_rules (id INTEGER PRIMARY KEY, pattern TEXT NOT NULL UNIQUE, category_id INTEGER, to_account_id INTEGER, created INTEGER, name TEXT, link TEXT, uid TEXT, mod INTEGER);

CREATE TABLE play_trades (id INTEGER PRIMARY KEY, date TEXT NOT NULL, kind TEXT NOT NULL, symbol TEXT NOT NULL, name TEXT, currency TEXT,
    qty REAL DEFAULT 0, price REAL DEFAULT 0, fx REAL DEFAULT 1, fees REAL DEFAULT 0, uid TEXT, mod INTEGER);

CREATE TABLE postings (id INTEGER PRIMARY KEY, jid INTEGER, acct TEXT, cur TEXT, amt INTEGER, k TEXT, target INTEGER);

CREATE TABLE price_history (symbol TEXT NOT NULL, date TEXT NOT NULL, price REAL NOT NULL, source TEXT, PRIMARY KEY(symbol, date));

CREATE TABLE prices (symbol TEXT PRIMARY KEY, price REAL, currency TEXT, updated TEXT, source TEXT, prev REAL);

CREATE TABLE properties (id INTEGER PRIMARY KEY, name TEXT NOT NULL, address TEXT, currency TEXT, purchase_date TEXT,
  purchase_price REAL, purchase_costs REAL DEFAULT 0, current_value REAL, notes TEXT, owners INTEGER DEFAULT 1, type TEXT DEFAULT 'house', rent_account INTEGER, rent_day INTEGER, rent_from TEXT, rent_last TEXT, rent_mode TEXT, coowner TEXT, coown_last TEXT, share_pct REAL, co_owners TEXT, growth_pct REAL, main_home INTEGER, color TEXT, payout_day INTEGER, uid TEXT, mod INTEGER);

CREATE TABLE property_items (id INTEGER PRIMARY KEY, property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, amount REAL NOT NULL, freq TEXT NOT NULL, start_date TEXT, end_date TEXT, note TEXT, auto_account INTEGER, auto_day INTEGER, auto_due TEXT, auto_last TEXT, uid TEXT, mod INTEGER);

CREATE TABLE property_values (id INTEGER PRIMARY KEY, property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  date TEXT NOT NULL, value REAL NOT NULL, note TEXT, uid TEXT, mod INTEGER);

CREATE TABLE property_years (id INTEGER PRIMARY KEY, property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  year INTEGER NOT NULL, rent REAL DEFAULT 0, condo_fees REAL DEFAULT 0, insurance REAL DEFAULT 0, municipal_tax REAL DEFAULT 0,
  school_tax REAL DEFAULT 0, other_costs REAL DEFAULT 0, value_end REAL, notes TEXT, uid TEXT, mod INTEGER, UNIQUE(property_id, year));

CREATE TABLE recurring (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, kind TEXT NOT NULL, amount REAL NOT NULL, category_id INTEGER,
  payee TEXT, note TEXT, to_account_id INTEGER, link TEXT, freq TEXT NOT NULL, next_date TEXT NOT NULL, end_date TEXT, auto INTEGER DEFAULT 0, active INTEGER DEFAULT 1, day INTEGER, uid TEXT, mod INTEGER);

CREATE TABLE rent_periods (id INTEGER PRIMARY KEY, property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL, end_date TEXT, monthly_rent REAL NOT NULL, tenant TEXT, notes TEXT, uid TEXT, mod INTEGER);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT, mod INTEGER);

CREATE TABLE source_quotes (source TEXT NOT NULL, kind TEXT NOT NULL, code TEXT NOT NULL, value REAL NOT NULL, updated TEXT,
  PRIMARY KEY(source, kind, code));

CREATE TABLE sync_busy (x INTEGER);

CREATE TABLE sync_tomb (tbl TEXT NOT NULL, uid TEXT NOT NULL, mod INTEGER, PRIMARY KEY(tbl, uid));

CREATE TABLE transactions (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL, amount REAL NOT NULL,
  category_id INTEGER, payee TEXT, note TEXT, to_account_id INTEGER, link TEXT, recurring_id INTEGER, created INTEGER, import_id TEXT, fee REAL, fee_side TEXT, for_month TEXT, bank_ok INTEGER, import_id2 TEXT, to_amount REAL, nobal INTEGER, link_split TEXT, to_est INTEGER, plan_date TEXT, clr TEXT, transit INTEGER, to_date TEXT, method TEXT, tags TEXT, uid TEXT, mod INTEGER);

CREATE TABLE trash (id INTEGER PRIMARY KEY, tbl TEXT, uid TEXT, row TEXT, deleted INTEGER, why TEXT);

CREATE TABLE tx_sources (id INTEGER PRIMARY KEY, tx_uid TEXT, raw TEXT, why TEXT, created INTEGER, uid TEXT, mod INTEGER);

CREATE UNIQUE INDEX account_balances_uid ON account_balances(uid);

CREATE UNIQUE INDEX accounts_uid ON accounts(uid);

CREATE UNIQUE INDEX asset_values_uid ON asset_values(uid);

CREATE UNIQUE INDEX attachments_uid ON attachments(uid);

CREATE INDEX bal_acct ON account_balances(account_id, date);

CREATE UNIQUE INDEX bank_files_digest ON bank_files(digest);

CREATE UNIQUE INDEX bank_files_uid ON bank_files(uid);

CREATE UNIQUE INDEX bank_lines_uid ON bank_lines(uid);

CREATE UNIQUE INDEX categories_uid ON categories(uid);

CREATE UNIQUE INDEX div_links_uid ON div_links(uid);

CREATE UNIQUE INDEX import_batches_uid ON import_batches(uid);

CREATE UNIQUE INDEX inv_trades_uid ON inv_trades(uid);

CREATE UNIQUE INDEX investments_uid ON investments(uid);

CREATE INDEX journal_ref ON journal(kind, ref);

CREATE UNIQUE INDEX loan_payments_uid ON loan_payments(uid);

CREATE UNIQUE INDEX loans_uid ON loans(uid);

CREATE UNIQUE INDEX metal_holdings_uid ON metal_holdings(uid);

CREATE UNIQUE INDEX other_assets_uid ON other_assets(uid);

CREATE UNIQUE INDEX payee_rules_uid ON payee_rules(uid);

CREATE UNIQUE INDEX play_trades_uid ON play_trades(uid);

CREATE INDEX postings_acct ON postings(acct, k);

CREATE INDEX postings_jid ON postings(jid);

CREATE UNIQUE INDEX properties_uid ON properties(uid);

CREATE UNIQUE INDEX property_items_uid ON property_items(uid);

CREATE UNIQUE INDEX property_values_uid ON property_values(uid);

CREATE UNIQUE INDEX property_years_uid ON property_years(uid);

CREATE UNIQUE INDEX recurring_uid ON recurring(uid);

CREATE UNIQUE INDEX rent_periods_uid ON rent_periods(uid);

CREATE UNIQUE INDEX transactions_uid ON transactions(uid);

CREATE INDEX tx_acct ON transactions(account_id, date);

CREATE INDEX tx_cat ON transactions(category_id);

CREATE INDEX tx_date ON transactions(date);

CREATE INDEX tx_iid1 ON transactions(import_id);

CREATE INDEX tx_iid2 ON transactions(import_id2);

CREATE INDEX tx_import ON transactions(import_id);

CREATE INDEX tx_import2 ON transactions(import_id2);

CREATE UNIQUE INDEX tx_sources_uid ON tx_sources(uid);

CREATE INDEX tx_to ON transactions(to_account_id, date);

CREATE TRIGGER account_balances_sd AFTER DELETE ON account_balances WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('account_balances', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER account_balances_si AFTER INSERT ON account_balances WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE account_balances SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER account_balances_su AFTER UPDATE ON account_balances WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE account_balances SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER accounts_sd AFTER DELETE ON accounts WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('accounts', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER accounts_si AFTER INSERT ON accounts WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE accounts SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER accounts_su AFTER UPDATE ON accounts WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE accounts SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER asset_values_sd AFTER DELETE ON asset_values WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('asset_values', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER asset_values_si AFTER INSERT ON asset_values WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE asset_values SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER asset_values_su AFTER UPDATE ON asset_values WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE asset_values SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER attachments_sd AFTER DELETE ON attachments WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('attachments', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER attachments_si AFTER INSERT ON attachments WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE attachments SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER attachments_su AFTER UPDATE ON attachments WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE attachments SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER bank_files_sd AFTER DELETE ON bank_files WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('bank_files', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER bank_files_si AFTER INSERT ON bank_files WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE bank_files SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER bank_files_su AFTER UPDATE ON bank_files WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE bank_files SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER bank_lines_sd AFTER DELETE ON bank_lines WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('bank_lines', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER bank_lines_si AFTER INSERT ON bank_lines WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE bank_lines SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER bank_lines_su AFTER UPDATE ON bank_lines WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE bank_lines SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER categories_sd AFTER DELETE ON categories WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('categories', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER categories_si AFTER INSERT ON categories WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE categories SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER categories_su AFTER UPDATE ON categories WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE categories SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER div_links_sd AFTER DELETE ON div_links WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('div_links', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER div_links_si AFTER INSERT ON div_links WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE div_links SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER div_links_su AFTER UPDATE ON div_links WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE div_links SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER import_batches_sd AFTER DELETE ON import_batches WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('import_batches', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER import_batches_si AFTER INSERT ON import_batches WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE import_batches SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER import_batches_su AFTER UPDATE ON import_batches WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE import_batches SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER inv_trades_sd AFTER DELETE ON inv_trades WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('inv_trades', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER inv_trades_si AFTER INSERT ON inv_trades WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE inv_trades SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER inv_trades_su AFTER UPDATE ON inv_trades WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE inv_trades SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER investments_sd AFTER DELETE ON investments WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('investments', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER investments_si AFTER INSERT ON investments WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE investments SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER investments_su AFTER UPDATE ON investments WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE investments SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER journal_balanced BEFORE UPDATE OF sealed ON journal WHEN NEW.sealed=1 AND EXISTS (SELECT 1 FROM postings WHERE jid=NEW.id AND amt IS NOT NULL GROUP BY cur HAVING SUM(amt)<>0) BEGIN SELECT RAISE(ABORT, 'Journal entry does not balance'); END;

CREATE TRIGGER journal_gone AFTER DELETE ON journal BEGIN DELETE FROM postings WHERE jid=OLD.id; END;

CREATE TRIGGER journal_unseal BEFORE UPDATE OF sealed ON journal WHEN OLD.sealed=1 AND NEW.sealed=0 BEGIN SELECT RAISE(ABORT, 'A sealed journal entry cannot be reopened'); END;

CREATE TRIGGER loan_payments_sd AFTER DELETE ON loan_payments WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('loan_payments', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER loan_payments_si AFTER INSERT ON loan_payments WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE loan_payments SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER loan_payments_su AFTER UPDATE ON loan_payments WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE loan_payments SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER loans_sd AFTER DELETE ON loans WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('loans', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER loans_si AFTER INSERT ON loans WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE loans SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER loans_su AFTER UPDATE ON loans WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE loans SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER metal_holdings_sd AFTER DELETE ON metal_holdings WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('metal_holdings', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER metal_holdings_si AFTER INSERT ON metal_holdings WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE metal_holdings SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER metal_holdings_su AFTER UPDATE ON metal_holdings WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE metal_holdings SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER other_assets_sd AFTER DELETE ON other_assets WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('other_assets', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER other_assets_si AFTER INSERT ON other_assets WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE other_assets SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER other_assets_su AFTER UPDATE ON other_assets WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE other_assets SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER payee_rules_sd AFTER DELETE ON payee_rules WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('payee_rules', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER payee_rules_si AFTER INSERT ON payee_rules WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE payee_rules SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER payee_rules_su AFTER UPDATE ON payee_rules WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE payee_rules SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER play_trades_sd AFTER DELETE ON play_trades WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('play_trades', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER play_trades_si AFTER INSERT ON play_trades WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE play_trades SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER play_trades_su AFTER UPDATE ON play_trades WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE play_trades SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER postings_sealed_delete BEFORE DELETE ON postings WHEN (SELECT sealed FROM journal WHERE id=OLD.jid)=1 BEGIN SELECT RAISE(ABORT, 'A sealed journal entry cannot be changed'); END;

CREATE TRIGGER postings_sealed_insert BEFORE INSERT ON postings WHEN (SELECT sealed FROM journal WHERE id=NEW.jid)=1 BEGIN SELECT RAISE(ABORT, 'A sealed journal entry cannot be changed'); END;

CREATE TRIGGER postings_sealed_update BEFORE UPDATE ON postings WHEN (SELECT sealed FROM journal WHERE id=OLD.jid)=1 BEGIN SELECT RAISE(ABORT, 'A sealed journal entry cannot be changed'); END;

CREATE TRIGGER properties_sd AFTER DELETE ON properties WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('properties', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER properties_si AFTER INSERT ON properties WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE properties SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER properties_su AFTER UPDATE ON properties WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE properties SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER property_items_sd AFTER DELETE ON property_items WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('property_items', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER property_items_si AFTER INSERT ON property_items WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE property_items SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER property_items_su AFTER UPDATE ON property_items WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE property_items SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER property_values_sd AFTER DELETE ON property_values WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('property_values', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER property_values_si AFTER INSERT ON property_values WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE property_values SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER property_values_su AFTER UPDATE ON property_values WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE property_values SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER property_years_sd AFTER DELETE ON property_years WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('property_years', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER property_years_si AFTER INSERT ON property_years WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE property_years SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER property_years_su AFTER UPDATE ON property_years WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE property_years SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER recurring_sd AFTER DELETE ON recurring WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('recurring', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER recurring_si AFTER INSERT ON recurring WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE recurring SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER recurring_su AFTER UPDATE ON recurring WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE recurring SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER rent_periods_sd AFTER DELETE ON rent_periods WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('rent_periods', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER rent_periods_si AFTER INSERT ON rent_periods WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE rent_periods SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER rent_periods_su AFTER UPDATE ON rent_periods WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE rent_periods SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER settings_si AFTER INSERT ON settings WHEN NEW.mod IS NULL BEGIN UPDATE settings SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE key = NEW.key; END;

CREATE TRIGGER settings_su AFTER UPDATE ON settings WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE settings SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE key = NEW.key; END;

CREATE TRIGGER transactions_sd AFTER DELETE ON transactions WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('transactions', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER transactions_si AFTER INSERT ON transactions WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE transactions SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER transactions_su AFTER UPDATE ON transactions WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE transactions SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER tx_bankid2_insert BEFORE INSERT ON transactions WHEN NOT EXISTS (SELECT 1 FROM sync_busy) AND (((NEW.import_id LIKE 'ref:%' OR NEW.import_id LIKE 'f:%') AND EXISTS (SELECT 1 FROM transactions o WHERE ((o.import_id=NEW.import_id AND o.account_id=NEW.account_id) OR (o.import_id2=NEW.import_id AND (CASE o.kind WHEN 'transfer' THEN o.to_account_id ELSE o.account_id END)=NEW.account_id)))) OR ((NEW.import_id2 LIKE 'ref:%' OR NEW.import_id2 LIKE 'f:%') AND EXISTS (SELECT 1 FROM transactions o WHERE ((o.import_id=NEW.import_id2 AND o.account_id=(CASE NEW.kind WHEN 'transfer' THEN NEW.to_account_id ELSE NEW.account_id END)) OR (o.import_id2=NEW.import_id2 AND (CASE o.kind WHEN 'transfer' THEN o.to_account_id ELSE o.account_id END)=(CASE NEW.kind WHEN 'transfer' THEN NEW.to_account_id ELSE NEW.account_id END)))))) BEGIN SELECT RAISE(ABORT, 'This bank line is already in the app (the same bank id).'); END;

CREATE TRIGGER tx_bankid2_update BEFORE UPDATE OF import_id, import_id2, account_id, to_account_id ON transactions WHEN NOT EXISTS (SELECT 1 FROM sync_busy) AND (((NEW.import_id IS NOT OLD.import_id OR NEW.account_id IS NOT OLD.account_id) AND (NEW.import_id LIKE 'ref:%' OR NEW.import_id LIKE 'f:%') AND EXISTS (SELECT 1 FROM transactions o WHERE ((o.import_id=NEW.import_id AND o.account_id=NEW.account_id) OR (o.import_id2=NEW.import_id AND (CASE o.kind WHEN 'transfer' THEN o.to_account_id ELSE o.account_id END)=NEW.account_id)) AND o.id<>NEW.id)) OR ((NEW.import_id2 IS NOT OLD.import_id2 OR NEW.to_account_id IS NOT OLD.to_account_id OR NEW.account_id IS NOT OLD.account_id) AND (NEW.import_id2 LIKE 'ref:%' OR NEW.import_id2 LIKE 'f:%') AND EXISTS (SELECT 1 FROM transactions o WHERE ((o.import_id=NEW.import_id2 AND o.account_id=(CASE NEW.kind WHEN 'transfer' THEN NEW.to_account_id ELSE NEW.account_id END)) OR (o.import_id2=NEW.import_id2 AND (CASE o.kind WHEN 'transfer' THEN o.to_account_id ELSE o.account_id END)=(CASE NEW.kind WHEN 'transfer' THEN NEW.to_account_id ELSE NEW.account_id END))) AND o.id<>NEW.id))) BEGIN SELECT RAISE(ABORT, 'This bank line is already in the app (the same bank id).'); END;

CREATE TRIGGER tx_lock_d BEFORE DELETE ON transactions WHEN NOT EXISTS (SELECT 1 FROM sync_busy) AND NOT EXISTS (SELECT 1 FROM lock_off) AND (OLD.clr = 'r' OR EXISTS (SELECT 1 FROM accounts WHERE sealed=1 AND id IN (OLD.account_id, OLD.to_account_id)) OR EXISTS (SELECT 1 FROM accounts WHERE archived_to IS NOT NULL AND id IN (OLD.account_id, OLD.to_account_id) AND OLD.date <= archived_to))
    BEGIN SELECT RAISE(ABORT, 'locked entry'); END;

CREATE TRIGGER tx_lock_i BEFORE INSERT ON transactions WHEN NOT EXISTS (SELECT 1 FROM sync_busy) AND NOT EXISTS (SELECT 1 FROM lock_off) AND (EXISTS (SELECT 1 FROM accounts WHERE sealed=1 AND id IN (NEW.account_id, coalesce(NEW.to_account_id,0))) OR EXISTS (SELECT 1 FROM accounts WHERE archived_to IS NOT NULL AND id IN (NEW.account_id, coalesce(NEW.to_account_id,0)) AND NEW.date <= archived_to))
    BEGIN SELECT RAISE(ABORT, 'locked entry'); END;

CREATE TRIGGER tx_lock_u BEFORE UPDATE ON transactions WHEN NOT EXISTS (SELECT 1 FROM sync_busy) AND NOT EXISTS (SELECT 1 FROM lock_off) AND (((OLD.clr = 'r' OR EXISTS (SELECT 1 FROM accounts WHERE archived_to IS NOT NULL AND id IN (OLD.account_id, OLD.to_account_id) AND OLD.date <= archived_to)) AND (NEW.account_id IS NOT OLD.account_id OR NEW.date IS NOT OLD.date OR NEW.kind IS NOT OLD.kind OR abs(NEW.amount - OLD.amount) > 1e-7 OR NEW.to_account_id IS NOT OLD.to_account_id OR abs(coalesce(NEW.to_amount,0) - coalesce(OLD.to_amount,0)) > 1e-7 OR NEW.to_date IS NOT OLD.to_date OR coalesce(NEW.nobal,0) <> coalesce(OLD.nobal,0) OR NEW.transit IS NOT OLD.transit OR NEW.to_est IS NOT OLD.to_est OR coalesce(NEW.fee,0) <> coalesce(OLD.fee,0)))
    OR (EXISTS (SELECT 1 FROM accounts WHERE sealed=1 AND id IN (OLD.account_id, OLD.to_account_id)) OR EXISTS (SELECT 1 FROM accounts WHERE sealed=1 AND id IN (NEW.account_id, NEW.to_account_id))) AND ((NEW.account_id IS NOT OLD.account_id OR NEW.date IS NOT OLD.date OR NEW.kind IS NOT OLD.kind OR abs(NEW.amount - OLD.amount) > 1e-7 OR NEW.to_account_id IS NOT OLD.to_account_id OR abs(coalesce(NEW.to_amount,0) - coalesce(OLD.to_amount,0)) > 1e-7 OR NEW.to_date IS NOT OLD.to_date OR coalesce(NEW.nobal,0) <> coalesce(OLD.nobal,0) OR NEW.transit IS NOT OLD.transit OR NEW.to_est IS NOT OLD.to_est OR coalesce(NEW.fee,0) <> coalesce(OLD.fee,0)) OR NEW.category_id IS NOT OLD.category_id OR NEW.payee IS NOT OLD.payee OR NEW.note IS NOT OLD.note OR NEW.link IS NOT OLD.link OR NEW.clr IS NOT OLD.clr))
    BEGIN SELECT RAISE(ABORT, 'locked entry'); END;

CREATE TRIGGER tx_ok_insert BEFORE INSERT ON transactions WHEN (NEW.kind NOT IN ('in','out','transfer') OR NEW.amount IS NULL OR NEW.amount<0 OR NOT EXISTS (SELECT 1 FROM accounts WHERE id=NEW.account_id) OR (NEW.kind='transfer' AND (NEW.to_account_id IS NULL OR NEW.to_account_id=NEW.account_id OR NOT EXISTS (SELECT 1 FROM accounts WHERE id=NEW.to_account_id)))) BEGIN SELECT RAISE(ABORT, 'This transaction is not valid (kind, amount or accounts).'); END;

CREATE TRIGGER tx_ok_update BEFORE UPDATE ON transactions WHEN (NEW.kind NOT IN ('in','out','transfer') OR NEW.amount IS NULL OR NEW.amount<0 OR NOT EXISTS (SELECT 1 FROM accounts WHERE id=NEW.account_id) OR (NEW.kind='transfer' AND (NEW.to_account_id IS NULL OR NEW.to_account_id=NEW.account_id OR NOT EXISTS (SELECT 1 FROM accounts WHERE id=NEW.to_account_id)))) AND NOT (OLD.kind NOT IN ('in','out','transfer') OR OLD.amount IS NULL OR OLD.amount<0 OR NOT EXISTS (SELECT 1 FROM accounts WHERE id=OLD.account_id) OR (OLD.kind='transfer' AND (OLD.to_account_id IS NULL OR OLD.to_account_id=OLD.account_id OR NOT EXISTS (SELECT 1 FROM accounts WHERE id=OLD.to_account_id)))) BEGIN SELECT RAISE(ABORT, 'This change would make the transaction not valid (kind, amount or accounts).'); END;

CREATE TRIGGER tx_sources_sd AFTER DELETE ON tx_sources WHEN NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('tx_sources', OLD.uid, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;

CREATE TRIGGER tx_sources_si AFTER INSERT ON tx_sources WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE tx_sources SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER tx_sources_su AFTER UPDATE ON tx_sources WHEN NEW.mod IS OLD.mod AND NOT EXISTS (SELECT 1 FROM sync_busy) BEGIN UPDATE tx_sources SET mod = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE rowid = NEW.rowid; END;

CREATE TRIGGER tx_trash AFTER DELETE ON transactions WHEN NOT EXISTS (SELECT 1 FROM sync_busy) AND NOT EXISTS (SELECT 1 FROM settings WHERE key='trash_off' AND value='1')
    BEGIN INSERT INTO trash(tbl, uid, row, deleted) VALUES ('transactions', OLD.uid, json_object('id', OLD.id, 'account_id', OLD.account_id, 'date', OLD.date, 'kind', OLD.kind, 'amount', OLD.amount, 'category_id', OLD.category_id, 'payee', OLD.payee, 'note', OLD.note, 'to_account_id', OLD.to_account_id, 'link', OLD.link, 'recurring_id', OLD.recurring_id, 'created', OLD.created, 'import_id', OLD.import_id, 'fee', OLD.fee, 'fee_side', OLD.fee_side, 'for_month', OLD.for_month, 'bank_ok', OLD.bank_ok, 'import_id2', OLD.import_id2, 'to_amount', OLD.to_amount, 'nobal', OLD.nobal, 'link_split', OLD.link_split, 'to_est', OLD.to_est, 'plan_date', OLD.plan_date, 'clr', OLD.clr, 'transit', OLD.transit, 'to_date', OLD.to_date, 'method', OLD.method, 'tags', OLD.tags, 'uid', OLD.uid, 'mod', OLD.mod), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)); END;
