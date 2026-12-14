import Dexie from 'dexie';
import { db, SYNCED } from './db';

type Row = Record<string, unknown>;
type Data = Record<string, Row[]>;

/** Small stable hash so the same old row gets the same new id on every device. */
function h(s: string) {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); }
  return (x >>> 0).toString(36);
}

const SEED_CATS: Record<string, string> = {
  'إيجار': 'rent', 'أكل وبقالة': 'food', 'فواتير ونت': 'bills', 'مواصلات': 'transport', 'علاج': 'health', 'أقساط': 'installments',
  'خروجات': 'outings', 'توصيل أكل': 'delivery', 'لبس': 'clothes', 'اشتراكات': 'subs', 'هدايا': 'gifts', 'تعليم': 'education',
  'ترفيه وتسوق': 'shopping', 'استثمار': 'invest', 'طوارئ': 'emergency',
};

/**
 * Version 1 used auto-numbered ids. Give every row a string id that is the same on every
 * device holding the same data (e.g. a backup restored on a phone), and fix the references.
 */
export function convertV1(d: Data): Data {
  const map: Record<string, Map<unknown, string>> = {};
  const idFor = (tbl: string, r: Row) => {
    if (tbl === 'categories' && SEED_CATS[r.name as string]) return 'cat-' + SEED_CATS[r.name as string];
    return `${tbl.slice(0, 3)}-${r.id}-${h(String(r.createdAt ?? r.addedAt ?? r.name ?? ''))}`;
  };
  for (const tbl of ['wallets', 'incomes', 'allocations', 'expenses', 'categories', 'transfers', 'moves', 'goals', 'deposits', 'wishes']) {
    map[tbl] = new Map((d[tbl] ?? []).map((r) => [r.id, idFor(tbl, r)]));
  }
  const ref = (tbl: string, v: unknown) => (v === undefined || v === null ? undefined : map[tbl].get(v) ?? String(v));
  const out: Data = {};
  for (const tbl of SYNCED) {
    out[tbl] = (d[tbl] ?? []).map((r) => {
      const n: Row = { ...r };
      if (tbl !== 'buckets' && tbl !== 'settings') n.id = map[tbl].get(r.id);
      if ((tbl === 'wallets' || tbl === 'categories') && n.createdAt === undefined) n.createdAt = Number(r.id) || 0;
      if ('walletId' in r) n.walletId = ref('wallets', r.walletId);
      if ('incomeId' in r) n.incomeId = ref('incomes', r.incomeId);
      if ('categoryId' in r) n.categoryId = ref('categories', r.categoryId);
      if ('fromWallet' in r) n.fromWallet = ref('wallets', r.fromWallet);
      if ('toWallet' in r) n.toWallet = ref('wallets', r.toWallet);
      if ('goalId' in r) n.goalId = ref('goals', r.goalId);
      return n;
    });
  }
  // PIN and last-backup date belong to the device now, not to synced settings.
  out.settings = out.settings.filter((s) => s.key !== 'pinHash' && s.key !== 'lastBackup');
  return out;
}

export function convertBackup(parsed: { version?: number; data: Data }): Data {
  return (parsed.version ?? 1) < 2 ? convertV1(parsed.data) : parsed.data;
}

/** Move data from the version-1 database (numbered ids) into the new one, once. */
export async function migrateOldDb() {
  if (await db.meta.get('migratedV1')) return;
  const names = await Dexie.getDatabaseNames().catch(() => [] as string[]);
  if (!names.includes('mizan')) { await db.meta.put({ key: 'migratedV1', value: 'none' }); return; }
  const old = new Dexie('mizan');
  await old.open();
  const data: Data = {};
  for (const t of old.tables) data[t.name] = (await t.toArray()) as Row[];
  old.close();
  const pin = data.settings?.find((s) => s.key === 'pinHash')?.value;
  const lastBackup = data.settings?.find((s) => s.key === 'lastBackup')?.value;
  const v2 = convertV1(data);
  await db.transaction('rw', db.tables, async () => {
    if ((await db.settings.count()) === 0) {
      for (const t of SYNCED) if (v2[t]?.length) await db.table(t).bulkAdd(v2[t]);
    }
    if (pin) await db.meta.put({ key: 'pinHash', value: pin });
    if (lastBackup) await db.meta.put({ key: 'lastBackup', value: lastBackup });
    await db.meta.put({ key: 'migratedV1', value: new Date().toISOString() });
  });
  // The old database is kept as-is in case anything needs to be recovered.
}
