import { minorToMoney } from '../domain/closings';
import { isPeriodOpen } from '../domain/periods';
import { commandContext, resolveActor } from './auth';
import type { FinanzasContainer } from './container';
import { json } from './http';

/** Estado de resultados por período (monto formateado para la UI). */
export async function handleResultado(
  container: FinanzasContainer,
  token: string | null,
  periodId: string | null
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const periods = await container.periods.findAll();
  const open = periods.filter(isPeriodOpen);
  const target = periodId || open[0]?.id || periods[0]?.id || null;

  let statement = null;
  if (target) {
    const result = await container.reports.incomeStatement(ctx, { periodId: target });
    if (!result.ok) {
      const status = result.error.code === 'PERMISSION_DENIED' ? 403 : 500;
      return json(status, { error: result.error.code, message: result.error.message });
    }
    const s = result.value;
    statement = {
      periodId: s.periodId,
      currency: s.currency,
      totalIncome: minorToMoney(s.totalIncomeMinor, s.currency),
      totalExpense: minorToMoney(s.totalExpenseMinor, s.currency),
      net: minorToMoney(s.netResultMinor, s.currency),
      lines: s.lines.map((l) => ({
        code: l.code,
        name: l.name,
        nature: l.nature,
        net: minorToMoney(l.netMinor, s.currency),
      })),
    };
  }

  return json(200, { periods, statement });
}
