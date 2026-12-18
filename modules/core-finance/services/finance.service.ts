import { PrismaClient, Prisma } from '@prisma/client';
import { toCanonicalRial } from '../domain/amount-unit';
import { CreateVoucherInput, JournalVoucherDTO } from '../domain/types';
import { AccountNotFoundError, UnbalancedVoucherError, ZeroAmountEntryError, InvalidEntrySideError, DuplicateVoucherError, DomainError, VoucherIdempotencyConflictError } from '../domain/errors';
import { FinanceMapper } from '../infrastructure/mappers';

export class FinanceService {
  constructor(private readonly prisma: PrismaClient) {}

  async createVoucher(input: CreateVoucherInput, shopId: string, userId: string): Promise<JournalVoucherDTO> {
    const { entries, date, description, reference } = input;
    const sourceFields = [input.sourceType, input.sourceId, input.sourceEventId, input.idempotencyKey];
    const hasSourceMetadata = sourceFields.some(value => value !== undefined);
    if (hasSourceMetadata && sourceFields.some(value => typeof value !== 'string' || value.trim().length === 0)) {
      throw new DomainError('Source type, source id, source event id, and idempotency key must be provided together.', 'INVALID_VOUCHER_SOURCE');
    }
    if (sourceFields.some(value => typeof value === 'string' && value.trim() !== value)) {
      throw new DomainError('Voucher source identifiers must not contain surrounding whitespace.', 'INVALID_VOUCHER_SOURCE');
    }
    if (!Number.isFinite(date.getTime())) {
      throw new DomainError('A valid voucher date is required.', 'INVALID_VOUCHER_DATE');
    }

    if (entries.length < 2) {
      throw new RangeError('A journal voucher must contain at least two entries');
    }

    let totalDebit = new Prisma.Decimal(0);
    let totalCredit = new Prisma.Decimal(0);

    for (const entry of entries) {
      if (entry.debit === 0 && entry.credit === 0) {
        throw new ZeroAmountEntryError();
      }
      // قاعده‌ی حسابداری دوطرفه: هر ردیف فقط یک سمت (بدهکار XOR بستانکار)
      if (entry.debit > 0 && entry.credit > 0) {
        throw new InvalidEntrySideError();
      }
      if (!Number.isSafeInteger(entry.debit) || !Number.isSafeInteger(entry.credit) ||
          entry.debit < 0 || entry.credit < 0) {
        throw new RangeError('Journal amounts must be non-negative safe integers');
      }
      totalDebit = totalDebit.plus(entry.debit);
      totalCredit = totalCredit.plus(entry.credit);
    }

    if (!totalDebit.equals(totalCredit)) {
      throw new UnbalancedVoucherError(totalDebit.toNumber(), totalCredit.toNumber());
    }

    if (hasSourceMetadata) {
      const existing = await this.prisma.journalVoucher.findFirst({
        where: { shopId, idempotencyKey: input.idempotencyKey },
        include: { entries: { include: { account: { select: { code: true } } } } },
      });
      if (existing) {
        this.assertSameSourceVoucher(existing, input);
        return FinanceMapper.toVoucherDTO(existing);
      }
    }

    const voucher = await this.prisma.$transaction(async (tx) => {
      // Fix: پسوند تصادفی برای کاهش تصادم در ثبت همزمان
      // (تصادم باقی‌مانده توسط قید unique دیتابیس گرفته و به‌صورت typed گزارش می‌شود)
      const voucherNo = `JV-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      
      const accountCodes = [...new Set(entries.map(e => e.accountCode))];
      // اسکوپ مستأجری: کدینگ حساب‌ها per-shop است (@@unique([shopId, code]))
      const accounts = await tx.chartOfAccount.findMany({
        where: { code: { in: accountCodes }, shopId, isActive: true, allowPosting: true, archivedAt: null }
      });

      if (accounts.length !== accountCodes.length) {
        const foundCodes = new Set(accounts.map(a => a.code));
        const missingCode = accountCodes.find(code => !foundCodes.has(code));
        throw new AccountNotFoundError(missingCode || 'UNKNOWN');
      }

      const accountMap = new Map(accounts.map(a => [a.code, a.id] as const));

      const createdVoucher = await tx.journalVoucher.create({
        data: {
          voucherNo,
          shopId,
          date,
          description,
          reference,
          status: 'DRAFT',
          amountUnit: input.amountUnit,
          branchId: input.branchId ?? null,
          ...(hasSourceMetadata ? {
            sourceType: input.sourceType,
            sourceId: input.sourceId,
            sourceEventId: input.sourceEventId,
            idempotencyKey: input.idempotencyKey,
            voucherType: 'SYSTEM',
            seriesCode: 'SYSTEM',
          } : {}),
          createdBy: userId,
          entries: {
            create: entries.map(entry => ({
              accountId: accountMap.get(entry.accountCode)!,
              // Every new ledger entry is persisted in canonical rial.
              debit: new Prisma.Decimal(toCanonicalRial(entry.debit, input.amountUnit)),
              credit: new Prisma.Decimal(toCanonicalRial(entry.credit, input.amountUnit)),
            }))
          }
        },
        include: { entries: true }
      });

      return createdVoucher;
    }).catch(async (error) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        // Concurrent replay: the tenant-scoped unique key is the final race guard.
        if (hasSourceMetadata) {
          const existing = await this.prisma.journalVoucher.findFirst({
            where: { shopId, idempotencyKey: input.idempotencyKey },
            include: { entries: { include: { account: { select: { code: true } } } } },
          });
          if (existing) {
            this.assertSameSourceVoucher(existing, input);
            return existing;
          }
        }
        throw new DuplicateVoucherError(input.reference || 'unknown');
      }
      throw error;
    });

    return FinanceMapper.toVoucherDTO(voucher);
  }

  private assertSameSourceVoucher(existing: any, input: CreateVoucherInput): void {
    const sameHeader =
      existing.sourceType === input.sourceType &&
      existing.sourceId === input.sourceId &&
      existing.sourceEventId === input.sourceEventId &&
      existing.idempotencyKey === input.idempotencyKey &&
      existing.amountUnit === input.amountUnit &&
      (existing.branchId ?? null) === (input.branchId ?? null) &&
      new Date(existing.date).getTime() === input.date.getTime() &&
      (existing.description ?? null) === (input.description ?? null) &&
      (existing.reference ?? null) === (input.reference ?? null);
    const expectedEntries = input.entries.map(entry => ({
      accountCode: entry.accountCode,
      debit: new Prisma.Decimal(toCanonicalRial(entry.debit, input.amountUnit)).toString(),
      credit: new Prisma.Decimal(toCanonicalRial(entry.credit, input.amountUnit)).toString(),
    })).sort((a, b) => a.accountCode.localeCompare(b.accountCode));
    const actualEntries = (existing.entries ?? []).map((entry: any) => ({
      accountCode: entry.account?.code,
      debit: new Prisma.Decimal(entry.debit).toString(),
      credit: new Prisma.Decimal(entry.credit).toString(),
    })).sort((a: any, b: any) => String(a.accountCode).localeCompare(String(b.accountCode)));
    if (!sameHeader || JSON.stringify(actualEntries) !== JSON.stringify(expectedEntries)) {
      throw new VoucherIdempotencyConflictError();
    }
  }

  async reverseVoucher(input: { voucherId: string; date: Date; reason: string }, shopId: string, userId: string): Promise<JournalVoucherDTO> {
    const reason = input.reason.trim();
    if (reason.length < 8 || reason.length > 500) {
      throw new DomainError('A reversal reason between 8 and 500 characters is required.', 'INVALID_REVERSAL_REASON');
    }
    if (!Number.isFinite(input.date.getTime())) {
      throw new DomainError('A valid reversal date is required.', 'INVALID_REVERSAL_DATE');
    }
    try {
      const reversal = await this.prisma.$transaction(async tx => {
        const original = await tx.journalVoucher.findFirst({
          where: { id: input.voucherId, shopId },
          include: { entries: true },
        });
        if (!original) throw new AccountNotFoundError(input.voucherId);
        if (original.status !== 'POSTED') {
          throw new DomainError('Only a posted voucher can be reversed.', 'VOUCHER_NOT_POSTED');
        }
        if (!original.amountUnit) {
          throw new DomainError('Voucher amount unit is unknown; it cannot be reversed.', 'UNKNOWN_AMOUNT_UNIT');
        }
        if (original.reversalOfId) {
          throw new DomainError('A reversal voucher cannot itself be reversed.', 'INVALID_REVERSAL_TARGET');
        }
        const existing = await tx.journalVoucher.findFirst({
          where: { shopId, reversalOfId: original.id },
          select: { id: true },
        });
        if (existing) throw new DomainError('This voucher already has a reversal document.', 'VOUCHER_ALREADY_REVERSED');
        if (original.entries.length < 2) {
          throw new DomainError('A voucher must contain at least two entries.', 'INVALID_VOUCHER_ENTRIES');
        }
        const period = await tx.fiscalPeriod.findFirst({
          where: { shopId, status: 'OPEN', startsOn: { lte: input.date }, endsOn: { gt: input.date } },
          select: { id: true },
        });
        if (!period) throw new DomainError('No open fiscal period covers the reversal date.', 'NO_OPEN_FISCAL_PERIOD');
        const voucherNo = `JVR-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
        return tx.journalVoucher.create({
          data: {
            voucherNo, shopId, date: input.date,
            description: `برگشت سند ${original.voucherNo}: ${reason}`,
            reference: original.voucherNo,
            status: 'DRAFT',
            amountUnit: original.amountUnit,
            reversalOfId: original.id,
            reversalReason: reason,
            createdBy: userId,
            entries: {
              create: original.entries.map(entry => ({
                accountId: entry.accountId,
                debit: entry.credit,
                credit: entry.debit,
              })),
            },
          },
          include: { entries: true },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return FinanceMapper.toVoucherDTO(reversal);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DomainError('This voucher already has a reversal document.', 'VOUCHER_ALREADY_REVERSED');
      }
      throw error;
    }
  }

  async postVoucher(voucherId: string, shopId: string, userId: string): Promise<JournalVoucherDTO> {
    const posted = await this.prisma.$transaction(async (tx) => {
      const voucher = await tx.journalVoucher.findFirst({
        where: { id: voucherId, shopId },
        include: { entries: true },
      });
      if (!voucher) throw new AccountNotFoundError(voucherId);
      if (voucher.status !== 'DRAFT' && voucher.status !== 'APPROVED') {
        throw new DomainError('Only a draft or approved voucher can be posted.', 'INVALID_VOUCHER_STATE');
      }
      if (!voucher.amountUnit) {
        throw new DomainError('Voucher amount unit is unknown; legacy amounts cannot be posted.', 'UNKNOWN_AMOUNT_UNIT');
      }
      if (voucher.entries.length < 2) {
        throw new DomainError('A voucher must contain at least two entries.', 'INVALID_VOUCHER_ENTRIES');
      }
      const debit = voucher.entries.reduce((sum, entry) => sum.plus(entry.debit), new Prisma.Decimal(0));
      const credit = voucher.entries.reduce((sum, entry) => sum.plus(entry.credit), new Prisma.Decimal(0));
      if (!debit.equals(credit) || debit.lte(0)) {
        throw new DomainError('Voucher entries are not balanced.', 'UNBALANCED_VOUCHER');
      }
      const period = await tx.fiscalPeriod.findFirst({
        where: { shopId, status: 'OPEN', startsOn: { lte: voucher.date }, endsOn: { gt: voucher.date } },
        select: { id: true },
      });
      if (!period) {
        throw new DomainError('No open fiscal period covers the voucher date.', 'NO_OPEN_FISCAL_PERIOD');
      }
      const result = await tx.journalVoucher.updateMany({
        where: { id: voucher.id, shopId, status: voucher.status },
        data: { status: 'POSTED', fiscalPeriodId: period.id, postedBy: userId, postedAt: new Date() },
      });
      if (voucher.reversalOfId) {
        const original = await tx.journalVoucher.updateMany({
          where: { id: voucher.reversalOfId, shopId, status: 'POSTED' },
          data: { status: 'REVERSED' },
        });
        if (original.count !== 1) {
          throw new DomainError('Original voucher is no longer eligible for reversal.', 'REVERSAL_STATE_CONFLICT');
        }
      }
      if (result.count !== 1) {
        throw new DomainError('Voucher state changed; refresh and try again.', 'VOUCHER_STATE_CONFLICT');
      }
      return tx.journalVoucher.findFirstOrThrow({ where: { id: voucher.id, shopId }, include: { entries: true } });
    });
    return FinanceMapper.toVoucherDTO(posted);
  }

  async listFiscalYears(shopId: string) {
    return this.prisma.fiscalYear.findMany({
      where: { shopId },
      include: { periods: { orderBy: { periodNo: 'asc' } } },
      orderBy: { startsOn: 'desc' },
    });
  }

  async createFiscalYear(input: {
    code: string; name: string; startsOn: Date; endsOn: Date;
    periods: Array<{ periodNo: number; name: string; startsOn: Date; endsOn: Date }>;
  }, shopId: string) {
    if (!Number.isFinite(input.startsOn.getTime()) || !Number.isFinite(input.endsOn.getTime()) ||
        input.endsOn <= input.startsOn || input.periods.length === 0) {
      throw new DomainError('Fiscal year and periods must have valid non-empty date ranges.', 'INVALID_FISCAL_RANGE');
    }
    const periodNumbers = input.periods.map(period => period.periodNo);
    if (periodNumbers.some(number => !Number.isSafeInteger(number) || number < 1) ||
        new Set(periodNumbers).size !== periodNumbers.length) {
      throw new DomainError('Period numbers must be unique positive integers.', 'INVALID_FISCAL_PERIOD_NUMBERS');
    }
    if (input.periods.some(period => !Number.isFinite(period.startsOn.getTime()) || !Number.isFinite(period.endsOn.getTime()))) {
      throw new DomainError('Fiscal period dates must be valid.', 'INVALID_FISCAL_PERIODS');
    }
    const periods = [...input.periods].sort((a, b) => a.startsOn.getTime() - b.startsOn.getTime());
    for (let i = 0; i < periods.length; i++) {
      const p = periods[i];
      if (p.endsOn <= p.startsOn || p.startsOn < input.startsOn || p.endsOn > input.endsOn ||
          (i > 0 && periods[i - 1].endsOn > p.startsOn)) {
        throw new DomainError('Periods must be valid, contained in the fiscal year, and non-overlapping.', 'INVALID_FISCAL_PERIODS');
      }
    }
    return this.prisma.$transaction(async tx => {
      const overlap = await tx.fiscalYear.findFirst({
        where: { shopId, startsOn: { lt: input.endsOn }, endsOn: { gt: input.startsOn } },
        select: { id: true },
      });
      if (overlap) throw new DomainError('This fiscal year overlaps an existing fiscal year.', 'FISCAL_YEAR_OVERLAP');
      return tx.fiscalYear.create({
        data: {
          shopId, code: input.code, name: input.name,
          startsOn: input.startsOn, endsOn: input.endsOn, status: 'OPEN',
          periods: { create: periods.map(p => ({
            shopId, periodNo: p.periodNo, name: p.name,
            startsOn: p.startsOn, endsOn: p.endsOn, status: 'CLOSED',
          })) },
        },
        include: { periods: { orderBy: { periodNo: 'asc' } } },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async setFiscalYearStatus(shopId: string, fiscalYearId: string, userId: string, status: 'OPEN' | 'CLOSED') {
    return this.prisma.$transaction(async tx => {
      const year = await tx.fiscalYear.findFirst({
        where: { id: fiscalYearId, shopId },
        include: { periods: { select: { status: true } } },
      });
      if (!year) throw new DomainError('Fiscal year not found.', 'FISCAL_YEAR_NOT_FOUND');
      if (year.status === status) return year;
      if (status === 'CLOSED' && year.periods.some(period => period.status === 'OPEN')) {
        throw new DomainError('All fiscal periods must be closed before closing the fiscal year.', 'OPEN_FISCAL_PERIODS');
      }
      const now = new Date();
      return tx.fiscalYear.update({
        where: { id: fiscalYearId },
        data: status === 'CLOSED'
          ? { status, closedAt: now, closedBy: userId }
          : { status, openedAt: now, closedAt: null, closedBy: null },
        include: { periods: { orderBy: { periodNo: 'asc' } } },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async setFiscalPeriodStatus(shopId: string, periodId: string, userId: string, status: 'OPEN' | 'CLOSED', reopenReason?: string) {
    return this.prisma.$transaction(async tx => {
      const period = await tx.fiscalPeriod.findFirst({ where: { id: periodId, shopId }, include: { fiscalYear: { select: { status: true } } } });
      if (!period) throw new DomainError('Fiscal period not found.', 'FISCAL_PERIOD_NOT_FOUND');
      if (period.status === status) return period;
      if (status === 'OPEN' && (!reopenReason || reopenReason.trim().length < 8 || reopenReason.trim().length > 500)) {
        throw new DomainError('A reopening reason between 8 and 500 characters is required.', 'INVALID_REOPEN_REASON');
      }
      if (status === 'OPEN' && period.fiscalYear.status !== 'OPEN') {
        throw new DomainError('A period cannot be opened while its fiscal year is closed.', 'FISCAL_YEAR_CLOSED');
      }
      if (status === 'CLOSED') {
        // Closing a period is allowed after posting; future postings are blocked by status.
        return tx.fiscalPeriod.update({
          where: { id: periodId },
          data: { status: 'CLOSED', closedAt: new Date(), closedBy: userId },
        });
      }
      const overlap = await tx.fiscalPeriod.findFirst({
        where: { shopId, id: { not: periodId }, status: 'OPEN', startsOn: { lt: period.endsOn }, endsOn: { gt: period.startsOn } },
        select: { id: true },
      });
      if (overlap) throw new DomainError('Another open period overlaps this period.', 'OPEN_PERIOD_OVERLAP');
      return tx.fiscalPeriod.update({
        where: { id: periodId },
        data: { status: 'OPEN', openedAt: new Date(), closedAt: null, closedBy: null, reopenedAt: new Date(), reopenedBy: userId, reopenReason: reopenReason!.trim() },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async getDraftVouchers(shopId: string): Promise<JournalVoucherDTO[]> {
    const vouchers = await this.prisma.journalVoucher.findMany({
      where: { shopId, status: 'DRAFT', amountUnit: { not: null } },
      include: { entries: true },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 50,
    });
    return vouchers.map(voucher => FinanceMapper.toVoucherDTO(voucher));
  }

  async getPostedVouchers(shopId: string) {
    return this.prisma.journalVoucher.findMany({
      where: { shopId, status: { in: ['POSTED', 'REVERSED'] }, amountUnit: { not: null } },
      include: {
        entries: { include: { account: { select: { code: true, name: true } } } },
        fiscalPeriod: { select: { name: true, periodNo: true } },
        reversedBy: { select: { id: true, voucherNo: true, status: true } },
        reversalOf: { select: { id: true, voucherNo: true, status: true } },
      },
      orderBy: [{ postedAt: 'desc' }, { date: 'desc' }],
      take: 100,
    });
  }

  async getPostingAccounts(shopId: string): Promise<Array<{ accountId: string; accountCode: string; accountName: string; type: string }>> {
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: { shopId, isActive: true, allowPosting: true, archivedAt: null },
      orderBy: { code: 'asc' },
      select: { id: true, code: true, name: true, type: true },
    });
    return accounts.map(account => ({ accountId: account.id, accountCode: account.code, accountName: account.name, type: account.type }));
  }

  async getAccountLedger(shopId: string, accountId: string, dateFrom?: Date, dateTo?: Date, branchId?: string) {
    if (dateFrom && !Number.isFinite(dateFrom.getTime())) {
      throw new DomainError('Invalid ledger start date.', 'INVALID_LEDGER_DATE_RANGE');
    }
    if (dateTo && !Number.isFinite(dateTo.getTime())) {
      throw new DomainError('Invalid ledger end date.', 'INVALID_LEDGER_DATE_RANGE');
    }
    if (dateFrom && dateTo && dateFrom > dateTo) {
      throw new DomainError('Ledger start date must not be after end date.', 'INVALID_LEDGER_DATE_RANGE');
    }

    const account = await this.prisma.chartOfAccount.findFirst({
      where: { id: accountId, shopId },
      select: { id: true, code: true, name: true, type: true },
    });
    if (!account) throw new AccountNotFoundError(accountId);

    const eligibleVouchers: Prisma.JournalVoucherWhereInput = {
      shopId,
      ...(branchId ? { branchId } : {}),
      status: { in: ['POSTED', 'REVERSED'] },
      amountUnit: { not: null },
    };
    const openingVouchers = dateFrom
      ? await this.prisma.journalVoucher.findMany({
          where: { ...eligibleVouchers, date: { lt: dateFrom } },
          include: {
            entries: { where: { accountId }, select: { id: true, debit: true, credit: true } },
          },
          orderBy: [{ date: 'asc' }, { voucherNo: 'asc' }],
        })
      : [];
    const openingBalance = openingVouchers.reduce((balance, voucher) =>
      voucher.entries.reduce((sum, entry) => sum.plus(entry.debit).minus(entry.credit), balance),
    new Prisma.Decimal(0));

    const vouchers = await this.prisma.journalVoucher.findMany({
      where: {
        ...eligibleVouchers,
        ...(dateFrom || dateTo ? { date: { ...(dateFrom ? { gte: dateFrom } : {}), ...(dateTo ? { lte: dateTo } : {}) } } : {}),
      },
      include: {
        entries: { where: { accountId }, select: { id: true, debit: true, credit: true } },
      },
      orderBy: [{ date: 'asc' }, { voucherNo: 'asc' }],
    });

    let runningBalance = openingBalance;
    const rows = vouchers.flatMap(voucher => voucher.entries.map(entry => {
      const debit = new Prisma.Decimal(entry.debit);
      const credit = new Prisma.Decimal(entry.credit);
      runningBalance = runningBalance.plus(debit).minus(credit);
      return {
        id: entry.id,
        date: voucher.date,
        voucherId: voucher.id,
        voucherNo: voucher.voucherNo,
        description: voucher.description,
        voucherStatus: voucher.status,
        reversalOfId: voucher.reversalOfId,
        reversalReason: voucher.reversalReason,
        debit: debit.toNumber(),
        credit: credit.toNumber(),
        runningBalance: runningBalance.toNumber(),
        amountUnit: voucher.amountUnit,
      };
    }));

    return {
      account,
      openingBalance: openingBalance.toNumber(),
      rows,
      closingBalance: runningBalance.toNumber(),
    };
  }


  async getSalesSummary(shopId: string, dateFrom: Date, dateTo: Date, branchId?: string) {
    if (!Number.isFinite(dateFrom.getTime()) || !Number.isFinite(dateTo.getTime()) || dateFrom > dateTo) {
      throw new DomainError('A valid sales report date range is required.', 'INVALID_SALES_REPORT_DATE_RANGE');
    }

    const roles = ['SALES_REVENUE', 'SALES_DISCOUNTS', 'SALES_RETURNS', 'TAX_PAYABLE'] as const;
    const mappings = await this.prisma.shopAccountingAccountMapping.findMany({
      where: { shopId, role: { in: [...roles] } },
      include: {
        chartOfAccount: {
          select: {
            id: true, type: true, isActive: true, allowPosting: true, archivedAt: true,
            ledgerEntries: {
              where: {
                voucher: {
                  shopId, ...(branchId ? { branchId } : {}), status: { in: ['POSTED', 'REVERSED'] }, amountUnit: { not: null },
                  date: { gte: dateFrom, lte: dateTo },
                },
              },
              select: { debit: true, credit: true },
            },
          },
        },
      },
    });

    const byRole = new Map(mappings.map(mapping => [mapping.role, mapping]));
    const expectedTypes: Record<(typeof roles)[number], string> = {
      SALES_REVENUE: 'REVENUE', SALES_DISCOUNTS: 'REVENUE',
      SALES_RETURNS: 'REVENUE', TAX_PAYABLE: 'LIABILITY',
    };
    const totals = new Map<string, { debit: Prisma.Decimal; credit: Prisma.Decimal }>();
    for (const role of roles) {
      const mapping = byRole.get(role);
      if (!mapping) {
        if (role === 'SALES_REVENUE') {
          throw new DomainError('Sales revenue account mapping is required for this report.', 'ACCOUNTING_MAPPING_MISSING');
        }
        continue;
      }
      const account = mapping.chartOfAccount;
      if (!account || !account.isActive || !account.allowPosting || account.archivedAt !== null ||
          account.type !== expectedTypes[role]) {
        throw new DomainError(`Sales report account mapping is invalid for role: ${role}.`, 'ACCOUNTING_MAPPING_STALE');
      }
      if (totals.has(account.id)) {
        throw new DomainError('Sales report roles must use separate ledger accounts.', 'SALES_REPORT_MAPPING_COLLISION');
      }
      const debit = account.ledgerEntries.reduce((sum, entry) => sum.plus(entry.debit), new Prisma.Decimal(0));
      const credit = account.ledgerEntries.reduce((sum, entry) => sum.plus(entry.credit), new Prisma.Decimal(0));
      totals.set(account.id, { debit, credit });
    }

    const amountFor = (role: (typeof roles)[number], side: 'debit' | 'credit') => {
      const mapping = byRole.get(role);
      if (!mapping) return new Prisma.Decimal(0);
      const value = totals.get(mapping.chartOfAccount.id);
      return value ? value[side] : new Prisma.Decimal(0);
    };
    const grossSales = amountFor('SALES_REVENUE', 'credit').minus(amountFor('SALES_REVENUE', 'debit'));
    const discounts = amountFor('SALES_DISCOUNTS', 'debit').minus(amountFor('SALES_DISCOUNTS', 'credit'));
    const returns = amountFor('SALES_RETURNS', 'debit').minus(amountFor('SALES_RETURNS', 'credit'));
    const tax = amountFor('TAX_PAYABLE', 'credit').minus(amountFor('TAX_PAYABLE', 'debit'));
    return {
      dateFrom, dateTo,
      grossSales: grossSales.toNumber(),
      discounts: discounts.toNumber(),
      returns: returns.toNumber(),
      netSales: grossSales.minus(discounts).minus(returns).toNumber(),
      tax: tax.toNumber(),
    };
  }


  async getBranchSalesComparison(shopId: string, dateFrom: Date, dateTo: Date, branchIds: string[]) {
    if (!Number.isFinite(dateFrom.getTime()) || !Number.isFinite(dateTo.getTime()) || dateFrom > dateTo) {
      throw new DomainError('A valid sales report date range is required.', 'INVALID_SALES_REPORT_DATE_RANGE');
    }
    if (branchIds.length < 2 || branchIds.length > 20 || new Set(branchIds).size !== branchIds.length ||
        branchIds.some(id => typeof id !== 'string' || id.trim().length === 0)) {
      throw new DomainError('Select between 2 and 20 distinct branches.', 'INVALID_BRANCH_COMPARISON_SELECTION');
    }

    const branches = await this.prisma.branch.findMany({
      where: { shopId, id: { in: branchIds } },
      select: { id: true, code: true, name: true },
      orderBy: [{ code: 'asc' }, { id: 'asc' }],
    });
    if (branches.length !== branchIds.length) {
      throw new DomainError('One or more selected branches were not found in this shop.', 'BRANCH_NOT_FOUND');
    }

    const roles = ['SALES_REVENUE', 'SALES_DISCOUNTS', 'SALES_RETURNS', 'TAX_PAYABLE'] as const;
    const mappings = await this.prisma.shopAccountingAccountMapping.findMany({
      where: { shopId, role: { in: [...roles] } },
      include: {
        chartOfAccount: {
          select: {
            id: true, type: true, isActive: true, allowPosting: true, archivedAt: true,
            ledgerEntries: {
              where: {
                voucher: {
                  shopId, branchId: { in: branchIds }, status: { in: ['POSTED', 'REVERSED'] },
                  amountUnit: { not: null }, date: { gte: dateFrom, lte: dateTo },
                },
              },
              select: { debit: true, credit: true, voucher: { select: { branchId: true } } },
            },
          },
        },
      },
    });

    const byRole = new Map(mappings.map(mapping => [mapping.role, mapping]));
    const expectedTypes: Record<(typeof roles)[number], string> = {
      SALES_REVENUE: 'REVENUE', SALES_DISCOUNTS: 'REVENUE',
      SALES_RETURNS: 'REVENUE', TAX_PAYABLE: 'LIABILITY',
    };
    const totals = new Map<string, Map<string, { debit: Prisma.Decimal; credit: Prisma.Decimal }>>();
    const usedAccountIds = new Set<string>();
    for (const role of roles) {
      const mapping = byRole.get(role);
      if (!mapping) {
        if (role === 'SALES_REVENUE') {
          throw new DomainError('Sales revenue account mapping is required for this report.', 'ACCOUNTING_MAPPING_MISSING');
        }
        continue;
      }
      const account = mapping.chartOfAccount;
      if (!account || !account.isActive || !account.allowPosting || account.archivedAt !== null ||
          account.type !== expectedTypes[role]) {
        throw new DomainError(`Sales report account mapping is invalid for role: ${role}.`, 'ACCOUNTING_MAPPING_STALE');
      }
      if (usedAccountIds.has(account.id)) {
        throw new DomainError('Sales report roles must use separate ledger accounts.', 'SALES_REPORT_MAPPING_COLLISION');
      }
      usedAccountIds.add(account.id);
      const perBranch = new Map<string, { debit: Prisma.Decimal; credit: Prisma.Decimal }>();
      for (const entry of account.ledgerEntries) {
        const branchId = entry.voucher.branchId;
        if (!branchId || !branchIds.includes(branchId)) continue;
        const current = perBranch.get(branchId) ?? { debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(0) };
        current.debit = current.debit.plus(entry.debit);
        current.credit = current.credit.plus(entry.credit);
        perBranch.set(branchId, current);
      }
      totals.set(account.id, perBranch);
    }

    return branches.map(branch => {
      const amountFor = (role: (typeof roles)[number], side: 'debit' | 'credit') => {
        const mapping = byRole.get(role);
        if (!mapping) return new Prisma.Decimal(0);
        return totals.get(mapping.chartOfAccount.id)?.get(branch.id)?.[side] ?? new Prisma.Decimal(0);
      };
      const grossSales = amountFor('SALES_REVENUE', 'credit').minus(amountFor('SALES_REVENUE', 'debit'));
      const discounts = amountFor('SALES_DISCOUNTS', 'debit').minus(amountFor('SALES_DISCOUNTS', 'credit'));
      const returns = amountFor('SALES_RETURNS', 'debit').minus(amountFor('SALES_RETURNS', 'credit'));
      const tax = amountFor('TAX_PAYABLE', 'credit').minus(amountFor('TAX_PAYABLE', 'debit'));
      return {
        branchId: branch.id, branchCode: branch.code, branchName: branch.name,
        grossSales: grossSales.toNumber(), discounts: discounts.toNumber(),
        returns: returns.toNumber(), netSales: grossSales.minus(discounts).minus(returns).toNumber(),
        tax: tax.toNumber(),
      };
    });
  }

  async getTrialBalance(shopId: string, branchId?: string): Promise<Array<{ accountCode: string; accountName: string; accountType: string; balance: number }>> {
    // Only denomination-verified vouchers are included; legacy NULL rows stay quarantined.
    // سند اصلی پس از برگشت وضعیت REVERSED می‌گیرد، اما همچنان باید در دفترکل بماند؛
    // سند برگشت POSTED با ردیف‌های معکوس اثر آن را خنثی می‌کند.
    // اسناد DRAFT و legacy با واحد نامشخص در گزارش وارد نمی‌شوند.
    // اسکوپ مستأجری: فقط حساب‌های همین فروشگاه
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: { shopId },
      include: {
        ledgerEntries: {
          // Legacy vouchers without a verified unit are intentionally excluded.
          where: { voucher: { shopId, ...(branchId ? { branchId } : {}), status: { in: ['POSTED', 'REVERSED'] }, amountUnit: { not: null } } },
        },
      }
    });

    return accounts.map(acc => {
      const debitSum = acc.ledgerEntries.reduce((sum, e) => sum.plus(e.debit), new Prisma.Decimal(0));
      const creditSum = acc.ledgerEntries.reduce((sum, e) => sum.plus(e.credit), new Prisma.Decimal(0));
      const balance = debitSum.minus(creditSum).toNumber();
      
      return {
        accountCode: acc.code,
        accountName: acc.name,
        accountType: acc.type,
        balance
      };
    });
  }
}
