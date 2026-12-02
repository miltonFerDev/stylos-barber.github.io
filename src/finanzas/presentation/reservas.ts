import type { AnnulFundCommand, CreateFundCommand, MoveFundCommand } from '../application/reserve-funds-service';
import { minorToMoney } from '../domain/closings';
import { fundBalance } from '../domain/reserve-funds';
import type { Currency, Money } from '../domain/types';
import { commandContext, resolveActor } from './auth';
import type { FinanzasContainer } from './container';
import { json } from './http';

function statusFor(errorCode: string): number {
  return errorCode === 'PERMISSION_DENIED' ? 403 : 400;
}

function parseMoney(b: Record<string, unknown>): Money {
  const currency: Currency = b.currency === 'USD' ? 'USD' : 'ARS';
  return { amount: String(b.amount ?? ''), currency };
}

/**
 * Lista los fondos de previsión (con su saldo) y las cuentas PROPIAS para
 * crear/apartar. La autorización es VIEW_BALANCES (lectura de saldos).
 */
export async function handleReservas(container: FinanzasContainer, token: string | null): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const authorized = await container.authorize(ctx, 'VIEW_BALANCES');
  if (!authorized.ok) return json(403, { error: authorized.error.code });

  const [funds, movements, accounts] = await Promise.all([
    container.reserveFundsRepo.findAll(),
    container.reserveFundMovementsRepo.findAll(),
    container.masters.findAll('ACCOUNT'),
  ]);

  const accountName = new Map(
    accounts.filter((m) => m.entityType === 'ACCOUNT').map((m) => [m.id, m.name])
  );
  const propias = accounts.filter(
    (m) => m.entityType === 'ACCOUNT' && m.ownership === 'PROPIA' && m.isAvailable
  );

  const movementsByFund = new Map<string, typeof movements>();
  for (const m of movements) {
    const list = movementsByFund.get(m.fundId) ?? [];
    list.push(m);
    movementsByFund.set(m.fundId, list);
  }

  const lines = funds.map((fund) => {
    const balanceMinor = fundBalance(movementsByFund.get(fund.id) ?? []);
    return {
      id: fund.id,
      name: fund.name,
      accountId: fund.accountId,
      accountName: accountName.get(fund.accountId) ?? fund.accountId,
      currency: fund.currency,
      status: fund.status,
      balance: minorToMoney(balanceMinor, fund.currency),
    };
  });

  return json(200, { funds: lines, accounts: propias });
}

export async function handleCrearFondo(
  container: FinanzasContainer,
  token: string | null,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const command: CreateFundCommand = {
    name: String(b.name ?? ''),
    accountId: String(b.accountId ?? ''),
    currency: b.currency === 'USD' ? 'USD' : 'ARS',
  };

  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.reserveFunds.createFund(ctx, command);

  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(201, { fund: result.value });
}

export async function handleIngresar(
  container: FinanzasContainer,
  token: string | null,
  fundId: string,
  body: unknown
): Promise<Response> {
  return move(container, token, fundId, body, 'deposit');
}

export async function handleExtraer(
  container: FinanzasContainer,
  token: string | null,
  fundId: string,
  body: unknown
): Promise<Response> {
  return move(container, token, fundId, body, 'withdraw');
}

async function move(
  container: FinanzasContainer,
  token: string | null,
  fundId: string,
  body: unknown,
  kind: 'deposit' | 'withdraw'
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const command: MoveFundCommand = {
    fundId,
    amount: parseMoney(b),
    effectiveDate: String(b.effectiveDate ?? ''),
  };

  const ctx = commandContext(userId, crypto.randomUUID());
  const result =
    kind === 'deposit'
      ? await container.reserveFunds.deposit(ctx, command)
      : await container.reserveFunds.withdraw(ctx, command);

  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(201, { fund: result.value });
}

export async function handleAnular(
  container: FinanzasContainer,
  token: string | null,
  fundId: string,
  _body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const command: AnnulFundCommand = { fundId };
  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.reserveFunds.annul(ctx, command);

  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(200, { fund: result.value });
}
