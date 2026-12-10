import type { SupabaseClient } from '@supabase/supabase-js';
import type { AccountingPeriodRepository } from '../application/journal-service';
import { JournalService } from '../application/journal-service';
import { AttachmentsService, type AttachmentRepository } from '../application/attachments-service';
import { ClosingsService, type ReconciliationRepository } from '../application/closings-service';
import { CommissionsService, type CommissionRepository } from '../application/commissions-service';
import { DepreciationService } from '../application/depreciation-service';
import { ExternalSettlementsService, type ExternalSettlementRepository } from '../application/external-settlements-service';
import { ForecastService } from '../application/forecast-service';
import { IncomesService, type IncomeRecordRepository } from '../application/incomes-service';
import { InvestmentsService, type InvestmentRepository } from '../application/investments-service';
import type { CapexConfig } from '../domain/depreciation';
import type { MasterRepository } from '../application/master-data-service';
import { ObligationsService } from '../application/obligations-service';
import { OpeningService } from '../application/opening-service';
import { PaymentsService, type PaymentRepository } from '../application/payments-service';
import { PeriodsService } from '../application/periods-service';
import { PermissionService, type Authorizer, type RoleRepository } from '../application/permission-service';
import { ReportsService } from '../application/reports-service';
import { TransfersService, type TransferRepository } from '../application/transfers-service';
import { RecaudacionesService, type RecaudacionRepository } from '../application/recaudaciones-service';
import { TarjetasService, type TarjetaRepository } from '../application/tarjetas-service';
import { ReserveFundsService, type ReserveFundRepository, type ReserveFundMovementRepository } from '../application/reserve-funds-service';
import { createServerSupabaseClient } from '../repositories/supabase-server';
import {
  SupabaseAccountMovementRepository,
  SupabaseAccountingPeriodRepository,
  SupabasePeriodRepository,
  SupabaseAttachmentRepository,
  SupabaseAuditQueryRepository,
  SupabaseAuditRecorder,
  SupabaseDailyClosingRepository,
  SupabaseJournalEntryQueryRepository,
  SupabaseJournalEntryRepository,
  SupabaseMasterRepository,
  SupabaseObligationRepository,
  SupabasePaymentApplicationRepository,
  SupabasePaymentRepository,
  SupabaseReconciliationRepository,
  SupabaseInvestmentRepository,
  SupabaseExternalSettlementRepository,
  SupabaseForecastAccountRepository,
  SupabaseForecastIncomeRepository,
  SupabaseForecastObligationRepository,
  SupabaseForecastReconciliationRepository,
  SupabaseForecastSettingsRepository,
  SupabaseInvestmentEvaluationRepository,
  SupabaseRoleRepository,
  SupabaseTransferRepository,
  SupabaseReserveFundRepository,
  SupabaseReserveFundMovementRepository,
  SupabaseRecaudacionRepository,
  SupabaseTarjetaRepository,
  SupabaseIncomeRecordRepository,
  SupabaseIncomeDistributionRepository,
  SupabaseCommissionRepository,
  SupabaseAppSettingsRepository,
  type AppSettingsRepository,
} from '../repositories/supabase-repositories';
import { ArqueosService } from '../evidencia/application/arqueos-service';
import { CierresService } from '../evidencia/application/cierres-service';
import {
  EvidencePermissionService,
  type EvidenceAuthorizer,
} from '../evidencia/application/evidence-permission-service';
import type { EvidenciaAuditRepository, IntegranteRepository } from '../evidencia/repositories/evidencia-repositories';
import {
  SupabaseArqueoRepository,
  SupabaseCierreDetalleRepository,
  SupabaseCierreRepository,
  SupabaseEvidenciaAuditRepository,
  SupabaseIntegranteRepository,
} from '../evidencia/repositories/supabase-evidencia-repositories';

export type FinanzasContainer = {
  supabase: SupabaseClient;
  roles: RoleRepository;
  authorize: Authorizer;
  reports: ReportsService;
  obligations: ObligationsService;
  payments: PaymentsService;
  paymentsRepo: PaymentRepository;
  attachments: AttachmentsService;
  attachmentsRepo: AttachmentRepository;
  closings: ClosingsService;
  reconciliationsRepo: ReconciliationRepository;
  depreciation: DepreciationService;
  settlements: ExternalSettlementsService;
  settlementsRepo: ExternalSettlementRepository;
  forecast: ForecastService;
  investments: InvestmentsService;
  investmentsRepo: InvestmentRepository;
  transfers: TransfersService;
  transfersRepo: TransferRepository;
  reserveFunds: ReserveFundsService;
  reserveFundsRepo: ReserveFundRepository;
  reserveFundMovementsRepo: ReserveFundMovementRepository;
  incomes: IncomesService;
  incomesRepo: IncomeRecordRepository;
  commissions: CommissionsService;
  commissionsRepo: CommissionRepository;
  recaudaciones: RecaudacionesService;
  recaudacionesRepo: RecaudacionRepository;
  tarjetas: TarjetasService;
  tarjetasRepo: TarjetaRepository;
  opening: OpeningService;
  appSettings: AppSettingsRepository;
  periodsService: PeriodsService;
  masters: MasterRepository;
  periods: AccountingPeriodRepository;
  evidenciaAuthorize: EvidenceAuthorizer;
  evidenciaArqueos: ArqueosService;
  evidenciaCierres: CierresService;
  evidenciaIntegrantes: IntegranteRepository;
  evidenciaAudit: EvidenciaAuditRepository;
};

/**
 * Composition root: cablea repos + servicios para un endpoint.
 * Crece por endpoint según lo que cada uno necesite (no especula).
 * `client` es inyectable para tests.
 */
export function buildContainer(client?: SupabaseClient): FinanzasContainer {
  const supabase = client ?? createServerSupabaseClient();
  const roles = new SupabaseRoleRepository(supabase);
  const permission = new PermissionService({ roles });
  const authorize: Authorizer = (ctx, action) => permission.authorize(ctx, action);

  const audit = new SupabaseAuditRecorder(supabase);

  const evidenciaPermission = new EvidencePermissionService({ roles });
  const evidenciaAuthorize: EvidenceAuthorizer = (ctx, action) => evidenciaPermission.authorize(ctx, action);
  const evidenciaIntegrantes = new SupabaseIntegranteRepository(supabase);
  const evidenciaAudit = new SupabaseEvidenciaAuditRepository(supabase);

  const evidenciaArqueos = new ArqueosService({
    arqueos: new SupabaseArqueoRepository(supabase),
    integrantes: evidenciaIntegrantes,
    audit,
    authorize: evidenciaAuthorize,
    roles,
    createId: () => crypto.randomUUID(),
  });

  const evidenciaCierres = new CierresService({
    cierres: new SupabaseCierreRepository(supabase),
    detalle: new SupabaseCierreDetalleRepository(supabase),
    integrantes: evidenciaIntegrantes,
    audit,
    authorize: evidenciaAuthorize,
    roles,
    createId: () => crypto.randomUUID(),
  });

  const masters = new SupabaseMasterRepository(supabase);
  const periods = new SupabaseAccountingPeriodRepository(supabase);
  const obligationsRepo = new SupabaseObligationRepository(supabase);
  const movements = new SupabaseAccountMovementRepository(supabase);
  const applicationsRepo = new SupabasePaymentApplicationRepository(supabase);
  const incomesRepo = new SupabaseIncomeRecordRepository(supabase);
  const commissionsRepo = new SupabaseCommissionRepository(supabase);
  const closingsRepo = new SupabaseDailyClosingRepository(supabase);
  const reserveFundsRepo = new SupabaseReserveFundRepository(supabase);
  const reserveFundMovementsRepo = new SupabaseReserveFundMovementRepository(supabase);

  const reports = new ReportsService({
    masters,
    movements,
    obligations: obligationsRepo,
    applications: applicationsRepo,
    auditHistory: new SupabaseAuditQueryRepository(supabase),
    journalEntries: new SupabaseJournalEntryQueryRepository(supabase),
    incomes: incomesRepo,
    commissions: commissionsRepo,
    closings: closingsRepo,
    funds: reserveFundsRepo,
    fundMovements: reserveFundMovementsRepo,
    authorize,
  });

  const obligations = new ObligationsService({
    obligations: obligationsRepo,
    masters,
    periods,
    authorize,
    audit,
    createId: () => crypto.randomUUID(),
  });

  const journalEntriesRepo = new SupabaseJournalEntryRepository(supabase);

  const journal = new JournalService({
    periods,
    entries: journalEntriesRepo,
    createId: () => crypto.randomUUID(),
    audit,
  });

  const attachmentsRepo = new SupabaseAttachmentRepository(supabase);
  const attachments = new AttachmentsService({
    attachments: attachmentsRepo,
    authorize,
    audit,
    createId: () => crypto.randomUUID(),
  });

  const paymentsRepo = new SupabasePaymentRepository(supabase);

  const payments = new PaymentsService({
    payments: paymentsRepo,
    applications: applicationsRepo,
    movements,
    obligations: obligationsRepo,
    masters,
    periods,
    journal,
    journalEntries: journalEntriesRepo,
    authorize,
    audit,
    createId: () => crypto.randomUUID(),
    funds: reserveFundsRepo,
    fundMovements: reserveFundMovementsRepo,
  });

  const reconciliationsRepo = new SupabaseReconciliationRepository(supabase);

  const closings = new ClosingsService({
    closings: closingsRepo,
    reconciliations: reconciliationsRepo,
    movements,
    masters,
    periods,
    journal,
    authorize,
    audit,
    createId: () => crypto.randomUUID(),
    adjustmentLedgerAccounts: { shortfall: '5.10', surplus: '4.3' },
    funds: reserveFundsRepo,
    fundMovements: reserveFundMovementsRepo,
  });

  const capex: CapexConfig = {
    threshold: { amount: '1000.00', currency: 'ARS' }, // placeholder: configurar el umbral real
    usefulLifeMonths: 60,
    residual: { amount: '0.00', currency: 'ARS' },
    capitalizeLedgerAccountId: '1.3',
    expenseLedgerAccountId: '5.11',
    accumulatedDepreciationLedgerAccountId: '1.3.9',
    depreciationExpenseLedgerAccountId: '5.9',
  };

  const investmentsRepo = new SupabaseInvestmentRepository(supabase);

  const depreciation = new DepreciationService({
    investments: investmentsRepo,
    periods,
    journal,
    entries: journalEntriesRepo,
    capex,
    audit,
    createId: () => crypto.randomUUID(),
  });

  const forecast = new ForecastService({
    accounts: new SupabaseForecastAccountRepository(supabase),
    reconciliations: new SupabaseForecastReconciliationRepository(supabase),
    incomes: new SupabaseForecastIncomeRepository(supabase),
    obligations: new SupabaseForecastObligationRepository(supabase),
    settings: new SupabaseForecastSettingsRepository(supabase),
    authorize,
    maxReconciliationAgeDays: 30,
  });

  const investments = new InvestmentsService({
    investments: investmentsRepo,
    evaluations: new SupabaseInvestmentEvaluationRepository(supabase),
    forecast,
    movements,
    masters,
    periods,
    journal,
    journalEntries: journalEntriesRepo,
    capex,
    authorize,
    audit,
    createId: () => crypto.randomUUID(),
  });

  const settlementsRepo = new SupabaseExternalSettlementRepository(supabase);
  const settlements = new ExternalSettlementsService({
    settlements: settlementsRepo,
    movements,
    masters,
    periods,
    journal,
    journalEntries: journalEntriesRepo,
    authorize,
    audit,
    createId: () => crypto.randomUUID(),
    settlementLedgerAccounts: { PRESTAMO: '2.3', CUENTA_CORRIENTE: '2.3', APORTE: '3.1' },
  });

  const transfersRepo = new SupabaseTransferRepository(supabase);
  const transfers = new TransfersService({
    transfers: transfersRepo,
    movements,
    masters,
    periods,
    journal,
    journalEntries: journalEntriesRepo,
    authorize,
    audit,
    createId: () => crypto.randomUUID(),
  });

  const reserveFunds = new ReserveFundsService({
    funds: reserveFundsRepo,
    movements: reserveFundMovementsRepo,
    masters,
    authorize,
    audit,
    createId: () => crypto.randomUUID(),
  });

  const tarjetasRepo = new SupabaseTarjetaRepository(supabase);

  const incomes = new IncomesService({
    incomes: incomesRepo,
    distributions: new SupabaseIncomeDistributionRepository(supabase),
    movements,
    masters,
    periods,
    journal,
    journalEntries: journalEntriesRepo,
    authorize,
    audit,
    createId: () => crypto.randomUUID(),
    incomeLedgerAccounts: { servicios: '4.1', productos: '4.2' },
    tarjetas: tarjetasRepo,
    tarjetasLedgerAccountId: '1.4',
    iibb: { rateBps: 250, ledgerAccountId: '1.5' },
  });

  const commissions = new CommissionsService({
    commissions: commissionsRepo,
    movements,
    masters,
    periods,
    journal,
    journalEntries: journalEntriesRepo,
    authorize,
    audit,
    createId: () => crypto.randomUUID(),
    commissionLedgerAccounts: { expense: '5.1', payable: '2.1.1' },
  });

  const recaudacionesRepo = new SupabaseRecaudacionRepository(supabase);
  const recaudaciones = new RecaudacionesService({
    recaudaciones: recaudacionesRepo,
    movements,
    masters,
    periods,
    journal,
    authorize,
    audit,
    createId: () => crypto.randomUUID(),
    recaudacionLedgerAccounts: { payable: '2.4', commission: '4.4' },
  });

  const tarjetas = new TarjetasService({
    tarjetas: tarjetasRepo,
    movements,
    masters,
    periods,
    journal,
    authorize,
    audit,
    createId: () => crypto.randomUUID(),
    tarjetasLedgerAccountId: '1.4',
    tarjetaLiquidacionAccountId: 'aaaaaaaa-0000-4000-8000-000000000007', // BaPro MILTON (cuenta de liquidación de tarjetas)
  });

  const appSettings = new SupabaseAppSettingsRepository(supabase);

  const periodsService = new PeriodsService({
    periods: new SupabasePeriodRepository(supabase),
    authorize,
    createId: () => crypto.randomUUID(),
  });

  const opening = new OpeningService({
    masters,
    movements,
    periods,
    journal,
    authorize,
    createId: () => crypto.randomUUID(),
    capitalLedgerAccountId: '3.1',
    markInitialized: () => appSettings.markInitialized(),
    audit,
  });

  return {
    supabase,
    roles,
    authorize,
    reports,
    obligations,
    payments,
    paymentsRepo,
    attachments,
    attachmentsRepo,
    closings,
    reconciliationsRepo,
    depreciation,
    settlements,
    settlementsRepo,
    forecast,
    investments,
    investmentsRepo,
    transfers,
    transfersRepo,
    reserveFunds,
    reserveFundsRepo,
    reserveFundMovementsRepo,
    incomes,
    incomesRepo,
    commissions,
    commissionsRepo,
    recaudaciones,
    recaudacionesRepo,
    tarjetas,
    tarjetasRepo,
    opening,
    appSettings,
    periodsService,
    masters,
    periods,
    evidenciaAuthorize,
    evidenciaArqueos,
    evidenciaCierres,
    evidenciaIntegrantes,
    evidenciaAudit,
  };
}
