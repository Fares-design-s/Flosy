'use client';
import { useState } from 'react';
import type { Data } from '@/lib/useData';
import { correctWalletBalance, saveExpense, setMeta } from '@/lib/actions';
import { fmt, parseAmount, todayISO } from '@/lib/money';
import { Button, Card, Icon, inputCls, Sheet } from './ui';
import { toast } from './Toast';

const parseBal = (t: string): number | null => {
  if (t.trim() === '') return null;
  if (/^\s*[0٠]+([.٫][0٠]*)?\s*$/.test(t)) return 0;
  const p = parseAmount(t);
  return p > 0 ? p : null;
};
const daysSince = (iso: string) => Math.floor((Date.now() - new Date(iso + 'T00:00:00').getTime()) / 864e5);

/** "فلوسك الفعلية كام؟": compares what Flosy thinks with the real balance, so forgotten entries show up fast. */
export function ReconcileCard({ data }: { data: Data }) {
  const [open, setOpen] = useState(false);
  const last = data.device.lastReconcile as string | undefined;
  const age = last ? daysSince(last) : null;
  const stale = age === null || age >= 7;
  return (
    <>
      <Card title="طابق رصيدك">
        <p className="text-sm text-mute -mt-1">
          {stale
            ? `${age === null ? 'لسه ماطابقتش رصيدك.' : `آخر مطابقة من ${age} يوم.`} افتح محفظتك الحقيقية وقارن، وهتعرف لو نسيت تسجّل حاجة.`
            : age === 0 ? 'طابقت رصيدك النهارده.' : `آخر مطابقة من ${age} ${age === 1 ? 'يوم' : 'أيام'}.`}
        </p>
        <Button variant={stale ? 'primary' : 'soft'} onClick={() => setOpen(true)}><Icon name="check" size={18} />طابق دلوقتي</Button>
      </Card>
      <ReconcileSheet data={data} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function ReconcileSheet({ data, open, onClose }: { data: Data; open: boolean; onClose: () => void }) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const [catId, setCatId] = useState('cat-unlogged');
  const rows = data.activeWallets.map((w) => {
    const app = data.walletBalance(w);
    const typed = parseBal(vals[w.id] ?? '');
    return { w, app, typed, diff: typed === null ? 0 : typed - app };
  });
  const changed = rows.filter((r) => r.typed !== null && r.diff !== 0);
  const missing = rows.filter((r) => r.diff < 0);
  const close = () => { setVals({}); onClose(); };

  const finish = async (asExpense: boolean) => {
    for (const r of changed) {
      if (r.diff < 0 && asExpense) {
        const cat = data.catById.get(catId);
        await saveExpense({
          amount: -r.diff, categoryId: catId, bucketId: cat?.bucketId ?? 'wants', walletId: r.w.id,
          priority: cat?.priority ?? 3, note: 'فرق مطابقة الرصيد', date: todayISO(),
        } as Parameters<typeof saveExpense>[0]);
      } else {
        await correctWalletBalance(r.w.id, r.typed!, r.app);
      }
    }
    await setMeta('lastReconcile', todayISO());
    toast(changed.length ? 'اتطابق الرصيد' : 'الرصيد مظبوط');
    close();
  };

  return (
    <Sheet open={open} onClose={close} title="طابق رصيدك">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-mute">اكتب الرصيد اللي فعلًا في كل محفظة دلوقتي (من التطبيق بتاعها أو الكاش اللي معاك). سيب الخانة فاضية لو مش عايز تطابقها.</p>
        {rows.map(({ w, app, typed, diff }) => (
          <div key={w.id} className="flex flex-col gap-1.5">
            <div className="flex justify-between text-sm"><span className="font-semibold">{w.name}</span><span className="text-mute">Flosy شايف <span className="num">{fmt(app)}</span></span></div>
            <input aria-label={`الرصيد الفعلي في ${w.name}`} inputMode="decimal" placeholder="الرصيد الفعلي" value={vals[w.id] ?? ''} onChange={(e) => setVals({ ...vals, [w.id]: e.target.value })} className={inputCls + ' num text-right'} />
            {typed !== null && (
              <div className={`text-sm ${diff === 0 ? 'text-accent' : diff < 0 ? 'text-danger' : 'text-soft'}`}>
                {diff === 0 ? 'مظبوط ✓' : diff < 0 ? <>فيه <b className="num">{fmt(-diff)}</b> ج.م اتصرفوا ومش متسجلين</> : <>معاك <b className="num">{fmt(diff)}</b> ج.م زيادة عن اللي في Flosy</>}
              </div>
            )}
          </div>
        ))}
        {missing.length > 0 && (
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-mute">الفرق الناقص يتسجّل كمصروف في تصنيف:</span>
            <select value={catId} onChange={(e) => setCatId(e.target.value)} className={inputCls}>
              {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <div className="flex flex-col gap-2">
          {missing.length > 0 && <Button variant="primary" onClick={() => finish(true)}>سجّل الناقص كمصروف وطابق</Button>}
          <Button variant={missing.length ? 'soft' : 'primary'} onClick={() => finish(false)}>{changed.length ? (missing.length ? 'صحّح الرصيد بس (من غير مصروف)' : 'صحّح الرصيد') : 'خلصت'}</Button>
        </div>
        {missing.length > 0 && <p className="text-xs text-mute">تسجيل الفرق كمصروف بيخصمه من الحصة ويدخل في التقارير. تصحيح الرصيد بس بيعدّل الرصيد من غير ما يأثر على الحصص.</p>}
      </div>
    </Sheet>
  );
}
